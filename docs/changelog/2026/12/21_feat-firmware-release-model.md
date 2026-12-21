# Changes since version 1.55.0

## New Features

- **A firmware version is derived from the device-side work, never chosen** — a maintenance
  command of the private development tree reads the severity of the device-side commits since the
  last `firmware-v*` tag (`!` major, `feat` minor, anything else patch; a changed MicroPython pin
  at least minor) and writes the manifest, `latest_versions.json` and `runtime_lineage.json`
  together, so the three files travel in the publication that carries the change. No device-side
  commit means no version change, and one pending release is allowed at a time.

- **The merge mints the firmware tag** — `firmware-tag.yml` runs on every merge into public `main`,
  checks the committed records against the device source with
  `tools/check_firmware_release.py --require-records`, and creates a lightweight
  `firmware-v<version>` tag for the manifest as merged; a tag that already exists is left where it
  is. The workflow builds nothing.

- **A pending version builds under its own dev name** — while `release.json` names a version newer
  than the newest tag, a firmware build reports `<releaseVersion>-dev.0.g<sha7>` instead of the
  older tag's version, so an untagged pending manifest never reports a release.

- **Publishing refuses stale firmware records** — a new `firmware records` guard compares the
  committed records with the device source and refuses to publish while they lag behind it.

## Refactor

- **The upload script releases an existing tag and nothing else** —
  `tools/publish_firmware_release.py` builds every board, runs the gates and uploads the release at
  a `firmware-v*` tag that already exists, refusing a missing tag or a moved one. It no longer
  creates, signs or pushes a tag, and `releasedAtUtc` stays `null`, so the outside import check is
  the only manual step left after the upload.

- **The release pages live in one folder and keep the steps apart from the detail** —
  `docs/workflow/release/index.md` lists the steps of the three procedures (`app.md`, `webapp.md`,
  `firmware.md`) from the tagged `main` on and links the reference (`details.md`) beside it, which
  holds the manifest tables, the pipeline detail and the checks; the firmware view's user page now
  explains the `-dev.` version a local build reports.
