"""Release constituents and the committed firmware release records.

The firmware release version is decided in the development repository: a release is
published from the repository that holds the device source, and the published tree
only receives the records it was prepared with. This module is the single place that
answers the two questions that decision rests on, so the version preparation and
any other release tooling cannot disagree:

- **which constituents describe the device source** —
  :func:`collect_release_constituents` resolves one constituent set per catalog board,
  exactly as a build of that board would freeze it;
- **whether the committed records cover that source** —
  :func:`records_cover_source` compares the five release constituents of
  ``runtime_lineage.json`` and :func:`fold_release_records` writes the release record
  into ``runtime_lineage.json`` and ``latest_versions.json`` (the published tree no
  longer computes its own version);
- **whether a change since the last tag earns a release, and how strong** —
  :func:`is_release_relevant_path` names the paths whose content shapes a released
  image and :func:`device_change_severity` derives the bump from the content difference
  between a firmware tag and ``HEAD``, never from a commit range (the published history
  is squashed, so a range would count old private commits again).

Everything here is pure apart from the read-only git queries in
:func:`device_change_severity`; writing the registries stays with the caller.
"""

from __future__ import annotations

import copy
import json
import os
import subprocess
from collections.abc import Mapping
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from micro_otter.config import resolve_micropython_root

from .board_registry import BOARD_CATALOG_DEFAULT_PATH, load_board_catalog
from .staleness import collect_current_constituent_versions
from .target_context import resolve_target_package_context_for_board
from .version_identity import (
    COMMIT_PREFIX_RE,
    COMMIT_TYPE_TO_BUMP,
    VersionSource,
    classify_changed_file,
    format_full_firmware_version,
    resolve_micropython_version,
)
from .version_registry import (
    VersionRegistryError,
    add_lineage_entry_for_target,
    apply_bump_level,
    make_target_key,
    normalize_latest_versions,
    update_latest_version,
)
from .version_semver import VERSION_RE, try_parse_version, version_sort_key

__all__ = [
    "DEVICE_ROOT_REL",
    "MICROPYTHON_PIN_REL",
    "RELEASE_BUILD_PATHS",
    "RELEASE_CONSTITUENT_FIELDS",
    "ReleaseRecordsError",
    "apply_release_bump",
    "collect_release_constituents",
    "constituent_mismatches",
    "device_change_severity",
    "fold_release_records",
    "is_release_relevant_path",
    "records_cover_source",
    "resolve_release_micropython_version",
]

DEVICE_ROOT_REL = Path("src/micro_otter/nodes/device")
"""Device tree relative to the workspace root, the same root a build stages from."""

MICROPYTHON_PIN_REL = Path("deploy/toolchain/versions.env")
"""Toolchain pin file carrying the released ``MICROPYTHON_VERSION``."""

RELEASE_BUILD_PATHS: tuple[str, ...] = (
    "src/micro_otter/tools/firmware_compile/",
    "tools/publish_firmware_release.py",
)
"""Paths that shape a released image without living in the device tree.

The compile backend decides what a build freezes (staging, the compile command, the
packaging mode) and the publish script decides what the release uploads, so a change to
either alters the released bytes even though no device source file moved. The version
classifier :func:`...version_identity.classify_changed_file` stays device-only: the
host-side device-version hook bumps device manifests and must not react to build code.
"""

RELEASE_CONSTITUENT_FIELDS = (
    "micropythonVersion",
    "runtimeSourceVersion",
    "deviceToolsVersion",
    "nodePackages",
    "runtimeAssetsVersion",
)
"""The five constituents that describe released firmware content.

``addonPackages`` and ``packageVariants`` are deliberately absent: add-ons are the
local user's installed packages, never released content, and the identity comparison
uses the same field set as
:func:`...version_registry.next_firmware_version_for_target`.
"""

MICROPYTHON_VERSION_ENV = "MICROPYTHON_VERSION"

