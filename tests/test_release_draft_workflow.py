"""Contract tests for the manual release-draft workflow.

``.github/workflows/release-draft.yml`` is the deliberate half of the app release: a maintainer
starts it, it builds the wheel and the Windows exe from an existing ``v*`` tag, verifies both, and
only then opens the release as a **draft** with both attached. The assertions here pin the
properties that make that safe:

- it runs only when started by hand, and never mints a tag (a version number is permanent, so
  tagging stays automatic);
- the tag is resolved and validated before anything is built, and a tag that already has a release
  is refused by name instead of producing a second draft;
- the wheel is built from that tag rather than from ``main``, and verified before it is attached;
- the exe comes from the shared Windows build, so the attached file is the one CI checks;
- the release is created only after both builds pass, and stays a draft so publishing remains a
  maintainer decision.

``tests/test_bump_version_workflow.py`` covers the automatic half,
``tests/test_windows_exe_workflow.py`` the shared exe build, and
``tests/test_pypi_publish_workflow.py`` the upload that follows publication.
"""

from __future__ import annotations

from pathlib import Path

import yaml

REPO_ROOT = Path(__file__).resolve().parents[1]
DRAFT = REPO_ROOT / ".github" / "workflows" / "release-draft.yml"

PREPARE_JOB = "prepare"
WHEEL_JOB = "wheel"
WINDOWS_JOB = "windows"
DRAFT_JOB = "draft"
JOB_IDS = (PREPARE_JOB, WHEEL_JOB, WINDOWS_JOB, DRAFT_JOB)

PUBLIC_REPOSITORY = "dodeka12/micro-otter"
GUARDED = f"github.repository == '{PUBLIC_REPOSITORY}'"

# The exe is built once, by the workflow `ci.yml` also calls; the release only reads
# the artifact it uploads.
SHARED_WINDOWS_BUILD = "./.github/workflows/build-windows-exe.yml"
WHEEL_ARTIFACT = "micro-otter-wheel"
EXE_ARTIFACT = "micro-otter-windows-exe"

# The tag the prepare job resolved, which every later job builds from.
RESOLVED_TAG = "${{ needs.prepare.outputs.tag }}"

# The tagging action belongs to the automatic half; its absence here is asserted below.
TAG_ACTION = "anothrNick/github-tag-action@"

# The releases list is the only endpoint that returns a draft: `gh release view` and
# `/releases/tags/<tag>` answer 404 for one, which is how two runs used to create two
# drafts for the same tag.
RELEASES_LIST = "releases?per_page=100"


def _workflow() -> dict:
    """Loads the workflow file without letting YAML 1.1 read the `on:` key as `True`.

    Uses `BaseLoader` so every scalar stays a string, which is how a workflow file has to be
    inspected.
    """
    return yaml.load(DRAFT.read_text(encoding="utf-8"), Loader=yaml.BaseLoader)


def _jobs() -> dict:
    """Returns every job of the workflow, keyed by job id."""
    return _workflow()["jobs"]


def _job(job_id: str) -> dict:
    """Returns one job; the id has to be one this workflow declares."""
    return _jobs()[job_id]


def _steps(job_id: str) -> list[dict]:
    """Returns the steps of one job, in file order."""
    return _job(job_id)["steps"]


def _runs(job_id: str) -> list[str]:
    """Returns the shell blocks of one job, in file order, skipping `uses:` steps."""
    return [step["run"] for step in _steps(job_id) if "run" in step]


def _step_names(job_id: str) -> list[str]:
    """Returns the step names of one job, in file order, for the ordering assertions."""
    return [step["name"] for step in _steps(job_id)]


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


def test_the_jobs_are_the_two_builds_the_guard_and_the_release() -> None:
    assert tuple(_jobs()) == JOB_IDS, f"job ids must be exactly {JOB_IDS}, got {tuple(_jobs())}"


def test_every_job_is_public_repository_only() -> None:
    """The tag history lives in the public repository, so nothing may run anywhere else."""
    for job_id in JOB_IDS:
        guard = _job(job_id).get("if")
        assert guard == GUARDED, (
            f"{job_id} must carry {GUARDED!r}, so a run in another tree cannot build the wrong "
            f"version or create a release: got {guard!r}"
        )


def test_write_access_is_scoped_to_the_jobs_that_read_or_create_a_release() -> None:
    workflow = _workflow()
    assert workflow["permissions"] == {"contents": "read"}, workflow.get("permissions")
    for job_id in (PREPARE_JOB, DRAFT_JOB):
        assert (
            _job(job_id)["permissions"]["contents"] == "write"
        ), f"{job_id} reads the releases list, and a draft is invisible without write access"
    for job_id in (WHEEL_JOB, WINDOWS_JOB):
        assert "permissions" not in _job(
            job_id
        ), f"{job_id} only uploads a workflow artifact, so it must not raise a scope"


def test_one_release_draft_run_at_a_time_whatever_tag_was_typed() -> None:
    concurrency = _workflow()["concurrency"]
    assert concurrency["group"] == "release-draft", (
        "a blank input and an explicit one used to select different groups, so two runs could "
        f"pass the guard together and both create a release: got {concurrency['group']!r}"
    )
    assert (
        concurrency["cancel-in-progress"] == "false"
    ), "a cancelled run could leave a half-created release; a second click waits instead"


