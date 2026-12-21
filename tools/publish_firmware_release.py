#!/usr/bin/env python3
# Copyright (c) 2026 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only
"""Publish one firmware release from a checkout at its ``firmware-v*`` tag.

The script turns the manual firmware half of
``docs/workflow/release.md`` into one command, run in the public
checkout that is about to be released. It refuses to start unless the tree is
clean and ``release.json`` names the requested tag, then it builds every board
from the ``boards.json`` catalog, exports each image's ``.firmware.zip``, copies
the raw ``.bin``, the ``.manifest.json`` sidecar and the package into
``--release-dir``, generates ``index.json``, ``release-notes.md`` and
``NOTICES.md`` with ``tools/make_release_index.py``, and finally pushes the
signed tag and creates the GitHub Release with the collected assets.

Every external command (``git``, ``gh``, ``uv``, the index generator) goes
through the module-level :func:`_run` helper, so tests inject a fake runner and
never touch a network or a repository. Every refusal prints
``publish_firmware_release: <code>: <message>`` plus its remediation and carries
a stable ``firmware-release-*`` code; exit code ``1`` is a refusal, ``2`` is a
usage error.

``--dry-run`` runs every local step and prints the remote commands instead of
pushing, tagging or calling ``gh``. Two steps stay manual on purpose: the
follow-up commit that fills ``releasedAtUtc`` in ``release.json``, and the
outside check that imports one published package with ``mo fw import --url``.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from micro_otter.tools.firmware_compile.board_registry import (
    BOARD_CATALOG_DEFAULT_PATH,
    BoardSpec,
    load_board_catalog,
)
from micro_otter.tools.firmware_compile.firmware_inventory import (
    FirmwareInventoryEntry,
    list_firmware_inventory,
    read_firmware_sidecar,
)
from micro_otter.tools.firmware_compile.firmware_package import (
    PACKAGE_SUFFIX,
    FirmwarePackageError,
    export_firmware_package_to_directory,
)
from micro_otter.tools.firmware_compile.local_firmware import parse_firmware_filename
from micro_otter.tools.firmware_compile.version_registry import (
    RELEASE_MANIFEST_DEFAULT_PATH,
    ReleaseManifest,
    load_release_manifest,
)

INDEX_GENERATOR = Path(__file__).resolve().parent / "make_release_index.py"
"""Generator that writes ``index.json``, ``release-notes.md`` and ``NOTICES.md``."""

INDEX_FILENAME = "index.json"
"""Name of the generated index document inside the release directory."""

NOTES_FILENAME = "release-notes.md"
"""Name of the generated release body inside the release directory."""

NOTICES_FILENAME = "NOTICES.md"
"""Name of the generated release-level licence notice inside the release directory."""

RUNTIME_ID = "general"
"""The only runtime id a released image currently carries."""

TAG_PREFIX = "firmware-v"
"""Prefix that keeps firmware tags apart from the app's plain ``v*`` tags."""

DEV_VERSION_MARKERS = ("-dev",)
"""Substrings that mark a development build in an artifact name."""

CODE_DIRTY_TREE = "firmware-release-dirty-tree"
CODE_MANIFEST_MISMATCH = "firmware-release-manifest-mismatch"
CODE_TAG_PREFIX = "firmware-release-tag-prefix"
CODE_TAG_MOVED = "firmware-release-tag-moved"
CODE_TAG_MISSING = "firmware-release-tag-missing"
CODE_NO_BOARDS = "firmware-release-no-boards"
CODE_BUILD_FAILED = "firmware-release-build-failed"
CODE_IMAGE_MISSING = "firmware-release-image-missing"
CODE_EXPORT_FAILED = "firmware-release-export-failed"
CODE_INDEX_FAILED = "firmware-release-index-failed"
CODE_DEV_ARTIFACT = "firmware-release-dev-artifact"
CODE_VERSION_MISMATCH = "firmware-release-version-mismatch"
CODE_UNEXPECTED_FILE = "firmware-release-unexpected-file"
CODE_NOTICES_INCOMPLETE = "firmware-release-notices-incomplete"
CODE_REMOTE_UNRECOGNISED = "firmware-release-remote-unrecognised"
CODE_GIT_FAILED = "firmware-release-git-failed"
CODE_TAG_PUSHED_ELSEWHERE = "firmware-release-tag-pushed-elsewhere"
CODE_RELEASE_EXISTS = "firmware-release-exists"
CODE_GITHUB_FAILED = "firmware-release-github-failed"

EXIT_REFUSED = 1
"""Exit code of a refusal: the release was not published."""

_HTTPS_REMOTE_RE = re.compile(r"^https://github\.com/([^/]+)/([^/]+?)(?:\.git)?/?$")
"""GitHub ``https://`` remote, capturing the owner and the repository name."""

