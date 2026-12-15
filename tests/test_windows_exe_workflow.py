"""Contract tests for the shared Windows exe build.

``.github/workflows/build-windows-exe.yml`` is callable only: ``ci.yml`` runs it on
demand as an independent check of a tagged commit, and ``release-draft.yml`` runs it
as part of a draft, so the exe attached to a release is the build CI checks. The
assertions here pin what makes that true — a caller-supplied ref, a tagged checkout
(hatch-vcs reads the version from tags, and a tagless build embeds `0.0.0`), a
version probe that fails the run instead of uploading a mislabelled exe, and an
artifact the release draft downloads by the same name.

The callers are pinned in ``tests/test_ci_workflow.py`` and
``tests/test_release_draft_workflow.py``.
"""

from __future__ import annotations

from pathlib import Path

import yaml

REPO_ROOT = Path(__file__).resolve().parents[1]
BUILD = REPO_ROOT / ".github" / "workflows" / "build-windows-exe.yml"

JOB_ID = "exe"
ARTIFACT = "micro-otter-windows-exe"

# `ci.yml` passes nothing and gets the ref it was dispatched on; the release draft
# passes the tag it resolved. The fallback is what keeps both callers correct.
REF_INPUT = "${{ inputs.ref || github.ref }}"


def _workflow() -> dict:
    """Loads the workflow through `BaseLoader`, so `on:` is not read as the boolean `True`."""
    return yaml.load(BUILD.read_text(encoding="utf-8"), Loader=yaml.BaseLoader)


def _job() -> dict:
    """Returns the single build job."""
    return _workflow()["jobs"][JOB_ID]


def _steps() -> list[dict]:
    """Returns the steps of the build job, in file order."""
    return _job()["steps"]


def _runs() -> list[str]:
    """Returns the shell blocks of the build job, in file order, skipping `uses:` steps."""
    return [step["run"] for step in _steps() if "run" in step]


def _text() -> str:
    """Returns the raw workflow text, for the assertions about comments and wording."""
    return BUILD.read_text(encoding="utf-8")


def test_the_build_is_callable_only() -> None:
    triggers = _workflow()["on"]
    assert list(triggers) == [
        "workflow_call"
    ], "a build nobody can start on its own runs exactly when a caller needs it"
    inputs = triggers["workflow_call"]["inputs"]
    assert sorted(inputs) == ["ref"], sorted(inputs)
    ref = inputs["ref"]
    assert ref["required"] == "false", "the ref is optional, because CI builds the dispatched one"
    assert ref["default"] == "", "an empty default is what selects the caller's own ref"
    assert ref["type"] == "string", "a ref is a string"


def test_the_caller_names_the_ref_and_nothing_else() -> None:
    checkout = next(step for step in _steps() if step.get("uses") == "actions/checkout@v4")
    assert checkout["with"]["ref"] == REF_INPUT, (
        "the release draft has to build the tag it resolved, while CI builds the ref it was "
        f"dispatched on: got {checkout['with'].get('ref')!r}"
    )
    assert checkout["with"]["fetch-depth"] == "0", (
        "hatch-vcs derives the version from the tags, so the checkout must fetch the full "
        "history that carries them"
    )


def test_the_version_tags_are_fetched_explicitly() -> None:
    assert "git fetch --tags --force origin" in _runs(), (
        "whether the tags arrive with the history is the checkout action's decision, and the tags "
        "are the only source of the version"
    )


def test_the_build_runs_on_windows_with_the_release_script() -> None:
    assert _job()["runs-on"] == "windows-latest", _job()["runs-on"]
    assert "pwsh -File deploy/packaging/build-exe.ps1" in _runs(), (
        "the build script is the same one the by-hand route documents, so both produce the exe "
        "the same way"
    )
    setups = [step["uses"] for step in _steps() if "uses" in step]
    assert "actions/setup-node@v4" in setups, "build-exe.ps1 builds the web app with npm"
    assert "astral-sh/setup-uv@v5" in setups, "build-exe.ps1 builds the wheel with uv"


def test_the_smoke_step_checks_the_version_before_the_upload() -> None:
    """A build that resolved the wrong version must fail, not produce a mislabelled exe."""
    text = _text()
    assert "--exact-match" in text, (
        "the built commit has to be a release tag itself: a branch ahead of one resolves a dev "
        "version, and the exe would report a version no release ever had"
    )
    assert "api/server-capabilities" in text, "the exe has to start and answer before it is trusted"
    assert "api/version" in text, "the reported version is the property the release depends on"
    assert (
        "-ne $expected" in text and "do not upload this artifact" in text
    ), "a version mismatch has to stop the run: the upload step only runs after this one"
    names = [step["name"] for step in _steps()]
    build = names.index("Build exe")
    smoke = names.index("Smoke exe and verify its version")
    upload = names.index("Upload exe")
    assert build < smoke < upload, "the exe is built, smoked and only then uploaded"


def test_the_artifact_is_uploaded_under_the_name_the_release_reads() -> None:
    upload = next(step for step in _steps() if step.get("uses") == "actions/upload-artifact@v4")
    assert upload["with"]["name"] == ARTIFACT, (
        f"the release draft downloads {ARTIFACT!r}; renaming it here would leave the draft without "
        "an exe"
    )
    assert upload["with"]["path"] == "dist/micro-otter.exe", upload["with"]["path"]
    assert (
        upload["with"]["if-no-files-found"] == "error"
    ), "a missing exe has to fail the job, not pass with nothing to attach"


def test_the_build_is_least_privilege_and_publishes_nothing() -> None:
    workflow = _workflow()
    assert workflow["permissions"] == {"contents": "read"}, workflow.get("permissions")
    assert "permissions" not in _job(), (
        "the job cannot raise what the workflow does not grant, and it needs nothing beyond the "
        "read"
    )
    text = _text()
    assert "secrets." not in text, "the build needs no secret"
    for marker in ("git push", "git tag", "gh release", "softprops/action-gh-release"):
        assert (
            marker not in text
        ), f"{marker!r} would publish; creating the release belongs to the caller's draft job"
