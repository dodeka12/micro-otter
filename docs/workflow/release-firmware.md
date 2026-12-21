# Release the firmware

How a maintainer publishes a firmware release: one flashable image per board, its exported package
and the licence notice, on a `firmware-v<base>` tag. One command does it.

## What it produces

A published GitHub Release `firmware-v<base>` carrying, per board in `boards.json`, the raw
`<stem>.bin` and the recommended `<stem>.firmware.zip`, plus one `NOTICES.md`. The asset list and
the reason both forms ship are in
[release.md](release.md#what-a-release-contains).

## Preconditions

- A **public checkout** at the commit to release, with an empty `git status`.
- `src/micro_otter/nodes/device/firmware/release.json` carrying the new plain `X.Y.Z`
  `releaseVersion`, `kind`, `tag` = `firmware-v<base>` and `releasedAtUtc: null`.
- A local runtime toolchain (the one the Firmware tab compiles with), an authenticated `gh`, and a
  `git` signing identity — the tag is signed.

## Steps

### 1. Bump the manifest and check it

```bash
npm run check:firmware-release
```

### 2. Publish with the one command

```bash
uv run python tools/publish_firmware_release.py
```

The tag comes from `release.json`; pass `--tag firmware-v<base>` to name another tag, and
`--dry-run` to run every local step and only print the `git tag`, `git push` and `gh` commands. In
order the script:

1. refuses a dirty tree, an invalid or disagreeing manifest, and a tag outside `firmware-v`;
2. verifies or creates the signed tag at `HEAD` (an existing tag is never moved);
3. builds every board in `boards.json`;
4. exports each package into `dist/release-<base>` beside the raw `.bin` and its sidecar;
5. writes `index.json`, `release-notes.md` and `NOTICES.md`;
6. enforces the gates — no `-dev` artifact, the released version on every image and sidecar, no
   stray file, one notice row per image;
7. pushes the tag and creates the release with the assets.

Every refusal has its own `firmware-release-*` code and happens before anything is pushed.

### 3. Do the two follow-ups the command prints

- Set `releasedAtUtc` in `release.json` to the upload time, commit it with a signed commit and push.
- Check the release from outside — the import-and-list check in [Checks](release.md#checks): the
  imported entry must report `hasManifest: true`, the `<base>` version and a non-empty package list.

## Manual compile-image fallback

A host without the local toolchain builds in the compile image instead, then publishes from the
checkout with `--skip-build`:

```bash
cd deploy/docker
docker compose --profile compile run --rm --entrypoint micro-otter \
    -v "$PWD/../../dist/firmware:/data/firmware" \
    micro-otter-compile compile-runtime --runtime-id general --board <slug>
```

Run that once per board slug of `boards.json`. The image has no `.git`, so it resolves the version
from `release.json` alone. Options, every failure code and what the script uploads are in
[firmware-release-script.md](../dev/firmware-compile/firmware-release-script.md).

## Related

- [release-app.md](release-app.md) — what a release is, and the app release.
- [release.md](release.md) — the reference: the asset list, the rules and the checks.
