# Release the firmware

How a maintainer publishes a firmware release: one flashable image per board, its exported package
and the licence notice, on a `firmware-v<base>` tag. The merge mints the tag; the release is built
from it locally and uploaded with one command. What a release contains:
[details.md](details.md#what-a-release-contains).

## Before you start

- The release is prepared on the merged pull request: `release.json` in
  `src/micro_otter/nodes/device/firmware/` names the version, beside `latest_versions.json` and
  `runtime_lineage.json`
  ([How the firmware version number is chosen](details.md#how-the-firmware-version-number-is-chosen)).
- The tag `firmware-v<version>` exists on the repository. When the merge minted none, recover it
  with **Run workflow** on `firmware-tag.yml`
  ([Fallbacks and recovery](details.md#fallbacks-and-recovery)).
- A clone of the public repository, checked out at the released tag; its `origin` remote supplies
  the asset URL.
- An authenticated `gh` (`gh auth status`). No `git` signing identity is needed.
- The compiling toolchain, which step 2 installs, or the
  [compile image](#manual-compile-image-fallback) instead.

## Steps

### 1. Clone the public repository at the tag

```bash
git clone <public clone url> micro-otter-release
cd micro-otter-release
git checkout firmware-v<version>
uv sync --group dev
```

`--group dev` makes the `uv run mo …` check in the last step resolve.

### 2. Install the compiling toolchain

Skip this step when you publish from the compile image. The build needs the ESP-IDF, esp32 compiler
and `mpy-cross` versions the clone at the tag pins, and the install puts them in
`~/.micro-otter/toolchain` — in your home directory, not in the clone:

```bash
uv run micro-otter toolchain install   # runs the clone's deploy/toolchain/bootstrap.sh
uv run micro-otter toolchain status    # every component should read ok
```

The install is safe to re-run. `uv run micro-otter doctor` names every missing piece with a remedy.

### 3. Check the manifest

```bash
npm run check:firmware-release
```

### 4. Publish with the one command

```bash
uv run python tools/publish_firmware_release.py
```

The command reads the version from `release.json` in the clone and releases its tag,
`firmware-v<version>`; `--tag` states the same tag explicitly. Add `--dry-run` to run every local
step and only print the `gh release create` command. The command builds every board at the tag,
exports each package, writes the index, the release notes and the licence notice, runs its gates
and creates the GitHub Release. The step list, the options and every failure code are in
[firmware-release-script.md](../../dev/firmware-compile/firmware-release-script.md); the reference
is [details.md](details.md#firmware-release-pipeline-detail).

### 5. Check the release from outside

Run the import-and-list check in [Checks](details.md#checks): the imported entry must report
`hasManifest: true`, the `<base>` version and a non-empty package list.

## Manual compile-image fallback

Without the local toolchain, build in the compile image and publish from the clone with
`--skip-build`:

```bash
mkdir -p dist/firmware && chmod a+rwx dist/firmware   # the image runs as uid 10001
cd deploy/docker
docker compose --profile compile run --rm --entrypoint micro-otter \
    -v "$PWD/../../dist/firmware:/data/firmware" \
    micro-otter-compile compile-runtime --runtime-id general --board <name>
```

Run that once per board **name** of `boards.json` (`esp32`, `ESP32_GENERIC_S2`,
`ESP32_GENERIC_S3` — the toolchain knows the name, not the slug); the images land in the clone's
`dist/firmware`, the default `--firmware-dir` of the publish step. Back in the clone root, publish
those images without rebuilding:

```bash
uv run python tools/publish_firmware_release.py --skip-build
```

## Related

- [index.md](index.md) — the release overview: every task page and the steps each takes.
- [app.md](app.md) — the app release: wheel, exe and PyPI upload.
- [details.md](details.md) — the reference: the asset list, the rules and the checks.
