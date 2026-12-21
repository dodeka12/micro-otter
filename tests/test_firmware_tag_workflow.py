"""Contract tests for the firmware tag workflow.

``.github/workflows/firmware-tag.yml`` is the automatic half of the firmware release: a merge
into the public ``main`` mints ``firmware-v<release.json.releaseVersion>`` on the merge commit and
stops there. These assertions pin the parts that are expensive to get wrong — the trigger, the
public-repository guard, the least-privilege token, the full-history checkout the tag comparison
needs, the check step running before any tag step, and the separation from the upload: nothing
here builds, uploads, or publishes anything and no version is computed in the workflow.
"""

from __future__ import annotations

from pathlib import Path

import yaml

REPO_ROOT = Path(__file__).resolve().parents[1]
WORKFLOWS = REPO_ROOT / ".github" / "workflows"
FIRMWARE_TAG = WORKFLOWS / "firmware-tag.yml"

TAG_JOB = "tag"

# The firmware tag history lives in the product repository only.
PUBLIC_REPOSITORY = "dodeka12/micro-otter"
GUARDED = f"github.repository == '{PUBLIC_REPOSITORY}'"

CHECK_ID = "check"
CHECK_SCRIPT = "tools/check_firmware_release.py --require-records"
MINT_IF = f"steps.{CHECK_ID}.outputs.action == 'mint'"
EXISTS_IF = f"steps.{CHECK_ID}.outputs.action == 'exists'"


def _workflow() -> dict:
    """Loads the workflow file without letting YAML 1.1 read the `on:` key as `True`."""

    return yaml.load(FIRMWARE_TAG.read_text(encoding="utf-8"), Loader=yaml.BaseLoader)


def _steps() -> list[dict]:
    """Returns the step list of the single job, in file order."""

    return _workflow()["jobs"][TAG_JOB]["steps"]


def _runs() -> list[str]:
    """Returns the shell blocks of the job, in file order, skipping `uses:` steps."""

    return [step["run"] for step in _steps() if "run" in step]


def _text() -> str:
    """Returns the raw workflow text, for the assertions that are about wording."""

    return FIRMWARE_TAG.read_text(encoding="utf-8")


def _step_index(predicate) -> int:
    """Returns the index of the first step matching *predicate*."""

    for index, step in enumerate(_steps()):
        if predicate(step):
            return index
    raise AssertionError("no step matched the predicate")


def test_a_merge_to_main_and_a_manual_run_trigger_the_workflow() -> None:
    triggers = _workflow()["on"]
    assert triggers["push"]["branches"] == ["main"], "only main carries the tag history"
    assert "workflow_dispatch" in triggers, "a release assembled without a merge needs a button"

    guard = _workflow()["jobs"][TAG_JOB]["if"]
    assert GUARDED in guard, f"the tag guard must contain {GUARDED!r}, got {guard!r}"


def test_only_one_firmware_tag_runs_at_a_time() -> None:
    workflow = _workflow()
    concurrency = workflow["concurrency"]
    assert concurrency["group"] == "firmware-tag"
    assert (
        concurrency["cancel-in-progress"] == "false"
    ), "two merges must not race the same firmware tag; a new merge waits instead"
    assert list(workflow["jobs"]) == [TAG_JOB], "the merge mints a tag and stops"


def test_write_access_is_scoped_to_the_tagging_job() -> None:
    workflow = _workflow()
    assert workflow["permissions"] == {"contents": "read"}, workflow.get("permissions")
    assert (
        workflow["jobs"][TAG_JOB]["permissions"]["contents"] == "write"
    ), "pushing the tag needs contents: write, and the job raises it itself"


def test_the_checkout_sees_every_firmware_tag() -> None:
    checkout = _steps()[
        _step_index(lambda step: step.get("uses", "").startswith("actions/checkout"))
    ]
    assert checkout["with"]["fetch-depth"] == "0", "the check compares against local firmware tags"
    assert checkout["with"]["ref"] == "main"


def test_the_check_runs_before_any_tag_step() -> None:
    check_index = _step_index(lambda step: step.get("id") == CHECK_ID)
    check_run = _steps()[check_index]["run"]
    assert CHECK_SCRIPT in check_run
    assert "GITHUB_OUTPUT" in check_run, "the action and tag are read from the check's stdout"

    mint_index = _step_index(lambda step: step.get("if") == MINT_IF)
    exists_index = _step_index(lambda step: step.get("if") == EXISTS_IF)
    assert check_index < mint_index, "a failed check must stop the job before the mint step"
    assert check_index < exists_index

    earlier = "\n".join(step.get("run", "") for step in _steps()[:check_index])
    assert "uv sync --group dev" in earlier


def test_minting_tags_the_merge_commit_without_version_arithmetic() -> None:
    mint = next(step for step in _steps() if step.get("if") == MINT_IF)
    assert mint["env"]["TAG"] == f"${{{{ steps.{CHECK_ID}.outputs.tag }}}}"
    run = mint["run"]
    assert 'git tag "$TAG" "$GITHUB_SHA"' in run, "the tag names the merge commit as merged"
    assert 'git push origin "refs/tags/$TAG"' in run
    assert 'git ls-remote --tags origin "refs/tags/$TAG"' in run, "a rejected push re-checks first"
    assert "$GITHUB_SHA" in run.split("ls-remote", 1)[1], "the re-check compares against the merge"


def test_an_existing_tag_is_reported_and_never_touched() -> None:
    exists = next(step for step in _steps() if step.get("if") == EXISTS_IF)
    assert exists["env"]["TAG"] == f"${{{{ steps.{CHECK_ID}.outputs.tag }}}}"
    run = exists["run"]
    assert "git tag" not in run
    assert "git push" not in run


def test_the_workflow_builds_nothing_and_uploads_nothing() -> None:
    runs = "\n".join(_runs())
    for marker in (
        "idf.py",
        "publish_firmware_release.py",
        "make_release_index",
        "gh release",
        "build-wheel.sh",
    ):
        assert marker not in runs, f"{marker!r} belongs to the manual upload, not the tag workflow"


def test_no_version_arithmetic_lives_in_the_workflow() -> None:
    body = _text().split("jobs:", 1)[1]
    for marker in (
        "github-tag-action",
        "semver",
        "major",
        "minor",
        "patch",
        "sort -V",
        "git tag -s",
    ):
        assert marker not in body, (
            f"{marker!r} computes or signs the version; the version is release.json as merged"
            " and the workflow has no signing identity"
        )
