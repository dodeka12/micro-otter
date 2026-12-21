"""Tests for ``tools/prune_docs_versions.py`` (deleting unreleased docs versions).

Every case replaces the module's ``_run`` helper with a fake runner that answers
``git``, ``gh`` and ``mike``, so no test touches a repository, a network or the
docs toolchain. The policy itself is tested as a pure function.
"""

from __future__ import annotations

import json
import subprocess
from pathlib import Path

import pytest
from tools import prune_docs_versions as pruner

REMOTE = "https://github.com/dodeka12/micro-otter.git"
REPOSITORY = "dodeka12/micro-otter"


def _completed(
    returncode: int = 0, stdout: str = "", stderr: str = ""
) -> subprocess.CompletedProcess[str]:
    """Return a finished-process stand-in with the given streams."""

    return subprocess.CompletedProcess(args=[], returncode=returncode, stdout=stdout, stderr=stderr)


def _versions(*names: str) -> str:
    """Return a mike ``versions.json`` payload listing *names*."""

    return json.dumps([{"version": name, "title": name.title(), "aliases": []} for name in names])


class FakeRunner:
    """Records every command and answers ``git``, ``gh`` and ``mike`` for a prune run."""

    def __init__(
        self,
        *,
        versions: str | None = None,
        tags: list[str] | None = None,
        remote: str = REMOTE,
        fetch_exit: int = 0,
        show_exit: int = 0,
        gh_exit: int = 0,
        mike_exit: int = 0,
    ) -> None:
        """Start a runner with the given docs branch and release list."""

        self.versions = versions if versions is not None else _versions("latest", "1.0.0")
        self.tags = tags if tags is not None else ["v1.0.0"]
        self.remote = remote
        self.fetch_exit = fetch_exit
        self.show_exit = show_exit
        self.gh_exit = gh_exit
        self.mike_exit = mike_exit
        self.commands: list[list[str]] = []

    def __call__(
        self,
        args: list[str] | tuple[str, ...],
        *,
        cwd: Path | None = None,
        env: dict[str, str] | None = None,
        capture: bool = True,
    ) -> subprocess.CompletedProcess[str]:
        """Record the command and answer it like the real program would."""

        command = [str(item) for item in args]
        self.commands.append(command)
        words = command[1:]
        if command[0] == "git" and words[:1] == ["remote"]:
            return _completed(stdout=f"{self.remote}\n")
        if command[0] == "git" and words[:1] == ["fetch"] and self.fetch_exit:
            return _completed(returncode=self.fetch_exit, stderr="fetch failed")
        if command[0] == "git" and words[:1] == ["show"]:
            if self.show_exit:
                return _completed(returncode=self.show_exit, stderr="path not found")
            return _completed(stdout=self.versions)
        if command[0] == "gh":
            if self.gh_exit:
                return _completed(returncode=self.gh_exit, stderr="gh: not logged in")
            return _completed(stdout=json.dumps([{"tagName": tag} for tag in self.tags]))
        if command[0] == "uv" and "mike" in command:
            return _completed(returncode=self.mike_exit, stderr="mike failed")
        return _completed()

    def mike_commands(self) -> list[list[str]]:
        """Return the recorded ``uv run mike`` vectors."""

        return [command for command in self.commands if "mike" in command]


def _invoke(
    monkeypatch: pytest.MonkeyPatch,
    runner: FakeRunner,
    capsys: pytest.CaptureFixture[str],
    *extra: str,
) -> tuple[int, str, str]:
    """Run ``main`` with *runner* installed and return ``(code, stdout, stderr)``."""

    monkeypatch.setattr(pruner, "_run", runner)
    code = pruner.main(list(extra))
    captured = capsys.readouterr()
    return code, captured.out, captured.err


def test_help_lists_every_documented_option(capsys: pytest.CaptureFixture[str]) -> None:
    """``--help`` names the two options the workflow and the guide quote."""

    with pytest.raises(SystemExit) as excinfo:
        pruner.main(["--help"])

    assert excinfo.value.code == 0
    output = capsys.readouterr().out
    assert "--repo" in output
    assert "--dry-run" in output


def test_keep_set_keeps_latest_and_released_versions() -> None:
    """Only ``latest`` and versions with a release tag survive."""

    assert pruner.keep_set(["latest", "1.0.0", "1.1.0"], ["v1.0.0"]) == {"latest", "1.0.0"}


def test_keep_set_ignores_firmware_tags() -> None:
    """A ``firmware-v*`` tag is not an app version and keeps nothing."""

    assert pruner.keep_set(["latest", "1.0.0"], ["firmware-v1.0.0"]) == {"latest"}
    assert pruner.released_version("firmware-v1.0.0") is None
    assert pruner.released_version("v1.45.0") == "1.45.0"


def test_keep_set_without_latest_still_keeps_released_versions() -> None:
    """A ``versions.json`` without ``latest`` keeps the released versions it lists."""

    assert pruner.keep_set(["1.0.0", "1.1.0"], ["v1.1.0"]) == {"1.1.0"}


