"""Contract tests for the release-tag workflow.

``.github/workflows/bump-version.yml`` is the automatic half of the app release: a merged pull
request on the public ``main`` mints the next ``v*`` tag and stops there. These assertions pin the
parts that are expensive to get wrong — the trigger (a merge releases, a closed-but-unmerged pull
request does not), the repository guard, the least-privilege token, and the refusal to tag without
an existing ``v*`` baseline — plus the separation the manual half depends on: nothing in this
workflow builds, uploads, or publishes anything.

The bump classification itself is exercised by ``tests/dev/bump-version-classify.test.js``, which
runs the embedded script; ``tests/test_release_draft_workflow.py`` covers the manual
wheel-and-draft workflow.
"""

from __future__ import annotations

from pathlib import Path

import yaml

REPO_ROOT = Path(__file__).resolve().parents[1]
WORKFLOWS = REPO_ROOT / ".github" / "workflows"
RELEASE = WORKFLOWS / "bump-version.yml"

TAG_JOB = "tag"

# The tag history lives in the product repository only. A copy of this file in any other tree
# matches no tags, so it must never mint one.
PUBLIC_REPOSITORY = "dodeka12/micro-otter"
GUARDED = f"github.repository == '{PUBLIC_REPOSITORY}'"

# Tags are pushed by this action, and its outputs are the only source of the released version.
TAG_ACTION = "anothrNick/github-tag-action@"


def _workflow() -> dict:
    """Loads the workflow file without letting YAML 1.1 read the `on:` key as `True`.

    Uses `BaseLoader` so every scalar stays a string, which is how a workflow file has to be
    inspected.
    """
    return yaml.load(RELEASE.read_text(encoding="utf-8"), Loader=yaml.BaseLoader)


def _job(job_id: str) -> dict:
    """Returns one job of the release workflow by id."""
    return _workflow()["jobs"][job_id]


def _steps(job_id: str) -> list[dict]:
    """Returns the step list of one job, in file order."""
    return _job(job_id)["steps"]


def _runs(job_id: str) -> list[str]:
    """Returns the shell blocks of one job, in file order, skipping `uses:` steps."""
    return [step["run"] for step in _steps(job_id) if "run" in step]


def _text() -> str:
    """Returns the raw workflow text, for the assertions that are about wording."""
    return RELEASE.read_text(encoding="utf-8")


def test_a_merge_releases_and_a_rejected_pull_request_does_not() -> None:
    triggers = _workflow()["on"]
    assert triggers["pull_request"]["types"] == [
        "closed"
    ], "the trigger is the merge, so the pull request has to be closed before anything is tagged"
    assert triggers["pull_request"]["branches"] == ["main"], "only main carries the tag history"
    assert (
        "workflow_dispatch" in triggers
    ), "a release assembled without a publication needs a button"

    guard = _job(TAG_JOB)["if"]
    fragments = (GUARDED, "github.event_name == 'workflow_dispatch'", "pull_request.merged == true")
    for fragment in fragments:
        assert fragment in guard, f"the tag guard must contain {fragment!r}, got {guard!r}"


def test_only_a_merge_releases_one_at_a_time() -> None:
    concurrency = _workflow()["concurrency"]
    assert concurrency["group"] == "release-tag"
    assert (
        concurrency["cancel-in-progress"] == "false"
    ), "two merges must not interleave on the tag history; a new merge waits instead"


def test_write_access_is_scoped_to_the_tagging_job() -> None:
    workflow = _workflow()
    assert workflow["permissions"] == {"contents": "read"}, workflow.get("permissions")
    assert (
        _job(TAG_JOB)["permissions"]["contents"] == "write"
    ), "the tag push needs contents: write, and the job raises it itself"
    assert list(workflow["jobs"]) == [TAG_JOB], (
        "the merge pipeline tags and stops; building the wheel and opening the release is the "
        "manual release-draft workflow"
    )


def test_the_tag_comes_from_a_checked_baseline() -> None:
    baseline = [run for run in _runs(TAG_JOB) if "sort -V" in run]
    assert len(baseline) == 1, "the workflow must refuse to tag without an existing v* baseline"
    assert "exit 1" in baseline[0], "a missing baseline has to fail, not fall back to v0.0.1"

    tag_steps = [step for step in _steps(TAG_JOB) if step.get("uses", "").startswith(TAG_ACTION)]
    assert len(tag_steps) == 1, "exactly one tagging step"
    tag_step = tag_steps[0]
    assert tag_step["env"]["WITH_V"] == "true", "product tags carry the v prefix hatch-vcs reads"
    assert (
        tag_step["if"] == "steps.determine-bump.outputs.skip != 'true'"
    ), "a merge marked #none must not create a tag"
    assert "outputs" not in _job(
        TAG_JOB
    ), "nothing downstream consumes the tag: the release is built by a separate manual run"


def test_the_merge_stops_at_the_tag() -> None:
    runs = _runs(TAG_JOB)
    for marker in (
        "gh release",
        "deploy/packaging/build-wheel.sh",
        "deploy/packaging/verify-wheel.sh",
        "dist/micro_otter-",
    ):
        assert marker not in "\n".join(
            runs
        ), f"{marker!r} belongs to the manual release-draft workflow; a merge only tags"
    assert "needs:" not in _text(), "a single job has nothing to depend on"


def test_the_workflow_builds_nothing_and_publishes_nothing() -> None:
    body = _text().split("jobs:", 1)[1]
    for marker in ("idf.py", "check:firmware-release", "make_release_index", "firmware-v"):
        assert (
            marker not in body
        ), f"{marker!r} belongs to the manual firmware release, not the tag pipeline"
    for marker in ("--draft", "gh release edit", "--latest"):
        assert marker not in body, f"{marker!r} is release work, not tagging work"
