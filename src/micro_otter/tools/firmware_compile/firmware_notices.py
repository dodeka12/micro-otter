# Copyright (c) 2025 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only
"""Licence recognition and redistribution notices for firmware images.

The notice writer is deliberately independent of any build backend: provenance
arrives as data and this module only knows how to lay a notice out and how to
recognise a licence from its own wording. A second backend supplies its own
component list through the seam; no adapter is imported here at runtime.
"""

from __future__ import annotations

import json
import os
import re
import tempfile
from collections.abc import Mapping
from datetime import UTC, datetime
from functools import cache
from pathlib import Path
from typing import TYPE_CHECKING, Any

from micro_otter import __version__

from .local_firmware import parse_firmware_filename

if TYPE_CHECKING:  # pragma: no cover - typing only, keeps adapters out of this module
    from .backends.base import PlatformProvenance

__all__ = [
    "NOTICES_MEMBER",
    "NOTICES_SUFFIX",
    "PROVENANCE_KEY",
    "NoticeRenderError",
    "identify_license",
    "image_notice_text",
    "license_text_for",
    "provenance_payload",
    "render_image_notice",
    "render_release_notices",
    "write_image_notice",
]

NOTICES_SUFFIX = ".NOTICES.md"
"""Suffix of the notice written beside a published image."""

NOTICES_MEMBER = "NOTICES.md"
"""Name of the notice member inside a ``.firmware.zip``."""

PROVENANCE_KEY = "provenance"
"""Top-level sidecar key carrying the backend's licence facts."""

REPOSITORY_URL = "https://github.com/dodeka12/micro-otter"
"""GPL-3.0 corresponding-source location.

A literal because Python cannot import the TypeScript ``PROJECT_LINKS`` module.
"""

_LICENSES_DIR = Path(__file__).resolve().parent / "notices" / "licenses"
"""Directory holding the wheel's byte-for-byte canonical licence copies."""

_SPDX_RE = re.compile(r"SPDX-License-Identifier:\s*([A-Za-z0-9.+-]+)")
"""Match an explicit machine-readable SPDX tag anywhere in a licence text."""

_LICENSE_MARKERS: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("Apache-2.0", ("Apache License", "Version 2.0")),
    ("MIT", ("Permission is hereby granted, free of charge",)),
    ("BSD-3-Clause", ("Redistributions of source code", "endorse or promote")),
    ("GPL-3.0-only", ("GNU GENERAL PUBLIC LICENSE", "Version 3")),
    ("GPL-2.0-only", ("GNU GENERAL PUBLIC LICENSE", "Version 2")),
)
"""Ordered markers; the first family whose every phrase appears wins.

MicroPython's ``LICENSE`` is an MIT text followed by a directory map naming
Apache-2.0 and BSD-3-Clause subdirectories, so ``MIT`` must precede the GPL pair
and the Apache marker is a two-phrase pair rather than the shorter name alone.
"""


class NoticeRenderError(ValueError):
    """Raised when a notice cannot be rendered without inventing a licence text."""


def identify_license(text: str) -> str | None:
    """Return the SPDX identifier *text* identifies, or ``None`` when it matches none.

    An explicit ``SPDX-License-Identifier:`` line wins over the wording markers.
    Only ESP-IDF's ``COPYING.picolibc`` carries that tag today, so it is a
    shortcut; the ordered marker table is the mechanism. An unrecognised text is
    never guessed from a component name: the caller quotes it verbatim and labels
    it as unidentified.
    """

    spdx = _SPDX_RE.search(text)
    if spdx is not None:
        return spdx.group(1)

    for identifier, markers in _LICENSE_MARKERS:
        if all(marker in text for marker in markers):
            return identifier
    return None


@cache
def license_text_for(spdx: str) -> str:
    """Return the canonical text for *spdx*, cached for the process lifetime.

    Raises:
        NoticeRenderError: when the id is not a safe file name or no canonical
            copy ships in the wheel. A new backend therefore either gets a
            covered licence for free or is forced to add its text exactly once.
    """

    if not re.fullmatch(r"[A-Za-z0-9.+-]+", spdx or ""):
        raise NoticeRenderError(f"cannot map licence id {spdx!r} to a canonical text file")
    path = _LICENSES_DIR / f"{spdx}.txt"
    try:
        return path.read_text(encoding="utf-8")
    except OSError as error:
        raise NoticeRenderError(
            f"no canonical licence text ships for {spdx!r} (expected {path.name})"
        ) from error


