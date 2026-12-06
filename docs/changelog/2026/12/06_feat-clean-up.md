# Changes since version 1.47.0

## Bug Fixes

- **The TestPyPI rehearsal is taken from a draft release.** The upload run refused a draft and could
  not even read one, because a draft release is invisible to a token without write access: a run that
  plainly had a release to rehearse stopped on "release not found", and the step's own explanation
  never printed. The rehearsal target now reads the draft and uploads the wheel it carries, so a
  version can be tried on TestPyPI before the release is published and while the exe is still being
  built. PyPI still refuses a draft, and a tag with no release at all now says that the draft step
  comes first.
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
