# Release the hosted web app

How a maintainer publishes a new static bundle of the hosted editor to their own host, without
cutting an app release.

## What qualifies

A change that only touches the hosted bundle: the Vite hosted mode, `webapp-build.json` or the
upload path. A change to the shipped `src/micro_otter` code needs an app release ([app.md](app.md)).

## Steps

1. From the merged `main` commit that carries the change, build the bundle:

   ```bash
   uv run mo webapp build
   ```

   Read `appVersion` in `webapp-build.json`: it must be the version being released, not a `-dev`
   one.
2. Upload the bundle and verify it:

   ```bash
   uv run mo webapp upload --verify
   ```

   The destination (host, user, remote path, key) comes from the `--host`/`--user`/
   `--remote-path` flags or the `MICRO_OTTER_UPLOAD_*` variables of your shell.
3. Open `https://<site>/html/version.json` and confirm it reports that `appVersion`.

## Related

- [index.md](index.md) — the release overview: every task page and the steps each takes.
- [app.md](app.md) — the shared release path and its preconditions.
- [details.md](details.md) — the reference: the asset list, the rules and the checks.
- [hosted-webapp.md](../../dev/deployment/hosted-webapp.md) — options, `MICRO_OTTER_UPLOAD_*`
  variables, prune safety and every error code.
