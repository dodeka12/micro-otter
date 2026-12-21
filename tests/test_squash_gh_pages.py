"""Tests for ``tools/squash_gh_pages.py`` (collapsing the docs branch history).

Every case replaces the module's ``_run`` helper with a fake runner, so no test
touches a repository or a remote. The assertions pin that the script only ever
names ``refs/heads/gh-pages`` and never touches ``main`` or a tag.
"""

from __future__ import annotations

import subprocess
from pathlib import Path

import pytest
from tools import squash_gh_pages as squasher

TIP = "a" * 40
"""Commit the docs branch tip points at in the fixture."""

TREE = "b" * 40
"""Tree of that tip; the root commit is written for exactly this tree."""

ROOT_COMMIT = "c" * 40
"""Root commit ``git commit-tree`` returns in the fixture."""


def _completed(
    returncode: int = 0, stdout: str = "", stderr: str = ""
) -> subprocess.CompletedProcess[str]:
    """Return a finished-process stand-in with the given streams."""

    return subprocess.CompletedProcess(args=[], returncode=returncode, stdout=stdout, stderr=stderr)


class FakeRunner:
    """Records every command and answers the ``git`` calls a squash run makes."""

    def __init__(self, *, history: str = "3", fetch_exit: int = 0, push_exit: int = 0) -> None:
        """Start a runner with the given branch history and failure flags."""

        self.history = history
        self.fetch_exit = fetch_exit
        self.push_exit = push_exit
        self.commands: list[list[str]] = []

    def __call__(
        self,
        args: list[str] | tuple[str, ...],
        *,
        cwd: Path | None = None,
        env: dict[str, str] | None = None,
        capture: bool = True,
    ) -> subprocess.CompletedProcess[str]:
        """Record the command and answer it like git would."""

        command = [str(item) for item in args]
        self.commands.append(command)
        words = command[1:]
        if words[:1] == ["fetch"] and self.fetch_exit:
            return _completed(returncode=self.fetch_exit, stderr="couldn't find remote ref")
        if words[:1] == ["rev-parse"]:
            if words[1].endswith("^{tree}"):
                return _completed(stdout=f"{TREE}\n")
            return _completed(stdout=f"{TIP}\n")
        if words[:1] == ["rev-list"]:
            return _completed(stdout=f"{self.history}\n")
        if words[:1] == ["commit-tree"]:
            return _completed(stdout=f"{ROOT_COMMIT}\n")
        if words[:1] == ["push"] and self.push_exit:
            return _completed(returncode=self.push_exit, stderr="stale info")
        return _completed()

    def pushes(self) -> list[list[str]]:
        """Return the recorded ``git push`` vectors."""

        return [command for command in self.commands if command[1:2] == ["push"]]


def _invoke(
    monkeypatch: pytest.MonkeyPatch,
    runner: FakeRunner,
    capsys: pytest.CaptureFixture[str],
    *extra: str,
) -> tuple[int, str, str]:
    """Run ``main`` with *runner* installed and return ``(code, stdout, stderr)``."""

    monkeypatch.setattr(squasher, "_run", runner)
    code = squasher.main(list(extra))
    captured = capsys.readouterr()
    return code, captured.out, captured.err


def test_help_lists_every_documented_option(capsys: pytest.CaptureFixture[str]) -> None:
    """``--help`` names the two options the script accepts."""

    with pytest.raises(SystemExit) as excinfo:
        squasher.main(["--help"])

    assert excinfo.value.code == 0
    output = capsys.readouterr().out
    assert "--message" in output
    assert "--dry-run" in output


def test_happy_path_commits_the_tip_tree_and_force_pushes_with_a_lease(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """One root commit for the tip tree is pushed to ``refs/heads/gh-pages``."""

    runner = FakeRunner()
    code, out, err = _invoke(monkeypatch, runner, capsys)

    assert code == 0, err
    commit_tree = next(command for command in runner.commands if command[1:2] == ["commit-tree"])
    assert commit_tree == [
        "git",
        "commit-tree",
        TREE,
        "-m",
        squasher.DEFAULT_MESSAGE,
    ]
    assert runner.pushes() == [
        [
            "git",
            "push",
            "--force-with-lease",
            "origin",
            f"{ROOT_COMMIT}:refs/heads/gh-pages",
        ]
    ]
    assert ROOT_COMMIT in out
    assert TREE in out


def test_message_option_names_the_root_commit(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """``--message`` is the message of the root commit."""

    runner = FakeRunner()
    code, _, err = _invoke(monkeypatch, runner, capsys, "--message", "docs snapshot")

    assert code == 0, err
    commit_tree = next(command for command in runner.commands if command[1:2] == ["commit-tree"])
    assert commit_tree[-1] == "docs snapshot"


def test_dry_run_pushes_nothing(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """``--dry-run`` prints the tree and the commit and runs no push."""

    runner = FakeRunner()
    code, out, err = _invoke(monkeypatch, runner, capsys, "--dry-run")

    assert code == 0, err
    assert runner.pushes() == []
    assert TREE in out
    assert ROOT_COMMIT in out
    assert "dry run" in out


def test_a_single_root_commit_is_a_no_op(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """A branch that already holds one root commit is left alone."""

    runner = FakeRunner(history="1")
    code, out, err = _invoke(monkeypatch, runner, capsys)

    assert code == 0, err
    assert runner.pushes() == []
    assert not any(command[1:2] == ["commit-tree"] for command in runner.commands)
    assert TIP in out


def test_failed_fetch_exits_non_zero_with_its_message(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """A failing ``git fetch`` is reported and nothing is pushed."""

    runner = FakeRunner(fetch_exit=128)
    code, _, err = _invoke(monkeypatch, runner, capsys)

    assert code == 1
    assert squasher.CODE_GIT_FAILED in err
    assert "couldn't find remote ref" in err
    assert runner.pushes() == []


def test_failed_push_exits_non_zero_with_its_message(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """A refused force-push (a stale lease) is reported.

    The lease is what protects a deploy that pushed after our fetch.
    """

    runner = FakeRunner(push_exit=1)
    code, _, err = _invoke(monkeypatch, runner, capsys)

    assert code == 1
    assert squasher.CODE_GIT_FAILED in err
    assert "stale info" in err


def test_no_command_names_main_or_a_tag(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """The script can only reach ``refs/heads/gh-pages``."""

    runner = FakeRunner()
    code, _, err = _invoke(monkeypatch, runner, capsys)

    assert code == 0, err
    for command in runner.commands:
        joined = " ".join(command)
        assert "main" not in joined, f"a command named main: {command}"
        assert "refs/tags" not in joined, f"a command named a tag: {command}"
        assert "--tags" not in command, f"a command pushed tags: {command}"
