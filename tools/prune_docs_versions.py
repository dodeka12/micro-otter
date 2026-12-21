#!/usr/bin/env python3
# Copyright (c) 2026 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only
"""Delete the documentation-site versions that no GitHub Release backs.

The ``gh-pages`` branch carries ``latest`` plus one directory per version that was
ever frozen with ``mike deploy``. A version nobody ever released — or whose
release has been withdrawn — stays on the site forever unless something removes
it. This script reads the deployed version names from ``versions.json`` on the
docs branch and the release tags from ``gh release list``, keeps ``latest`` and
every version whose ``v<version>`` tag has a release (a draft counts), and deletes
the rest in one ``mike delete --push`` invocation so the prune is one commit.

``versions.json`` is read through ``git show origin/gh-pages:versions.json`` after a
fetch, and every external command goes through the module-level :func:`_run`
helper, so tests inject a fake runner and never touch a repository, a network or
mike. Exit codes: ``0`` a clean prune (or a clean ``--dry-run``), ``1`` a refusal,
``2`` invalid arguments.
"""

from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
from collections.abc import Mapping, Sequence
from pathlib import Path
from typing import Any

LATEST_VERSION = "latest"
"""The one version that is always kept and never pruned."""

DOCS_BRANCH = "gh-pages"
"""Branch mike publishes the site to."""

VERSIONS_FILENAME = "versions.json"
"""The file on *DOCS_BRANCH* that lists the deployed versions."""

RELEASE_LIST_LIMIT = "200"
"""How many releases ``gh release list`` reads; well above the frozen-version count."""

_RELEASE_TAG_RE = re.compile(r"^v\d+(?:\.\d+)+$")
"""An app release tag (``v1.45.0``); ``firmware-v1.0.0`` deliberately does not match."""

_GITHUB_REMOTE_RE = re.compile(
    r"^(?:https://github\.com/|git@github\.com:|ssh://git@github\.com/)([^/]+)/([^/]+?)(?:\.git)?/?$"
)
"""GitHub remote in any of its three spellings, capturing owner and repository."""

CODE_GIT_FAILED = "docs-prune-git-failed"
CODE_GH_FAILED = "docs-prune-gh-failed"
CODE_VERSIONS_UNREADABLE = "docs-prune-versions-unreadable"
CODE_REPO_UNRECOGNISED = "docs-prune-repo-unrecognised"
CODE_MIKE_FAILED = "docs-prune-mike-failed"

EXIT_REFUSED = 1
"""Exit code of a refusal: nothing was deleted."""


class DocsPruneError(RuntimeError):
    """Structured prune failure, with the ``code``/``hint``/``details`` shape the tools share."""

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

    Every ``git``, ``gh`` and ``mike`` invocation goes through this helper so tests
    replace it with a fake runner.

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


def released_version(tag: str) -> str | None:
    """Return the version an app release tag names, or ``None`` for any other tag.

    Only ``v`` followed by dotted digits is an app release: a firmware tag
    (``firmware-v1.0.0``), a date tag or a bare branch name is ignored rather
    than misread as a version.

    Args:
        tag: Release tag name.

    Returns:
        The version without the leading ``v``, or ``None``.
    """

    normalized = (tag or "").strip()
    if not _RELEASE_TAG_RE.fullmatch(normalized):
        return None
    return normalized[1:]


def keep_set(versions: Sequence[str], release_tags: Sequence[str]) -> set[str]:
    """Return the deployed versions that survive a prune.

    A version stays when it is ``latest`` or when ``v<version>`` is one of the
    release tags. The rule is deliberately pure: the caller passes the deployed
    names and the tags, and the answer is the set it must not delete.

    Args:
        versions: Deployed version names read from ``versions.json``.
        release_tags: Tag names returned by ``gh release list``.

    Returns:
        The versions to keep; names in *versions* that are not in it are deleted.
    """

    released = {named for tag in release_tags if (named := released_version(tag)) is not None}
    return {version for version in versions if version == LATEST_VERSION or version in released}


