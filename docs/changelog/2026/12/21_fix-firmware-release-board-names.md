# Changes since version 1.59.0

## Bug Fixes

- **The release command builds every board again** — it passed each board's slug to
  `compile-runtime --board`, which takes the catalog board name, so only the board whose name is
  already its slug built and the two ESP32-S boards stopped the run as unknown boards; the
  command now names each board by its catalog name and still selects the images by slug.