def _unknown(value: Any) -> str:
    """Return *value* as text, or ``unknown`` when it is absent or empty."""

    if value is None:
        return "unknown"
    text = str(value).strip()
    return text or "unknown"


def _mapping(value: Any) -> Mapping[str, Any]:
    """Return *value* when it is a mapping, else an empty mapping."""

    return value if isinstance(value, Mapping) else {}


def _generated_at() -> str:
    """Return the current UTC instant as an ISO-8601 string."""

    return datetime.now(UTC).isoformat().replace("+00:00", "Z")


def provenance_payload(provenance: PlatformProvenance) -> dict[str, Any]:
    """Return the sidecar-ready record of *provenance*.

    No licence *texts* are recorded: the sidecar stays small, and a later render
    falls back to the canonical copies shipped in the wheel. A component's
    licence is identified from the text the backend read, never from its name.
    """

    components: list[dict[str, Any]] = []
    for component in provenance.components:
        license_text = getattr(component, "license_text", None)
        components.append(
            {
                "name": _unknown(getattr(component, "name", None)),
                "version": getattr(component, "version", None),
                "covers": _unknown(getattr(component, "covers", None)),
                "copyright": getattr(component, "copyright", None),
                "license": identify_license(license_text) if license_text else None,
                "licenseFile": getattr(component, "license_file", None),
                "licenseSha256": getattr(component, "license_sha256", None),
                "modificationNote": getattr(component, "modification_note", None),
                "sourceUrl": getattr(component, "source_url", None),
            }
        )
    return {
        "backendId": _unknown(provenance.backend_id),
        "platformName": _unknown(provenance.platform_name),
        "platformVersion": provenance.platform_version,
        "warnings": list(provenance.warnings),
        "components": components,
    }


def _records_from_provenance(provenance: PlatformProvenance) -> list[dict[str, Any]]:
    """Return component records carrying the backend's own verbatim licence text."""

    records: list[dict[str, Any]] = []
    for component in provenance.components:
        license_text = getattr(component, "license_text", None)
        records.append(
            {
                "name": _unknown(getattr(component, "name", None)),
                "version": getattr(component, "version", None),
                "covers": _unknown(getattr(component, "covers", None)),
                "copyright": getattr(component, "copyright", None),
                "license": identify_license(license_text) if license_text else None,
                "licenseFile": getattr(component, "license_file", None),
                "licenseSha256": getattr(component, "license_sha256", None),
                "modificationNote": getattr(component, "modification_note", None),
                "sourceUrl": getattr(component, "source_url", None),
                "licenseText": license_text,
                "textOrigin": "toolchain",
            }
        )
    return records


def _records_from_manifest(manifest: Mapping[str, Any]) -> list[dict[str, Any]]:
    """Return component records from the sidecar's facts, without licence texts."""

    provenance = _mapping(manifest.get(PROVENANCE_KEY))
    raw_components = provenance.get("components")
    if not isinstance(raw_components, list):
        return []
    records: list[dict[str, Any]] = []
    for raw in raw_components:
        component = _mapping(raw)
        if not component:
            continue
        records.append(
            {
                "name": _unknown(component.get("name")),
                "version": component.get("version"),
                "covers": _unknown(component.get("covers")),
                "copyright": component.get("copyright"),
                "license": component.get("license"),
                "licenseFile": component.get("licenseFile"),
                "licenseSha256": component.get("licenseSha256"),
                "modificationNote": component.get("modificationNote"),
                "sourceUrl": component.get("sourceUrl"),
                "licenseText": None,
                "textOrigin": "sidecar",
            }
        )
    return records


def _component_text(record: Mapping[str, Any]) -> str | None:
    """Return the verbatim text a record carries, loading the canonical copy if needed."""

    literal = record.get("licenseText")
    if isinstance(literal, str) and literal.strip():
        return literal
    license_id = record.get("license")
    if isinstance(license_id, str) and license_id:
        return license_text_for(license_id)
    return None


def _cell(value: Any) -> str:
    """Return *value* as a single Markdown table cell."""

    return _unknown(value).replace("|", "\\|").replace("\n", " ")


