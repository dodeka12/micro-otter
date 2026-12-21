# Release the app

How a maintainer ships the app: the wheel, the Windows exe and the PyPI upload. The publication pull
request is merged and its merge minted the `v<version>` tag; the first step turns that tag into a
draft release, and the draft is published by hand. Rules and index setup: [details.md](details.md).

## Before you start

- The newest `v*` tag is on the repository's Tags page.
- No draft for another version waits on the Releases page — delete it first; a tag carries one
  release.
- The one-time index setup is done:
  [Prerequisites and one-time setup](details.md#prerequisites-and-one-time-setup).

## Steps

### 1. Create the draft release

No draft exists yet: this run creates it. **Actions → Release draft → Run workflow**: leave
*Tag to release* empty for the newest `v*` tag (or type `v<version>`), keep *Use workflow from* on
`main`, then **Run workflow**.

```bash
gh workflow run release-draft.yml --repo dodeka12/micro-otter
```

The run builds the wheel and the exe, verifies both, and only then creates the draft
`Micro-Otter <version>` carrying them. Nothing is downloadable yet. A failed build leaves no draft.

### 2. Rehearse on TestPyPI

**Actions → Publish to PyPI → Run workflow**: *Index to upload to* `testpypi`, tag empty. This
reads the **draft** release.

```bash
gh workflow run pypi-publish.yml -f target=testpypi --repo dodeka12/micro-otter
```

### 3. Try both files by hand

Install the wheel from TestPyPI the way a reader installs it — every flag is required
([Index upload detail](details.md#index-upload-detail)); this is the file the draft carries.

```bash
uvx --index https://test.pypi.org/simple --default-index https://pypi.org/simple \
    --index-strategy unsafe-best-match micro-otter serve
```

- the editor loads on <http://127.0.0.1:8000>;
- `curl -s http://127.0.0.1:8000/api/server-capabilities` reports the version you are releasing.

On a Windows machine without Python, download `micro-otter.exe` from the draft:

```powershell
.\micro-otter.exe --help
.\micro-otter.exe serve --port 8123
```

- the editor loads on <http://127.0.0.1:8123>, and the capabilities URL reports the same version;
- SmartScreen blocking the unsigned exe is expected: *More info → Run anyway*.

### 4. Publish the release

**Releases → the draft → Publish release.** A button, not an Actions run. The release is immutable
from here, and the documentation site freezes the version
([Documentation site lifecycle](details.md#documentation-site-lifecycle)).

```bash
gh release edit "$TAG" --draft=false --repo dodeka12/micro-otter
```

### 5. Upload the released wheel to PyPI

**Actions → Publish to PyPI → Run workflow**: *Index to upload to* `pypi`, tag empty. It refuses a
draft, so step 4 — publishing the release — comes first.

```bash
gh workflow run pypi-publish.yml -f target=pypi --repo dodeka12/micro-otter
```

## If a check fails before publishing

Do not publish. Delete the draft, fix the problem through a new publication pull request (its merge
mints the next patch tag), and start again at step 1. The version stays on TestPyPI and never
reaches PyPI.

## Related

- [index.md](index.md) — the release overview: every task page and the steps each takes.
- [details.md](details.md) — the reference: tag naming, what a release contains, the pipeline
  detail, the index setup, fallbacks and rules.
- [webapp.md](webapp.md) — publishing only the hosted web app.
- [firmware.md](firmware.md) — the firmware release (`firmware-v<base>`).
