# Changes since version 1.51.0

## Bug Fixes

- **The Windows exe reports the release version, or the build fails** — the job checked out a
  shallow, tagless commit, so the version derived from the tags fell back to `0.0.0` and an exe
  built from a branch reported it. The job now fetches the tags, requires the dispatched commit to
  be exactly a `v*` tag, and fails unless the running exe reports that tag's version, so a
  mislabelled exe can no longer be downloaded and attached to a release.
