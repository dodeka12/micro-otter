# Release the hosted web app

How a maintainer publishes a new static bundle of the hosted editor to their own host, without
cutting an app release.

## What qualifies

- A change that only touches the hosted bundle: the Vite hosted mode, `webapp-build.json` or the
  upload path. No version bump, no wheel, no exe, no GitHub Release.
- A change to the shipped `src/micro_otter` code does **not** qualify — that needs an app release
  ([release-app.md](release-app.md)), whose wheel serves its own bundle.

What the bundle carries, the manifest and the prune rules are in
[hosted-webapp.md](../dev/deployment/hosted-webapp.md).

## Steps

Everything before the build is shared with [release-app.md](release-app.md): a clean `main`, green
checks and the changelog entry on the pull request. There is no tag, no draft release and no index
upload; the steps that differ are the build, the upload and the check after it.

1. Merge the pull request. The documentation site republishes `latest`; no version is frozen.
2. Check out the merge commit and build the bundle:

   ```bash
   uv run mo webapp build
   ```

   Read `appVersion` in `webapp-build.json`: it must be the version being released, not a `-dev`
   one.
3. Upload the bundle and verify it:

   ```bash
   uv run mo webapp upload --verify
   ```

   The destination (host, user, remote path, key) comes from the `--host`/`--user`/
   `--remote-path` flags or the `MICRO_OTTER_UPLOAD_*` variables of your shell.
4. Open `https://<site>/html/version.json` by hand and confirm it reports that `appVersion`.
   `--verify` compares remote sizes with the manifest inside the SFTP session and makes no HTTP
   request, so a stale cache in front of the site is caught only here.

## What is uploaded

`index.html`, `html/version.json`, `privacy.html` and every file the build manifest lists.
`index.html` and `html/version.json` are never pruned, so a visitor keeps a working page until the
new one is in place. The upload carries no firmware image and touches no release asset.

## Related

- [release-app.md](release-app.md) — the shared release path and its preconditions.
- [hosted-webapp.md](../dev/deployment/hosted-webapp.md) — options, `MICRO_OTTER_UPLOAD_*`
  variables, prune safety and every error code.
- [release.md](release.md) — the reference, including the asset list.
