# Firmware Release Script

`tools/publish_firmware_release.py` is the one command that turns a checkout standing at the
released `firmware-v<version>` tag into a published firmware release. It reads the released
version and tag from `release.json`, requires `HEAD` to be the tag's commit, builds every board
the catalog lists with compiled modules
(`--module-packaging-mode compiled-mpy`, so released images ship `.mpy` bytecode rather than frozen
sources), exports each image's package, writes the index, the release body and the
licence notice through [make_release_index.py](firmware-index.md), enforces the three gates the
procedure used to check by hand, and only then creates the GitHub Release. The tag is never
created, pushed or moved here: `.github/workflows/firmware-tag.yml` minted it on the merge into
the public `main`, and [details.md](../../workflow/release/details.md) describes that workflow. Every
refusal has a stable `firmware-release-*` code and happens before any asset reaches the public
remote.

The command is documented for the maintainer in
[docs/workflow/release/firmware.md](../../workflow/release/firmware.md); this page is the contract
of what it accepts, what it refuses and what it uploads.

## Command

```bash
uv run python tools/publish_firmware_release.py
```

| Option | Default | Meaning |
|--------|---------|---------|
| `--tag` | `release.json`'s tag, else `firmware-v<releaseVersion>` | Tag to release; must start with `firmware-v` and quote `releaseVersion` |
| `--checkout` | off | Detach the checkout at the tag before building; the tag is fetched from `origin` when absent |
| `--skip-build` | off | Reuse the images already in `--firmware-dir` instead of compiling |
| `--firmware-dir` | `<checkout>/dist/firmware` | Publish root the boards are built into |
| `--release-dir` | `<checkout>/dist/release-<base>` | Directory the release assets are collected in |
| `--base-url` | derived from `origin` | Absolute `https://` prefix of the asset URLs |
| `--dry-run` | off | Perform every local step, build and gates included, and print the `gh release create` command |

Exit codes: `0` the release was created (or a dry run completed), `1` a refusal, `2` invalid
command-line arguments. Every refusal prints `publish_firmware_release: <code>: <message>`, a
`hint:` line where the refusal carries one, and the JSON `details` to stderr — the shape
`tools/make_release_index.py` prints.

## The records check and the firmware tag workflow

`tools/check_firmware_release.py` validates `release.json` — run through
`npm run check:firmware-release` and `check:ci-local`. `--require-records` is the mode the public
tag workflow runs:

- it computes the current constituents with `release_records.collect_release_constituents` and
  refuses, exit `1`, printing every mismatch line of
  `records_cover_source(lineage, releaseVersion, constituents)` when the committed records do not
  cover the device source at the manifest version;
- it compares the manifest version against every local `firmware-v*` tag (`--root` defaults to
  the current directory): a manifest older than the newest tag is refused;
- on success it prints exactly one action line the workflow reads:
  `check_firmware_release: action=exists tag=firmware-v<version>` when the tag already exists, else
  `check_firmware_release: action=mint tag=firmware-v<version>`.

The default run stays a plain manifest check, so a contributor editing device code locally is not
blocked by a check whose remedy belongs to the maintainer's release command.

`.github/workflows/firmware-tag.yml` runs on a push to the public `main` and on **Run workflow**,
with `fetch-depth: 0` so the tag comparison sees every tag, and `uv sync --group dev`. Its check
step runs `uv run python tools/check_firmware_release.py --require-records` and reads the action
line into the job outputs; a failed check stops the job before any tag step. For `mint` it creates
a lightweight `git tag "$TAG" "$GITHUB_SHA"` and pushes `refs/tags/$TAG` — a rejected push
re-checks `git ls-remote --tags origin` and succeeds only when the tag now points at the merge
commit. For `exists` it reports the tag and touches nothing. No version is computed in the
workflow: the tag name is `release.json` as merged.

## Preconditions

- A **public checkout** with an `origin` remote on GitHub. A build from a git checkout that cannot
  see the tag carries a `-dev` version, which the gates refuse; a source tree with no git at all
  falls back to `release.json`'s base version.
- A **clean tree**. `git status --porcelain` must be empty; a release is built from a committed
  tree only.