_SEVERITY_RANK: dict[str, int] = {"patch": 0, "minor": 1, "major": 2}


def is_release_relevant_path(path: str) -> bool:
    """Return whether a change to *path* can change the content of a released image.

    True for the device and payload roots an image is staged from — the same paths
    :func:`...version_identity.classify_changed_file` accepts — and for
    :data:`RELEASE_BUILD_PATHS`, the build and publish code that decides what the image
    contains. Documentation, tests, the web app and the release index generator are not
    release-relevant, so a change to them never earns a firmware release.
    """

    normalized = path.replace("\\", "/")
    if classify_changed_file(normalized) != "other":
        return True
    return any(
        normalized == candidate or normalized.startswith(candidate)
        for candidate in RELEASE_BUILD_PATHS
    )


class ReleaseRecordsError(ValueError):
    """Raised when release constituents or a release record cannot be resolved."""


def _line_tokens(text: str) -> dict[str, str]:
    """Return ``KEY=VALUE`` pairs from a shell-style pin file.

    Lines without ``=`` and comment lines are skipped; surrounding quotes are stripped
    so an operator can write ``KEY="1.27.0"`` in the file.
    """

    values: dict[str, str] = {}
    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        token = value.split("#", 1)[0].strip().strip('"').strip("'")
        values[key.strip()] = token
    return values


def _pin_micropython_version(pin_path: Path) -> str | None:
    """Return the validated ``MICROPYTHON_VERSION`` from *pin_path*, or ``None``."""

    try:
        text = pin_path.read_text(encoding="utf-8")
    except OSError:
        return None
    raw = _line_tokens(text).get(MICROPYTHON_VERSION_ENV)
    if not raw:
        return None
    stripped = raw.lstrip("v")
    return stripped if VERSION_RE.match(stripped) else None


def resolve_release_micropython_version(workspace_root: Path) -> str:
    """Return the MicroPython version a release of *workspace_root* targets.

    Order: ``MICROPYTHON_VERSION`` in the environment (a leading ``v`` stripped, a
    malformed value ignored rather than trusted), then the pin in
    ``deploy/toolchain/versions.env``, then the MicroPython checkout the build would
    use. Resolution therefore needs no checkout once the pin is set, which is what
    lets release tooling run on a machine that only holds the repository.
    """

    env_value = os.environ.get(MICROPYTHON_VERSION_ENV, "").strip()
    if env_value:
        stripped = env_value.lstrip("v")
        if VERSION_RE.match(stripped):
            return stripped

    pinned = _pin_micropython_version(workspace_root / MICROPYTHON_PIN_REL)
    if pinned is not None:
        return pinned

    return resolve_micropython_version(resolve_micropython_root(workspace_root))


def collect_release_constituents(
    workspace_root: Path,
    *,
    runtime_id: str = "general",
) -> dict[str, dict[str, Any]]:
    """Return ``target_key → constituents`` for every board in the catalog.

    Each board is resolved with the capability context staging would build with, so
    a variant selection is the effective one and the recorded constituents match what
    an image of that board freezes. A board whose constituents cannot be resolved
    raises :class:`ReleaseRecordsError`: a release record with a guessed constituent
    would silently mis-describe the image.
    """

    device_root = workspace_root / DEVICE_ROOT_REL
    micropython_version = resolve_release_micropython_version(workspace_root)
    catalog = load_board_catalog(workspace_root / BOARD_CATALOG_DEFAULT_PATH)

    constituents_by_target: dict[str, dict[str, Any]] = {}
    for spec in catalog:
        target_key = make_target_key(spec.slug, runtime_id)
        context = resolve_target_package_context_for_board(
            workspace_root=workspace_root,
            device_root=device_root,
            runtime_id=runtime_id,
            board=spec.slug,
        )
        constituents = collect_current_constituent_versions(
            device_root=device_root,
            runtime_id=runtime_id,
            micropython_version=micropython_version,
            context=context,
        )
        if constituents is None:
            raise ReleaseRecordsError(
                f"Cannot resolve firmware constituents for target {target_key!r}"
            )
        constituents_by_target[target_key] = constituents
    return constituents_by_target


