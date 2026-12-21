#!/usr/bin/env python3
# Copyright (c) 2026 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only
"""Collapse the docs branch (``gh-pages``) to one root commit after each deploy.

mike adds a commit per deploy, so the docs branch would otherwise grow past the
size of one site snapshot forever. This script reads the branch tip's tree,
writes one root commit for exactly that tree with ``git commit-tree`` and pushes
it with ``git push --force-with-lease``, which replaces the history without
changing a single published file. It only ever names ``refs/heads/gh-pages``:
``main`` and every tag are out of its reach.

A branch that is already a single root commit is a no-op that prints the commit
it stands on, so a repeated run never force-pushes. Every external command goes
through the module-level :func:`_run` helper, so tests inject a fake runner and
never touch a repository. Exit codes: ``0`` squashed or already a no-op, ``1`` a
refusal, ``2`` invalid arguments.
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
from collections.abc import Mapping, Sequence
from pathlib import Path
from typing import Any

DOCS_BRANCH = "gh-pages"
"""Branch mike publishes the site to; the only ref this script ever names."""

DEFAULT_MESSAGE = "Collapse gh-pages history to one snapshot"
"""Message of the root commit that replaces the docs branch history."""

CODE_GIT_FAILED = "gh-pages-squash-git-failed"
"""Code for any failed git command; the message names the command and its stderr."""

EXIT_REFUSED = 1
"""Exit code of a refusal: nothing was pushed."""


class SquashError(RuntimeError):
    """Structured squash failure, with the ``code``/``hint``/``details`` shape the tools share."""

    def __init__(
        self,
        message: str,
        *,
        code: str,
        hint: str | None = None,
        details: dict[str, Any] | None = None,
        exit_code: int = EXIT_REFUSED,
    ) -> None:
        """Record the message plus the code, hint, details, and exit category."""

        super().__init__(message)
        self.code = code
        self.message = message
        self.hint = hint
        self.details = details
        self.exit_code = exit_code


def _run(
    args: Sequence[str],
    *,
    cwd: Path | None = None,
    env: Mapping[str, str] | None = None,
    capture: bool = True,
) -> subprocess.CompletedProcess[str]:
    """Run one external command and return its completed process.

    Every ``git`` invocation goes through this helper so tests replace it with
    a fake runner.

    Args:
        args: The argument vector; ``args[0]`` is the program.
        cwd: Working directory of the process.
        env: Complete environment for the process; ``None`` inherits.
        capture: When true the output is captured, otherwise it streams.

    Returns:
        The finished process with its return code and captured output.
    """

    return subprocess.run(
        list(args),
        cwd=str(cwd) if cwd is not None else None,
        env=dict(env) if env is not None else None,
        capture_output=capture,
        text=True,
        check=False,
    )


def _git(root: Path, *args: str) -> str:
    """Run ``git`` *args* in *root*, refuse a non-zero exit, and return stdout.

    Args:
        root: Directory the command runs in.
        args: Arguments after ``git``.

    Returns:
        Standard output without surrounding whitespace.

    Raises:
        SquashError: With :data:`CODE_GIT_FAILED` on a non-zero exit.
    """

    result = _run(["git", *args], cwd=root)
    if result.returncode != 0:
        raise SquashError(
            f"git {' '.join(args)} failed: {result.stderr.strip() or 'no output'}",
            code=CODE_GIT_FAILED,
            hint="check that the checkout has an origin remote carrying the docs branch",
            details={"git": list(args), "returncode": result.returncode},
        )
    return result.stdout.strip()


def squash(root: Path, *, message: str = DEFAULT_MESSAGE, dry_run: bool = False) -> str | None:
    """Replace the docs branch history with one root commit holding its tip tree.

    Args:
        root: Checkout the git commands run in.
        message: Commit message of the root commit.
        dry_run: Print the tree and the commit and push nothing.

    Returns:
        The pushed commit, or ``None`` when the branch was already a single root
        commit (or the run was a dry run).

    Raises:
        SquashError: With :data:`CODE_GIT_FAILED` when a git command fails.
    """

    _git(root, "fetch", "origin", DOCS_BRANCH)
    tip = _git(root, "rev-parse", f"origin/{DOCS_BRANCH}")
    tree = _git(root, "rev-parse", f"origin/{DOCS_BRANCH}^{{tree}}")
    history = _git(root, "rev-list", "--count", f"origin/{DOCS_BRANCH}")
    if history == "1":
        print(
            f"squash_gh_pages: origin/{DOCS_BRANCH} is already one root commit ({tip}); "
            "nothing to squash"
        )
        return None

    commit = _git(root, "commit-tree", tree, "-m", message)
    print(f"squash_gh_pages: origin/{DOCS_BRANCH} tip {tip} ({history} commits)")
    print(f"squash_gh_pages: tree {tree} -> root commit {commit}")
    if dry_run:
        print("squash_gh_pages: dry run; nothing was pushed")
        return None

    _git(root, "push", "--force-with-lease", "origin", f"{commit}:refs/heads/{DOCS_BRANCH}")
    print(f"squash_gh_pages: pushed {commit} to refs/heads/{DOCS_BRANCH}")
    return commit


def _build_parser() -> argparse.ArgumentParser:
    """Return the command-line parser for one squash run."""

    parser = argparse.ArgumentParser(
        prog="squash_gh_pages",
        description="Collapse the gh-pages history to one root commit holding its tip tree.",
    )
    parser.add_argument(
        "--message",
        default=DEFAULT_MESSAGE,
        help="commit message of the root commit that replaces the history",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="print the tree and the commit and push nothing",
    )
    return parser


def _report(error: SquashError) -> int:
    """Print *error* as one ``<code>: <message>`` line plus hint/details, return its code."""

    print(f"squash_gh_pages: {error.code}: {error.message}", file=sys.stderr)
    if error.hint:
        print(f"squash_gh_pages: hint: {error.hint}", file=sys.stderr)
    if error.details:
        print(f"squash_gh_pages: {json.dumps(error.details, sort_keys=True)}", file=sys.stderr)
    return error.exit_code


def main(argv: Sequence[str] | None = None) -> int:
    """Collapse the docs branch history and return the process exit code.

    Args:
        argv: Command-line arguments after the program name; ``None`` reads
            ``sys.argv[1:]``.

    Returns:
        ``0`` after a squash, a dry run or a no-op, ``1`` on the first refusal.
    """

    args = _build_parser().parse_args(argv)
    try:
        squash(Path.cwd(), message=args.message, dry_run=bool(args.dry_run))
    except SquashError as error:
        return _report(error)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
