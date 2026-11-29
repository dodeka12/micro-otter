"""Contract tests for the documentation site deploy workflow.

These assertions pin ``.github/workflows/docs-deploy.yml``: what starts it, the
repository guard that keeps a copy in any other tree from pushing, the
least-privilege permissions (``contents: write`` on the deploy job only), the
serialized concurrency group, and the exact mike commands that publish the
``latest`` directory and make it the default. The split with ``ci.yml`` is
pinned too: validation stays read-only there, and only this workflow writes the
docs branch.
"""

from __future__ import annotations

from pathlib import Path

import yaml

REPO_ROOT = Path(__file__).resolve().parents[1]
WORKFLOWS = REPO_ROOT / ".github" / "workflows"
DEPLOY = WORKFLOWS / "docs-deploy.yml"
CI = WORKFLOWS / "ci.yml"

JOB_ID = "deploy"

# The documentation site is published for this repository only. A merge in any
# other tree that carries the file skips the job; `workflow_dispatch` (**Run
# workflow**) republishes on demand.
PUBLIC_REPOSITORY = "dodeka12/micro-otter"
PUBLIC_REPO_GUARD = (
    f"github.repository == '{PUBLIC_REPOSITORY}' || github.event_name == 'workflow_dispatch'"
)

# `latest` is one directory that every merge overwrites. A release adds a frozen
# copy beside it by hand (`docs/workflow/release.md`), so it is not here.
DEPLOY_LATEST = "uv run mike deploy --push --title 'Latest' latest"
SET_DEFAULT_LATEST = "uv run mike set-default --push latest"


def _workflow() -> dict:
    # BaseLoader keeps `on`/`off`/`yes`/`no` as strings, so the GitHub Actions
    # `on:` trigger key is not parsed as the boolean `True` (YAML 1.1 gotcha).
    return yaml.load(DEPLOY.read_text(encoding="utf-8"), Loader=yaml.BaseLoader)


def _job() -> dict:
    return _workflow()["jobs"][JOB_ID]


def _text() -> str:
    return DEPLOY.read_text(encoding="utf-8")


def _run_blocks() -> list[str]:
    return [step["run"] for step in _job()["steps"] if "run" in step]


def test_a_merge_to_main_publishes_and_a_pull_request_does_not() -> None:
    triggers = _workflow()["on"]
    assert triggers["push"]["branches"] == ["main"], "a merge to main is the deploy trigger"
    assert "workflow_dispatch" in triggers, "the workflow needs its manual run button"
    assert "pull_request" not in triggers, "a pull request must never publish the site"


def test_a_single_deploy_runs_at_a_time() -> None:
    concurrency = _workflow()["concurrency"]
    assert concurrency["group"] == "docs-deploy"
    assert concurrency["cancel-in-progress"] == "false", (
        "a cancelled deploy can leave the docs branch half written; a new merge waits instead"
    )


def test_deploy_is_scoped_to_the_published_repository() -> None:
    workflow = _workflow()
    assert tuple(workflow["jobs"]) == (JOB_ID,), f"one job expected, got {tuple(workflow['jobs'])}"
    assert _job()["if"] == PUBLIC_REPO_GUARD, (
        f"the deploy job must carry the guard {PUBLIC_REPO_GUARD!r}, got {_job().get('if')!r}"
    )
    assert _job()["name"] != "docs", (
        "the deploy job must not reuse the id or name of ci.yml's required `docs` check"
    )


def test_permissions_are_least_privilege() -> None:
    workflow = _workflow()
    assert workflow["permissions"] == {"contents": "read"}, workflow.get("permissions")
    assert _job()["permissions"] == {"contents": "write"}, (
        "only the deploy job may write, because mike pushes the docs branch"
    )
    text = _text()
    assert "secrets." not in text, "the deploy runs on the built-in token, not a secret"
    for publish_action in (
        "actions/deploy-pages",
        "actions/upload-pages-artifact",
        "softprops/action-gh-release",
    ):
        assert publish_action not in text, f"docs-deploy.yml must not publish via {publish_action}"


def test_checkout_carries_the_docs_branch() -> None:
    checkouts = [step for step in _job()["steps"] if "checkout" in step.get("uses", "")]
    assert len(checkouts) == 1, "exactly one checkout step"
    assert checkouts[0]["with"]["fetch-depth"] == "0", (
        "mike commits onto the docs branch, so the checkout cannot be shallow"
    )


def test_publish_step_deploys_latest_and_sets_it_as_the_default() -> None:
    runs = _run_blocks()
    publish = [run for run in runs if "mike deploy" in run]
    assert publish == [f"{DEPLOY_LATEST}\n{SET_DEFAULT_LATEST}\n"], (
        f"the publish step must run {DEPLOY_LATEST!r} then {SET_DEFAULT_LATEST!r}"
    )
    assert runs.index(publish[0]) == len(runs) - 1, "publishing is the last step"
    assert "uv sync --group docs" in runs, "the docs group provides mike and mkdocs"
    assert any("git config user.email" in run for run in runs[: runs.index(publish[0])]), (
        "mike makes a commit, so the identity is configured before it"
    )


def test_validation_workflow_stays_the_read_only_gate() -> None:
    text = CI.read_text(encoding="utf-8")
    for marker in ("mike", "gh-pages", "contents: write"):
        assert marker not in text, (
            f"ci.yml must stay publishing-free ({marker!r} belongs to docs-deploy.yml)"
        )