def _format_constituent_value(value: Any) -> str:
    """Return a stable, readable rendering of one constituent value."""

    if isinstance(value, str):
        return value
    return json.dumps(value, sort_keys=True)


def constituent_mismatches(
    entry: Mapping[str, Any] | None,
    current: Mapping[str, Any],
) -> list[str]:
    """Return one message per release constituent *entry* does not match *current*.

    A missing or non-object *entry* yields a single "no lineage entry" message, so a
    target the records never covered reads as uncovered rather than as matching.
    """

    if not isinstance(entry, Mapping):
        return ["no lineage entry"]
    mismatches: list[str] = []
    for field in RELEASE_CONSTITUENT_FIELDS:
        recorded = entry.get(field)
        actual = current.get(field)
        if recorded != actual:
            mismatches.append(
                f"{field}: recorded {_format_constituent_value(recorded)}, "
                f"current {_format_constituent_value(actual)}"
            )
    return mismatches


def records_cover_source(
    lineage: Mapping[str, Any],
    version: str,
    constituents: Mapping[str, Mapping[str, Any]],
) -> list[str]:
    """Return one line per uncovered constituent: empty means the records cover *version*.

    Every target key in *constituents* needs a lineage entry at *version* whose five
    release constituents equal the current ones; each differing field contributes a
    ``"<target_key> <field>: recorded <x>, current <y>"`` line.
    """

    lineage_map = lineage.get("lineage", {}) if isinstance(lineage, Mapping) else {}
    if not isinstance(lineage_map, Mapping):
        lineage_map = {}

    lines: list[str] = []
    for target_key in sorted(constituents):
        target_lineage = lineage_map.get(target_key)
        entry = target_lineage.get(version) if isinstance(target_lineage, Mapping) else None
        for mismatch in constituent_mismatches(entry, constituents[target_key]):
            lines.append(f"{target_key} {mismatch}")
    return lines


def _utc_now_iso() -> str:
    """Return the current UTC instant as ISO-8601 with a ``Z`` suffix."""

    return datetime.now(UTC).isoformat().replace("+00:00", "Z")


def _newest_lineage_entry(target_lineage: Mapping[str, Any]) -> Mapping[str, Any] | None:
    """Return the newest semver-keyed entry of *target_lineage*, or ``None``."""

    keyed = [
        key for key in target_lineage if isinstance(key, str) and try_parse_version(key) is not None
    ]
    if not keyed:
        return None
    entry = target_lineage[max(keyed, key=version_sort_key)]
    return entry if isinstance(entry, Mapping) else None


def _split_target_key(target_key: str) -> tuple[str, str]:
    """Split ``<boardId>-<runtimeId>`` into its two components."""

    board_id, separator, runtime_id = target_key.rpartition("-")
    if not separator or not board_id or not runtime_id:
        raise ReleaseRecordsError(f"target key {target_key!r} must be '<boardId>-<runtimeId>'")
    return board_id, runtime_id


