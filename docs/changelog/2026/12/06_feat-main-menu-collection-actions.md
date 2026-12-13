# Changes since version 1.50.0

## New Features

- **The Collection submenu owns the collection actions** — *Create New Collection* and *Delete
  Collection* moved out of the top level into the *Collection* row, where a separator keeps the
  destructive row apart from *Export Collection as JSON* and *Import Collection JSON*. *Browse Demos*
  became a top-level row directly under *Upload to Device*, because it is the demo action a user
  reaches for on every visit and it no longer needed a detour through a submenu.

## Bug Fixes

- **The function *Icon* field appears only on function graphs** — the graph settings set the
  attribute that hides the function rows (icon, description) for every other execution type, but the
  stylesheet's own `display` on those rows outranked it, so a startup, loop, interrupt or event graph
  still showed an *Icon* picker and a *Description* editor that wrote into the function signature.
  The stylesheet now honours the attribute, and switching the execution type to *function* and back
  shows and hides both rows as intended.
