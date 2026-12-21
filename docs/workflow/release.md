# Cutting a release

Reference for publishing Micro-Otter. Each task has its own page; this page holds the facts they
share — tag naming, what a release contains, what runs without you, the one-time setup, the
pipeline and index detail, the documentation site lifecycle, the fallbacks and the rules.

| Task | Page |
| --- | --- |
| App release: wheel, exe, TestPyPI rehearsal, PyPI upload | [release-app.md](release-app.md) |
| Hosted web app only | [release-webapp.md](release-webapp.md) |
| Firmware release: one image per board, packages, notice | [release-firmware.md](release-firmware.md) |

Every command named on those pages exists in `src/micro_otter/cli/app.py`, `deploy/packaging/` or
`tools/`.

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
[firmware-index.md](../dev/firmware-compile/firmware-index.md), and the command that drives it is in
[firmware-release-script.md](../dev/firmware-compile/firmware-release-script.md).

## What happens without you

CI validates only. The `python`, `web`, `docs`, `packaging`, and `docker` jobs never build a
firmware image, an exe, or a tag, and the `windows` job is `workflow_dispatch`-only: it runs the exe
build on request, using the same callable build the release draft runs. The full job table and the
local equivalents are in
[build-and-deployment.md](../dev/guides/build-and-deployment.md#cicd-integration).

Two things happen without a command from you, and neither is a finished release:

- `docs-deploy.yml` publishes the documentation site on every merge, and freezes a version when a
  release is published (see [Documentation site lifecycle](#documentation-site-lifecycle)). It is
  a website, not a release artifact: nothing downloads it.
- `bump-version.yml` mints the next `v<version>` tag on a merge into the public `main`, and stops
  there: no wheel, no release. The wheel, the Windows exe and the **draft** release come from a
  workflow you start yourself (`release-draft.yml`), and the decision to publish stays with you, so
  nothing downloadable can appear by accident.

Two things are left for you to start: **Release draft**, which builds both artifacts and opens the
draft, and the two index uploads. The first upload is the TestPyPI rehearsal, which can run as soon
as the draft exists; the second is the PyPI upload, which waits for the published release. Both are
manual because a version an index accepted can never be replaced, so they have to be a decision, not
a side effect.

A firmware release is the one command of [release-firmware.md](release-firmware.md); no workflow
tags, builds, or uploads one.

## Prerequisites and one-time setup

- A clean checkout of the commit to release, with `git status` empty.
- A local runtime toolchain for a firmware build (the devcontainer installs it from the canonical
  pins in `deploy/toolchain/versions.env`), or a Docker host able to build the compile image
  (`deploy/docker/Dockerfile.compile`) as the fallback.
- A Windows host only for the fallback route that builds the exe by hand (`build-exe.ps1` cannot
  cross-compile); the draft builds it on a Windows runner.
- An authenticated `gh` (`gh auth status`). Only a hand-made tag needs a `git` identity whose tags
  are signed; the workflow's tag carries the bot as its author.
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
before it, so a merge that reworks the tag pipeline mints its tag with the reworked pipeline — the
publication of 2026-12-05 did exactly that, tagging `v1.45.0` from the branch that introduced the
split. The manual half is the other way round: **Run workflow** always runs the copy on the default
branch, so a change to `release-draft.yml` takes effect from the next run after it is on `main`, and
an unmerged branch can never be exercised that way.

### What `release-draft.yml` does

`release-draft.yml` (**Release draft** in the Actions list) is started by hand, once per release. It:

1. resolves and validates the tag — it refuses a name outside `v<version>`, a tag that does not
   exist, and a checkout with no `v*` tag at all, and it never creates one;
2. refuses a tag that already has a release, naming the release and its id. A tag carries at most one
   release, and a **draft is invisible to a by-tag lookup** — which is why a second run used to create
   a second draft for the same tag, and why the check reads the releases list instead. Deleting a
   duplicate stays your step: a reused draft would let the wheel the rehearsal read change under the
   same version number;
3. checks out **that tag** and builds the wheel there, because a wheel built from a branch carries a
   `-dev` version;
4. installs and smokes the wheel, and checks that the filename carries the released version
   (`-dev` in the name means the build read the wrong history);
5. runs the Windows exe build from the same tag — the callable workflow CI's `windows` job also uses —
   which fails unless the built commit is exactly that tag and the running exe reports its version;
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

## Changelog

Every product change ships its changelog entry in the pull request that carries it, titled
`# Changes since version <last-tag>`; the release does not generate or rewrite one. The format, the
file naming and the `git describe` command that finds `<last-tag>` are in
[changelog.md](changelog.md).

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
[build-and-deployment.md](../dev/guides/build-and-deployment.md#documentation-site-publishing).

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
- **A firmware build without the local toolchain** — the compile-image route in
  [release-firmware.md](release-firmware.md#manual-compile-image-fallback).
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

Flashing an imported image on a real board is still a separate, deferred check: it needs hardware.

### Verification of the hosted web app

`mo webapp upload --verify` compares the remote sizes with the manifest inside the SFTP session and
makes no HTTP request. Open `https://<site>/html/version.json` by hand afterwards and confirm it
reports the `appVersion` of the build.

### What a release must never contain

A `-dev.` artifact, a firmware image in the app release, an exe in the firmware release, or a wheel
that is not the asset of a published release. The upload takes the released file, re-verifies it,
and uploads it unchanged.

### `release.json` checks

`npm run check:firmware-release` (also part of `check:ci-local`) validates `release.json` and, when
`GITHUB_REF` names a `firmware-v*` tag, asserts the tag equals `firmware-v<releaseVersion>`. Never
bump `release.json` except when cutting a new tag: it is metadata, not the version source — the tag
is.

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
- Never bump `release.json` except when cutting a new tag.
- `release.json` is metadata, not the version source — the tag is.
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
  `GITHUB_REF` names a `firmware-v*` tag, asserts the tag equals `firmware-v<releaseVersion>`.

## What this page does not cover

- **Hosting the index.** `index.json` is generated next to the assets and rendered into the release
  body; it is not attached as a release asset and no hosted page is built from it. No URL is
  defaulted anywhere, so the Firmware tab's **Import from URL…** field still starts empty.
- **Code signing, notarization, and OTA.** There is no code-signing step, no notarization, and no
  delta/OTA or rollback channel in this procedure.
- **Windows-native firmware compile.** The compile image (or WSL with a Docker daemon) stays the only
  fallback when the host toolchain is unavailable.
- **The collection source-upload fallback.** Releases change nothing in deployment: `missing` and
  `override-required` packages still upload local source with the existing warning.
- **Building and publishing the documentation site.** It republishes itself on every merge and freezes
  a version when a release is published; the workflow, the Pages setting and the two addresses are in
  [build-and-deployment.md](../dev/guides/build-and-deployment.md#documentation-site-publishing).

## Related

- [release-app.md](release-app.md) — the app release.
- [release-webapp.md](release-webapp.md) — the hosted web app release.
- [release-firmware.md](release-firmware.md) — the firmware release.
- [../dev/firmware-compile/firmware-release-script.md](../dev/firmware-compile/firmware-release-script.md)
  — the firmware release command's contract.
- [../dev/guides/build-and-deployment.md](../dev/guides/build-and-deployment.md#documentation-site-publishing)
  — the docs workflow and the Pages setting.