def test_the_tag_is_resolved_and_validated_before_anything_is_built() -> None:
    resolve = [run for run in _runs(PREPARE_JOB) if "GITHUB_OUTPUT" in run]
    assert len(resolve) == 1, "exactly one step resolves the tag"
    step = resolve[0]
    assert '"${tag}" != v*' in step, "a tag outside the app release namespace is refused"
    assert "sort -V" in step and "tail -n 1" in step, (
        "a blank input has to fall back to the newest v* tag, the same way the tagging job reads "
        "its baseline"
    )
    assert "rev-parse --verify" in step, "the tag has to exist before anything is built"
    assert "never creates a tag" in step, "the failure message must say what to do instead"
    assert (
        _job(PREPARE_JOB)["outputs"]["tag"] == "${{ steps.resolve.outputs.tag }}"
    ), "the resolved tag is the only input the builds get"


def _release_guard(job_id: str) -> str:
    """Returns the shell of the step that refuses a tag that already has a release.

    A job may carry at most one such step: the prepare job refuses before any build is spent, and
    the draft job repeats the read immediately before the irreversible call.
    """
    guards = [run for run in _runs(job_id) if RELEASES_LIST in run]
    assert len(guards) == 1, f"{job_id} must read the releases list exactly once"
    return guards[0]


def test_a_tag_that_already_has_a_release_is_refused() -> None:
    """A second run for the same tag must not create a second draft."""
    guard = _release_guard(PREPARE_JOB)
    assert "--paginate" in guard, (
        "the list has to be read through every page, or an old tag falls out of sight once there "
        "are more than a hundred releases"
    )
    assert (
        "select(.tag_name == env.TAG)" in guard
    ), "the tag reaches jq through the environment, because `gh` has no jq variable flag"
    assert ".draft" in guard and "assets | length" in guard, (
        "the guard prints whether the release is a draft and how many assets it carries, which is "
        "what tells a duplicate from a half-built release"
    )
    assert (
        "release ${id}: draft=${draft}, assets=${assets}" in guard
    ), "every release under the tag is named in the log before the run stops"
    assert "never creates a second one" in guard and "delete that release by its id" in guard, (
        "the message has to state the rule and the way out, because the run log is the only place "
        "a maintainer sees it"
    )
    assert "if ! existing=" in guard, (
        "the read itself has to be caught: a token that cannot list the releases would otherwise "
        "abort before the explanation below it could print"
    )


def test_the_guard_runs_before_anything_is_built() -> None:
    names = _step_names(PREPARE_JOB)
    resolve = names.index("Resolve the tag to release")
    guard = names.index("Refuse a tag that already has a release")
    assert resolve < guard, "the guard needs the tag the resolve step printed"
    assert guard == len(names) - 1, "nothing follows the guard in the prepare job"
    for run in _runs(PREPARE_JOB):
        for build in ("build-wheel.sh", "build-exe.ps1", "gh release create"):
            assert build not in run, (
                f"{build!r} must not run before the guard has read the releases, or a duplicated "
                "tag costs a full build before it is refused"
            )


def test_the_wheel_is_built_from_the_resolved_tag() -> None:
    resolving = [
        step["with"] for step in _steps(PREPARE_JOB) if step.get("uses") == "actions/checkout@v4"
    ]
    assert len(resolving) == 1, "the prepare job checks out once, to read the tags"
    assert resolving[0]["ref"] == "main", "the tags are read from the trunk checkout"
    assert resolving[0]["fetch-depth"] == "0", "a shallow clone carries no tags to resolve"

    checkouts = [
        step["with"] for step in _steps(WHEEL_JOB) if step.get("uses") == "actions/checkout@v4"
    ]
    assert len(checkouts) == 1, "the wheel job checks out exactly once"
    building = checkouts[0]
    assert (
        building["ref"] == RESOLVED_TAG
    ), "the version comes from the tags, so building main would ship the previous release number"
    assert building["fetch-depth"] == "0", "hatch-vcs needs the history that carries the tags"


def test_the_wheel_is_verified_before_it_is_handed_to_the_release() -> None:
    runs = _runs(WHEEL_JOB)
    assert any("deploy/packaging/build-wheel.sh" in run for run in runs), "the wheel build must run"
    assert any(
        "deploy/packaging/verify-wheel.sh" in run for run in runs
    ), "the wheel has to be installed and smoked before it is attached to the release"
    assert any(
        "py3-none-any.whl" in run for run in runs
    ), "the built filename must carry the released version; a -dev wheel is the wrong commit"
    names = _step_names(WHEEL_JOB)
    verified = names.index("Verify installed wheel")
    assert verified < names.index(
        "Upload the wheel for the draft job"
    ), "the artifact is handed on only after the installed wheel answered"
    upload = next(
        step for step in _steps(WHEEL_JOB) if step.get("uses") == "actions/upload-artifact@v4"
    )
    assert upload["with"]["name"] == WHEEL_ARTIFACT, upload["with"]["name"]
    assert upload["with"]["path"] == "dist/*.whl", upload["with"]["path"]
    assert upload["with"]["if-no-files-found"] == "error", "a missing wheel has to fail the job"


