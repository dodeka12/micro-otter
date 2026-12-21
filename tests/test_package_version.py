"""Tests for the three producers behind ``micro_otter.__version__``.

The chain in ``micro_otter/__init__.py`` is the only place the installed version is resolved, so a
producer available instead of trusting whatever the developer's environment happens to provide.
The last tests cover the tag lookup that feeds the first producer: it has to ignore every tag family
but the app's, or a firmware tag on the same commit stamps the package with the firmware version.
"""

from __future__ import annotations

import importlib
import importlib.metadata
import shutil
import subprocess
import sys
import tomllib
from pathlib import Path
from types import ModuleType

import pytest

import micro_otter

REPO_ROOT = Path(__file__).resolve().parents[1]
PYPROJECT = REPO_ROOT / "pyproject.toml"
GIT = shutil.which("git")

requires_git = pytest.mark.skipif(GIT is None, reason="git is unavailable")


@pytest.fixture(autouse=True)
def _restore_package_version() -> None:
    """Reload ``micro_otter`` after each test so a blocked import cannot leak."""

    yield
    importlib.reload(micro_otter)


def _reload_without_version_module(monkeypatch: pytest.MonkeyPatch) -> ModuleType:
    """Reload ``micro_otter`` with ``._version`` unimportable, as in a bare checkout.

    A ``None`` entry in ``sys.modules`` makes the following import raise ``ImportError``; that is
    the documented way to simulate a missing generated module without deleting the file.
    """

    monkeypatch.setitem(sys.modules, "micro_otter._version", None)
    return importlib.reload(micro_otter)


def test_version_resolves_to_unknown_without_any_producer(monkeypatch: pytest.MonkeyPatch) -> None:
    """No generated file and no installed metadata yields the explicit sentinel, not an error."""

    def _missing(name: str) -> str:
        raise importlib.metadata.PackageNotFoundError(name)

    monkeypatch.setattr(importlib.metadata, "version", _missing)
    module = _reload_without_version_module(monkeypatch)

    assert module.__version__ == "0.0.0+unknown"


def test_version_resolves_to_installed_metadata(monkeypatch: pytest.MonkeyPatch) -> None:
    """A wheel whose ``_version.py`` is missing still reports its distribution metadata."""

    monkeypatch.setattr(importlib.metadata, "version", lambda name: "1.43.0")
    module = _reload_without_version_module(monkeypatch)

    assert module.__version__ == "1.43.0"


def test_generated_version_file_outranks_metadata(monkeypatch: pytest.MonkeyPatch) -> None:
    """hatch-vcs' ``_version.py`` wins over the installed metadata when both are present."""

    generated = pytest.importorskip("micro_otter._version")
    monkeypatch.setattr(importlib.metadata, "version", lambda name: "9.9.9")

    module = importlib.reload(micro_otter)

    assert module.__version__ == generated.__version__


def _version_lookup_command() -> list[str]:
    """Return the ``git describe`` command hatch-vcs runs to find the app's release tag.

    The command is read out of ``pyproject.toml`` so the tests exercise the flags a build
    actually uses instead of a copy that could drift from them.

    Returns:
        The configured command as an argv list, executable first.
    """

    with PYPROJECT.open("rb") as handle:
        raw_options = tomllib.load(handle)["tool"]["hatch"]["version"]["raw-options"]
    assert "git_describe_command" in raw_options, (
        "the version lookup must narrow its own candidate set; see pyproject.toml"
    )
    command = raw_options["git_describe_command"]
    assert isinstance(command, list) and command, "the lookup command is a non-empty list"
    return [str(part) for part in command]


def _git(workspace: Path, *args: str) -> str:
    """Run ``git`` in *workspace* and return its trimmed standard output."""

    result = subprocess.run(
        [str(GIT), *args],
        cwd=workspace,
        check=True,
        capture_output=True,
        text=True,
    )
    return result.stdout.strip()


def _init_repo_with_tags(workspace: Path, *tags: str) -> str:
    """Create a one-commit repository in *workspace* carrying *tags* and return the commit id.

    Signing is switched off in the scratch repository so a developer's global git
    configuration cannot make the fixture wait for a key.
    """

    workspace.mkdir(parents=True, exist_ok=True)
    _git(workspace, "init", "-q")
    _git(workspace, "config", "user.email", "test@example.com")
    _git(workspace, "config", "user.name", "Test")
    _git(workspace, "config", "commit.gpgsign", "false")
    _git(workspace, "config", "tag.gpgsign", "false")
    (workspace / "file.txt").write_text("hello\n", encoding="utf-8")
    _git(workspace, "add", "file.txt")
    _git(workspace, "commit", "-qm", "initial")
    for tag in tags:
        _git(workspace, "tag", tag)
    return _git(workspace, "rev-parse", "HEAD")


def test_version_lookup_narrows_candidates_to_the_app_tag_families() -> None:
    """The version lookup considers the ``v*`` and ``archive/v*`` tags and no other family."""

    command = _version_lookup_command()

    assert command[:2] == ["git", "describe"]
    assert {"--dirty", "--tags", "--long", "--abbrev=40"} <= set(command), (
        "the library's default flags give the tag distance and commit id the version needs"
    )
    patterns = [command[index + 1] for index, part in enumerate(command) if part == "--match"]
    assert patterns == ["v[0-9]*", "archive/v[0-9]*"]


@requires_git
def test_version_lookup_answers_the_app_tag_beside_a_firmware_tag(tmp_path: Path) -> None:
    """A ``firmware-v*`` tag on the same commit never becomes the package version."""

    commit = _init_repo_with_tags(tmp_path, "v1.56.0", "firmware-v1.0.0")

    assert _git(tmp_path, "describe", "--tags").startswith("firmware-v1.0.0"), (
        "precondition: git breaks the tie between two tags on one commit by tag name"
    )
    assert _git(tmp_path, *_version_lookup_command()[1:]) == f"v1.56.0-0-g{commit}"


@requires_git
def test_version_lookup_still_answers_the_archived_private_tag(tmp_path: Path) -> None:
    """The archived ``archive/v*`` tags of this tree resolve just as the public ones do."""

    commit = _init_repo_with_tags(tmp_path, "archive/v1.44.2", "firmware-v1.0.0")

    assert _git(tmp_path, *_version_lookup_command()[1:]) == f"archive/v1.44.2-0-g{commit}"
