"""Contract tests for the manual release-draft workflow.

``.github/workflows/release-draft.yml`` is the deliberate half of the app release: a maintainer
starts it, it builds the wheel from an existing ``v*`` tag, verifies it, and opens the release as a
**draft** with the wheel attached. The assertions here pin the properties that make that safe — it
runs only when started by hand, it never mints a tag (a version number is permanent, so tagging
stays automatic), the tag it builds from is resolved and validated before anything is built, the
wheel comes from that tag rather than from ``main``, and the release stays a draft so the Windows
exe can still be added before an immutable release is published.

``tests/test_bump_version_workflow.py`` covers the automatic half.
"""

from __future__ import annotations

from pathlib import Path

import yaml

REPO_ROOT = Path(__file__).resolve().parents[1]
DRAFT = REPO_ROOT / ".github" / "workflows" / "release-draft.yml"

DRAFT_JOB = "draft"

PUBLIC_REPOSITORY = "dodeka12/micro-otter"
GUARDED = f"github.repository == '{PUBLIC_REPOSITORY}'"

# The tagging action belongs to the automatic half; its absence here is asserted below.
TAG_ACTION = "anothrNick/github-tag-action@"


def _workflow() -> dict:
    """Loads the workflow file without letting YAML 1.1 read the `on:` key as `True`.

    Uses `BaseLoader` so every scalar stays a string, which is how a workflow file has to be
    inspected.
    """
    return yaml.load(DRAFT.read_text(encoding="utf-8"), Loader=yaml.BaseLoader)


def _job() -> dict:
    """Returns the single job of the release-draft workflow."""
    return _workflow()["jobs"][DRAFT_JOB]


def _runs() -> list[str]:
    """Returns the shell blocks of the job, in file order, skipping `uses:` steps."""
    return [step["run"] for step in _job()["steps"] if "run" in step]


def _text() -> str:
    """Returns the raw workflow text, for the assertions that are about wording."""
    return DRAFT.read_text(encoding="utf-8")


def test_the_release_is_started_by_hand_and_never_by_a_merge() -> None:
    triggers = _workflow()["on"]
    assert list(triggers) == [
        "workflow_dispatch"
    ], "releasing is a maintainer decision; a merge only tags, so nothing else may start this"
    inputs = triggers["workflow_dispatch"]["inputs"]
    assert inputs["tag"]["required"] == "false", "a blank input means the newest tag"
    assert inputs["tag"]["default"] == "", inputs["tag"]["default"]
    assert "v<version>" in inputs["tag"]["description"], "the expected form has to be stated"


def test_the_job_is_public_repository_only() -> None:
    guard = _job()["if"]
    assert guard == GUARDED, (
        "the tag history lives in the public repository, so a run in any other tree would build "
        f"the wrong version: got {guard!r}"
    )


def test_write_access_is_scoped_to_the_draft_job() -> None:
    workflow = _workflow()
    assert workflow["permissions"] == {"contents": "read"}, workflow.get("permissions")
    assert (
        _job()["permissions"]["contents"] == "write"
    ), "creating the release needs contents: write, and the job raises it itself"


def test_one_draft_per_tag_at_a_time() -> None:
    concurrency = _workflow()["concurrency"]
    group = concurrency["group"]
    assert group == "release-draft-${{ inputs.tag || 'newest' }}", group
    assert (
        concurrency["cancel-in-progress"] == "false"
    ), "a cancelled run could leave a half-created release; a second click waits instead"


def test_the_tag_is_resolved_and_validated_before_anything_is_built() -> None:
    resolve = [run for run in _runs() if "GITHUB_OUTPUT" in run]
    assert len(resolve) == 1, "exactly one step resolves the tag"
    step = resolve[0]
    assert '"${tag}" != v*' in step, "a tag outside the app release namespace is refused"
    assert "sort -V" in step and "tail -n 1" in step, (
        "a blank input has to fall back to the newest v* tag, the same way the tagging job reads "
        "its baseline"
    )
    assert "rev-parse --verify" in step, "the tag has to exist before anything is built"
    assert "never creates a tag" in step, "the failure message must say what to do instead"


def test_the_wheel_is_built_from_the_resolved_tag() -> None:
    checkouts = [step for step in _job()["steps"] if "checkout" in step.get("uses", "")]
    assert len(checkouts) == 2, "one checkout to read the tags, one at the tag that was resolved"

    resolving, building = checkouts[0]["with"], checkouts[1]["with"]
    assert resolving["ref"] == "main", "the tags are read from the trunk checkout"
    assert resolving["fetch-depth"] == "0", "a shallow clone carries no tags to resolve"
    assert (
        building["ref"] == "${{ steps.resolve.outputs.tag }}"
    ), "the version comes from the tags, so building main would ship the previous release number"
    assert building["fetch-depth"] == "0", "hatch-vcs needs the history that carries the tags"


def test_the_wheel_is_verified_before_it_is_attached() -> None:
    runs = _runs()
    assert any("deploy/packaging/build-wheel.sh" in run for run in runs), "the wheel build must run"
    assert any(
        "deploy/packaging/verify-wheel.sh" in run for run in runs
    ), "the wheel has to be installed and smoked before it is attached to the release"
    assert any(
        "py3-none-any.whl" in run for run in runs
    ), "the built filename must carry the released version; a -dev wheel is the wrong commit"


def test_the_release_is_created_as_a_draft_with_the_wheel() -> None:
    release_steps = [run for run in _runs() if "gh release create" in run]
    assert len(release_steps) == 1, "one release per tag"
    command = release_steps[0]
    for flag in ("--draft", "--verify-tag", "--generate-notes"):
        assert flag in command, f"the release command must pass {flag}"
    assert "dist/micro_otter-*.whl" in command, "the wheel is the asset this workflow attaches"
    assert "--latest" not in command, "`--latest` belongs to firmware releases, not this one"
    for marker in ("gh release edit", "gh release upload"):
        assert marker not in _text(), "publishing and the exe stay maintainer steps, not a step"


def test_the_workflow_never_mints_a_tag() -> None:
    body = _text()
    assert TAG_ACTION not in body, "tagging is the automatic half's job, in bump-version.yml"
    tag_lines = [line.strip() for line in body.splitlines() if "git tag" in line]
    assert tag_lines, "the tag list is read with `git tag --list`"
    for line in tag_lines:
        assert "git tag --list" in line, f"only listing is allowed here, got {line!r}"
    assert "git push" not in body, "a version number is created by a merge, never by a manual run"


def test_the_workflow_builds_no_firmware_release() -> None:
    body = _text().split("jobs:", 1)[1]
    for marker in ("idf.py", "check:firmware-release", "make_release_index", "release.json"):
        assert (
            marker not in body
        ), f"{marker!r} belongs to the manual firmware release, not the app release"