def _text_origin(record: Mapping[str, Any], text: str) -> str:
    """Return the sentence saying which copy of the licence text is quoted."""

    if record.get("textOrigin") == "toolchain":
        literal = record.get("licenseText")
        if isinstance(literal, str) and literal.strip():
            path = record.get("licenseFile")
            return f"the toolchain's own file `{path}`" if path else "the toolchain's own text"
        return "the shipped canonical copy (the toolchain text was not readable)"
    if text:
        return "the shipped canonical copy"
    return "no text was recorded"


def _platform_identity(
    manifest: Mapping[str, Any], provenance: PlatformProvenance | None
) -> tuple[str, str]:
    """Return the platform name and version from provenance or the sidecar."""

    if provenance is not None:
        return _unknown(provenance.platform_name), _unknown(provenance.platform_version)
    recorded = _mapping(manifest.get(PROVENANCE_KEY))
    return _unknown(recorded.get("platformName")), _unknown(recorded.get("platformVersion"))


def render_image_notice(
    manifest: Mapping[str, Any],
    *,
    published_as: str,
    provenance: PlatformProvenance | None = None,
    generated_at: str | None = None,
) -> str:
    """Return the redistribution notice for one image.

    Six sections, in order: identity, corresponding source, modifications,
    components, add-on packages, and the verbatim licence texts. Every value
    comes from *manifest* or *provenance*; a missing one renders ``unknown`` so a
    partial sidecar can never produce ``None`` or raise.
    """

    runtime = _mapping(manifest.get("runtime"))
    board = _unknown(manifest.get("slug") or manifest.get("board"))
    micropython = _unknown(manifest.get("platformVersion"))
    platform_name, platform_version = _platform_identity(manifest, provenance)
    content_hash = _unknown(manifest.get("contentHash"))
    records = (
        _records_from_provenance(provenance)
        if provenance is not None
        else _records_from_manifest(manifest)
    )

    lines: list[str] = [
        f"# Firmware notice: {published_as}",
        "",
        "This file is the redistribution notice for the firmware image named above. It records",
        "the platform components the image contains, what Micro-Otter changed in them, and the",
        "verbatim licence texts that cover them.",
        "",
        "## Identity",
        "",
        f"- Published file: `{published_as}`",
        f"- Board: `{board}`",
        f"- MicroPython: {micropython}",
        f"- Platform: {platform_name} {platform_version}",
        f"- Runtime: {_unknown(runtime.get('id'))} {_unknown(runtime.get('version'))}",
        f"- Content hash: `{content_hash}`",
        f"- Micro-Otter version: {__version__}",
        f"- Notice generated: {_unknown(generated_at or _generated_at())}",
        "",
        "## Corresponding source",
        "",
        "This image is distributed under GPL-3.0-only. The corresponding source for Micro-Otter",
        f"{__version__} is available at {REPOSITORY_URL}. Rebuild it with MicroPython",
        f"{micropython} and {platform_name} {platform_version} to reproduce the platform",
        "content of this image.",
        "",
        "## Modifications",
        "",
    ]

    modifications = [
        (record["name"], record["modificationNote"])
        for record in records
        if isinstance(record.get("modificationNote"), str) and record["modificationNote"].strip()
    ]
    if modifications:
        lines.extend(f"- **{_cell(name)}** — {_cell(note)}" for name, note in modifications)
    else:
        lines.append("The build backend reported no changes to platform components for this image.")

    lines.extend(["", "## Platform components", ""])
    if records:
        lines.extend(
            [
                "| Component | Version | Licence | Covers | Licence text from |",
                "| --- | --- | --- | --- | --- |",
            ]
        )
        for record in records:
            text = _component_text(record)
            license_id = record.get("license")
            license_label = _cell(license_id) if license_id else "not identified"
            lines.append(
                f"| {_cell(record.get('name'))} | {_cell(record.get('version'))} | "
                f"{license_label} | {_cell(record.get('covers'))} | "
                f"{_cell(_text_origin(record, text or ''))} |"
            )
    else:
        lines.append(
            "The toolchain did not record the platform components for this image; the build "
            "backend supplied no component list."
        )



    addons = _mapping(manifest.get("addonPackages"))
    lines.extend(["", "## Add-on packages", ""])
    if addons:
        lines.extend(["| Package | Version |", "| --- | --- |"])
        for package_id, version in sorted(addons.items(), key=lambda item: str(item[0])):
            lines.append(f"| {_cell(package_id)} | {_cell(version)} |")
        lines.extend(
            [
                "",
                "Each add-on package is distributed under its own licence; the package's own",
                "distribution terms apply in addition to the platform licences below.",
            ]
        )
    else:
        lines.append("This image contains no add-on packages.")

    lines.extend(["", "## Licence texts", ""])
    seen_texts: set[str] = set()
    rendered_texts = 0
    for record in records:
        text = _component_text(record)
        if text is None or text in seen_texts:
            continue
        seen_texts.add(text)
        rendered_texts += 1
        license_id = record.get("license")
        label = f" ({license_id})" if license_id else " (licence not identified)"
        lines.extend(
            [
                f"## {_cell(record.get('name'))}{label}",
                "",
                f"_Source: {_text_origin(record, text)}._",
                "",
                text.rstrip(),
                "",
                "---",
                "",
            ]
        )
    if rendered_texts == 0:
        lines.append(
            "No verbatim licence text was recorded for this image. The component table above is "
            "the authoritative record of what the build backend reported."
        )

    return "\n".join(lines).rstrip() + "\n"


