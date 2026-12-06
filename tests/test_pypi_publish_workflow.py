"""Contract tests for the manual two-index publish workflow.

``.github/workflows/pypi-publish.yml`` is the last part of the app release: a maintainer starts it
after a GitHub release is **published**, and it uploads the wheel that release already carries to
TestPyPI and then to PyPI. The assertions here pin the properties that make that safe — it runs only
when started by hand, the index is an explicit input, a required reviewer of the chosen environment
is the approval, trusted publishing is the only credential, the wheel is downloaded and re-verified
instead of rebuilt, and a version the index already holds fails the run instead of passing quietly.

One asymmetry is deliberate and pinned too: the TestPyPI run may read a **draft** release, because a
rehearsal is worth most before publication, while PyPI waits for the published one.

``tests/test_release_draft_workflow.py`` covers the part that builds and drafts the release.
"""

from __future__ import annotations

from pathlib import Path

import yaml

REPO_ROOT = Path(__file__).resolve().parents[1]
PUBLISH = REPO_ROOT / ".github" / "workflows" / "pypi-publish.yml"

PUBLISH_JOB = "publish"

PUBLIC_REPOSITORY = "dodeka12/micro-otter"
GUARDED = f"github.repository == '{PUBLIC_REPOSITORY}'"

# Both upload endpoints the run may choose between, keyed by the `target` input value.
INDEX_URLS = {
    "testpypi": "https://test.pypi.org/legacy/",
    "pypi": "https://upload.pypi.org/legacy/",
}

UPLOAD_ACTION = "pypa/gh-action-pypi-publish@release/v1"


def _workflow() -> dict:
    """Loads the workflow file without letting YAML 1.1 read the `on:` key as `True`.

    Uses `BaseLoader` so every scalar stays a string, which is how a workflow file has to be
    inspected.
    """
    return yaml.load(PUBLISH.read_text(encoding="utf-8"), Loader=yaml.BaseLoader)


def _job() -> dict:
    """Returns the single job of the publish workflow."""
    return _workflow()["jobs"][PUBLISH_JOB]


def _runs() -> list[str]:
    """Returns the shell blocks of the job, in file order, skipping `uses:` steps."""
    return [step["run"] for step in _job()["steps"] if "run" in step]


def _text() -> str:
    """Returns the raw workflow text, for the assertions that are about wording."""
    return PUBLISH.read_text(encoding="utf-8")


def test_the_upload_is_started_by_hand_and_never_by_a_merge_or_a_tag() -> None:
    triggers = _workflow()["on"]
    assert list(triggers) == [
        "workflow_dispatch"
    ], "a version an index accepted is permanent, so the upload is a decision, not a side effect"
    inputs = triggers["workflow_dispatch"]["inputs"]
    assert sorted(inputs) == ["tag", "target"], sorted(inputs)


def test_the_target_input_is_the_index_choice() -> None:
    target = _workflow()["on"]["workflow_dispatch"]["inputs"]["target"]
    assert target["required"] == "true", "a run has to name the index it uploads to"
    assert target["type"] == "choice", "a free-text target could not be an environment name"
    assert sorted(target["options"]) == ["pypi", "testpypi"], target["options"]
    assert (
        target["default"] == "testpypi"
    ), "the rehearsal index is the safe default; PyPI is never reached by accident"


def test_the_tag_input_defaults_to_the_newest_release() -> None:
    tag = _workflow()["on"]["workflow_dispatch"]["inputs"]["tag"]
    assert tag["required"] == "false", "a blank input means the newest tag"
    assert tag["default"] == "", tag["default"]
    assert "v<version>" in tag["description"], "the expected form has to be stated"


def test_the_job_is_public_repository_only() -> None:
    guard = _job()["if"]
    assert guard == GUARDED, (
        "the release and the tags it is resolved from live in the public repository, so a run in "
        f"any other tree would publish the wrong version: got {guard!r}"
    )


def test_the_environment_input_is_the_approval_gate() -> None:
    assert (
        _job()["environment"] == "${{ inputs.target }}"
    ), "the input values are the environment names, so the required reviewer is the approval"


def test_the_oidc_token_is_scoped_to_the_publishing_job() -> None:
    workflow = _workflow()
    assert workflow["permissions"] == {"contents": "read"}, workflow.get("permissions")
    assert _job()["permissions"] == {"contents": "write", "id-token": "write"}, (
        "trusted publishing needs the OIDC token, and a draft release cannot be read "
        "without write access: both belong to this job alone, because a write scope at "
        "workflow level would hand it to every step"
    )


def test_one_upload_per_target_and_tag_at_a_time() -> None:
    concurrency = _workflow()["concurrency"]
    assert concurrency["group"] == "pypi-publish-${{ inputs.target }}-${{ inputs.tag || 'newest' }}"
    assert (
        concurrency["cancel-in-progress"] == "false"
    ), "a cancelled run could leave a half-uploaded file on the index; a second click waits instead"


def test_the_wheel_is_downloaded_rather_than_rebuilt() -> None:
    runs = _runs()
    assert any("gh release download" in run for run in runs), "the released asset is the source"
    body = _text()
    for marker in ("build-wheel.sh", "python -m build", "python3 -m build"):
        assert marker not in body, (
            f"{marker!r} would produce a different file under the same version number, and the "
            "index would then carry bytes nobody released"
        )


