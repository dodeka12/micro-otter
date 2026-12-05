# Changes since version 1.46.0

## Bug Fixes

- **The upload run reads the release's own hash of the wheel.** The step that compares the downloaded
  wheel with the sha256 the release records passed an option the GitHub CLI does not have, so the first
  real run stopped before it looked at the file and nothing was uploaded. It now reads the digest from
  the release API, compares it with the downloaded bytes, and fails on a mismatch instead of printing
  both and continuing.

The upload itself, the environment approval and the order of the two indexes are unchanged. Version
1.46.0 is still free on both indexes, because the refused run never reached the upload step.
