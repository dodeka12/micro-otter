"""Contract tests for the manual two-index publish workflow.

``.github/workflows/pypi-publish.yml`` is the last part of the app release: a maintainer starts it
after a GitHub release is **published**, and it uploads the wheel that release already carries to
TestPyPI and then to PyPI. The assertions here pin the properties that make that safe — it runs only
when started by hand, the index is an explicit input, the job runs in the environment the index's
trusted publisher names, trusted publishing is the only credential, the wheel is downloaded and
re-verified instead of rebuilt, and a version the index already holds fails the run instead of
passing quietly.

One asymmetry is deliberate and pinned too: the TestPyPI run may read a **draft** release, because a
rehearsal is worth most before publication, while PyPI waits for the published one. A draft is
reached through the releases *list* and its asset by id, because every by-tag lookup — `gh release
download` included — answers 404 for one.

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


def _commands(step: dict) -> str:
    """Returns the shell a step actually runs, with its comment lines removed.

    The steps explain themselves in comments, and those comments name the commands that are
    deliberately absent — `gh release download`, the by-tag release endpoint. A property about what
    a step *runs* therefore has to look past them.
    """
    lines = step.get("run", "").splitlines()
    return "\n".join(line for line in lines if not line.strip().startswith("#"))


def _all_commands() -> str:
    """Returns the shell of the whole job with every comment line removed."""
    return "\n".join(_commands(step) for step in _job()["steps"])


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


def test_the_environment_input_names_the_trusted_publisher() -> None:
    """Pins the environment the job runs in, which is a trusted-publisher requirement.

    Whether an approval prompt stands in front of that environment is a repository setting, not
    something this file can hold; it is deliberately unset, because dispatching the run by hand is
    already the decision to upload a permanent version.
    """
    assert _job()["environment"] == "${{ inputs.target }}", (
        "the index compares the OIDC token's environment against its trusted publisher, so the job "
        "has to run in the environment the publisher was registered with"
    )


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
    assert any("application/octet-stream" in run for run in runs), (
        "the released asset is the source, and it is fetched through the asset endpoint, which is "
        "the one that answers for a draft"
    )
    body = _text()
    for marker in ("build-wheel.sh", "python -m build", "python3 -m build"):
        assert marker not in body, (
            f"{marker!r} would produce a different file under the same version number, and the "
            "index would then carry bytes nobody released"
        )


def test_the_downloaded_wheel_must_be_the_released_file() -> None:
    downloads = [run for run in _runs() if "application/octet-stream" in run]
    assert len(downloads) == 1, "one download per run"
    step = downloads[0]
    assert (
        "micro_otter-${version}-py3-none-any.whl" in step
    ), "the filename has to carry the version tag; anything else is another release's wheel"
    assert "sha256sum" in step, "the log has to show the hash of the uploaded file"
    assert "release digest verified" in step and "${RECORDED}" in step, (
        "the digest the release recorded has to be compared with the downloaded file, not only "
        "printed"
    )
    assert '${RECORDED}" != "${actual}' in step, "a mismatch has to stop the run"
    assert "--jq --arg" not in _text(), (
        "gh has no jq variable flag: the tag and the asset name reach jq through the environment, "
        "because the flag made the first real run fail before it looked at the wheel"
    )


def test_the_wheel_is_reached_without_a_by_tag_lookup() -> None:
    commands = _all_commands()
    assert "gh release download" not in commands, (
        "`gh release download` resolves the tag through a by-tag endpoint that answers 404 for a "
        "draft, which is where the first real rehearsal failed after the guard had read the draft"
    )
    assert (
        "/releases/tags/" not in commands
    ), "the by-tag release endpoint cannot see a draft at all, so nothing may depend on it"
    assert (
        "releases?per_page=100" in commands and "--paginate" in commands
    ), "the releases list is the one endpoint that returns a draft to a token with push access"
    assert (
        "releases/assets/${ASSET_ID}" in commands
    ), "the asset is addressed by the id the list reported, which works for a draft"
    download = next(
        step for step in _job()["steps"] if "application/octet-stream" in step.get("run", "")
    )
    assert (
        download["env"]["ASSET_ID"] == "${{ steps.release.outputs.asset-id }}"
    ), "the id comes from the step that resolved the release, so one place decides what is read"


def _release_step() -> dict:
    """Returns the step that decides whether the release may be read.

    It is the step identified as `release`; a second one would make the decision ambiguous, so that
    is asserted here as well.
    """
    steps = [step for step in _job()["steps"] if step.get("id") == "release"]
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
        "the lookup itself has to be caught: a token that cannot list the releases would otherwise "
        "abort the step before the explanation below it could print"
    )
    assert "releases?per_page=100" in body and "--paginate" in body, (
        "the list has to be read from the endpoint that returns a draft, and through every page, "
        "or an old tag falls out of sight once there are more than a hundred releases"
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


def test_a_duplicate_wheel_names_the_releases_that_carry_it() -> None:
    step = _release_step()
    body = step["run"]
    assert ".id as $release" in body, (
        "two wheels under one tag mean two releases carry the tag; the release id has to come out "
        "of the same list so the message can name it"
    )
    assert "cut -f1 | sort -u" in body, "the message lists each release once, not each asset"
    assert "delete it by its id" in body, (
        "the duplicate draft is the usual cause, and deleting it is the fix, so the message says "
        "so instead of leaving the maintainer to work out why a tag has two wheels"
    )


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
    ), "only the read-back step may follow the upload, so nothing can upload an unproven wheel"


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
