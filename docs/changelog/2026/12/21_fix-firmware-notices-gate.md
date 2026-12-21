# Changes since version 1.60.0

## Bug Fixes

- **The release command accepts a notice with recorded components** — the licence-notice gate
  counted every table row of `NOTICES.md`, and the document carries a second table of the recorded
  platform components beside its image table, so a real release with ESP-IDF component records was
  refused as incomplete; the gate now counts the rows of the `## Images` table only.
