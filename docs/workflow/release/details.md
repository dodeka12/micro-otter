# Release reference

Reference for publishing Micro-Otter. The [release overview](index.md) names the page for each task
and the order the steps take; this page holds the facts they share — tag naming, what a release
contains, what runs without you, the one-time setup, the pipeline and index detail, the
documentation site lifecycle, the fallbacks and the rules.

Every command named on the task pages exists in `src/micro_otter/cli/app.py`, `deploy/packaging/`
or `tools/`.

## Tag naming and numbering

A release is an immutable tag: `firmware-v<base>` names the firmware release, `v<version>` names the
app release. The tag **is** the release, and the assets live on it.

### Why `firmware-v` and not `v`

The Python package version is derived by setuptools-scm/hatch-vcs from plain `v*` tags
(`v1.25.0`, …). A bare `v1.0.0` firmware tag would therefore **rewrite the package version**.
The `firmware-v` prefix keeps the two tag spaces independent — it is the single reason the prefix
is not optional.

### How the app version number is chosen

The version is the highest bump read from the merge: every line of the pull request title, its body
and its commit messages is scanned for a conventional `type(scope):` prefix (`feat` → minor,
`fix`/`chore`/`docs`/`perf`/… → patch, `!` or `BREAKING CHANGE` → major). A merge into the public
tree is titled `chore(publish): …` and lists its commits as body bullets, so scanning only the
subject line would release it as a patch.

Two markers written anywhere in the pull request description override the derived level:
`#major`, `#minor` or `#patch` force it, and `#none` tags nothing at all, for a merge that only
touches the repository itself.

The number is permanent once a release has used it, and the tag must sit on the merge commit. A pull
request opened from a fork runs with a read-only token even after it merges, so the tag push fails
there: merge it, then start **Release tag** with **Run workflow**.

**Run workflow** on `bump-version.yml` does the same on demand, at a patch level unless the merge
markers say otherwise — useful when a release must be cut without a new pull request, for example
after a merge whose tag push failed. A tag pushed by hand does not start either workflow: nothing
listens to a tag push. It is also the only way to get a **signed** tag, because a tag the workflow
pushes carries the bot as its author and no signature.

### How the firmware version number is chosen

Derived from the release-relevant work since the last `firmware-v*` tag and written into
`release.json` before the release is published — no number is chosen by hand, and no hook or
workflow bumps it:

- **Level.** `!` in the conventional subject of the change that produced the current content →
  major, `feat` → minor, anything else → patch. A changed `MICROPYTHON_VERSION` pin in
  `deploy/toolchain/versions.env` raises the level to at least minor, because the pin is a
  constituent of every image.
- **Content, not a commit range.** The comparison is the difference between the tag's tree and
  the current tree, because the published repository holds a squashed copy of the private work:
  the private commits of an earlier release are not in the tag's history, and counting them would
  count them again on every later release. A file whose content equals the tag's is no change
  however it got there, and of the commits touching a changed file only the ones that produced
  the content being released name the level.
- **No release-relevant change → no version change.** A change counts when it touches a path an
  image is built from — the device tree's `runtime/`, `tools/` or `node_pkgs/`, the runtime
  assets, the compile backend that stages and packages an image
  (`src/micro_otter/tools/firmware_compile/`), or the release script
  `tools/publish_firmware_release.py`. A documentation, web-app, test or CI commit therefore
  never earns a firmware release.
- **One pending release at a time.** The manifest, `latest_versions.json` and `runtime_lineage.json`
  name the next version and its records before publication, and they travel in the same pull
  request. A second version cannot be prepared on top of an untagged one.
- **The first release is `1.0.0`,** because no earlier `firmware-v*` tag names a base. A number a
  release has used is permanent, as for the app.

### The manifest before publication

`src/micro_otter/nodes/device/firmware/release.json` names the next release before its tag exists:

| Field | Value before publishing |
| --- | --- |
| `releaseVersion` | the new plain `X.Y.Z` — no `-pre` suffix, no build part |
| `kind` | `stable` or `prerelease` (metadata only) |
| `tag` | exactly `firmware-v<X.Y.Z>`, the same version |
| `releasedAtUtc` | always `null` — the tag and its GitHub Release carry the release time |