def parse_repo_from_remote(remote_url: str) -> str | None:
    """Return ``owner/repo`` for a GitHub *remote_url*, or ``None``.

    Args:
        remote_url: Output of ``git remote get-url origin``.

    Returns:
        The ``owner/repo`` slug, or ``None`` when the remote is not on GitHub.
    """

    match = _GITHUB_REMOTE_RE.fullmatch((remote_url or "").strip())
    if match is None:
        return None
    return f"{match.group(1)}/{match.group(2)}"


def parse_versions_payload(payload: object) -> list[str]:
    """Return the deployed version names from a decoded ``versions.json``.

    mike writes a list of objects that each carry a ``version`` (plus title,
    aliases and properties); some older copies are a mapping of name to
    properties. Both shapes are accepted, and anything else is refused.

    Args:
        payload: Decoded JSON of ``versions.json``.

    Returns:
        The version names in file order.

    Raises:
        DocsPruneError: With :data:`CODE_VERSIONS_UNREADABLE` for another shape.
    """

    names: list[str] = []
    if isinstance(payload, list):
        for entry in payload:
            if isinstance(entry, Mapping) and isinstance(entry.get("version"), str):
                names.append(entry["version"])
            else:
                raise DocsPruneError(
                    f"{VERSIONS_FILENAME} has an entry without a 'version' string",
                    code=CODE_VERSIONS_UNREADABLE,
                    hint="re-publish the site with mike deploy to rewrite versions.json",
                    details={"entry": str(entry)[:200]},
                )
        return names
    if isinstance(payload, Mapping):
        return [str(name) for name in payload]
    raise DocsPruneError(
        f"{VERSIONS_FILENAME} is neither a list nor an object",
        code=CODE_VERSIONS_UNREADABLE,
        hint="re-publish the site with mike deploy to rewrite versions.json",
    )


def load_versions(root: Path) -> list[str]:
    """Return the deployed version names from *DOCS_BRANCH* in the checkout at *root*."""

    fetch = _run(["git", "fetch", "origin", DOCS_BRANCH], cwd=root)
    if fetch.returncode != 0:
        raise DocsPruneError(
            f"git fetch origin {DOCS_BRANCH} failed: {fetch.stderr.strip() or 'no output'}",
            code=CODE_GIT_FAILED,
            hint="check that the checkout has an origin remote carrying the docs branch",
            details={"returncode": fetch.returncode},
        )
    shown = _run(["git", "show", f"origin/{DOCS_BRANCH}:{VERSIONS_FILENAME}"], cwd=root)
    if shown.returncode != 0:
        raise DocsPruneError(
            f"origin/{DOCS_BRANCH}:{VERSIONS_FILENAME} cannot be read: "
            f"{shown.stderr.strip() or 'no output'}",
            code=CODE_GIT_FAILED,
            hint="the branch publishes versions only after the first deploy",
            details={"returncode": shown.returncode},
        )
    try:
        payload = json.loads(shown.stdout)
    except json.JSONDecodeError as error:
        raise DocsPruneError(
            f"origin/{DOCS_BRANCH}:{VERSIONS_FILENAME} is not valid JSON: {error}",
            code=CODE_VERSIONS_UNREADABLE,
            hint="re-publish the site with mike deploy to rewrite versions.json",
        ) from error
    return parse_versions_payload(payload)


def load_release_tags(root: Path, repo: str) -> list[str]:
    """Return the release tag names of *repo*, drafts and published releases alike."""

    result = _run(
        [
            "gh",
            "release",
            "list",
            "--repo",
            repo,
            "--limit",
            RELEASE_LIST_LIMIT,
            "--json",
            "tagName",
        ],
        cwd=root,
    )
    if result.returncode != 0:
        raise DocsPruneError(
            f"gh release list --repo {repo} failed: {result.stderr.strip() or 'no output'}",
            code=CODE_GH_FAILED,
            hint="run gh auth status; in Actions the step needs GH_TOKEN in its environment",
            details={"repository": repo, "returncode": result.returncode},
        )
    try:
        payload = json.loads(result.stdout or "[]")
    except json.JSONDecodeError as error:
        raise DocsPruneError(
            f"gh release list --repo {repo} returned invalid JSON: {error}",
            code=CODE_GH_FAILED,
            hint="check the gh version; --json tagName must return a JSON list",
            details={"repository": repo},
        ) from error
    if not isinstance(payload, list):
        raise DocsPruneError(
            f"gh release list --repo {repo} returned {type(payload).__name__}, not a list",
            code=CODE_GH_FAILED,
            details={"repository": repo},
        )
    return [
        entry["tagName"]
        for entry in payload
        if isinstance(entry, Mapping) and isinstance(entry.get("tagName"), str)
    ]


