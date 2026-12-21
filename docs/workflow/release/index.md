# Releasing Micro-Otter

How a maintainer cuts a release: the page to follow for each task and the steps each one takes.

A release is an immutable tag: `v<version>` names the app release, `firmware-v<base>` names the
firmware release. The change and its changelog entry are already on the public `main`, and its merge
minted that tag. The tag **is** the release, and the assets live on it. Everything below starts
from the tag.

## Pick your task

| Task | Page |
| --- | --- |
| App release: wheel, exe, TestPyPI rehearsal, PyPI upload | [app.md](app.md) |
| Hosted web app only | [webapp.md](webapp.md) |
| Firmware release: one image per board, packages, notice | [firmware.md](firmware.md) |
| Reference: tag naming, what a release contains, the pipeline, fallbacks, checks and rules | [details.md](details.md) |

A hosted web app upload is the only path without a tag, a draft release or an index upload.

## The app release — [app.md](app.md)

1. **Create the draft.** **Release draft** builds the wheel and the Windows exe and creates the
   draft release that carries them.
2. **Rehearse on TestPyPI.** **Publish to PyPI** with `testpypi` uploads the draft's wheel.
3. **Try both files.** Install the wheel from TestPyPI and run the exe by hand.
4. **Publish the release.** Publish the draft; it is immutable from there, and the
   [documentation site](details.md#documentation-site-lifecycle) freezes the version.
5. **Upload to the index.** **Publish to PyPI** with `pypi` uploads the released wheel.

## The firmware release — [firmware.md](firmware.md)

1. **Clone at the tag.** Clone the public repository at `firmware-v<base>` and run
   `uv sync --group dev`.
2. **Install the toolchain.** `uv run micro-otter toolchain install` into `~/.micro-otter/toolchain`
   — or skip this and publish from the compile image instead.
3. **Check the manifest.** `npm run check:firmware-release`.
4. **Publish.** The publish command builds every board at the tag, runs its gates and creates the
   release.
5. **Check from outside.** Import the uploaded package and list it ([Checks](details.md#checks)).

## The hosted web app — [webapp.md](webapp.md)

1. **Build.** From the merged `main` commit, `uv run mo webapp build`, and confirm `appVersion`.
2. **Upload.** `uv run mo webapp upload --verify`.
3. **Confirm.** The published `version.json` reports that version.

Before the first release, do the one-time setup in
[Prerequisites and one-time setup](details.md#prerequisites-and-one-time-setup): the two package
indices, an authenticated `gh`, and the compiling toolchain or its compile-image fallback. The
rules every path follows are in [Rules](details.md#rules).

## Related

- [details.md](details.md) — the reference: tag naming, what a release contains, the pipeline and
  index detail, the documentation site lifecycle, fallbacks, checks and rules.
- [changelog.md](../changelog.md) — the entry every release carries.
- [build-and-deployment.md](../../dev/guides/build-and-deployment.md) — the workflows, the jobs and
  the documentation site.
- [firmware-release-script.md](../../dev/firmware-compile/firmware-release-script.md) — the contract
  of the firmware release command.
