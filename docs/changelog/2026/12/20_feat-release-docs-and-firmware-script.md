# Changes since version 1.54.0

## New Features

- **A firmware release is one command** — `tools/publish_firmware_release.py` verifies the checkout
  and `release.json`, creates or checks the signed `firmware-v<base>` tag, builds every board in
  `boards.json`, exports each image's `.firmware.zip`, writes `index.json`, the release body and
  `NOTICES.md` through the existing generator, runs the three release gates that used to be checked
  by hand, pushes the tag and uploads a non-latest release with the collected assets. Every refusal
  has a stable `firmware-release-*` code and happens before anything reaches the public remote, and
  `--dry-run` does the local work while only printing the remote commands. The contract is in
  `docs/dev/firmware-compile/firmware-release-script.md`.

- **Publishing an app release freezes its documentation version automatically** — the documentation
  deploy workflow now listens for a published release and deploys `<version>` from the release tag
  under its own name, without touching `latest`; a firmware release matches no version and freezes
  nothing, and a release event never redeploys `latest`.

- **The documentation site keeps only released versions** — after every deploy the site keeps
  `latest` plus the versions that have a GitHub Release (a draft counts) and deletes the rest, and
  the `gh-pages` branch is collapsed to one root commit, so the version selector lists only
  released versions and the branch never grows past the size of one snapshot. Two new tools,
  `tools/prune_docs_versions.py` and `tools/squash_gh_pages.py`, do that work in the deploy workflow
  and can be run by hand.

- **The release procedure is three short pages and a reference** — `docs/workflow/release-app.md`,
  `docs/workflow/release-webapp.md` and `docs/workflow/release-firmware.md` carry the steps a
  maintainer runs, and `docs/workflow/release.md` is the reference behind them: tag naming, what a
  release contains, the documentation site lifecycle, the pipeline detail, fallbacks, checks and
  rules.

## Refactor

- **The maintainer notes keep only what is private** — the releasing pages of the private
  development tree now open with the matching public procedure and keep just the parts that differ
  there (the publication flow, the public checkout a firmware release needs, where the hosted-web
  credentials live by name) instead of repeating commands.