_SSH_REMOTE_RE = re.compile(r"^(?:ssh://)?git@github\.com[:/]([^/]+)/([^/]+?)(?:\.git)?/?$")
"""GitHub ``git@`` remote in scp-like or ``ssh://`` form."""


class FirmwareReleaseError(RuntimeError):
    """Structured release failure.

    Mirrors :class:`...make_release_index.ReleaseIndexError` so both tools print
    the same ``code`` / ``hint`` / ``details`` shape: ``code`` is stable per
    refusal, ``hint`` carries the remediation, and ``exit_code`` is what
    :func:`main` returns.
    """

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


@dataclass(frozen=True)
class ReleaseRequest:
    """Everything one run needs to know, resolved from the command line.

    Attributes:
        workspace_root: The checkout the run works in (the current directory).
        tag: The ``firmware-v<base>`` tag being released.
        base_version: The plain ``X.Y.Z`` release version from ``release.json``.
        firmware_dir: Publish root the boards are built into.
        release_dir: Directory the release assets, index and notes are collected in.
        base_url: Absolute ``https://`` prefix of the release's asset URLs.
        checkout: Whether to detach the checkout at *tag* first.
        skip_build: Whether to reuse the images already in *firmware_dir*.
        dry_run: Whether remote commands are printed instead of performed.
        release_manifest: Validated contents of the committed ``release.json``.
    """

    workspace_root: Path
    tag: str
    base_version: str
    firmware_dir: Path
    release_dir: Path
    base_url: str
    checkout: bool
    skip_build: bool
    dry_run: bool
    release_manifest: ReleaseManifest


