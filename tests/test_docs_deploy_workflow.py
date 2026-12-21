"""Contract tests for the documentation site deploy workflow.

These assertions pin ``.github/workflows/docs-deploy.yml``: the three triggers
(a merge, a published release, a manual run), the two jobs and their guards,
the least-privilege permissions (``contents: write`` on the two jobs only), the
serialized concurrency group, the exact mike commands that publish ``latest`` and
freeze a released version, and the prune-then-squash tail both jobs carry. The
split with ``ci.yml`` is pinned too: validation stays read-only there, and only
this workflow writes the docs branch.
"""

from __future__ import annotations

from pathlib import Path

import yaml

REPO_ROOT = Path(__file__).resolve().parents[1]
WORKFLOWS = REPO_ROOT / ".github" / "workflows"
DEPLOY = WORKFLOWS / "docs-deploy.yml"
CI = WORKFLOWS / "ci.yml"

DEPLOY_JOB = "deploy"
FREEZE_JOB = "freeze"

# The documentation site is published for this repository only. A run in any
# other tree that carries the file skips both jobs; `workflow_dispatch` (**Run
# workflow**) republishes `latest` on demand.
PUBLIC_REPOSITORY = "dodeka12/micro-otter"
REPO_GUARD = f"github.repository == '{PUBLIC_REPOSITORY}'"
PUBLIC_REPO_GUARD = f"{REPO_GUARD} || github.event_name == 'workflow_dispatch'"

# `latest` is one directory that every merge overwrites. A release freezes its
# own version in the `freeze` job, without an alias, so `latest` stays `main`.
DEPLOY_LATEST = "uv run mike deploy --push --title 'Latest' latest"
SET_DEFAULT_LATEST = "uv run mike set-default --push latest"
FREEZE_VERSION = 'uv run mike deploy --push --title "$VERSION" "$VERSION"'

PRUNE_STEP = "uv run python tools/prune_docs_versions.py"
SQUASH_STEP = "uv run python tools/squash_gh_pages.py"


def _workflow() -> dict:
    # BaseLoader keeps `on`/`off`/`yes`/`no` as strings, so the GitHub Actions
    # `on:` trigger key is not parsed as the boolean `True` (YAML 1.1 gotcha).
    return yaml.load(DEPLOY.read_text(encoding="utf-8"), Loader=yaml.BaseLoader)


def _job(name: str) -> dict:
    return _workflow()["jobs"][name]


def _text() -> str:
    return DEPLOY.read_text(encoding="utf-8")


def _run_blocks(name: str) -> list[str]:
    return [step["run"] for step in _job(name)["steps"] if "run" in step]


def _step_with_run(name: str, marker: str) -> dict:
    return next(step for step in _job(name)["steps"] if marker in step.get("run", ""))


def test_a_merge_publishes_a_release_freezes_and_a_pull_request_does_not_publish() -> None:
    triggers = _workflow()["on"]
    assert triggers["push"]["branches"] == ["main"], "a merge to main is the deploy trigger"
    assert triggers["release"]["types"] == [
        "published"
    ], "publishing a release is what freezes its version"
    assert "workflow_dispatch" in triggers, "the workflow needs its manual run button"
    assert "pull_request" not in triggers, "a pull request must never publish the site"


def test_a_single_run_at_a_time() -> None:
    concurrency = _workflow()["concurrency"]
    assert concurrency["group"] == "docs-deploy"
    assert (
        concurrency["cancel-in-progress"] == "false"
    ), "a cancelled deploy can leave the docs branch half written; a new run waits instead"


def test_two_jobs_deploy_and_freeze() -> None:
    workflow = _workflow()
    assert tuple(workflow["jobs"]) == (
        DEPLOY_JOB,
        FREEZE_JOB,
    ), f"jobs deploy and freeze expected, got {tuple(workflow['jobs'])}"
    assert (
        _job(DEPLOY_JOB)["name"] != "docs"
    ), "the deploy job must not reuse the id or name of ci.yml's required `docs` check"


def test_deploy_guard_never_runs_on_a_release() -> None:
    guard = _job(DEPLOY_JOB)["if"]
    assert PUBLIC_REPO_GUARD in guard, f"the deploy job must carry {PUBLIC_REPO_GUARD!r}"
    assert (
        "github.event_name != 'release'" in guard
    ), "a release publish must not redeploy `latest` from a tag"


