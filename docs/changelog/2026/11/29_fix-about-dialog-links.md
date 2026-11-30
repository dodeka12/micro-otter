# Changes since version 1.44.2

## New Features

- **Every firmware download now carries its licence notices** — a published image gets a
  `<name>.NOTICES.md` beside it, every `.firmware.zip` carries a `NOTICES.md` member, and each
  release publishes one `NOTICES.md` asset. The notice names the platform components the build
  actually linked, their versions and licences, what Micro-Otter changed, and the verbatim licence
  texts. A release that contains an add-on package is refused (`release-index-addons-present`) until
  that package's licence has been checked.
- **The hosted Firmware notice links the project's releases page** — prebuilt images are published
  as release assets, the desktop app is installed from the docs site, and both links come from one
  frozen table of project URLs that no build flag or environment variable can override.
- **The privacy notice is available in German** — the standalone page now offers English and German,
  each with the same flag icon as the editor's language picker, and the title-bar menu, About dialog
  and first-run notice open the notice in the editor's active language, falling back to English for a
  language the page does not have.

## Breaking Changes

- **`mo webapp build` no longer accepts `--docs-url`, `--public-url` or `--firmware-index`** — the
  generated `/firmware/` page is gone because images are published as release assets, and the
  project URLs are compiled in from `js/core/project-links.ts` instead.
- **`webapp-build.json` is now `webapp-build/v2` without `publicUrl` or `firmwarePage`** — an older
  bundle is refused at upload and must be rebuilt, which is what puts the privacy page on the host.
- **`mo webapp upload --verify` no longer fetches the public site** — it compares the host's own
  listing with the manifest and makes no HTTP request, so a stale cache in front of the site is
  caught by the manual version check in the release procedure instead.

## Bug Fixes

- **The About dialog's documentation, repository and issue links resolve** — they were derived from
  a GitHub organisation that does not exist, and now come from the same frozen table as the hosted
  notice.
- **The hosted Firmware tab no longer probes server endpoints** — opening it asked the static host
  for capability and serial-port data and tried to open the firmware socket, which produced 404s
  and CSP violations; it now stops at the hosted notice without opening any server channel.
- **`privacy.html` ships in both bundles** — the page was missing from every build, so the About
  dialog, the menu and the first-run consent gate all led to a 404; it is now copied verbatim into
  `_dist/webapp` and every hosted build, with a build guard and a wheel requirement that keep it
  there.
