# Changes since version 1.45.0

## New Features

- **The package installs from PyPI.** `uvx micro-otter serve` runs it without installing anything, and
  `uv tool install micro-otter` installs it once — the two commands the install pages have always
  printed now resolve, with TestPyPI as the rehearsal index.
- **The index page shows real metadata.** The wheel carries a written summary, a GPL-3.0-only license
  expression with the license file, keywords, classifiers and absolute Homepage, Documentation and
  Issues links, so the project page describes the project instead of a template, and `README.md` links
  resolve there.
- **Uploading is a reviewer-gated run of the released file.** A third workflow takes the wheel the
  published release carries, installs it once to verify it, and uploads it to TestPyPI or PyPI —
  TestPyPI first, because a version both indexes refuse to replace. The bytes on an index are the
  bytes on the release; nothing is rebuilt, and the upload authenticates through OIDC, so no API token
  is kept anywhere.

The Windows exe, the draft-then-publish release flow and every existing command are unchanged.