def test_the_downloaded_wheel_must_be_the_released_file() -> None:
    downloads = [run for run in _runs() if "gh release download" in run]
    assert len(downloads) == 1, "one download per run"
    step = downloads[0]
    assert (
        "micro_otter-${version}-py3-none-any.whl" in step
    ), "the filename has to carry the version tag; anything else is another release's wheel"
    assert "sha256sum" in step, "the log has to show the hash of the uploaded file"
    assert ".digest" in step, "and it has to sit beside the hash the release recorded"
    assert (
        "release digest verified" in step and "${digest}" in step
    ), "the recorded digest has to be compared with the downloaded file, not only printed"
    assert '${digest}" != "${actual}' in step, "a mismatch has to stop the run"
    assert "--jq --arg" not in step, (
        "gh has no jq variable flag: the asset name reaches jq through the environment, because "
        "the flag made the first real run fail before it looked at the wheel"
    )


def _release_step() -> dict:
    """Returns the step that decides whether the release may be read.

    It is the step that asks the release API for `isDraft`; a second one would make the
    decision ambiguous, so that is asserted here as well.
    """
    steps = [step for step in _job()["steps"] if "isDraft" in step.get("run", "")]
    assert len(steps) == 1, "one step decides whether the release may be read at all"
    return steps[0]


def test_a_draft_release_reaches_the_rehearsal_index_only() -> None:
    step = _release_step()
    assert (
        step["env"]["TARGET"] == "${{ inputs.target }}"
    ), "the decision turns on the index the run chose, not on the release alone"
    body = step["run"]
    assert '[[ "${TARGET}" != "testpypi" ]]' in body, (
        "the rehearsal is the one target that may read a draft, because trying the version "
        "out is what TestPyPI is for"
    )
    assert (
        "Publish the GitHub release first" in body
    ), "a draft offered to PyPI has to say what to do about it"
    assert ".whl" in body, "a release without a wheel asset has nothing to upload"


def test_a_release_that_cannot_be_read_says_which_step_is_missing() -> None:
    body = _release_step()["run"]
    assert "if ! draft=" in body, (
        "the lookup itself has to be caught: a draft is invisible to a token without write "
        "access, so its failure used to read as a missing release and stop the step before "
        "the explanation below it could print"
    )
    assert "Release draft" in body, (
        "the message has to name the workflow that creates the release, because the run is "
        "the only place a maintainer sees the failure"
    )


def test_a_development_version_or_the_placeholder_is_refused() -> None:
    refusals = [run for run in _runs() if "*-dev*" in run]
    assert len(refusals) == 1, "one step refuses a version that must never reach an index"
    step = refusals[0]
    assert ".dev" in step, "both spellings of a development version are refused"
    assert "0.0.0" in step, "the unversioned placeholder is refused for the same reason"
    assert "permanent" in step, "the reason is that an index version can never be replaced"


def test_the_downloaded_wheel_is_verified_before_it_is_uploaded() -> None:
    steps = _job()["steps"]
    verify = [
        index
        for index, step in enumerate(steps)
        if "verify-wheel.sh --wheel" in step.get("run", "")
    ]
    upload = [index for index, step in enumerate(steps) if step.get("uses") == UPLOAD_ACTION]
    assert len(verify) == 1, "the released wheel has to be installed and smoked before the upload"
    assert len(upload) == 1, "one upload step per run"
    assert verify[0] < upload[0], (
        "verification is worthless after the file is on an index, where it can no longer be "
        "withdrawn or replaced"
    )
    assert (
        upload[0] == len(steps) - 2
    ), "only the read-back step may follow the upload, which keeps the environment gate meaningful"


def test_trusted_publishing_is_the_only_credential() -> None:
    upload = next(step for step in _job()["steps"] if step.get("uses") == UPLOAD_ACTION)
    body = _text()
    for input_name, url in INDEX_URLS.items():
        assert url in upload["with"]["repository-url"], f"the {input_name} endpoint is offered"
    with_inputs = upload["with"]
    for forbidden in ("user", "password", "skip-existing", "skip_existing"):
        assert forbidden not in with_inputs, (
            f"{forbidden!r} would either store a credential this repository does not keep, or "
            "hide a duplicate that has to fail loudly"
        )
    assert (
        "skip_existing" not in body and "password" not in body
    ), "the same two properties are absent from the whole file, not just from the upload step"
    assert with_inputs["attestations"] == "true", "the OIDC token also signs the attestation"
    assert with_inputs["print-hash"] == "true", "the log has to show the digest recorded"


def test_the_upload_is_read_back_from_the_index() -> None:
    readbacks = [run for run in _runs() if "pypi/micro-otter/" in run]
    assert len(readbacks) == 1, "the run proves the page exists, instead of reporting success blind"
    step = readbacks[0]
    assert ".info.version" in step, "the served version has to be the released one"
    for field in ("summary", "license_expression", "project_urls"):
        assert field in step, f"a metadata regression has to be visible in the log: {field}"
    assert "https://test.pypi.org" in step, "the rehearsal index is read back"
    assert "https://pypi.org" in step, "and so is the real one"


def test_the_workflow_never_mints_a_tag() -> None:
    body = _text()
    tag_lines = [line.strip() for line in body.splitlines() if "git tag" in line]
    assert tag_lines, "the tag list is read with `git tag --list`"
    for line in tag_lines:
        assert "git tag --list" in line, f"only listing is allowed here, got {line!r}"
    assert "git push" not in body, "a version number is created by a merge, never by a publish run"


def test_the_workflow_never_builds_a_release_itself() -> None:
    body = _text().split("jobs:", 1)[1]
    for marker in ("gh release create", "gh release edit", "gh release upload"):
        assert marker not in body, (
            f"{marker!r} belongs to the release-draft workflow; this one only reads a release that "
            "is already published"
        )
