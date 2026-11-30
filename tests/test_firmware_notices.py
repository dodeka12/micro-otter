"""Tests for firmware licence recognition and redistribution notices."""

from __future__ import annotations

import json
from pathlib import Path
from types import SimpleNamespace

import pytest

from micro_otter.tools.firmware_compile.firmware_notices import (
    NOTICES_SUFFIX,
    NoticeRenderError,
    identify_license,
    image_notice_text,
    license_text_for,
    provenance_payload,
    render_image_notice,
    write_image_notice,
)

REPO_ROOT = Path(__file__).resolve().parents[1]
NOTICES_DIR = REPO_ROOT / "src" / "micro_otter" / "tools" / "firmware_compile" / "notices"
LICENSES_DIR = NOTICES_DIR / "licenses"

_CANONICAL_MARKERS: dict[str, tuple[str, ...]] = {
    "Apache-2.0": ("Apache License", "Version 2.0"),
    "MIT": ("Permission is hereby granted, free of charge",),
    "BSD-3-Clause": ("Redistributions of source code", "endorse or promote"),
    "GPL-2.0-only": ("GNU GENERAL PUBLIC LICENSE", "Version 2"),
    "GPL-3.0-only": ("GNU GENERAL PUBLIC LICENSE", "Version 3"),
}


@pytest.mark.parametrize("name", sorted(_CANONICAL_MARKERS))
def test_each_canonical_text_is_non_empty_and_carries_its_markers(name: str) -> None:
    """The shipped copy is the document its file name claims."""

    text = (LICENSES_DIR / f"{name}.txt").read_text(encoding="utf-8")

    assert text.strip()
    for marker in _CANONICAL_MARKERS[name]:
        assert marker in text


@pytest.mark.parametrize("name", sorted(_CANONICAL_MARKERS))
def test_each_canonical_text_identifies_as_its_own_name(name: str) -> None:
    """Recognition resolves MicroPython's mixed MIT document to ``MIT``."""

    assert identify_license(license_text_for(name)) == name


def test_unknown_text_stays_unidentified() -> None:
    """No component reputation is allowed to invent an SPDX id."""

    assert identify_license("A synthetic paragraph that contains no licence marker.") is None


def test_a_truncated_marker_no_longer_identifies() -> None:
    """The marker must be the complete phrase, not a prefix of it."""

    assert identify_license("Permission is hereby granted, free of charg") is None


def test_an_spdx_tag_wins_over_the_wording_markers() -> None:
    """An explicit machine-readable tag is authoritative."""

    text = "SPDX-License-Identifier: Apache-2.0\n\nPermission is hereby granted, free of charge\n"

    assert identify_license(text) == "Apache-2.0"


def test_license_text_for_refuses_an_unknown_id() -> None:
    """A recorded id with no canonical copy cannot silently render nothing."""

    with pytest.raises(NoticeRenderError) as excinfo:
        license_text_for("Zlib")

    assert "Zlib" in str(excinfo.value)


def test_readme_names_a_source_path_for_every_canonical_file() -> None:
    """The next reader can re-verify a copy instead of trusting it."""

    readme = (NOTICES_DIR / "README.md").read_text(encoding="utf-8")

    for path in sorted(LICENSES_DIR.glob("*.txt")):
        assert f"licenses/{path.name}" in readme
        assert "<esp-idf>/" in readme or "<micropython>/" in readme

_MANIFEST = {
    "schemaVersion": 3,
    "backend": "esp-idf",
    "board": "ESP32_GENERIC",
    "slug": "esp32",
    "platformVersion": "1.29.0",
    "runtime": {"id": "general", "version": "1.11.0"},
    "contentHash": "0123456789ab",
    "addonPackages": {},
}


def _component(
    name: str,
    text: str,
    *,
    version: str | None = "5.5.2",
    license_file: str | None = "LICENSE",
    modification_note: str | None = None,
) -> SimpleNamespace:
    """Return one provenance component with a verbatim licence text."""

    return SimpleNamespace(
        name=name,
        version=version,
        covers=f"the {name} component",
        copyright="Copyright Example",
        license_file=license_file,
        license_text=text,
        license_sha256="a" * 64,
        modification_note=modification_note,
        source_url=None,
    )


def _provenance(*components: SimpleNamespace, version: str | None = "5.5.2") -> SimpleNamespace:
    """Return a provenance object shaped like ``PlatformProvenance``."""

    return SimpleNamespace(
        backend_id="esp-idf",
        platform_name="ESP-IDF",
        platform_version=version,
        components=components,
        warnings=(),
    )


def test_v3_sidecar_names_identity_and_content_hash() -> None:
    """A sidecar alone is enough to render the image's identity."""

    notice = render_image_notice(
        _MANIFEST, published_as="image.bin", generated_at="2026-11-29T00:00:00Z"
    )

    assert "Board: `esp32`" in notice
    assert "MicroPython: 1.29.0" in notice
    assert "Content hash: `0123456789ab`" in notice
    assert "2026-11-29T00:00:00Z" in notice


