# Changes since version 1.52.0

## New Features

- **Release draft attaches the Windows exe** — the draft used to carry the wheel only, and the exe was
  built and uploaded by hand afterwards. The workflow now runs the Windows build for the same tag and
  attaches both artifacts in the one command that creates the release, so a failed wheel or a failed
  exe build ends the run with no draft at all instead of a release that is missing a file or carries
  one nobody checked.
- **One Windows build serves CI and the release** — the exe steps moved into a callable workflow that
  CI's `windows` job and Release draft both call, so the exe a release carries is the exe CI checks,
  and a change to those steps can no longer reach one caller without the other.

## Bug Fixes

- **A tag can no longer get two draft releases** — `gh release create --verify-tag` verifies the tag,
  not the releases, and a draft answers 404 to every by-tag lookup, so two runs of Release draft
  produced two releases for one tag and the upload then counted two wheels. The run now reads the
  releases list before anything is built and refuses a tag that already has a release, naming the
  release id, its draft state and its asset count, and only one release-draft run is allowed at a
  time.
- **A duplicate wheel says which releases carry it** — the upload stopped on "2 wheel assets" without
  saying where they were, so the duplicate draft had to be found by hand. The message now lists the
  release ids and names the duplicate draft as the cause.