def test_freeze_guard_only_runs_for_an_app_release() -> None:
    guard = _job(FREEZE_JOB)["if"]
    assert REPO_GUARD in guard, f"the freeze job must carry {REPO_GUARD!r}"
    assert "github.event_name == 'release'" in guard, "the freeze job is for a release event"
    assert (
        "startsWith(github.event.release.tag_name, 'v')" in guard
    ), "only an app tag (v*) freezes a version; a firmware-v* tag starts with `f`, not `v`"


def test_permissions_are_least_privilege() -> None:
    workflow = _workflow()
    assert workflow["permissions"] == {"contents": "read"}, workflow.get("permissions")
    for name in (DEPLOY_JOB, FREEZE_JOB):
        assert _job(name)["permissions"] == {
            "contents": "write"
        }, f"only the {name} job may write, because mike pushes the docs branch"
    text = _text()
    assert "secrets." not in text, "the workflow runs on the built-in token, not a secret"
    for publish_action in (
        "actions/deploy-pages",
        "actions/upload-pages-artifact",
        "softprops/action-gh-release",
    ):
        assert publish_action not in text, f"docs-deploy.yml must not publish via {publish_action}"


def test_checkout_carries_the_docs_branch() -> None:
    checkouts = [step for step in _job(DEPLOY_JOB)["steps"] if "checkout" in step.get("uses", "")]
    assert len(checkouts) == 1, "exactly one checkout step in deploy"
    assert (
        checkouts[0]["with"]["fetch-depth"] == "0"
    ), "mike commits onto the docs branch, so the checkout cannot be shallow"
    freeze_checkouts = [
        step for step in _job(FREEZE_JOB)["steps"] if "checkout" in step.get("uses", "")
    ]
    assert len(freeze_checkouts) == 1, "exactly one checkout step in freeze"
    assert (
        freeze_checkouts[0]["with"]["ref"] == "${{ github.event.release.tag_name }}"
    ), "a frozen version is built from the release tag, never from `main`"
    assert freeze_checkouts[0]["with"]["fetch-depth"] == "0"


def test_publish_step_deploys_latest_and_sets_it_as_the_default() -> None:
    runs = _run_blocks(DEPLOY_JOB)
    publish = [run for run in runs if "mike deploy" in run]
    assert publish == [
        f"{DEPLOY_LATEST}\n{SET_DEFAULT_LATEST}\n"
    ], f"the publish step must run {DEPLOY_LATEST!r} then {SET_DEFAULT_LATEST!r}"
    assert runs.index(publish[0]) < runs.index(PRUNE_STEP), "publishing comes before the prune"
    assert "uv sync --group docs" in runs, "the docs group provides mike and mkdocs"
    assert any(
        "git config user.email" in run for run in runs[: runs.index(publish[0])]
    ), "mike makes a commit, so the identity is configured before it"


def test_freeze_step_deploys_only_the_released_version() -> None:
    step = _step_with_run(FREEZE_JOB, "mike deploy")
    assert (
        step["run"].strip() == f'VERSION="${{TAG#v}}"\n{FREEZE_VERSION}'
    ), f"the freeze step must run {FREEZE_VERSION!r} for the tag's version only"
    assert "--update-aliases" not in step["run"], "no alias may be moved by a freeze"
    assert "latest" not in step["run"], "a freeze never touches `latest`"
    assert step["env"]["TAG"] == "${{ github.event.release.tag_name }}"
    runs = _run_blocks(FREEZE_JOB)
    assert "uv sync --group docs" in runs
    assert any(
        "git config user.email" in run for run in runs[: runs.index(step["run"])]
    ), "mike makes a commit, so the identity is configured before it"


def test_both_jobs_prune_then_squash_after_publishing() -> None:
    for name in (DEPLOY_JOB, FREEZE_JOB):
        runs = _run_blocks(name)
        publish = next(run for run in runs if "mike deploy" in run)
        assert PRUNE_STEP in runs, f"{name} must prune unreleased versions"
        assert SQUASH_STEP in runs, f"{name} must collapse the docs branch history"
        assert (
            runs.index(publish) < runs.index(PRUNE_STEP) < runs.index(SQUASH_STEP)
        ), f"{name} must publish, then prune, then squash"
        prune_step = _step_with_run(name, PRUNE_STEP)
        assert (
            prune_step["env"]["GH_TOKEN"] == "${{ github.token }}"
        ), f"{name}'s prune step needs GH_TOKEN; Actions exports none for gh"


def test_validation_workflow_stays_the_read_only_gate() -> None:
    text = CI.read_text(encoding="utf-8")
    for marker in ("mike", "gh-pages", "contents: write"):
        assert (
            marker not in text
        ), f"ci.yml must stay publishing-free ({marker!r} belongs to docs-deploy.yml)"