def test_provenance_text_is_quoted_and_labelled_as_the_toolchain_copy() -> None:
    """A backend's own text wins and the header carries its platform version."""

    apache = license_text_for("Apache-2.0")
    provenance = _provenance(_component("esp_common", apache))

    notice = render_image_notice(
        _MANIFEST, published_as="image.bin", provenance=provenance
    )

    assert "Platform: ESP-IDF 5.5.2" in notice
    assert "the toolchain's own file `LICENSE`" in notice
    assert apache.rstrip() in notice
    assert "the shipped canonical copy" not in notice


def test_manifest_provenance_quotes_the_canonical_copy() -> None:
    """The same facts without live text use the wheel's copy and say so."""

    provenance = _provenance(_component("esp_common", license_text_for("Apache-2.0")))
    manifest = _MANIFEST | {"provenance": provenance_payload(provenance)}

    notice = render_image_notice(manifest, published_as="image.bin")

    assert "Platform: ESP-IDF 5.5.2" in notice
    assert "the shipped canonical copy" in notice
    assert "the toolchain's own file" not in notice


def test_unidentified_text_is_quoted_and_labelled() -> None:
    """An unrecognised text stays verbatim and is never assigned an invented id."""

    custom = "A site-specific licence paragraph with no recognised marker."
    provenance = _provenance(_component("uzlib", custom, license_file=None))

    notice = render_image_notice(
        _MANIFEST, published_as="image.bin", provenance=provenance
    )

    assert custom in notice
    assert "(licence not identified)" in notice
    assert "not identified" in notice


def test_a_recorded_id_with_no_canonical_copy_raises() -> None:
    """The writer refuses to print a licence id whose text it cannot supply."""

    manifest = _MANIFEST | {
        "provenance": {
            "backendId": "esp-idf",
            "platformName": "ESP-IDF",
            "platformVersion": "5.5.2",
            "warnings": [],
            "components": [
                {
                    "name": "vendored",
                    "version": "1.0",
                    "covers": "a vendored library",
                    "copyright": None,
                    "license": "Zlib",
                    "licenseFile": "LICENSE",
                    "licenseSha256": "b" * 64,
                    "modificationNote": None,
                    "sourceUrl": None,
                }
            ],
        }
    }

    with pytest.raises(NoticeRenderError) as excinfo:
        render_image_notice(manifest, published_as="image.bin")

    assert "Zlib" in str(excinfo.value)


def test_a_missing_platform_version_renders_unknown() -> None:
    """A provenance without a version is incomplete, not a crash."""

    notice = render_image_notice(
        _MANIFEST,
        published_as="image.bin",
        provenance=_provenance(version=None),
    )

    assert "Platform: ESP-IDF unknown" in notice


def test_an_image_without_a_sidecar_still_renders() -> None:
    """Filename identity is enough; the missing component record is explicit."""

    image = (
        Path("1.29.0-esp32-general-1.0.1-0123456789ab.bin")
    )

    notice = image_notice_text(image)

    assert "Board: `esp32`" in notice
    assert "MicroPython: 1.29.0" in notice
    assert "Content hash: `0123456789ab`" in notice
    assert "did not record the platform components" in notice


def test_rendered_notice_has_no_placeholder_or_none_and_gpl_text_once() -> None:
    """A rendering guard in the spirit of the locale tests."""

    apache = license_text_for("Apache-2.0")
    gpl = license_text_for("GPL-3.0-only")
    provenance = _provenance(
        _component("esp_common", apache, modification_note="Patched for Micro-Otter."),
        _component("micropython", gpl, license_file="LICENSE"),
    )

    notice = render_image_notice(
        _MANIFEST, published_as="image.bin", provenance=provenance
    )

    assert "{" not in notice
    assert "None" not in notice
    assert notice.count(gpl.rstrip()) == 1


def test_write_image_notice_writes_atomically(tmp_path: Path) -> None:
    """A completed write leaves the target and no temporary sibling."""

    image = tmp_path / "image.bin"
    image.write_bytes(b"bin")

    written = write_image_notice(image, "notice\n")

    assert written == image.with_name(f"image{NOTICES_SUFFIX}")
    assert written.read_text(encoding="utf-8") == "notice\n"
    assert list(tmp_path.glob("*.tmp")) == []
    assert list(tmp_path.glob(".*.tmp")) == []


def test_image_notice_text_reads_a_sidecar(tmp_path: Path) -> None:
    """A published image's sidecar is the source for its notice."""

    image = tmp_path / "1.29.0-esp32-general-1.0.1-0123456789ab.bin"
    image.write_bytes(b"bin")
    image.with_suffix(".manifest.json").write_text(json.dumps(_MANIFEST), encoding="utf-8")

    notice = image_notice_text(image)

    assert "Runtime: general 1.11.0" in notice
    assert "did not record the platform components" in notice