def resolve_repo(root: Path, repo: str | None) -> str:
    """Return ``owner/repo`` from *repo* or from the checkout's ``origin`` remote."""

    if repo:
        return repo.strip()
    result = _run(["git", "remote", "get-url", "origin"], cwd=root)
    if result.returncode != 0:
        raise DocsPruneError(
            f"git remote get-url origin failed: {result.stderr.strip() or 'no output'}",
            code=CODE_GIT_FAILED,
            details={"returncode": result.returncode},
        )
    parsed = parse_repo_from_remote(result.stdout)
    if parsed is None:
        raise DocsPruneError(
            f"origin remote {result.stdout.strip()!r} is not a GitHub remote",
            code=CODE_REPO_UNRECOGNISED,
            hint="pass --repo <owner>/<name>",
            details={"remote": result.stdout.strip()},
        )
    return parsed


def prune(root: Path, repo: str | None, *, dry_run: bool) -> list[str]:
    """Delete the unreleased versions on the docs branch and return the deleted names.

    Args:
        root: Checkout the git, gh and mike commands run in.
        repo: ``owner/repo`` whose releases decide retention; derived from
            ``origin`` when ``None``.
        dry_run: Print the plan and call no ``mike`` command.

    Returns:
        The version names deleted (or that would be deleted in a dry run).
    """

    repository = resolve_repo(root, repo)
    versions = load_versions(root)
    tags = load_release_tags(root, repository)
    keep = keep_set(versions, tags)
    doomed = sorted({version for version in versions if version not in keep})

    print(f"prune_docs_versions: {repository}: deployed {versions or ['(none)']}")
    print(f"prune_docs_versions: keeping {sorted(keep) or ['(none)']}")
    if not doomed:
        print("prune_docs_versions: nothing to delete")
        return []
    print(f"prune_docs_versions: deleting {doomed}")
    if dry_run:
        print("prune_docs_versions: dry run; mike was not called")
        return doomed

    command = ["uv", "run", "mike", "delete", *doomed, "--push"]
    result = _run(command, cwd=root, capture=False)
    if result.returncode != 0:
        raise DocsPruneError(
            f"mike delete failed with exit code {result.returncode}",
            code=CODE_MIKE_FAILED,
            hint=(
                "inspect the mike output above; the docs branch is unchanged when nothing "
                "was pushed"
            ),
            details={"versions": doomed, "returncode": result.returncode},
        )
    print(f"prune_docs_versions: deleted {doomed}")
    return doomed


def _build_parser() -> argparse.ArgumentParser:
    """Return the command-line parser for one prune run."""

    parser = argparse.ArgumentParser(
        prog="prune_docs_versions",
        description="Delete the documentation-site versions that have no GitHub Release.",
    )
    parser.add_argument(
        "--repo",
        default=None,
        help="GitHub owner/repo whose releases decide retention (default: parsed from origin)",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="print the plan and call no mike command",
    )
    return parser


def _report(error: DocsPruneError) -> int:
    """Print *error* as one ``<code>: <message>`` line plus hint/details, return its code."""

    print(f"prune_docs_versions: {error.code}: {error.message}", file=sys.stderr)
    if error.hint:
        print(f"prune_docs_versions: hint: {error.hint}", file=sys.stderr)
    if error.details:
        print(
            f"prune_docs_versions: {json.dumps(error.details, sort_keys=True)}",
            file=sys.stderr,
        )
    return error.exit_code


def main(argv: Sequence[str] | None = None) -> int:
    """Prune the unreleased docs versions and return the process exit code.

    Args:
        argv: Command-line arguments after the program name; ``None`` reads
            ``sys.argv[1:]``.

    Returns:
        ``0`` after a clean prune (or dry run), ``1`` on the first refusal.
    """

    args = _build_parser().parse_args(argv)
    try:
        prune(Path.cwd(), args.repo, dry_run=bool(args.dry_run))
    except DocsPruneError as error:
        return _report(error)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
