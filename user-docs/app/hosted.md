# Hosted web app

The hosted app is the same Micro-Otter editor, served from a web site instead of your own computer.
There is nothing to install: open the site in a browser, and everything that does not need a local
server works.

## What works here

| Works in the hosted app | Needs the local app |
|---|---|
| graph editing, collections, import and export | building a firmware image |
| Deploy over Web Serial, including the local-source upload | flashing an image from the Firmware tab |
| Console, Device view, settings, language | the firmware inventory and add-on installs |
| saving to the browser's own database | anything that reads the local server |

Deploying a collection still uploads source for the node packages the firmware does not carry
(`missing` / `override-required`), exactly as in the local app; only the firmware tools are absent.
The Firmware tab sends no request to a Micro-Otter server: it stops at its notice instead of
asking for capabilities, serial ports or a firmware connection.

## Getting firmware onto the board

The hosted app cannot flash a board, so install an official image once by hand:

1. Open the project's [releases page](https://github.com/dodeka12/micro-otter/releases).
2. Pick the release for your board (`firmware-v<base>`) and download its `.firmware.zip`. A bare
   `.bin` is published beside it for flashing by hand. Each download ships with a `NOTICES.md`
   naming the licences of everything inside the image.
3. To use the package, open the desktop app and import it in the Firmware tab with **Import**, or
   paste its URL into **Import from URL…** — the release notes give the URL and the board to pick.
4. To flash the bare `.bin` instead, run `esptool write_flash` with the `chip` and flash offset the
   release table states, adjusting `--port` to your serial device:

   ```bash
   esptool.py --chip <chip> --port <port> write_flash <offset> <image>.bin
   ```

5. After either route, connect the board in the editor and deploy as usual.

Firmware images appear on that releases page when a firmware release is cut, so an empty list means
there is no image to install yet. The desktop app's Firmware tab can also import the image later from
the same release page.

## Browser

Use a Chromium-based desktop browser (Chrome, Edge, …) on a secure context — `https://` or
`http://localhost`. Web Serial is the only device connection in the hosted app, because the WebSocket
bridge needs the local server; see [Connect a device](../setup/connect.md).

The Firmware tab shows a notice instead of the build and flash panes. The notice links where the
desktop app is installed and where the firmware images are published.
