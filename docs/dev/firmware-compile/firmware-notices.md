# Firmware Notices

**Status:** Implemented Contract
**Scope:** The redistribution notice that travels with every published firmware image.

Micro-Otter publishes firmware images that contain MicroPython, ESP-IDF, FreeRTOS, lwIP, mbedTLS,
wpa_supplicant and their transitive components. Their licences — MIT, Apache-2.0, BSD-3-Clause and
GPL-2.0 — require the recipient to receive copyright and permission notices, and the GPL requires a
corresponding-source statement and a record of modifications. The notice is the artefact that
discharges those obligations.

- **Module:** `src/micro_otter/tools/firmware_compile/firmware_notices.py`
- **Canonical texts:** `src/micro_otter/tools/firmware_compile/notices/licenses/`
- **Producer:** `compile_command.py` (image notice), `firmware_package.py` (package member),
  `tools/make_release_index.py` (release notice)
- **Tests:** `tests/test_firmware_notices.py`, `tests/test_firmware_compile_build_backends.py`,
  `tests/test_firmware_package.py`, `tests/test_release_index.py`

## What the notice is generated from

Two inputs, never a toolchain-name table:

1. **The sidecar manifest** (`<stem>.manifest.json`) — identity, MicroPython version, content hash,
   runtime, embedded packages and add-on packages.
2. **The backend's provenance** — the platform name and version, the components the build actually
   linked, their licence files and verbatim texts, and any modification note. It is recorded in the
   sidecar under the optional top-level `provenance` key.

A component's licence is identified from the text the backend read: an explicit
`SPDX-License-Identifier:` line wins, otherwise an ordered marker table recognises Apache-2.0, MIT,
BSD-3-Clause, GPL-3.0-only and GPL-2.0-only. A text that matches no marker is quoted verbatim and
labelled *licence not identified*. Nothing is guessed from a component's reputation — `lib/uzlib`,
which ships no licence file, is reported under the text that actually covers it, with that fact in
its row.

## The three destinations

| Destination | Written by | Purpose |
|-------------|------------|---------|
| `<stem>.NOTICES.md` beside the image | `publish_firmware_artifact()` | Recipient copy next to a published image. |
| `NOTICES.md` inside `<stem>.firmware.zip` | `build_firmware_package_bytes()` | The package is self-contained; importing it lands the notice beside the image. |
| `NOTICES.md` in the release directory | `tools/make_release_index.py` | One release-level summary linked from the GitHub Release body. |

The per-image notice is authoritative. The release-level file says so in its introduction and lists
one row per image, the union of the recorded components, and each licence text once. It is built
from `index.json` plus the sidecars on disk and reads no toolchain path, so `--check` is reproducible
on a machine without ESP-IDF.

## Toolchain text wins; the wheel carries a fallback

`license_text_for(spdx)` reads the canonical copy shipped under
`firmware_compile/notices/licenses/`. The canonical files are byte-for-byte copies recorded in
`notices/README.md`; the wheel's `REQUIRED_FILES` names the README and the GPL-3.0 text so a wheel
that lost its notices cannot be verified as complete.

Whenever the backend supplies the text it read from the toolchain, that text is quoted and the notice
says so. The shipped copy is used only when no toolchain exists (packaging an image exported months
earlier, importing a package, regenerating the release asset). A licence id with no canonical copy
raises `NoticeRenderError` at render time, so a new backend either gets a covered licence for free or
must add its text once.

## Why the schema versions do not move

- `PACKAGE_SCHEMA_VERSION` stays `1`; the descriptor gains an optional `notices` key. Bumping it
  would make every already-downloaded package unimportable, while a new optional key imports as
  before. A descriptor without the key lands no notice, exactly as it did before this feature.
- `INDEX_SCHEMA_VERSION` stays `1` and its exact key set is unchanged. The release notice is built
  from the document, not added to it; storing a base URL there would change a published shape for a
  presentation detail.

Provenance in the sidecar is deliberately outside `firmware_content_hash()`, so no image identity
moves when a toolchain reports its components.

## Add-on packages

The notice names every add-on with its version and states that each is distributed under its own
licence. `tools/make_release_index.py` refuses an image whose `addonPackages` is non-empty with
`release-index-addons-present`; no `index.json`, `release-notes.md` or `NOTICES.md` is written.

A hard refusal inside the build was rejected: a local build may contain any add-on, and it is
*publishing* it that carries the obligation. The maintainer still owns one manual rule — check the
add-on's licence before it ever reaches a release candidate. No add-on package carries a licence
field yet, which is why this half is manual.

## What a new backend must supply

Implement `BuildBackend.provenance(request)`, return a `PlatformProvenance` whose components carry
the files that ship with that toolchain, and obey the contract: called after `build()`, never raises,
never spawns a process, and never asserts a licence it did not read. A backend that reports no
components ships a notice with no platform components; it must not borrow ESP-IDF's list.

## No new UI

The About dialog's attribution list is unchanged. Notices are files a recipient opens; an in-app
notice viewer was rejected as surface nobody asked for.

## Related

- [build-backend-contract.md](build-backend-contract.md) — the provenance method and value types.
- [firmware-packages.md](firmware-packages.md) — the fourth package member and descriptor key.
- [firmware-index.md](firmware-index.md) — `--notices-out`, `--check` and the add-on refusal.
- [firmware-versioning-and-artifact-publish-contract.md](firmware-versioning-and-artifact-publish-contract.md)
  — where the notice sits in the publish sequence.