def image_notice_text(image_path: Path) -> str:
    """Return a notice for the image at *image_path*.

    A readable sidecar supplies the identity and the recorded platform facts; an
    image without one is identified from its published filename and the notice
    states that the toolchain components were not recorded. This function never
    raises for a missing or partial sidecar, which is what lets a package built
    from an older exported image still carry a compliant notice.
    """

    image_path = Path(image_path)
    sidecar_path = image_path.with_suffix(".manifest.json")
    manifest: dict[str, Any] = {}
    if sidecar_path.is_file():
        try:
            payload = json.loads(sidecar_path.read_text(encoding="utf-8"))
            if isinstance(payload, dict):
                manifest = payload
        except (OSError, json.JSONDecodeError):
            manifest = {}

    if not manifest:
        parts = parse_firmware_filename(image_path.name)
        if parts is not None:
            manifest = {
                "slug": parts.board_id,
                "platformVersion": parts.micropython_version,
                "runtime": {
                    "id": parts.runtime_id,
                    "version": parts.runtime_firmware_version,
                },
                "contentHash": parts.content_hash,
            }
    return render_image_notice(manifest, published_as=image_path.name)


def write_image_notice(image_path: Path, text: str) -> Path:
    """Write *text* to ``<stem>.NOTICES.md`` beside *image_path* and return its path.

    The bytes go through a temporary file in the destination directory and
    ``os.replace``, so a crash cannot leave a truncated notice behind.
    """

    image_path = Path(image_path)
    target = image_path.with_suffix(NOTICES_SUFFIX)
    target.parent.mkdir(parents=True, exist_ok=True)
    descriptor, temporary = tempfile.mkstemp(
        prefix=f".{target.name}.", suffix=".tmp", dir=target.parent
    )
    try:
        with os.fdopen(descriptor, "w", encoding="utf-8") as handle:
            handle.write(text)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temporary, target)
    except BaseException:
        Path(temporary).unlink(missing_ok=True)
        raise
    return target

def _entry_image_name(entry: Mapping[str, Any]) -> str:
    """Return the published image filename an index entry's URL names."""

    url = entry.get("url")
    return url.rsplit("/", 1)[-1] if isinstance(url, str) and url else "unknown.bin"