def _release_lineage_entry(
    base: Mapping[str, Any] | None,
    current: Mapping[str, Any],
    *,
    kind: str,
    created_at_utc: str,
) -> dict[str, Any]:
    """Return the lineage entry a release record carries for one target.

    The shape is copied from *base* — the newest existing entry of the same target,
    when there is one — so a release entry keeps whatever optional keys the lineage
    already uses, while the release constituents, the release channel and the kind are
    written from this release. Build-only provenance (``gitSource``,
    ``versionSource``) is dropped: it describes a build, and this record is written
    before the tag exists. ``contentHash`` stays ``null`` for the same reason — the
    release index names the hash of the bytes it publishes.
    """

    entry: dict[str, Any] = copy.deepcopy(dict(base)) if base is not None else {}
    entry.pop("gitSource", None)
    entry.pop("versionSource", None)

    entry["micropythonVersion"] = current.get("micropythonVersion")
    entry["runtimeSourceVersion"] = current.get("runtimeSourceVersion")
    entry["deviceToolsVersion"] = current.get("deviceToolsVersion")
    entry["nodePackages"] = dict(current.get("nodePackages") or {})

    runtime_assets_version = current.get("runtimeAssetsVersion")
    if runtime_assets_version is None:
        entry.pop("runtimeAssetsVersion", None)
    else:
        entry["runtimeAssetsVersion"] = runtime_assets_version

    for optional_key in ("addonPackages", "packageVariants"):
        if optional_key in entry:
            entry[optional_key] = dict(current.get(optional_key) or {})

    entry["contentHash"] = None
    entry["channel"] = "release"
    entry["kind"] = kind
    entry["createdAtUtc"] = created_at_utc
    return entry


def _release_latest_channel_entry(
    current: Mapping[str, Any],
    *,
    board_id: str,
    runtime_id: str,
    version: str,
    updated_at_utc: str,
) -> dict[str, Any]:
    """Return the ``channels.release`` entry for one target at *version*.

    ``versionSource`` is ``git-release-tag``: a build of the published tag resolves
    exactly this version from exactly these sources, so the committed baseline and the
    build agree. ``contentHash`` stays ``null`` until a build records the hash of the
    bytes it produced. The latest-versions channel schema has no ``kind`` field, so
    the release kind travels in the lineage entry only.
    """

    micropython_version = str(current.get("micropythonVersion"))
    return {
        "version": version,
        "fullVersion": format_full_firmware_version(
            micropython_version=micropython_version,
            board_id=board_id,
            runtime_id=runtime_id,
            runtime_firmware_version=version,
        ),
        "contentHash": None,
        "micropythonVersion": micropython_version,
        "versionSource": VersionSource.GIT_RELEASE_TAG.value,
        "updatedAtUtc": updated_at_utc,
    }


def _same_channel_claim(left: Mapping[str, Any], right: Mapping[str, Any]) -> bool:
    """Return whether two latest-versions channel entries claim the same release.

    ``updatedAtUtc`` is ignored: it records when the claim was written, not what the
    claim says, so a repeated identical fold must not keep moving it.
    """

    def without_timestamp(entry: Mapping[str, Any]) -> dict[str, Any]:
        return {key: value for key, value in entry.items() if key != "updatedAtUtc"}

    return without_timestamp(left) == without_timestamp(right)


def _release_entry_covers(
    entry: Mapping[str, Any],
    current: Mapping[str, Any],
    *,
    kind: str,
) -> bool:
    """Return whether *entry* is already the release record *current* asks for."""

    if entry.get("channel") != "release" or entry.get("kind") != kind:
        return False
    return not constituent_mismatches(entry, current)


