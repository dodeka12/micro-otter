# Changes since version 1.50.0

## New Features

- **A double-clicked exe starts the editor** — `micro-otter.exe` with no argument now serves the app
  and opens it in the default browser, so a Windows machine without Python reaches the editor
  without a command line. The address still comes from `micro-otter.toml` and the `MICRO_OTTER_*`
  variables; `micro-otter serve` keeps the configured browser behaviour, so a script, a container
  entry point or a headless host stays browser-free, and `--help` still prints the command list.

## Bug Fixes

- **The Windows exe builds again** — three faults on the packaging path stopped it: the build script
  resolved the repository root one level too high, so its version check read a file that was not
  there; the PyInstaller step ran through a package-manager re-sync that replaced the installed wheel
  with the checkout, so the bundle carried no web app; and the spec read its entry script and paths
  relative to its own folder, so the frozen binary could not find them. Every external step now
  fails the build instead of continuing past it, and the missing-web-app message names the checkout
  cause.