def _entry_sidecar(document_entry: Mapping[str, Any], release_dir: Path) -> Mapping[str, Any]:
    """Return the sidecar beside an index entry's image, tolerating absence."""

    image = release_dir / _entry_image_name(document_entry)
    sidecar = image.with_suffix(".manifest.json")
    try:
        payload = json.loads(sidecar.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return {}
    return payload if isinstance(payload, Mapping) else {}


def _entry_provenance(sidecar: Mapping[str, Any]) -> Mapping[str, Any]:
    """Return the sidecar's provenance block, or an empty mapping."""

    return _mapping(sidecar.get(PROVENANCE_KEY))


def _release_component_rows(
    document: Mapping[str, Any], release_dir: Path
) -> list[dict[str, Any]]:
    """Return the union of recorded components, first occurrence winning."""

    rows: dict[tuple[str, str, str], dict[str, Any]] = {}
    for entry in document.get("firmware") or []:
        if not isinstance(entry, Mapping):
            continue
        provenance = _entry_provenance(_entry_sidecar(entry, release_dir))
        raw_components = provenance.get("components")
        if not isinstance(raw_components, list):
            continue
        for raw in raw_components:
            component = _mapping(raw)
            if not component:
                continue
            name = _unknown(component.get("name"))
            version = _unknown(component.get("version"))
            license_id = component.get("license")
            key = (name, version, _unknown(license_id))
            rows.setdefault(
                key,
                {
                    "name": name,
                    "version": version,
                    "license": license_id,
                    "covers": _unknown(component.get("covers")),
                },
            )
    return list(rows.values())


def render_release_notices(
    document: Mapping[str, Any], *, release_dir: Path
) -> str:
    """Return the release-level ``NOTICES.md`` built from *document* and its sidecars.

    The index document supplies the image list and identity; each image's sidecar
    supplies the platform facts its backend recorded. No toolchain path is read,
    so ``--check`` is reproducible on a machine with no ESP-IDF. The per-image
    notice beside the image and inside its package remains the authoritative,
    build-specific record.
    """

    release = _mapping(document.get("release"))
    entries = [
        entry
        for entry in (document.get("firmware") or [])
        if isinstance(entry, Mapping)
    ]
    lines: list[str] = [
        f"# Firmware {_unknown(release.get('version'))} licence notices",
        "",
        "Each image's `<stem>.NOTICES.md`, and its `NOTICES.md` member inside the",
        "`.firmware.zip`, is the authoritative build-specific record for that image. This",
        "release-level file summarises every image in the release and reproduces the",
        "licence texts once.",
        "",
        f"- Release: {_unknown(release.get('version'))}",
        f"- Tag: `{_unknown(release.get('tag'))}`",
        f"- Kind: {_unknown(release.get('kind'))}",
        f"- Generated: {_unknown(document.get('generatedAt'))}",
        "",
        "## Images",
        "",
        "| Board | Slug | MicroPython | Platform | Content hash | Included packages |",
        "| --- | --- | --- | --- | --- | --- |",
    ]
    for entry in entries:
        sidecar = _entry_sidecar(entry, release_dir)
        provenance = _entry_provenance(sidecar)
        platform_name = _unknown(provenance.get("platformName"))
        platform_version = _unknown(provenance.get("platformVersion"))
        packages = _mapping(sidecar.get("embeddedPackages"))
        addons = _mapping(sidecar.get("addonPackages"))
        combined = dict(packages)
        combined.update(addons)
        package_text = ", ".join(f"{key} {value}" for key, value in sorted(combined.items()))
        lines.append(
            f"| {_cell(entry.get('boardName'))} | `{_cell(entry.get('board'))}` | "
            f"{_cell(entry.get('micropythonVersion'))} | "
            f"{_cell(f'{platform_name} {platform_version}')} | "
            f"`{_cell(entry.get('sha256'))}` | {_cell(package_text or 'none')} |"
        )


    rows = _release_component_rows(document, release_dir)
    lines.extend(["", "## Recorded components", ""])
    if rows:
        lines.extend(
            [
                "| Component | Version | Licence | Covers |",
                "| --- | --- | --- | --- |",
            ]
        )
        for row in rows:
            license_id = row["license"]
            lines.append(
                f"| {_cell(row['name'])} | {_cell(row['version'])} | "
                f"{_cell(license_id) if license_id else 'not identified'} | "
                f"{_cell(row['covers'])} |"
            )
    else:
        lines.append(
            "The sidecars recorded no platform components for the images in this release."
        )

    lines.extend(["", "## Licence texts", ""])
    seen: set[str] = set()
    rendered = 0
    for row in rows:
        license_id = row["license"]
        if not isinstance(license_id, str) or not license_id or license_id in seen:
            continue
        seen.add(license_id)
        try:
            text = license_text_for(license_id)
        except NoticeRenderError:
            lines.extend(
                [
                    f"## {_cell(license_id)} (licence not identified)",
                    "",
                    "No canonical text ships for this identifier; the per-image notice quotes",
                    "the toolchain's own text verbatim.",
                    "",
                    "---",
                    "",
                ]
            )
            continue
        rendered += 1
        lines.extend(
            [
                f"## {_cell(license_id)} ({_cell(license_id)})",
                "",
                "_Source: the shipped canonical copy._",
                "",
                text.rstrip(),
                "",
                "---",
                "",
            ]
        )
    if rendered == 0 and not seen:
        lines.append(
            "No licence texts were recorded for this release; see each image's own notice."
        )

    return "\n".join(lines).rstrip() + "\n"