```json
{
  "schemaVersion": 1,
  "releaseVersion": "1.0.0",
  "kind": "stable",
  "releasedAtUtc": null,
  "tag": "firmware-v1.0.0"
}
```

A firmware build reads its version from git: the newest reachable `firmware-v*` tag is the base, a
commit past it builds `<base>-dev.<n>.g<sha7>`, and a checkout with no `firmware-v*` tag falls back
to the manifest's `releaseVersion` and builds `<releaseVersion>-dev.0.g<sha7>`. That fallback is
what the Firmware tab shows while no `firmware-v*` tag exists: a dev build of the version
`release.json` names, not a release.

The manifest names the next release before its tag exists, so while it names a version newer than
the newest tag every build reports `<releaseVersion>-dev.0.g<sha7>` — never the older tag's
version. A manifest older than the newest tag stops with `ReleaseManifestBaseMismatchError`.

The tag the number becomes is minted on the merge commit by `firmware-tag.yml` — see
[What happens without you](#what-happens-without-you) — from `release.json` as merged. Nothing in
the public tree computes the number.

## What a release contains

### App release (`v<version>`)

The app release carries the wheel and, for Windows users, the exe. It never carries a firmware image
— no installer artifact does (see *Firmware view → Get an official image* in the user docs). No sdist
is published: it cannot carry the built web app, so it is not an install path.

### Firmware release (`firmware-v<base>`)

A firmware release ships one paired artifact set per board — the exported `<stem>.firmware.zip`
(recommended: it keeps the firmware identity and the package inventory) and the raw `<stem>.bin`
(fallback) — plus the release-level `NOTICES.md`.

- The `<stem>.manifest.json` sidecars travel inside each `.firmware.zip`; they are not separate
  assets.
- `NOTICES.md` is uploaded once as its own asset and linked from the body; each package also
  carries the same build-specific notice as a member.
- `index.json` (one machine-readable entry per board) stays in the local release directory, and
  `release-notes.md` becomes the release body. Hosting the index is a separate, later decision, and
  nothing in `src/micro_otter/` reads it.
- `--verify-tag` makes `gh` fail instead of silently creating the tag at `HEAD`, which is the
  mistake that would publish assets for the wrong commit. `--latest=false` keeps the *Latest* badge
  on the app release, so a visitor looking for the installer is not sent to a firmware page.
- The release refuses an image that contains an add-on package (`release-index-addons-present`);
  rebuild without the add-on after checking its licence, because publishing it carries the licence
  obligation.

The generator's contract — options, document shape, failure codes — is
[firmware-index.md](../../dev/firmware-compile/firmware-index.md), and the command that drives it is in
[firmware-release-script.md](../../dev/firmware-compile/firmware-release-script.md).

### Hosted web app bundle

`mo webapp upload` uploads `index.html`, `html/version.json`, `privacy.html` and every file the build
manifest lists. `index.html` and `html/version.json` are never pruned, so a visitor keeps a working
page until the new one is in place. The upload carries no firmware image and touches no release
asset; the prune rules and options are in
[hosted-webapp.md](../../dev/deployment/hosted-webapp.md).

## What happens without you

CI validates only. The `python`, `web`, `docs`, `packaging`, and `docker` jobs never build a
firmware image, an exe, or a tag, and the `windows` job is `workflow_dispatch`-only: it runs the exe
build on request, using the same callable build the release draft runs. The full job table and the
local equivalents are in
[build-and-deployment.md](../../dev/guides/build-and-deployment.md#cicd-integration).

Three things happen without a command from you, and none is a finished release:

- `docs-deploy.yml` publishes the documentation site on every merge, and freezes a version when a
  release is published (see [Documentation site lifecycle](#documentation-site-lifecycle)). It is
  a website, not a release artifact: nothing downloads it.
- `bump-version.yml` mints the next `v<version>` tag on a merge into the public `main`, and stops
  there: no wheel, no release. The wheel, the Windows exe and the **draft** release come from a
  workflow you start yourself (`release-draft.yml`), and the decision to publish stays with you, so
  nothing downloadable can appear by accident.
- `firmware-tag.yml` mints `firmware-v<releaseVersion>` on a merge into the public `main` once the
  committed firmware records cover the device source, and stops there: no image is built and no
  release is opened. An already-tagged version is left alone, so a merge that carries no new release
  record writes nothing. The images and the upload stay the one command of
  [firmware.md](firmware.md).

Two things are left for you to start: **Release draft**, which builds both artifacts and opens the
draft, and the two index uploads. The first upload is the TestPyPI rehearsal, which can run as soon
as the draft exists; the second is the PyPI upload, which waits for the published release. Both are
manual because a version an index accepted can never be replaced, so they have to be a decision, not
a side effect.

## Prerequisites and one-time setup

- A clean checkout of the commit to release, with `git status` empty.
- A local runtime toolchain for a firmware build — `uv run micro-otter toolchain install` run in the
  checkout at the tag, which reads that checkout's `deploy/toolchain/versions.env` and installs into
  `~/.micro-otter/toolchain`, outside the repository; the devcontainer's `/opt` copy installed at
  creation from the same pins counts — or a Docker host able to build the compile image
  (`deploy/docker/Dockerfile.compile`) as the fallback.
- A Windows host only for the fallback route that builds the exe by hand (`build-exe.ps1` cannot
  cross-compile); the draft builds it on a Windows runner.
- An authenticated `gh` (`gh auth status`). No `git` signing identity takes part in a firmware
  release: both workflows' tags carry the bot as their author, and the publish command never makes
  a tag.
- `npm run check:firmware-release` green, and `uv sync --group dev` run once so `uv run mo …`
  resolves.
- For the index uploads: the `testpypi` and `pypi` GitHub environments and one pending trusted
  publisher per index — both are settings in the two web interfaces, not files in this repository,
  and the next section sets them up.

### Preparing the two indexes (once)

The index uploads authenticate through a **pending trusted publisher** on each index and nothing
else, so four values have to agree exactly. A typo in any one of them shows up as a permission error
on the first run, never as a hint.

| Field | Value |
| --- | --- |
| Repository owner | `dodeka12` |
| Repository name | `micro-otter` |
| Workflow name | `pypi-publish.yml` — the file name, not the `name:` line inside the file |
| Environment | `testpypi` on TestPyPI, `pypi` on PyPI |

No token, secret or repository variable takes part, so *Settings → Secrets and variables* holds
nothing for this.

**Create the environments first.** Under *Settings → Environments*, add `testpypi` and `pypi` by
hand. Their names are what the trusted publisher was registered with, so a run that names an
environment GitHub does not know creates it silently on the spot — and a name that differs from the
publisher's is a permission error on the first upload. Leave **Required reviewers** unticked: starting
the run by hand is already the decision that a permanent version may be uploaded, and a reviewer rule
only asks the same person for that decision a second time. Restrict **Deployment branches and tags**
to `main` instead, which is the rule that earns its keep: a manual run executes the workflow file from
the ref you select, and the index matches that file's *name* alone, so without the rule a push to a
branch is all it takes to change what the upload does.

**Then the two pending publishers.** TestPyPI keeps a database of its own and therefore needs an
account of its own (<https://test.pypi.org/account/register/>), and both indexes require two-factor.
In each account's sidebar open **Publishing → Add a new pending publisher → GitHub** and fill in the
three identifiers and the environment from the table. A pending publisher creates the project on the
first successful upload and turns into an ordinary one — and that upload is what reserves the name,
because until it lands anyone else may register the same name and invalidate the entry. A wrong
value therefore costs one failed run and nothing more.

## App release pipeline detail

### What `bump-version.yml` does

It runs when a pull request is merged into the public `main`, derives the next version from the
merge and pushes the resulting `v<version>` tag onto the merge commit — nothing else. No wheel is
built and no release is created, so a tag with no release yet is a normal intermediate state, not a
failure.

Nothing has to be switched on before a change to these rules applies. A `pull_request: closed` run
uses the workflow file from the pull request's own branch rather than from the `main` that stood
before it, so a merge that reworks the tag pipeline mints its tag with the reworked pipeline. The
manual half is the other way round: **Run workflow** always runs the copy on the default
branch, so a change to `release-draft.yml` takes effect from the next run after it is on `main`, and
an unmerged branch can never be exercised that way.

### What `release-draft.yml` does

`release-draft.yml` (**Release draft** in the Actions list) is started by hand, once per release. It:

1. resolves and validates the tag — it refuses a name outside `v<version>`, a tag that does not
   exist, and a checkout with no `v*` tag at all, and it never creates one;
2. refuses a tag that already has a release, naming the release and its id. A tag carries at most one
   release, and a **draft is invisible to a by-tag lookup**, so the check reads the releases list
   instead. Deleting a duplicate stays your step: the rehearsal reads the wheel through the release,
   so a reused draft would let that file change under the same version number;
3. checks out **that tag** and builds the wheel there, because a wheel built from a branch carries a
   `-dev` version;
4. installs and smokes the wheel, and checks that the filename carries the released version
   (`-dev` in the name means the build read the wrong history);
5. runs the Windows exe build from the same tag — the callable workflow CI's `windows` job also
   runs it — and fails unless the built commit is exactly that tag and the running exe reports its
   version;
6. creates the release as a **draft**, titled `Micro-Otter <version>`, with generated notes, the wheel
   and the exe attached.

Both builds run before the release exists, so a failed wheel or a failed exe build ends the run with
**no draft at all** — never with one that is missing an asset or carries one nobody checked. Nothing
needs preparing and nothing can be tagged by this run. Check the result before continuing: the draft
must show the wheel and the exe for the version you are releasing, and a second run for the same tag
must refuse with that release's id in the log.

## Index upload detail

`pypi-publish.yml` (**Publish to PyPI** in the Actions list) does the upload, one index per run, from
the file the release already carries. The two targets follow different rules:

- **`testpypi` uploads a draft.** It is the rehearsal, and trying the version out is what TestPyPI is
  for, so it reads the release whether or not it is published — which is how the version can be tried
  right after the draft exists, while the release is still a draft and before anyone can download it.
- **`pypi` takes a published release only.** A draft is refused with a message that says so, because
  a version PyPI accepted is permanent and its assets can no longer be changed.

A run whose tag has no release at all stops even earlier and names **Release draft**, the workflow that
creates one — the two states are different mistakes and the log says which one you are in. The tag
field may stay empty for the newest `v*` tag.

Three properties of that run matter:

- it downloads the wheel the release carries and installs it in a throwaway environment before
  anything is uploaded, so no step of it rebuilds the wheel — the bytes on the index are the bytes on
  the release;
- a version an index accepted can never be replaced, which is why TestPyPI goes first and PyPI
  second: the rehearsal is the only chance to catch a broken page, and re-running an upload for a
  version that already exists fails on purpose instead of reporting success;
- the rehearsal is the one install in this procedure that reads two indexes at once — the package
  from TestPyPI, its dependencies from PyPI — and it resolves only with the flag explained below.

Because nothing is rebuilt, the wheel the rehearsal uploads is the file the published release will
carry, so publishing does not need a second TestPyPI run — the page the first one read back is the
page a reader will see. Re-run only the `uvx` line if you want the install rehearsed again.

`--index` names TestPyPI and `--default-index` names PyPI, and uv searches a named index before the
default one, so the package itself is taken from TestPyPI. Precedence alone does not make the install
work: TestPyPI carries old rows under several of our dependency names (`esptool` 0.1.0, `typer`
0.0.1, `rich` 0.0.0, `websockets` 9.0), and uv's default strategy reads a package name from the first
index that has it, which leaves the package's version floors unsatisfiable.
`--index-strategy unsafe-best-match` makes uv read all indexes and keep the highest version that
satisfies the requirement, so a stale row is simply skipped.

The flag is called unsafe for a reason: a distribution uploaded to TestPyPI may carry a dependency's
name and would then be installed in its place. That is why the rehearsal stays your check, and the
only install path handed to a user is `uvx micro-otter serve` after the PyPI upload.

The run needs the `testpypi`/`pypi` environments and the two pending trusted publishers from
[Preparing the two indexes (once)](#preparing-the-two-indexes-once): the environment name is what
the index matches the OIDC token against, and there is no token to put anywhere. Starting the run
is the only confirmation it asks for.

## Firmware release pipeline detail

`tools/publish_firmware_release.py` publishes one firmware release from a clone checked out at the
tag. In order it:

1. refuses a dirty tree, an invalid or disagreeing manifest, and a tag outside `firmware-v`;
2. requires the tag: fetches it from `origin` when it is absent locally, refuses a tag that exists
   nowhere (`firmware-release-tag-missing`) and a tag that names another commit than `HEAD`
   (`firmware-release-tag-moved`) — `--checkout` detaches the checkout at the tag instead;
3. builds every board in `boards.json` at that tag, so each image carries `X.Y.Z` itself;
4. exports each package into `dist/release-<base>` beside the raw `.bin` and its sidecar;
5. writes `index.json`, `release-notes.md` and `NOTICES.md`;
6. enforces the gates — no `-dev` artifact, the released version on every image and sidecar, no
   stray file, one notice row per image;
7. refuses a tag that already has a release, then creates the GitHub Release with the assets.

`--tag` is optional: without it the command releases `firmware-v<releaseVersion>` from the manifest,
and a `--tag` that names another version is refused. `--dry-run` runs every local step and only
prints the `gh release create` command. A failed `gh release create` comes after all local work, so
a rerun continues from the release step. Every refusal prints its own `firmware-release-*` code and
leaves the tag untouched: the command never creates, pushes or moves a tag.

The compile image runs as the non-root `microotter` user (uid 10001), so a mounted output directory
has to be writable by it, and it has no `.git`, so it resolves the version from `release.json` alone.
Options, every failure code and the uploaded assets are in
[firmware-release-script.md](../../dev/firmware-compile/firmware-release-script.md).

## Changelog

Every product change ships its changelog entry in the pull request that carries it, titled
`# Changes since version <last-tag>`; the release does not generate or rewrite one. The format, the
file naming and the `git describe` command that finds `<last-tag>` are in
[changelog.md](../changelog.md).

## Documentation site lifecycle

The site is a website, not a release artifact: nothing downloads it, and it carries no release
assets. `docs-deploy.yml` writes it on three paths:

- a merge to `main` (or **Run workflow**) overwrites `latest`, so the root address always shows the
  current docs;
- a **published app release** freezes `<version>` from the release tag, so the site keeps a copy at
  `https://dodeka12.github.io/micro-otter/<version>/` while the root address keeps following the
  newest build. `latest` is untouched by a freeze, and the version selector shows an entry only for
  versions that have a release.
- a published `firmware-v*` release freezes nothing: the tag does not start with `v`.

After every path the site keeps `latest` plus the versions whose `v<version>` tag has a GitHub
Release (a draft counts), deletes the rest, and collapses the `gh-pages` branch to one root commit.
The workflow, the Pages setting and what the branch holds are in
[build-and-deployment.md](../../dev/guides/build-and-deployment.md#documentation-site-publishing).

### Freezing a version by hand

Only when Actions was unavailable when the release was published, freeze it from a clone of this
repository that has push access with the commands the workflow runs. This fallback is valid only
once a release for the version exists: a version no release names is pruned again by the next
deploy.

```bash
git switch --detach v<version>
uv sync --group docs
uv run mike deploy --push --title <version> <version>
git switch -
```

mike builds the pages and pushes the `gh-pages` branch, and that push is the deployment. A repeated
run is safe: mike overwrites that version's directory instead of adding a second copy.

## Fallbacks and recovery

- **A tag is never moved, deleted or reused.** After a release is published its name stays locked,
  even if the tag is removed, and a version an index accepted can never be replaced: the only fix
  for a mistake there is a higher version number.
- **A tag by hand.** Tag first (`git tag -s v<version> -m "Micro-Otter <version>"` and push it), then
  run **Release draft** for that tag; the run builds both artifacts from it.
- **A release assembled without any workflow** — a repository without Actions, or a build from a
  tree that is not the public one. Build both artifacts and create the draft yourself from the
  tagged tree, with the exe built on Windows:

  ```powershell
  git clone --branch v<version> <public clone url> C:\mo-release
  cd C:\mo-release
  pwsh -File deploy/packaging/build-exe.ps1
  dist\micro-otter.exe --help
  dist\micro-otter.exe serve --port 8123   # then open http://localhost:8123 and stop it
  ```

  ```bash
  bash deploy/packaging/build-wheel.sh
  bash deploy/packaging/verify-wheel.sh

  gh release create v<version> --draft --verify-tag --title "Micro-Otter <version>" --generate-notes \
      dist/micro_otter-*.whl dist/micro-otter.exe
  ```

  A hand-built exe is also uploaded to the draft workflow's draft (`gh release upload`).
- **A firmware tag that never appeared.** `firmware-tag.yml` runs on a merge into `main` and on
  **Run workflow**. When a merge minted nothing — a rejected push from a concurrent run, or a
  version whose records were not yet complete — start **Run workflow** on `firmware-tag.yml`: it
  reads the version from `release.json` as merged and mints `firmware-v<version>` again. The
  publish command refuses a missing tag instead of creating one.
- **A firmware build without the local toolchain** — the compile-image route in
  [firmware.md](firmware.md#manual-compile-image-fallback).
- **A release drafted twice.** A second **Release draft** run refuses by naming the release that is
  already there; delete a duplicate by its id deliberately, and never let two releases carry one tag
  — the upload step reads the wheel through the release and refuses a tag that carries two.

Either manual route still ends at the published release, and the index uploads stay with
`pypi-publish.yml` in every route: trusted publishing is the only credential, and a hand upload would
need an API token this repository deliberately does not keep.

## Checks

### Verification without a board

The one check every firmware release can run anywhere: import the published package into an empty
publish root and look at what landed. This proves the URL, the checksum, the sidecar and the package
inventory, without a board attached.

```bash
uv run mo fw import --url \
    https://github.com/<owner>/micro-otter/releases/download/firmware-v<base>/<stem>.firmware.zip \
    --firmware-dir /tmp/fw-check
uv run mo fw list --firmware-dir /tmp/fw-check --json
```

The imported entry must report `hasManifest: true`, a `contentHash`, `runtimeFirmwareVersion` equal
to `<base>`, and a populated `embeddedPackages`. An image that imports with an empty inventory is the
wrong artifact (a bare `.bin`), not a pass. Delete `/tmp/fw-check` afterwards.

Flashing an imported image on a real board is a separate, deferred check: it needs hardware.

### Verification of the hosted web app

`mo webapp upload --verify` compares the remote sizes with the manifest inside the SFTP session and
makes no HTTP request. Open `https://<site>/html/version.json` by hand afterwards and confirm it
reports the `appVersion` of the build: a stale cache in front of the site shows up only there.

### What a release must never contain

A `-dev.` artifact, a firmware image in the app release, an exe in the firmware release, or a wheel
that is not the asset of a published release. The upload takes the released file, re-verifies it,
and uploads it unchanged.

### `release.json` checks

`npm run check:firmware-release` (also part of `check:ci-local`) validates `release.json` and, when
`GITHUB_REF` names a `firmware-v*` tag, asserts the tag equals `firmware-v<releaseVersion>`. With
`--require-records` — the mode `firmware-tag.yml` runs — it also refuses when the committed records
do not cover the device source at that version and reports whether the tag still has to be minted
(`action=mint`) or already exists (`action=exists`). `release.json` changes only when a new version
is prepared: it names the release, and the tag is what a build reads its version from.

## Rules

- Never move or delete a pushed `firmware-v*` or `v*` tag, and never reuse a version number: after a
  release is published, its name stays locked even if the tag is removed.
- Never reuse or replace a version an index accepted: it refuses a second file under the same
  version, so a mistake there can only be fixed by releasing a higher number.
- Never upload a wheel that is not the asset of a published release. The upload takes the released
  file, re-verifies it, and uploads it unchanged.
- No sdist is published: it cannot carry the built web app, so it is not an install path.
- The index upload is workflow-only. Trusted publishing is the only credential, so there is no token
  to paste into a terminal and no hand upload to fall back on.
- Never bump `release.json` to a version below the newest tag: a manifest older than the newest
  `firmware-v*` tag stops with `ReleaseManifestBaseMismatchError`, because a published version
  number never moves backwards. A manifest newer than the newest tag is the normal pending state:
  it builds as `<releaseVersion>-dev.0.g<sha7>` until its tag exists.
- `release.json` names the release before its tag exists; the tag is what a build reads its version
  from.
- A firmware release is built and uploaded at the tag that already exists: `firmware-tag.yml`
  mints `firmware-v<version>`, and `tools/publish_firmware_release.py` never creates, pushes or
  moves one.
- Never upload a `-dev.` artifact, a firmware image to the app release, or an exe to the firmware
  release.
- A merge publishes the documentation site and mints the app release's tag. The wheel, the exe and the
  draft release follow from a manual run of **Release draft**, a maintainer publishes the release, and
  the index upload follows from **Publish to PyPI**.
- One tag carries one release. A second **Release draft** run refuses by naming the release that is
  already there; delete a duplicate by its id deliberately, and never let two releases carry one tag —
  the upload step reads the wheel through the release and refuses a tag that carries two.
- Which copy of a workflow runs is part of the contract: a `pull_request` run uses the merging
  branch's file, a **Run workflow** run uses `main`'s. A pipeline change therefore takes effect
  on the merge that ships it, and cannot be rehearsed from an unmerged branch.
- A version is frozen into the documentation site from its release tag, never from a branch: the
  published release does it through `docs-deploy.yml`. The site keeps `latest` plus the versions that
  have a GitHub Release (a draft counts); every other version is deleted, and the `gh-pages` history
  is collapsed to one commit after each deploy.
- A hosted publish uploads static files only; it never rewrites, moves or deletes a release asset.
- `npm run check:firmware-release` (also part of `check:ci-local`) validates `release.json` and, when
  `GITHUB_REF` names a `firmware-v*` tag, asserts the tag equals `firmware-v<releaseVersion>`;
  `firmware-tag.yml` adds `--require-records` and refuses an uncovered device source before minting.

## What this page does not cover

- **Hosting the index.** `index.json` is generated next to the assets and rendered into the release
  body; it is not attached as a release asset and no hosted page is built from it. No URL is
  defaulted anywhere, so the Firmware tab's **Import from URL…** field starts empty.
- **Code signing, notarization, and OTA.** There is no code-signing step, no notarization, and no
  delta/OTA or rollback channel in this procedure.
- **Windows-native firmware compile.** The compile image (or WSL with a Docker daemon) stays the only
  fallback when the host toolchain is unavailable.
- **The collection source-upload fallback.** Releases change nothing in deployment: `missing` and
  `override-required` packages still upload local source with the existing warning.
- **Building and publishing the documentation site.** It republishes itself on every merge and freezes
  a version when a release is published; the workflow, the Pages setting and the two addresses are in
  [build-and-deployment.md](../../dev/guides/build-and-deployment.md#documentation-site-publishing).

## Related

- [index.md](index.md) — the release overview: the page for each task and the steps each takes.
- [app.md](app.md) — the app release.
- [webapp.md](webapp.md) — the hosted web app release.
- [firmware.md](firmware.md) — the firmware release.
- [firmware-release-script.md](../../dev/firmware-compile/firmware-release-script.md)
  — the firmware release command's contract.
- [build-and-deployment.md](../../dev/guides/build-and-deployment.md#documentation-site-publishing)
  — the docs workflow and the Pages setting.
