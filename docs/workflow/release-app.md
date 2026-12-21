# Release the app

How a maintainer ships the desktop app: the wheel, the Windows exe, and the PyPI upload. The merge
mints the version tag; every download and every index upload after it is your decision.

## What it produces

- a published GitHub Release `v<version>` carrying the wheel and `micro-otter.exe`;
- a frozen copy of the documentation at `https://dodeka12.github.io/micro-otter/<version>/`.

It never carries a firmware image — that is [release-firmware.md](release-firmware.md). What a
release contains, and why, is in
[release.md](release.md#what-a-release-contains).

## Preconditions

- `main` is clean and its checks are green, and the changelog entry is on the pull request you are
  merging.
- An authenticated `gh` (`gh auth status`).
- The one-time index setup (two GitHub environments and one pending trusted publisher per index):
  [Prerequisites and one-time setup](release.md#prerequisites-and-one-time-setup).

## Steps

### 1. Merge the pull request and note the tag

`bump-version.yml` mints the next `v<version>` tag on the merge commit, and does nothing else.

```bash
gh run list --workflow bump-version.yml --limit 1 --repo dodeka12/micro-otter
git fetch --tags && git describe --tags --abbrev=0 --match "v[0-9]*"
```

If the merge came from a fork the tag push fails (read-only token): merge first, then start
**Release tag** with **Run workflow**. The tag space and the version level are the naming decision —
see [Tag naming and numbering](release.md#tag-naming-and-numbering).

### 2. Open the draft release with both artifacts

```bash
gh workflow run release-draft.yml --repo dodeka12/micro-otter
```

Leave the tag empty for the newest `v*` tag, or pass `-f tag=v<version>` for an older one. The run
builds the wheel and the exe from that tag and only then creates the draft. Check the draft shows
both files for the version you are releasing.

### 3. Rehearse the install from TestPyPI

```bash
gh workflow run pypi-publish.yml -f target=testpypi --repo dodeka12/micro-otter
# wait for green, then install the package the way a reader will:
uvx --index https://test.pypi.org/simple --default-index https://pypi.org/simple \
    --index-strategy unsafe-best-match micro-otter serve
```

The rehearsal reads the **draft** release, so it can run before step 4. Every flag on that `uvx`
line is required — [Index upload detail](release.md#index-upload-detail) explains why. Stop the
server when you are done.

### 4. Publish the release

```bash
TAG=v<version>
gh release edit "$TAG" --draft=false --repo dodeka12/micro-otter
```

A published release is immutable.

### 5. Upload the released wheel to PyPI

```bash
gh workflow run pypi-publish.yml -f target=pypi --repo dodeka12/micro-otter
```

The run takes the wheel the release already carries and re-verifies it; a version an index accepted
can never be replaced.

## The two facts to know at this point

- **The merge mints the tag and nothing else.** No wheel, no exe, no release; the downloadables
  appear only after **Release draft** and your publish step.
- **Publishing freezes the documentation version.** `docs-deploy.yml` checks out the release tag and
  deploys `<version>` under its own name; `latest` stays the `main` docs. Nothing to run by hand,
  and a version no release names is pruned by the next deploy.

## Related

- [release-webapp.md](release-webapp.md) — publishing only the hosted web app.
- [release-firmware.md](release-firmware.md) — the firmware release (`firmware-v<base>`).
- [release.md](release.md) — the reference: tag naming, rules, the documentation site lifecycle,
  the pipeline detail and the fallbacks.
