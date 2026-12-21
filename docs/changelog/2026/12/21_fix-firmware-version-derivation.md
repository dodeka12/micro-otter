# Changes since version 1.58.0

## Bug Fixes

- **A firmware version counts only new release content** — the version derivation read the
  commits since the last firmware tag, and the published repository carries a squashed copy of
  the private work, so the private commits of an earlier release were not in the tag's history
  and were counted again on every later release (an old feature therefore asked for a minor
  bump); the derivation now compares the file content of the tag with the current tree and takes
  the level only from the commits that produced the content being released.
- **Ship-time changes now earn a firmware release** — a change to the compile backend or the
  release upload script alters the released images without touching a device source file, and
  the derivation ignored it; those paths now count like device source does, while documentation,
  tests and the release index generator stay out.
