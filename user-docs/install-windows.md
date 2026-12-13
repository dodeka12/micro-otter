# Install on Windows

The Windows distribution is a single `micro-otter.exe` — no Python or `uv` needed to run the server.
The very same wheel also installs from [PyPI](https://pypi.org/project/micro-otter/) with
`uv tool install micro-otter` when Python 3.12+ is present, so the exe stays the path for a machine
without Python. Firmware building stays on Docker/WSL, because the Windows exe does not bundle the
ESP-IDF toolchain.

## Install and run the exe

1. Download `micro-otter.exe` from a release.
2. Double-click it, or run it with no command: the exe serves the editor on
   `http://127.0.0.1:8000` and opens it in your default browser.

```powershell
micro-otter.exe             # double-click: serves http://127.0.0.1:8000 and opens it
micro-otter.exe serve       # the same server, without the browser launch
micro-otter.exe doctor
```

Put the exe on your `PATH` to call it by name from any directory. Keep the console window open while
you use the editor — the server, the Firmware actions, and the USB serial bridge all run there — and
close it to stop the server.

The exe bundles the server, the web app, and the toolchain assets. The maintainer builds it with
`deploy/packaging/build-exe.ps1`; the CI `windows` job builds and smokes it on every pull request in
the published repository.

> The live Windows host smoke is **deferred** (the packaging milestone recorded it as a follow-up), so
> treat the exe as not yet host-verified until a release carries it.

## Build firmware (Docker/WSL)

Firmware compile runs in Docker/WSL, not in the exe:

1. Install WSL and Docker Desktop (or Docker Engine inside WSL).
2. Follow the [Linux instructions](install-linux.md) inside WSL, using the compile profile.

No installer artifact contains a firmware image: install one from the project's release page as
described in [Firmware view → Get an official image](app/firmware-view.md#get-an-official-image).

## USB serial

- Native: install the Silicon Labs CP210x driver (or the driver for your board's chip).
- In WSL: attach the COM port with `usbipd` and the repository's `tools/attach-cp210x-to-wsl.ps1`
  helper.

## Notes

- State lives under `%LOCALAPPDATA%\micro-otter` (override with `MICRO_OTTER_STATE_DIR` /
  `MICRO_OTTER_HOME`).
