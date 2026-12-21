#!/usr/bin/env python3
# Copyright (c) 2025 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only
"""Validate the committed release manifest against the checked-out release tag.

Run locally (``npm run check:firmware-release``) or from CI. It fails when
``release.json`` is invalid, and — when ``GITHUB_REF`` names a ``firmware-v*``
tag — when that tag is not exactly ``firmware-v<release.json.releaseVersion>``.
A tag whose tail merely *looks* like a version is still an error: the prefix is
what keeps the firmware tag space separate from the Python ``v*`` package tags.

``--require-records`` is the public half of the firmware release model: it also
refuses when the committed records do not cover the device source at the manifest
version, and reports whether the ``firmware-v<releaseVersion>`` tag still has to
be minted. The default run stays a plain manifest check, so a contributor who
edits device code locally is never blocked by a check whose remedy belongs to the
maintainer's release command.
"""

from __future__ import annotations

import argparse
import os
import subprocess
import sys
from collections.abc import Sequence
from pathlib import Path

from micro_otter.tools.firmware_compile.release_records import (
    collect_release_constituents,
    records_cover_source,
)
from micro_otter.tools.firmware_compile.version_registry import (
    RELEASE_MANIFEST_DEFAULT_PATH,
    RUNTIME_LINEAGE_DEFAULT_PATH,
    ReleaseManifest,
    load_release_manifest,
    load_runtime_lineage,
)
from micro_otter.tools.firmware_compile.version_semver import (
    VersionSyntaxError,
    parse_version,
    version_sort_key,
)

FIRMWARE_TAG_PREFIX = "firmware-v"
"""Prefix the firmware tag space owns, separate from the ``v*`` package tags."""

ACTION_PREFIX = "check_firmware_release: action="
"""Start of the line the tag workflow reads the next action from."""

ACTION_MINT = "mint"
"""The tag does not exist yet and may be minted on the merge commit."""

ACTION_EXISTS = "exists"
"""The tag already exists and is left alone."""


def _parser() -> argparse.ArgumentParser:
    """Build the command-line parser for the release-manifest check."""

    parser = argparse.ArgumentParser(
        prog="check_firmware_release",
        description="Validate release.json against the release tag and the committed records.",
    )
    parser.add_argument(
        "--require-records",
        action="store_true",
        help=(
            "also require the committed records to cover the device source and report the "
            "firmware tag action (mint or exists)"
        ),
    )
    parser.add_argument(
        "--root",
        type=Path,
        default=Path.cwd(),
        help="workspace root holding the committed records (default: the current directory)",
    )
    return parser


def _release_tag_error(manifest: ReleaseManifest) -> str | None:
    """Return the refusal for a checked-out ``firmware-v*`` tag that disagrees, else ``None``."""

    github_ref = os.environ.get("GITHUB_REF", "").strip()
    if not github_ref.startswith(f"refs/tags/{FIRMWARE_TAG_PREFIX}"):
        return None
    tag = github_ref[len("refs/tags/") :]
    expected = f"{FIRMWARE_TAG_PREFIX}{manifest.release_version}"
    if tag == expected:
        return None
    return (
        f"tag {tag!r} must be exactly {expected!r} "
        f"for release.json releaseVersion {manifest.release_version!r}"
    )


def _local_firmware_tags(root: Path) -> list[str]:
    """Return every local ``firmware-v*`` tag name, raising ``RuntimeError`` on a git failure."""

    result = subprocess.run(
        ["git", "-C", str(root), "tag", "--list", f"{FIRMWARE_TAG_PREFIX}*"],
        capture_output=True,
        text=True,
        check=False,
    )
    if result.returncode != 0:
        raise RuntimeError(f"git tag --list failed: {result.stderr.strip()}")
    return [line.strip() for line in result.stdout.splitlines() if line.strip()]


def _tag_action(root: Path, release_version: str) -> tuple[int, str | None]:
    """Return ``(exit_code, action_line)`` for the manifest version against the local tags."""

    try:
        tags = _local_firmware_tags(root)
    except RuntimeError as error:
        print(f"check_firmware_release: {error}", file=sys.stderr)
        return 1, None

    target_tag = f"{FIRMWARE_TAG_PREFIX}{release_version}"
    if target_tag in tags:
        return 0, f"{ACTION_PREFIX}{ACTION_EXISTS} tag={target_tag}"

    tagged: list[tuple[str, str]] = []
    for tag in tags:
        tail = tag[len(FIRMWARE_TAG_PREFIX) :]
        try:
            parse_version(tail)
        except VersionSyntaxError:
            print(
                f"check_firmware_release: firmware tag {tag!r} does not name a version",
                file=sys.stderr,
            )
            return 1, None
        tagged.append((tail, tag))

    if tagged:
        newest_version, newest_tag = max(tagged, key=lambda item: version_sort_key(item[0]))
        if version_sort_key(release_version) < version_sort_key(newest_version):
            print(
                f"check_firmware_release: release.json releaseVersion {release_version} is "
                f"older than the newest firmware tag {newest_tag}",
                file=sys.stderr,
            )
            return 1, None

    return 0, f"{ACTION_PREFIX}{ACTION_MINT} tag={target_tag}"


def _require_records(root: Path, manifest: ReleaseManifest) -> int:
    """Check the committed records against the device source and report the tag action."""

    try:
        lineage = load_runtime_lineage(root / RUNTIME_LINEAGE_DEFAULT_PATH)
        constituents = collect_release_constituents(root)
    except Exception as exc:  # noqa: BLE001 - any failure is a refusal naming the cause
        print(
            f"check_firmware_release: cannot read the release records: {exc}",
            file=sys.stderr,
        )
        return 1

    missing = records_cover_source(lineage, manifest.release_version, constituents)
    if missing:
        print(
            f"check_firmware_release: the release records do not cover the device source at "
            f"{manifest.release_version}",
            file=sys.stderr,
        )
        for line in missing:
            print(f"check_firmware_release: {line}", file=sys.stderr)
        return 1

    code, action_line = _tag_action(root, manifest.release_version)
    if action_line is not None:
        print(action_line)
    return code


def main(argv: Sequence[str] | None = None) -> int:
    """Run the release-manifest check and return the process exit code."""

    args = _parser().parse_args(argv)
    root = args.root
    path = root / RELEASE_MANIFEST_DEFAULT_PATH
    try:
        manifest = load_release_manifest(path)
    except Exception as exc:  # pragma: no cover - exercised via invalid fixtures
        print(
            f"check_firmware_release: invalid {RELEASE_MANIFEST_DEFAULT_PATH}: {exc}",
            file=sys.stderr,
        )
        return 1

    refusal = _release_tag_error(manifest)
    if refusal is not None:
        print(f"check_firmware_release: {refusal}", file=sys.stderr)
        return 1

    if args.require_records:
        return _require_records(root, manifest)

    print(
        f"check_firmware_release: ok ({manifest.release_version}, "
        f"kind={manifest.kind}, tag={manifest.tag or 'unset'})"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
