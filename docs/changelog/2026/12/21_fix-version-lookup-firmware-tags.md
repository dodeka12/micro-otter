# Changes since version 1.56.0

## Bug Fixes

- **A firmware tag no longer becomes the package version** — the version lookup asked `git describe`
  for the nearest tag without restricting the tag family, and `firmware-v1.0.0` sorts before
  `v1.56.0`, so a build of the merge that shipped both releases reported `1.0.0` instead of the app
  version in its wheel, exe and bundle. The lookup now considers only the app's `v*` and `archive/v*`
  tags — the restriction the tagging and release workflows already applied — so a tagged build reports
  that tag and an untagged commit after it reports the usual development version.