- **`release.json` equals the tag.** `releaseVersion`, `kind` and `tag` in
  `src/micro_otter/nodes/device/firmware/release.json` must name the release being cut, validated
  through the same `load_release_manifest` the CI check uses. The manifest and the two committed
  record files are written together before the release is published and travel in the same commit
  as `release.json`;
  see [firmware-identity.md](firmware-identity.md#release-constituents-and-the-committed-records).
  The bump is therefore the commit being tagged: a manifest naming a version newer than the newest
  tag is a pending release and resolves to `<releaseVersion>-dev.0.g<sha7>` until its tag exists,
  while a manifest older than the newest tag still refuses with
  `ReleaseManifestBaseMismatchError`. `releasedAtUtc` stays `null` — the script writes no follow-up
  commit after the upload, because the tag and its GitHub Release carry the release identity.
- **The tag exists and `HEAD` is its commit.** The tag is fetched from `origin` when it is missing
  locally and refused as `firmware-release-tag-missing` when `origin` does not carry it either,
  because a build without the tag would carry a `-dev` version. A tag that names another commit
  than `HEAD` is refused as `firmware-release-tag-moved`: the script releases one tag and never
  creates, pushes or moves one.
- For the publish half: an authenticated `gh`. The tag is already there, so no signing key takes
  part.

## What a run does, in order

1. Refuse a dirty tree, an invalid or disagreeing manifest, and a tag outside `firmware-v`.
2. Require the tag: fetch it from `origin` when it is absent locally, refuse when it is absent
   there too, then require `git rev-list -n 1 <tag>` to equal `HEAD` — or, with `--checkout`,
   prove the tree clean again and detach at the tag.
3. Build every board in `boards.json`, unless `--skip-build`, with
   `uv run micro-otter compile-runtime --runtime-id general --board <name> --module-packaging-mode
   compiled-mpy` in an environment whose
   `MICRO_OTTER_FIRMWARE_DIR` is `--firmware-dir` and whose `MICRO_OTTER_FIRMWARE_VERSION` is
   removed, so the shell cannot override the version the tag implies. `--board` takes the catalog
   board **name** (`ESP32_GENERIC_S3`), which is the toolchain's identity; the slug
   (`esp32_generic_s3`) only names the files the build writes. The output streams; a non-zero exit
   stops the run naming the board.
4. Select the released image per board from `list_firmware_inventory`, export its
   `.firmware.zip` into `--release-dir`, copy the raw `.bin` and the `.manifest.json` sidecar
   beside it.
5. Run `tools/make_release_index.py` as a subprocess for `--release-dir`, `--base-url` and
   `--channel release`; it writes `index.json`, `release-notes.md` and `NOTICES.md`.
6. Enforce the three gates below.
7. Refuse an existing GitHub Release, then create it with the assets listed below.
8. Print the one follow-up that stays manual: the outside import check.

## Tag rule

The firmware tag space is `firmware-v<base>`; a plain `v<version>` tag would rewrite the Python
package version, because setuptools-scm derives it from plain `v*` tags. `.github/workflows/firmware-tag.yml`
mints the tag on the merge into the public `main` — a lightweight tag carrying no signature — and
this script only requires it: a tag missing locally is fetched from `origin`, a tag naming another
commit than `HEAD` is refused, and the script never creates, pushes, deletes or moves a tag.
`--checkout` is the way to release a tag that exists on the remote but not in the working tree: it
proves the tree clean and detaches at the tag.

## The three gates

All three run against `--release-dir` after the index generator wrote its documents and before the
GitHub Release is created. They catch what the generator cannot see: a file that was copied into
the directory after the images were right.

1. **No development artifact** — any entry whose name contains `-dev` or ends in `.dev` is refused.
   A dev image is never renamed or included; rebuild it from the release commit instead.
2. **Version and directory contents** — every `.bin` must parse through `parse_firmware_filename`
   and carry the `-<base>-` segment, and its `.manifest.json` sidecar must name the same firmware
   version. The directory may hold only one `.bin`, one sidecar and one `.firmware.zip` per
   selected board plus the three generated documents; anything else is refused as an unexpected
   file.
3. **Complete licence notice** — `NOTICES.md` must exist, be non-empty and carry one row per image
   in its `## Images` table. The `## Recorded components` table beside it lists the platform's
   components and is not counted.

## What is uploaded and what is not

`gh release create <tag> --verify-tag --latest=false --title "Firmware <base>" --notes-file
<release-dir>/release-notes.md <assets…>` is called with:

- every `<stem>.bin` — the raw image, the fallback import route;
- every `<stem>.firmware.zip` — the recommended route; the sidecars travel inside it;
- `NOTICES.md` once.

`index.json` and `release-notes.md` stay in the local release directory: `release-notes.md` becomes
the release body, and hosting the index is a separate, later decision. The `.manifest.json` sidecars
are **not** uploaded as assets of their own. `--verify-tag` makes `gh` fail instead of silently
creating a tag at `HEAD`, and `--latest=false` keeps the *Latest* badge on the app release.

## `--dry-run`, `--skip-build` and `--checkout`

`--dry-run` performs every local step — the tag check, the build, the export, the index generation
and the gates — and prints the `gh release create` command instead of calling `gh`. It creates no
release, so it is safe to run before the real publication. Because the gates need the images the
tag names, a checkout whose tag is missing from `origin` is refused before a build starts.

`--skip-build` reuses the images already in `--firmware-dir`. They still go through the inventory
selection and all three gates, so an old or `-dev` image cannot slip through.

`--checkout` detaches the checkout at the tag, fetching it from `origin` when it is absent locally.
The clean-tree check runs before and after the switch. Use it to release a tag that was pushed from
another machine.

## Why the compile image stays a manual fallback

The script builds in the checkout with the local toolchain, which the devcontainer bootstraps from
the same canonical pins (`deploy/toolchain/versions.env`) the compile image installs. The compile
image (`deploy/docker/Dockerfile.compile`) is the fallback for a host without that toolchain, and it
builds from a copy of the workspace without `.git`: it cannot see the tag, so it resolves the
version from `release.json` alone (`no-git-release-file`) and yields the release base. Build there,
then publish from the checkout with `--skip-build --firmware-dir <dir>`; the inventory selection and
all three gates still apply to those images.


## Failure codes

| Code | Cause |
|------|-------|
| `firmware-release-dirty-tree` | The checkout has uncommitted changes |
| `firmware-release-manifest-mismatch` | `release.json` is invalid, or `--tag` does not quote its `releaseVersion` |
| `firmware-release-tag-prefix` | `--tag` does not start with `firmware-v`, so it would collide with the app's `v*` tags |
| `firmware-release-tag-moved` | The tag exists and points at another commit than `HEAD` |
| `firmware-release-tag-missing` | The tag exists neither locally nor on `origin` |
| `firmware-release-no-boards` | `boards.json` is invalid or lists no board |
| `firmware-release-build-failed` | `compile-runtime` exited non-zero; the message names the board |
| `firmware-release-image-missing` | A board has no image in `--firmware-dir` to release |
| `firmware-release-export-failed` | The package export refused an image |
| `firmware-release-index-failed` | `tools/make_release_index.py` refused the release directory; its `release-index-*` line is quoted |
| `firmware-release-dev-artifact` | The release directory holds a development build |
| `firmware-release-version-mismatch` | A `.bin` name or its sidecar names another version than `release.json` |
| `firmware-release-unexpected-file` | The release directory holds an entry that belongs to no selected board and no generated document |
| `firmware-release-notices-incomplete` | `NOTICES.md` is missing, empty or one image row short |
| `firmware-release-remote-unrecognised` | `origin` is not a GitHub remote and `--base-url` was not passed |
| `firmware-release-git-failed` | A `git` command failed unexpectedly |
| `firmware-release-exists` | The tag already has a GitHub Release |
| `firmware-release-github-failed` | `gh release create` failed; the tag is untouched and a rerun continues from the release step |

## Tests

`tests/test_publish_firmware_release.py` drives `main` from a temporary workspace holding the
in-tree `release.json` and `boards.json`. Every test replaces the module-level `_run` helper with a
fake runner, which records the commands and answers `git`, `uv` and `gh`; the build writes real
images and sidecars and the index generator runs for real, so the release directory and the gates
are exercised against real bytes. The suite pins one refusal per code, the happy-path command
order, the upload argument list, that no run ever creates, pushes or inspects a tag on a remote,
and that `--dry-run` makes no `gh` call and prints no `git tag` or `git push` command.

## Related

- [../../workflow/release/firmware.md](../../workflow/release/firmware.md) — the procedure a
  maintainer follows, with the one manual step after it.
- [../../workflow/release/details.md](../../workflow/release/details.md) — the reference: the asset
  list, the rules and the checks.
- [firmware-index.md](firmware-index.md) — the index generator this script calls and the
  `release-index-*` codes it can return.
- [../guides/build-and-deployment.md](../guides/build-and-deployment.md) — what CI does and does
  not build.



