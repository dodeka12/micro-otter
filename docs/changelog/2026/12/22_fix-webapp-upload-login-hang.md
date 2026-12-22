# Changes since version 1.61.0

## Bug Fixes
- **Password uploads no longer hang on an unknown host key** — a password run decides the host-key
  check up front (`StrictHostKeyChecking=yes`, or `accept-new` with the flag), and the askpass helper
  answers only a password prompt, so an unknown or changed key fails at once instead of looping
  silently.
- **A refused upload keeps the client's own error** — `LogLevel=ERROR` replaces the quiet flag that
  hid fatal OpenSSH messages, and a timeout quotes what the client printed before it stopped instead
  of reporting only the elapsed time.
- **A silent stretch names what is stalling** — the progress line says either that the client is
  still waiting for the login or which file is transferring, and an interrupted upload says how many
  files had started.
