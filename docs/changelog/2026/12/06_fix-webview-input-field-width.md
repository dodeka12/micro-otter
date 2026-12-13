# Changes since version 1.50.0

## Bug Fixes

- **A one-digit web-view input field stays visible** — the generated inline width counted only the
  digits, so at Max Digits / Max Length = 1 the field's padding, border and the number spinner took
  the whole width and the field collapsed; the width now reserves that chrome — 34 px for the number
  input, 10 px for the text input.