def _run(
    args: Sequence[str],
    *,
    cwd: Path | None = None,
    env: Mapping[str, str] | None = None,
    capture: bool = True,
) -> subprocess.CompletedProcess[str]:
    """Run one external command and return its completed process.

    Every ``git``, ``gh``, ``uv`` and generator invocation goes through this one
    helper so tests can replace it with a fake runner and never touch a network,
    a repository or a toolchain.

    Args:
        args: The argument vector; ``args[0]`` is the program.
        cwd: Working directory of the process.
        env: Complete environment for the process; ``None`` inherits.
        capture: When true the output is captured, otherwise it streams to the
            caller's terminal.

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


def parse_remote_base_url(remote_url: str, tag: str) -> str | None:
    """Return the release-asset base URL for *remote_url*, or ``None``.

    Both the ``https://`` and the ``git@`` spelling of a GitHub remote are
    understood, with or without a ``.git`` suffix; any other host yields ``None``
    so the caller can ask for ``--base-url`` instead of guessing a URL that would
    silently point at nothing.

    Args:
        remote_url: Output of ``git remote get-url origin``.
        tag: Tag whose download folder the assets land in.

    Returns:
        ``https://github.com/<owner>/<repo>/releases/download/<tag>`` or ``None``.
    """

    normalized = (remote_url or "").strip()
    for pattern in (_HTTPS_REMOTE_RE, _SSH_REMOTE_RE):
        match = pattern.fullmatch(normalized)
        if match is not None:
            owner, repo = match.group(1), match.group(2)
            return f"https://github.com/{owner}/{repo}/releases/download/{tag}"
    return None


def _command_text(args: Sequence[str]) -> str:
    """Return *args* as one copy-pasteable shell line."""

    return " ".join(str(arg) for arg in args)


def _announce(args: Sequence[str], *, dry_run: bool) -> None:
    """Print the remote command *args* that a dry run leaves unperformed."""

    print(f"dry-run: {_command_text(args)}" if dry_run else f"+ {_command_text(args)}")


def _git(root: Path, *args: str) -> subprocess.CompletedProcess[str]:
    """Run one ``git`` command in *root* and return the finished process.

    Args:
        root: Directory the command runs in.
        args: Arguments after ``git``.

    Returns:
        The finished process with captured output.
    """

    return _run(["git", *args], cwd=root)


def _git_output(root: Path, *args: str) -> str:
    """Run ``git`` *args* in *root*, refuse a non-zero exit, and return stdout.

    Args:
        root: Directory the command runs in.
        args: Arguments after ``git``.

    Returns:
        Standard output without surrounding whitespace.
    """

    result = _git(root, *args)
    if result.returncode != 0:
        raise FirmwareReleaseError(
            f"git {' '.join(args)} failed: {result.stderr.strip() or 'no output'}",
            code=CODE_GIT_FAILED,
            details={"cwd": str(root), "git": list(args), "returncode": result.returncode},
        )
    return result.stdout.strip()


def _load_manifest(root: Path) -> ReleaseManifest:
    """Return the validated ``release.json`` at the default path in *root*.

    A missing or invalid manifest leaves the release version and tag unknown, so
    an unreadable file is reported as the same refusal as a disagreeing tag.
    """

    path = root / RELEASE_MANIFEST_DEFAULT_PATH
    try:
        return load_release_manifest(path)
    except Exception as error:  # noqa: BLE001 - the validator raises a ValueError family
        raise FirmwareReleaseError(
            f"{path} is not a valid release manifest: {error}",
            code=CODE_MANIFEST_MISMATCH,
            hint="fix release.json and run `npm run check:firmware-release`",
            details={"file": str(path)},
        ) from error


def _require_clean_tree(root: Path) -> None:
    """Refuse to build a release from a checkout with uncommitted changes."""

    result = _git(root, "status", "--porcelain")
    if result.returncode != 0:
        raise FirmwareReleaseError(
            f"git status --porcelain failed: {result.stderr.strip() or 'no output'}",
            code=CODE_GIT_FAILED,
            details={"cwd": str(root), "returncode": result.returncode},
        )
    lines = [line for line in result.stdout.splitlines() if line.strip()]
    if lines:
        changed = [line[3:].strip() for line in lines]
        raise FirmwareReleaseError(
            "the checkout has uncommitted changes; a release is built from a committed tree only",
            code=CODE_DIRTY_TREE,
            hint="commit or stash the changes, then run the script again",
            details={"changed": changed},
        )


def _require_tag_parity(tag: str, manifest: ReleaseManifest) -> None:
    """Refuse a *tag* outside the ``firmware-v`` space or unequal to ``release.json``.

    The prefix keeps the firmware tag space apart from the Python ``v*`` package
    tags; a mismatch between tag and ``release.json`` would make the index, the
    release notes and the tag quote different numbers.
    """

    if not tag.startswith(TAG_PREFIX) or len(tag) <= len(TAG_PREFIX):
        raise FirmwareReleaseError(
            f"tag {tag!r} must start with {TAG_PREFIX!r}",
            code=CODE_TAG_PREFIX,
            hint=f"drop --tag to use release.json's tag, or pass {TAG_PREFIX}<version>",
        )
    expected = f"{TAG_PREFIX}{manifest.release_version}"
    if tag != expected:
        raise FirmwareReleaseError(
            f"tag {tag!r} does not match release.json releaseVersion {manifest.release_version!r}",
            code=CODE_MANIFEST_MISMATCH,
            hint=f"update release.json or pass {expected}",
            details={"tag": tag, "expected": expected},
        )


def _tag_commit(root: Path, tag: str) -> str | None:
    """Return the commit *tag* points at in *root*, or ``None`` when it is absent."""

    result = _git(root, "rev-list", "-n", "1", tag)
    if result.returncode != 0:
        return None
    sha = result.stdout.strip()
    return sha or None


def _require_head_at_tag(root: Path, tag: str, commit: str) -> None:
    """Refuse a checkout whose HEAD is not the commit *tag* already points at."""

    head = _git_output(root, "rev-parse", "HEAD")
    if head != commit:
        raise FirmwareReleaseError(
            f"tag {tag!r} already points at {commit[:12]}, but HEAD is {head[:12]}",
            code=CODE_TAG_MOVED,
            hint=(
                "a tag is immutable once it names a commit; check out the tagged commit or "
                "delete the tag deliberately before tagging again"
            ),
            details={"tag": tag, "tagCommit": commit, "head": head},
        )


def _ensure_tag(request: ReleaseRequest, *, dry_run: bool) -> None:
    """Check out the tag when asked and create it when it does not exist yet.

    With ``--checkout`` the tag must already exist: it is fetched when absent
    locally, the tree is proved clean again, and the checkout is detached at the
    tag. Without it, the tag either already points at HEAD or is created signed
    at HEAD. A dry run prints the creation command instead of running it.
    """

    root = request.workspace_root
    tag = request.tag
    if request.checkout:
        if _tag_commit(root, tag) is None:
            fetched = _git(root, "fetch", "origin", "tag", tag)
            if fetched.returncode != 0 or _tag_commit(root, tag) is None:
                raise FirmwareReleaseError(
                    f"tag {tag!r} does not exist locally or on origin",
                    code=CODE_TAG_MISSING,
                    hint="run once without --checkout to create the tag at the checked-out commit",
                    details={"tag": tag},
                )
        _require_clean_tree(root)
        _git_output(root, "switch", "--detach", tag)
        print(f"publish_firmware_release: checked out {tag}")
        return

    existing = _tag_commit(root, tag)
    if existing is not None:
        _require_head_at_tag(root, tag, existing)
        return

    command = ["git", "tag", "-s", tag, "-m", f"Firmware {request.base_version}"]
    if dry_run:
        _announce(command, dry_run=True)
        return
    # The signing passphrase prompt belongs in the terminal, so the tag command
    # streams instead of being captured.
    result = _run(command, cwd=root, capture=False)
    if result.returncode != 0:
        raise FirmwareReleaseError(
            f"git tag -s {tag} failed with exit code {result.returncode}",
            code=CODE_GIT_FAILED,
            hint="creating the tag needs a signing key and may ask for its passphrase",
            details={"tag": tag, "returncode": result.returncode},
        )
    print(f"publish_firmware_release: tagged {tag}")


def load_boards(root: Path) -> list[BoardSpec]:
    """Return the board catalog rows a release builds, in catalog order.

    Args:
        root: Checkout whose ``boards.json`` supplies the slugs.

    Returns:
        :class:`BoardSpec` objects, one per released board.

    Raises:
        FirmwareReleaseError: When the catalog is invalid or holds no board.
    """

    path = root / BOARD_CATALOG_DEFAULT_PATH
    try:
        boards = load_board_catalog(path)
    except Exception as error:  # noqa: BLE001 - the loader raises a ValueError family
        raise FirmwareReleaseError(
            f"{path} is not a valid board catalog: {error}",
            code=CODE_NO_BOARDS,
            hint="run `npm run check:firmware-release` and fix boards.json",
            details={"catalog": str(path)},
        ) from error
    if not boards:
        raise FirmwareReleaseError(
            f"{path} lists no board to build",
            code=CODE_NO_BOARDS,
            hint="add the released boards to boards.json",
            details={"catalog": str(path)},
        )
    return boards


def _build_env(firmware_dir: Path) -> dict[str, str]:
    """Return the build environment that writes images into *firmware_dir*.

    ``MICRO_OTTER_FIRMWARE_DIR`` is pointed at the release's working directory so
    the build never touches the user's own publish root, and
    ``MICRO_OTTER_FIRMWARE_VERSION`` is removed so an override in the caller's
    shell cannot disguise a development checkout's ``-dev`` version.
    """

    env = dict(os.environ)
    env["MICRO_OTTER_FIRMWARE_DIR"] = str(firmware_dir)
    env.pop("MICRO_OTTER_FIRMWARE_VERSION", None)
    return env


def _build_board(root: Path, slug: str, firmware_dir: Path) -> None:
    """Compile the ``general`` runtime for one board slug into *firmware_dir*.

    A dry run still builds: only the tag creation, the push and the ``gh`` calls
    are remote actions, and the gates need real images to inspect.

    Args:
        root: Checkout the build runs in.
        slug: Board slug from the catalog.
        firmware_dir: Directory that receives the built image and its sidecar.

    Raises:
        FirmwareReleaseError: With :data:`CODE_BUILD_FAILED` on a non-zero exit.
    """

    firmware_dir.mkdir(parents=True, exist_ok=True)
    command = [
        "uv",
        "run",
        "micro-otter",
        "compile-runtime",
        "--runtime-id",
        RUNTIME_ID,
        "--board",
        slug,
    ]
    print(f"publish_firmware_release: building {slug}")
    result = _run(command, cwd=root, env=_build_env(firmware_dir), capture=False)
    if result.returncode != 0:
        raise FirmwareReleaseError(
            f"compiling the runtime for board {slug!r} failed with exit code {result.returncode}",
            code=CODE_BUILD_FAILED,
            hint="fix the build, then run the script again; see docs/workflow/release-firmware.md",
            details={"board": slug, "returncode": result.returncode},
        )


def select_image(
    entries: Sequence[FirmwareInventoryEntry], slug: str, base_version: str
) -> FirmwareInventoryEntry | None:
    """Return the image to release for one board, or ``None`` when it is absent.

    Candidates are the entries of board *slug* on the released runtime. An image
    that already carries *base_version* on the release channel wins; otherwise
    the newest candidate is returned, so a ``-dev`` build or a stale version is
    caught by the gates that inspect the release directory rather than reported
    as a missing image.

    Args:
        entries: Inventory of the publish root.
        slug: Board slug from the catalog.
        base_version: Plain ``X.Y.Z`` version from ``release.json``.

    Returns:
        The selected entry, or ``None`` when the board has no image at all.
    """

    candidates = [
        entry
        for entry in entries
        if entry.board_id.lower() == slug.lower() and entry.runtime_id == RUNTIME_ID
    ]
    if not candidates:
        return None
    for entry in candidates:
        if entry.channel == "release" and entry.runtime_firmware_version == base_version:
            return entry
    return candidates[0]


def _export_package(entry: FirmwareInventoryEntry, release_dir: Path) -> Path:
    """Export *entry*'s ``.firmware.zip`` into *release_dir* and return its path.

    An existing package in a re-used release directory is overwritten: the
    script owns ``--release-dir`` and a rerun after a refused gate must refresh
    the package instead of refusing on its own earlier output.
    """

    try:
        return export_firmware_package_to_directory(
            entry.path, destination_dir=release_dir, force=True
        )
    except FirmwarePackageError as error:
        raise FirmwareReleaseError(
            f"exporting {entry.filename} failed: {error}",
            code=CODE_EXPORT_FAILED,
            hint="check the image and its sidecar in the publish root, then rerun",
            details={"file": entry.filename, "code": error.code},
        ) from error


def collect_release_assets(entries: Sequence[FirmwareInventoryEntry], release_dir: Path) -> None:
    """Copy one image's raw artifacts and exported package into *release_dir*.

    Every board contributes ``<stem>.bin``, its ``<stem>.manifest.json`` sidecar
    (when present) and ``<stem>.firmware.zip``, which is the paired set
    :mod:`tools.make_release_index` refuses to describe when either half is
    missing.

    Args:
        entries: The selected image per board.
        release_dir: Directory the release assets are collected in.
    """

    release_dir.mkdir(parents=True, exist_ok=True)
    for entry in entries:
        _export_package(entry, release_dir)
        shutil.copy2(entry.path, release_dir / entry.path.name)
        sidecar = entry.path.with_suffix(".manifest.json")
        if sidecar.is_file():
            shutil.copy2(sidecar, release_dir / sidecar.name)


def _run_index_generator(request: ReleaseRequest) -> None:
    """Write ``index.json``, ``release-notes.md`` and ``NOTICES.md`` into the release dir.

    The generator runs as its own process — the same command the runbook names —
    so its ``release-index-*`` refusals stay the single source of truth for
    artifact validity.
    """

    command = [
        sys.executable,
        str(INDEX_GENERATOR),
        "--release-dir",
        str(request.release_dir),
        "--base-url",
        request.base_url,
        "--release-json",
        str(request.workspace_root / RELEASE_MANIFEST_DEFAULT_PATH),
        "--channel",
        "release",
    ]
    result = _run(command, cwd=request.workspace_root)
    if result.returncode != 0:
        detail = (result.stderr or result.stdout or "").strip().splitlines()
        raise FirmwareReleaseError(
            "the index generator refused the release directory: "
            f"{detail[0] if detail else 'no output'}",
            code=CODE_INDEX_FAILED,
            hint="fix what the message names and run the script again; the tag is not pushed yet",
            details={"returncode": result.returncode},
        )


def _require_no_dev_artifacts(release_dir: Path) -> None:
    """Refuse a release directory that holds a development build.

    The index generator already refuses a ``-dev`` image, so this gate catches
    what it cannot see: a stale dev sidecar or notice that was copied in after
    the images were right. No script renames such a file — rebuild the image.
    """

    for path in sorted(release_dir.iterdir()):
        name = path.name
        if any(marker in name.lower() for marker in DEV_VERSION_MARKERS) or name.lower().endswith(
            ".dev"
        ):
            raise FirmwareReleaseError(
                f"{name} is a development artifact and cannot be part of a release",
                code=CODE_DEV_ARTIFACT,
                hint="delete it and rebuild the images from the release commit; do not rename it",
                details={"file": name, "directory": str(release_dir)},
            )


def _expected_asset_names(entries: Sequence[FirmwareInventoryEntry]) -> set[str]:
    """Return every file name the release directory may hold for *entries*."""

    names = {INDEX_FILENAME, NOTES_FILENAME, NOTICES_FILENAME}
    for entry in entries:
        stem = entry.path.stem
        names.add(f"{stem}.bin")
        names.add(f"{stem}.manifest.json")
        names.add(f"{stem}{PACKAGE_SUFFIX}")
    return names


def _require_expected_files(release_dir: Path, entries: Sequence[FirmwareInventoryEntry]) -> None:
    """Refuse a release directory holding anything but the selected boards' assets.

    A stray file is how a stale image, a second build of one board or a leftover
    from an earlier version reaches a release: the directory must hold exactly
    one ``.bin``, one sidecar and one package per selected board plus the three
    generated documents.
    """

    expected = _expected_asset_names(entries)
    unexpected = sorted(path.name for path in release_dir.iterdir() if path.name not in expected)
    if unexpected:
        raise FirmwareReleaseError(
            f"the release directory holds unexpected entries: {', '.join(unexpected)}",
            code=CODE_UNEXPECTED_FILE,
            hint=(
                "remove them and rerun, or delete the release directory so the script rebuilds "
                "it from the selected images"
            ),
            details={"unexpected": unexpected, "directory": str(release_dir)},
        )


def _sidecar_firmware_version(sidecar: Mapping[str, Any] | None) -> str | None:
    """Return the firmware version a sidecar records, or ``None`` when it names none."""

    if sidecar is None:
        return None
    top_level = sidecar.get("runtimeFirmwareVersion")
    if isinstance(top_level, str):
        return top_level
    version = sidecar.get("version")
    if isinstance(version, Mapping):
        inner = version.get("version")
        if isinstance(inner, str):
            return inner
    return None


def _require_release_versions(release_dir: Path, base_version: str) -> None:
    """Refuse an image whose file name or sidecar names another version.

    Both the published file name (``-<base>-`` segment) and the
    ``<stem>.manifest.json`` sidecar must carry the released version: a stale
    image whose name was right but whose sidecar describes an earlier build is
    exactly what the index generator would quote as the release identity.
    """

    segment = f"-{base_version}-"
    for image in sorted(release_dir.glob("*.bin")):
        parts = parse_firmware_filename(image.name)
        if (
            parts is None
            or parts.runtime_firmware_version != base_version
            or segment not in image.name
        ):
            raise FirmwareReleaseError(
                f"{image.name} does not carry the released version {base_version!r}",
                code=CODE_VERSION_MISMATCH,
                hint="rebuild the image from the release commit instead of reusing an older one",
                details={"file": image.name, "expected": base_version},
            )
        named = _sidecar_firmware_version(read_firmware_sidecar(image))
        if named != base_version:
            raise FirmwareReleaseError(
                f"{image.name}'s sidecar names version {named!r}, not {base_version!r}",
                code=CODE_VERSION_MISMATCH,
                hint=(
                    "the sidecar belongs to another build; rebuild the image from the "
                    "release commit"
                ),
                details={"file": image.with_suffix(".manifest.json").name, "named": named},
            )


def _require_notices(release_dir: Path, image_count: int) -> None:
    """Refuse a missing or short ``NOTICES.md``.

    The notice carries one table row per released image plus its two header
    rows; a short table means an image lacks its licence record and the release
    must not be published.
    """

    notices = release_dir / NOTICES_FILENAME
    if not notices.is_file() or notices.stat().st_size == 0:
        raise FirmwareReleaseError(
            f"{NOTICES_FILENAME} is missing or empty in {release_dir}",
            code=CODE_NOTICES_INCOMPLETE,
            hint="rerun the index generator without --check and inspect its output",
            details={"directory": str(release_dir)},
        )
    rows = sum(
        1 for line in notices.read_text(encoding="utf-8").splitlines() if line.startswith("| ")
    )
    expected = image_count + 2
    if rows != expected:
        raise FirmwareReleaseError(
            f"{NOTICES_FILENAME} has {rows} table rows, expected {expected} "
            f"for {image_count} image(s)",
            code=CODE_NOTICES_INCOMPLETE,
            hint="an image is missing its licence record; rebuild the release directory",
            details={"rows": rows, "expected": expected, "directory": str(release_dir)},
        )


def _remote_tag_commit(root: Path, tag: str) -> str | None:
    """Return the commit *tag* points at on ``origin``, or ``None`` when absent there.

    An annotated (signed) tag lists both the tag object and, under the ``^{}``
    ref, the commit it peels to; the peeled commit is what a local ``rev-list``
    compares equal to, so it wins when both lines are present.
    """

    result = _git(
        root, "ls-remote", "--tags", "origin", f"refs/tags/{tag}", f"refs/tags/{tag}^{{}}"
    )
    if result.returncode != 0:
        raise FirmwareReleaseError(
            f"git ls-remote origin failed: {result.stderr.strip() or 'no output'}",
            code=CODE_GIT_FAILED,
            hint="check the network and that origin names the public repository",
            details={"tag": tag, "returncode": result.returncode},
        )
    peeled: str | None = None
    direct: str | None = None
    for line in result.stdout.splitlines():
        if "\t" not in line:
            continue
        sha, ref = line.split("\t", 1)
        if ref == f"refs/tags/{tag}^{{}}":
            peeled = sha.strip()
        elif ref == f"refs/tags/{tag}":
            direct = sha.strip()
    return peeled or direct


def _push_tag(request: ReleaseRequest) -> None:
    """Push the signed tag to ``origin``, refusing a tag that names another commit.

    A tag already on ``origin`` at the same commit is left alone, so a rerun
    after a refused ``gh`` call continues where it stopped; a tag on ``origin``
    at any other commit is refused, because a published tag is immutable.
    """

    root = request.workspace_root
    tag = request.tag
    remote = _remote_tag_commit(root, tag)
    if remote is not None:
        local = _tag_commit(root, tag)
        if local is None or remote != local:
            raise FirmwareReleaseError(
                f"tag {tag!r} already exists on origin at {remote[:12]}, not at this commit",
                code=CODE_TAG_PUSHED_ELSEWHERE,
                hint="a published tag is immutable; check out its commit, or release a new version",
                details={"tag": tag, "remoteCommit": remote, "localCommit": local},
            )
        print(f"publish_firmware_release: {tag} is already on origin")
        return

    command = ["git", "push", "origin", f"refs/tags/{tag}"]
    if request.dry_run:
        _announce(command, dry_run=True)
        return
    result = _run(command, cwd=root)
    if result.returncode != 0:
        raise FirmwareReleaseError(
            f"pushing {tag} failed: {result.stderr.strip() or 'no output'}",
            code=CODE_GIT_FAILED,
            hint="check that origin accepts pushes from this checkout",
            details={"tag": tag, "returncode": result.returncode},
        )
    print(f"publish_firmware_release: pushed {tag}")


def _require_no_release(request: ReleaseRequest) -> None:
    """Refuse when the tag already carries a GitHub Release."""

    command = ["gh", "release", "view", request.tag]
    if request.dry_run:
        _announce(command, dry_run=True)
        return
    result = _run(command, cwd=request.workspace_root)
    if result.returncode == 0:
        raise FirmwareReleaseError(
            f"tag {request.tag!r} already has a GitHub Release",
            code=CODE_RELEASE_EXISTS,
            hint=(
                "a tag carries at most one release; inspect it with `gh release view`, and "
                "release a new version instead of reusing this one"
            ),
            details={"tag": request.tag},
        )


def release_asset_paths(release_dir: Path) -> list[Path]:
    """Return the files uploaded to the GitHub Release, in upload order.

    The raw ``.bin`` images come first (the fallback route), then the recommended
    ``.firmware.zip`` packages, then the single release-level ``NOTICES.md``.
    The sidecars travel inside their packages and are not separate assets.

    Args:
        release_dir: Directory holding the collected release assets.

    Returns:
        Sorted paths per group.
    """

    return [
        *sorted(release_dir.glob("*.bin")),
        *sorted(release_dir.glob(f"*{PACKAGE_SUFFIX}")),
        release_dir / NOTICES_FILENAME,
    ]


def _create_release(request: ReleaseRequest) -> None:
    """Create the GitHub Release for the pushed tag with the collected assets."""

    command = [
        "gh",
        "release",
        "create",
        request.tag,
        "--verify-tag",
        "--latest=false",
        "--title",
        f"Firmware {request.base_version}",
        "--notes-file",
        str(request.release_dir / NOTES_FILENAME),
        *(str(path) for path in release_asset_paths(request.release_dir)),
    ]
    if request.dry_run:
        _announce(command, dry_run=True)
        return
    result = _run(command, cwd=request.workspace_root)
    if result.returncode != 0:
        raise FirmwareReleaseError(
            f"gh release create {request.tag} failed: {result.stderr.strip() or 'no output'}",
            code=CODE_GITHUB_FAILED,
            hint="the tag is pushed; fix the gh error and rerun to create the release",
            details={"tag": request.tag, "returncode": result.returncode},
        )
    print(f"publish_firmware_release: created the release for {request.tag}")


def _publish(request: ReleaseRequest, boards: Sequence[BoardSpec]) -> list[FirmwareInventoryEntry]:
    """Run every step from the clean-tree check to the created release.

    Args:
        request: The resolved run inputs.
        boards: The boards to build, in catalog order.

    Returns:
        The selected image per board, in catalog order.

    Raises:
        FirmwareReleaseError: On the first refusal, with the tag unpushed
            unless the refusal happens after the push.
    """

    _require_clean_tree(request.workspace_root)
    _ensure_tag(request, dry_run=request.dry_run)
    if not request.skip_build:
        for board in boards:
            _build_board(request.workspace_root, board.slug, request.firmware_dir)

    inventory = list_firmware_inventory(publish_root=request.firmware_dir)
    entries: list[FirmwareInventoryEntry] = []
    for board in boards:
        entry = select_image(inventory, board.slug, request.base_version)
        if entry is None:
            raise FirmwareReleaseError(
                f"no image for board {board.slug!r} in {request.firmware_dir}",
                code=CODE_IMAGE_MISSING,
                hint="run without --skip-build, or build the board into --firmware-dir first",
                details={"board": board.slug, "firmwareDir": str(request.firmware_dir)},
            )
        entries.append(entry)

    collect_release_assets(entries, request.release_dir)
    _run_index_generator(request)
    _require_no_dev_artifacts(request.release_dir)
    _require_expected_files(request.release_dir, entries)
    _require_release_versions(request.release_dir, request.base_version)
    _require_notices(request.release_dir, len(entries))

    _push_tag(request)
    _require_no_release(request)
    _create_release(request)
    return entries


def _resolve_request(args: argparse.Namespace) -> ReleaseRequest:
    """Return the run inputs described by *args*, refusing what cannot be resolved.

    The release version and tag come from ``release.json`` in the current
    checkout; the asset base URL is derived from the ``origin`` remote unless
    ``--base-url`` names one, and a non-GitHub remote is refused rather than
    guessed.
    """

    root = Path.cwd().resolve()
    manifest = _load_manifest(root)
    tag = args.tag or f"{TAG_PREFIX}{manifest.release_version}"
    _require_tag_parity(tag, manifest)
    base_version = manifest.release_version

    firmware_dir = (args.firmware_dir or root / "dist" / "firmware").resolve()
    release_dir = (args.release_dir or root / "dist" / f"release-{base_version}").resolve()

    base_url = (args.base_url or "").strip()
    if not base_url:
        remote = _git_output(root, "remote", "get-url", "origin")
        derived = parse_remote_base_url(remote, tag)
        if derived is None:
            raise FirmwareReleaseError(
                f"origin remote {remote!r} is not a GitHub remote",
                code=CODE_REMOTE_UNRECOGNISED,
                hint=("pass --base-url https://github.com/<owner>/<repo>/releases/download/<tag>"),
                details={"remote": remote},
            )
        base_url = derived

    return ReleaseRequest(
        workspace_root=root,
        tag=tag,
        base_version=base_version,
        firmware_dir=firmware_dir,
        release_dir=release_dir,
        base_url=base_url,
        checkout=bool(args.checkout),
        skip_build=bool(args.skip_build),
        dry_run=bool(args.dry_run),
        release_manifest=manifest,
    )


def _print_follow_ups(request: ReleaseRequest, entries: Sequence[FirmwareInventoryEntry]) -> None:
    """Print the two steps the script leaves to the maintainer."""

    package_url = f"{request.base_url}/{entries[0].path.stem}{PACKAGE_SUFFIX}"
    print("")
    print("Remaining manual steps:")
    print(
        "  1. Set releasedAtUtc in "
        f"{RELEASE_MANIFEST_DEFAULT_PATH} to the upload time, commit it with a signed"
    )
    print("     commit and push.")
    print("  2. Check the release from outside:")
    print(f"       uv run mo fw import --url {package_url} --firmware-dir /tmp/fw-check")
    print("       uv run mo fw list --firmware-dir /tmp/fw-check --json")
    print(f"     and confirm hasManifest is true, the version is {request.base_version} and the")
    print("     package list is non-empty.")


def _build_parser() -> argparse.ArgumentParser:
    """Return the command-line parser for one publish run."""

    parser = argparse.ArgumentParser(
        prog="publish_firmware_release",
        description="Publish one firmware release from a checkout at its firmware-v* tag.",
    )
    parser.add_argument(
        "--tag",
        default=None,
        help=(
            "tag to release, firmware-v<version> (default: the tag release.json names, "
            "or firmware-v<releaseVersion>)"
        ),
    )
    parser.add_argument(
        "--checkout",
        action="store_true",
        help="detach the checkout at the tag before building; the tag must already exist",
    )
    parser.add_argument(
        "--skip-build",
        action="store_true",
        help="reuse the images already in --firmware-dir instead of building every board",
    )
    parser.add_argument(
        "--firmware-dir",
        type=Path,
        default=None,
        help="publish root the boards are built into (default: dist/firmware)",
    )
    parser.add_argument(
        "--release-dir",
        type=Path,
        default=None,
        help="directory the release assets are collected in (default: dist/release-<base>)",
    )
    parser.add_argument(
        "--base-url",
        default=None,
        help=(
            "absolute https:// prefix of the asset URLs (default: derived from the origin "
            "remote and the tag)"
        ),
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help=(
            "perform every local step and print the tag creation, push and gh commands "
            "instead of running them"
        ),
    )
    return parser


def _report(error: FirmwareReleaseError) -> int:
    """Print *error* as one ``<code>: <message>`` line plus hint/details, return its code."""

    print(f"publish_firmware_release: {error.code}: {error.message}", file=sys.stderr)
    if error.hint:
        print(f"publish_firmware_release: hint: {error.hint}", file=sys.stderr)
    if error.details:
        print(
            f"publish_firmware_release: {json.dumps(error.details, sort_keys=True)}",
            file=sys.stderr,
        )
    return error.exit_code


def main(argv: Sequence[str] | None = None) -> int:
    """Publish one firmware release and return the process exit code.

    Args:
        argv: Command-line arguments after the program name; ``None`` reads
            ``sys.argv[1:]``.

    Returns:
        ``0`` when the release was created (or a dry run completed), ``1`` on the
        first refusal.
    """

    args = _build_parser().parse_args(argv)
    try:
        request = _resolve_request(args)
        boards = load_boards(request.workspace_root)
        entries = _publish(request, boards)
    except FirmwareReleaseError as error:
        return _report(error)

    if request.dry_run:
        print("publish_firmware_release: dry run complete; nothing was pushed or published")
        return 0
    print(f"publish_firmware_release: published {request.tag} with {len(entries)} image(s)")
    _print_follow_ups(request, entries)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