def fold_release_records(
    lineage: Mapping[str, Any],
    latest_versions: Mapping[str, Any],
    version: str,
    constituents: Mapping[str, Mapping[str, Any]],
    *,
    kind: str,
    created_at_utc: str | None = None,
) -> tuple[dict[str, Any], dict[str, Any]]:
    """Return ``(lineage, latest_versions)`` with the release record for *version* folded in.

    Pure: the inputs are never mutated. The lineage entry of each target is appended
    through :func:`...version_registry.add_lineage_entry_for_target`, so a conflicting
    entry at the same version still hits the immutability guard. A re-run with equal
    inputs is a byte-for-byte no-op: an existing release entry at *version* whose five
    release constituents match is kept exactly as written — its ``createdAtUtc``
    included — and a latest-versions entry already naming the same release keeps its
    ``updatedAtUtc``, so re-running the prepare command never churns the records.
    *kind* is ``stable`` or ``prerelease`` and is carried in the lineage entry, the
    only record whose schema can hold it.
    """

    timestamp = created_at_utc or _utc_now_iso()

    lineage_payload = copy.deepcopy(dict(lineage))
    if not isinstance(lineage_payload.get("lineage"), dict):
        lineage_payload["lineage"] = {}
    lineage_payload["schemaVersion"] = 3

    latest_payload = copy.deepcopy(dict(latest_versions))
    if latest_payload.get("schemaVersion") != 2:
        latest_payload = normalize_latest_versions(latest_payload)
    latest_payload["schemaVersion"] = 2
    if not isinstance(latest_payload.get("targets"), dict):
        latest_payload["targets"] = {}

    for target_key in sorted(constituents):
        current = constituents[target_key]
        board_id, runtime_id = _split_target_key(target_key)

        target_lineage = lineage_payload["lineage"].setdefault(target_key, {})
        existing_entry = target_lineage.get(version)
        if isinstance(existing_entry, Mapping) and _release_entry_covers(
            existing_entry, current, kind=kind
        ):
            entry: dict[str, Any] = copy.deepcopy(dict(existing_entry))
        else:
            entry = _release_lineage_entry(
                _newest_lineage_entry(target_lineage),
                current,
                kind=kind,
                created_at_utc=timestamp,
            )
        try:
            add_lineage_entry_for_target(lineage_payload, target_key, version, entry)
        except VersionRegistryError as exc:
            raise ReleaseRecordsError(str(exc)) from exc

        existing_target = latest_payload["targets"].get(target_key)
        channels: dict[str, Any] = {}
        if isinstance(existing_target, Mapping):
            existing_channels = existing_target.get("channels")
            if isinstance(existing_channels, Mapping):
                channels = copy.deepcopy(dict(existing_channels))
        claim = _release_latest_channel_entry(
            current,
            board_id=board_id,
            runtime_id=runtime_id,
            version=version,
            updated_at_utc=timestamp,
        )
        previous_claim = channels.get("release")
        if isinstance(previous_claim, Mapping) and _same_channel_claim(previous_claim, claim):
            claim = copy.deepcopy(dict(previous_claim))
        channels["release"] = claim
        update_latest_version(
            latest_payload,
            target_key,
            {"boardId": board_id, "runtimeId": runtime_id, "channels": channels},
        )

    return lineage_payload, latest_payload


def apply_release_bump(version: str, severity: str) -> str:
    """Return *version* bumped by *severity* (``major``, ``minor`` or ``patch``).

    Delegates to :func:`...version_registry.apply_bump_level` so a release bump and a
    build's next version follow one rule.
    """

    return apply_bump_level(version, severity)


def _run_git(root: Path, *args: str) -> str | None:
    """Run a git command in *root*, returning stripped stdout, or ``None`` on failure."""

    try:
        result = subprocess.run(
            ["git", *args],
            cwd=str(root),
            capture_output=True,
            text=True,
            timeout=10,
        )
    except (OSError, subprocess.TimeoutExpired):
        return None
    if result.returncode != 0:
        return None
    return result.stdout.strip()


def _subject_severity(subject: str) -> str:
    """Return the bump severity a subject asks for: ``major``, ``minor`` or ``patch``.

    A breaking marker (``!`` before the colon) is major, a ``feat`` subject is minor,
    every other subject is patch.
    """

    match = COMMIT_PREFIX_RE.match(subject.strip())
    if not match:
        return "patch"
    if match.group("breaking"):
        return "major"
    return COMMIT_TYPE_TO_BUMP.get(match.group("type").lower(), "patch")


def _max_severity(current: str | None, candidate: str) -> str:
    """Return the higher of *current* and *candidate* severity."""

    if current is None:
        return candidate
    return current if _SEVERITY_RANK[current] >= _SEVERITY_RANK[candidate] else candidate


def _pin_from_text(text: str | None) -> str | None:
    """Return the ``MICROPYTHON_VERSION`` token from *text*, or ``None``."""

    if not text:
        return None
    return _line_tokens(text).get(MICROPYTHON_VERSION_ENV)


