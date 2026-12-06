# Changes since version 1.47.0

## Bug Fixes

- **The index rehearsal tests TestPyPI again.** The release step ran its install with the two indexes
  in the order that takes the package from PyPI, so a broken TestPyPI page could never be caught;
  with TestPyPI actually first the install could not resolve at all, because TestPyPI carries old
  rows under several dependency names and uv's default strategy reads a name from the first index
  that has it. The command now names both indexes and pairs them with the resolution strategy that
  compares them.
- **An inserted demo now appears.** The demo written by the welcome dialog and by the demo picker
  switched the side panels but not the canvas, and a reload returned to the previous collection,
  because the insert never activated the collection through the workspace: it wrote and activated
  through the collection manager, whose events the canvas and the title bar do not watch. The insert
  now activates the collection through the workspace, so the canvas switches to the demo, the title
  bar names it, it appears in the collection dropdown, and it survives a reload.
- **The connected board no longer hides targets a collection may name.** A flashed image that records
  its build base made the collection settings and title-bar target dropdowns hide every target with
  another base, so with a board connected a shipped demo's generic target vanished and the insert was
  refused. The collection target listing is now unfiltered: a collection may name any target its
  runtime offers, and an incompatible collection/device pairing is refused when it is deployed, with
  a message that names the target.