def test_the_exe_is_built_by_the_shared_workflow_at_the_same_tag() -> None:
    """The attached exe must be the build CI checks, not a second copy of those steps."""
    job = _job(WINDOWS_JOB)
    assert (
        job["uses"] == SHARED_WINDOWS_BUILD
    ), f"the exe steps are shared with ci.yml, so no copy may live here: got {job.get('uses')!r}"
    assert "steps" not in job, "a job that calls a workflow carries no steps of its own"
    assert job["with"]["ref"] == RESOLVED_TAG, (
        "the exe has to be built from the tag the release is opened for, or it would report a "
        f"version no release ever had: got {job['with'].get('ref')!r}"
    )


def test_the_release_is_created_only_after_both_builds() -> None:
    assert _job(DRAFT_JOB)["needs"] == [PREPARE_JOB, WHEEL_JOB, WINDOWS_JOB], (
        "a failed wheel or a failed exe build has to end the run with no release at all, never "
        "with a draft that is missing an asset — and the draft reads the resolved tag from the "
        "prepare job, which GitHub exposes only to a job that names it in `needs`"
    )
    for job_id in (WHEEL_JOB, WINDOWS_JOB):
        assert (
            _job(job_id)["needs"] == PREPARE_JOB
        ), f"{job_id} builds the tag the guard cleared, so it waits for the prepare job"
    downloads = [
        step["with"]
        for step in _steps(DRAFT_JOB)
        if step.get("uses") == "actions/download-artifact@v4"
    ]
    assert [step["name"] for step in downloads] == [
        WHEEL_ARTIFACT,
        EXE_ARTIFACT,
    ], "the draft takes both artifacts, under the names the builds upload them"
    for step in downloads:
        assert step["path"] == "dist", "both assets land where the release command reads them"


def test_both_assets_are_checked_before_the_release_is_created() -> None:
    names = _step_names(DRAFT_JOB)
    checks = names.index("Assert both assets are the released build")
    assert checks < names.index("Create the draft release with the wheel and the exe"), (
        "a downloaded artifact that is missing or empty has to stop the run before the release "
        "exists"
    )
    body = _steps(DRAFT_JOB)[checks]["run"]
    assert "py3-none-any.whl" in body, "the wheel has to carry the released version in its name"
    assert "! -s dist/micro-otter.exe" in body, "a zero-byte exe is not an exe"
    assert "no release is created" in body, "the message has to say that nothing was released"


def test_an_empty_tag_is_named_instead_of_looking_like_a_missing_wheel() -> None:
    """An unresolved tag used to read as `dist/micro_otter--py3-none-any.whl`."""
    for job_id, expected_step in (
        (WHEEL_JOB, "Assert the wheel carries the released version"),
        (DRAFT_JOB, "Assert both assets are the released build"),
    ):
        steps = _steps(job_id)
        body = steps[_step_names(job_id).index(expected_step)]["run"]
        assert 'if [[ -z "${TAG}" ]]' in body, (
            f"{job_id} must refuse an empty tag by name: without it the check looks for "
            "`micro_otter--py3-none-any.whl` and reports a missing file instead"
        )
        assert "needs" in body, "the message has to name the dependency that carried the tag"


def test_the_release_is_created_as_a_draft_with_both_assets() -> None:
    release_steps = [run for run in _runs(DRAFT_JOB) if "gh release create" in run]
    assert len(release_steps) == 1, "one release per tag"
    command = release_steps[0]
    for flag in ("--draft", "--verify-tag", "--generate-notes"):
        assert flag in command, f"the release command must pass {flag}"
    for asset in ("dist/micro_otter-*.whl", "dist/micro-otter.exe"):
        assert asset in command, f"{asset} belongs to the one command that creates the release"
    assert "--latest" not in command, "`--latest` belongs to firmware releases, not this one"
    for marker in ("gh release edit", "gh release upload"):
        assert (
            marker not in _text()
        ), "publishing stays a maintainer step, and no asset is attached after the release exists"
    names = _step_names(DRAFT_JOB)
    assert (
        names.index("Create the draft release with the wheel and the exe") == len(names) - 1
    ), "nothing runs after the release exists: a later failure would leave a draft nobody finished"


def test_a_release_that_appeared_during_the_build_is_refused() -> None:
    """The read is repeated immediately before the irreversible call."""
    guard = _release_guard(DRAFT_JOB)
    assert "if ! existing=" in guard and "--paginate" in guard, (
        "the re-check has to read the same list as the prepare job, and report a failed read as "
        "no release created"
    )
    assert "never creates a second one" in guard, "the rule and the way out are stated here too"
    names = _step_names(DRAFT_JOB)
    recheck = names.index("Refuse a tag that gained a release while this run was building")
    create = names.index("Create the draft release with the wheel and the exe")
    assert (
        recheck < create
    ), "a release created by hand during the build must not become a second one"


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