def test_only_released_versions_are_kept(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """An unreleased frozen version is deleted; a released one stays."""

    runner = FakeRunner(
        versions=_versions("latest", "1.0.0", "1.1.0"),
        tags=["v1.0.0", "firmware-v1.1.0"],
    )
    code, out, err = _invoke(monkeypatch, runner, capsys)

    assert code == 0, err
    mike = runner.mike_commands()
    assert len(mike) == 1
    assert mike[0] == ["uv", "run", "mike", "delete", "1.1.0", "--push"]
    assert "1.1.0" in out


def test_a_draft_release_counts(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """``gh release list`` lists drafts too, and a draft keeps its version."""

    runner = FakeRunner(versions=_versions("latest", "1.2.0"), tags=["v1.2.0"])
    code, out, err = _invoke(monkeypatch, runner, capsys)

    assert code == 0, err
    assert runner.mike_commands() == []
    assert "nothing to delete" in out


def test_latest_is_never_deleted(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """``latest`` stays even when no release names it, and is not passed to mike."""

    runner = FakeRunner(versions=_versions("latest", "0.9.0"), tags=["v1.0.0"])
    code, _, err = _invoke(monkeypatch, runner, capsys)

    assert code == 0, err
    delete = runner.mike_commands()[0]
    assert "latest" not in delete
    assert "0.9.0" in delete


def test_all_names_are_deleted_in_one_invocation(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """The prune is one ``mike delete`` call, so it is one commit."""

    runner = FakeRunner(
        versions=_versions("latest", "0.8.0", "0.9.0", "1.0.0"),
        tags=["v1.0.0"],
    )
    code, _, err = _invoke(monkeypatch, runner, capsys)

    assert code == 0, err
    assert runner.mike_commands() == [["uv", "run", "mike", "delete", "0.8.0", "0.9.0", "--push"]]


def test_nothing_to_delete_calls_no_mike(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """A clean site exits ``0`` after printing the plan and runs no mike command."""

    runner = FakeRunner(versions=_versions("latest", "1.0.0"), tags=["v1.0.0"])
    code, out, err = _invoke(monkeypatch, runner, capsys)

    assert code == 0, err
    assert runner.mike_commands() == []
    assert "nothing to delete" in out


def test_dry_run_runs_no_mike(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """``--dry-run`` prints the plan and calls no mike command."""

    runner = FakeRunner(versions=_versions("latest", "0.9.0"), tags=["v1.0.0"])
    code, out, err = _invoke(monkeypatch, runner, capsys, "--dry-run")

    assert code == 0, err
    assert runner.mike_commands() == []
    assert "0.9.0" in out
    assert "dry run" in out


def test_repository_comes_from_origin(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """The repository is parsed from ``origin`` and passed to ``gh release list``."""

    runner = FakeRunner()
    code, _, err = _invoke(monkeypatch, runner, capsys)

    assert code == 0, err
    gh = next(command for command in runner.commands if command[0] == "gh")
    assert gh == [
        "gh",
        "release",
        "list",
        "--repo",
        REPOSITORY,
        "--limit",
        "200",
        "--json",
        "tagName",
    ]


def test_repo_option_overrides_origin(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """``--repo`` skips the remote lookup entirely."""

    runner = FakeRunner()
    code, _, err = _invoke(monkeypatch, runner, capsys, "--repo", "other/tree")

    assert code == 0, err
    gh = next(command for command in runner.commands if command[0] == "gh")
    assert gh[gh.index("--repo") + 1] == "other/tree"
    assert not any(command[1:2] == ["remote"] for command in runner.commands)


def test_non_github_remote_is_refused(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """A remote that is not GitHub asks for ``--repo``."""

    runner = FakeRunner(remote="https://gitlab.com/dodeka12/micro-otter.git")
    code, _, err = _invoke(monkeypatch, runner, capsys)

    assert code == 1
    assert pruner.CODE_REPO_UNRECOGNISED in err
    assert "--repo" in err


def test_failed_gh_stops_the_run(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """A failing ``gh release list`` is reported and no mike command runs."""

    runner = FakeRunner(gh_exit=1)
    code, _, err = _invoke(monkeypatch, runner, capsys)

    assert code == 1
    assert pruner.CODE_GH_FAILED in err
    assert "not logged in" in err
    assert runner.mike_commands() == []


def test_failed_git_fetch_stops_the_run(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """A failing ``git fetch`` is reported and no mike command runs."""

    runner = FakeRunner(fetch_exit=128)
    code, _, err = _invoke(monkeypatch, runner, capsys)

    assert code == 1
    assert pruner.CODE_GIT_FAILED in err
    assert "fetch failed" in err
    assert runner.mike_commands() == []


def test_unreadable_versions_json_is_refused(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """A ``versions.json`` that is not valid JSON is reported, not guessed at."""

    runner = FakeRunner(versions="{not json")
    code, _, err = _invoke(monkeypatch, runner, capsys)

    assert code == 1
    assert pruner.CODE_VERSIONS_UNREADABLE in err


def test_failed_mike_delete_is_refused(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """A failing ``mike delete`` exits non-zero with its code."""

    runner = FakeRunner(versions=_versions("latest", "0.9.0"), tags=["v1.0.0"], mike_exit=1)
    code, _, err = _invoke(monkeypatch, runner, capsys)

    assert code == 1
    assert pruner.CODE_MIKE_FAILED in err


def test_versions_mapping_shape_is_accepted() -> None:
    """An older mapping-shaped ``versions.json`` yields its keys."""

    assert pruner.parse_versions_payload({"latest": {"title": "Latest"}, "1.0.0": {}}) == [
        "latest",
        "1.0.0",
    ]


def test_versions_entry_without_a_name_is_refused() -> None:
    """A list entry without a ``version`` string is a refusal, not a skipped row."""

    with pytest.raises(pruner.DocsPruneError) as excinfo:
        pruner.parse_versions_payload([{"title": "Latest"}])

    assert excinfo.value.code == pruner.CODE_VERSIONS_UNREADABLE