def _pin_changed(root: Path, since_ref: str) -> bool:
    """Return whether ``MICROPYTHON_VERSION`` changed between *since_ref* and ``HEAD``."""

    rel = MICROPYTHON_PIN_REL.as_posix()
    before = _run_git(root, "show", f"{since_ref}:{rel}")
    after = _run_git(root, "show", f"HEAD:{rel}")
    return _pin_from_text(before) != _pin_from_text(after)


def _changed_release_paths(root: Path, since_ref: str) -> list[str]:
    """Return release-relevant paths whose content differs between *since_ref* and ``HEAD``.

    Called only by :func:`device_change_severity`. Rename detection is off so a moved
    file shows up under both names; the content comparison is the whole point, because
    the published history is squashed and a commit range cannot say what is new.
    """

    listed = _run_git(root, "diff", "--name-only", "--no-renames", since_ref, "HEAD")
    if listed is None:
        raise ReleaseRecordsError(f"Cannot read git history since {since_ref!r} in {root}")
    changed: list[str] = []
    for raw_line in listed.splitlines():
        path = raw_line.strip()
        if path and is_release_relevant_path(path):
            changed.append(path)
    return changed


def _path_severity(root: Path, since_ref: str, path: str) -> str | None:
    """Return the highest subject severity of the commits that produced *path*'s content.

    Called only by :func:`device_change_severity`. Of the commits in
    ``<since_ref>..HEAD`` that touch *path*, only those whose copy of the file equals
    the one in ``HEAD`` count: an earlier commit the file has moved past describes
    superseded content, not the change being released. A path deleted in ``HEAD`` has
    no blob to compare, so the newest commit touching it — the deletion — speaks for
    it. Returns ``None`` when no commit can be attributed, so the caller keeps the
    patch severity the content difference itself earns.
    """

    listed = _run_git(root, "log", "--format=%H", f"{since_ref}..HEAD", "--", path)
    if listed is None:
        return None
    commits = listed.split()
    if not commits:
        return None
    head_blob = _run_git(root, "rev-parse", f"HEAD:{path}")
    if head_blob is None:
        candidates = commits[:1]
    else:
        candidates = [
            commit
            for commit in commits
            if _run_git(root, "rev-parse", f"{commit}:{path}") == head_blob
        ]
        if not candidates:
            candidates = commits[:1]

    severity: str | None = None
    for commit in candidates:
        subject = _run_git(root, "log", "-1", "--format=%s", commit)
        if subject is not None:
            severity = _max_severity(severity, _subject_severity(subject))
    return severity


def device_change_severity(workspace_root: Path, since_ref: str) -> str | None:
    """Return the bump severity of the release-relevant change since *since_ref*.

    Compares the content of ``HEAD`` with *since_ref* instead of listing the commits in
    ``<since_ref>..HEAD``. The published history is squashed, so the private commits of
    an earlier publication are no ancestors of a firmware tag, and a commit range would
    count them again on every later release; content that equals *since_ref* is no
    change at all, whatever produced it. Only paths :func:`is_release_relevant_path`
    accepts take part.

    Each changed path asks :func:`_path_severity` for the subject severity of the
    commits that produced its current content — ``!`` → major, ``feat`` → minor, else
    patch — and the highest wins, with a patch at minimum for the content difference.
    A ``MICROPYTHON_VERSION`` change in the toolchain pin since *since_ref* raises the
    result to at least minor, because the pin is a constituent of every image. Returns
    ``None`` when no release-relevant content differs from *since_ref*.

    Raises:
        ReleaseRecordsError: When *since_ref* cannot be read from the repository.
    """

    changed = _changed_release_paths(workspace_root, since_ref)

    severity: str | None = None
    for path in changed:
        path_severity = _path_severity(workspace_root, since_ref, path) or "patch"
        severity = _max_severity(severity, path_severity)

    if _pin_changed(workspace_root, since_ref):
        severity = _max_severity(severity or "patch", "minor")

    return severity
