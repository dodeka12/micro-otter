# Build and Deployment Guide

## Overview

Micro Otter uses a **dual-mode development/production strategy**:

- **Development**: the Vite dev server transpiles the TypeScript app and proxies `/api`, `/serial`,
  and `/firmware` to the Python backend
- **Production**: `npm run build` emits static assets into the repo-root `_dist/webapp`, which the
  Python server serves directly

This guide covers build configuration, deployment workflows, and integration with the Python package.

---

## Development Workflow

### Vite Dev Server (Recommended for Development)

```bash
# One command: Vite on :5173 plus the Python backend on :8000
npm run dev:all

# ...or run the two halves in separate terminals
npm run dev:web       # Vite on :5173, proxies /api, /serial, /firmware and the
                      # synthesized /device endpoints
npm run dev:backend   # Python server on :8000
```

**Features:**

- Vite transpiles TypeScript on demand and serves the app from `src/micro_otter/nodes`
- `/api`, `/serial`, and `/firmware` are proxied to the Python backend (see `server.proxy` in
  `vite.config.js`)
- Hot module replacement for the UI
- `/device/*` is served by Vite itself, so JSON files keep their ES-module transform — except the
  three request shapes only the backend synthesizes: the merged node-package index
  (`/device/node_pkgs/index.json`), a runtime manifest (`/device/runtime/<id>/manifest.json`), and
  the files of an installed add-on (`/device/node_pkgs/<addon-id>/*`). Those are forwarded while
  the backend answers `/api/server-capabilities`, and fall back to the checked-in files when it does
  not (see `tools/vite-device-backend.mjs`)

**Why the Python server cannot serve the source tree:** `src/micro_otter/nodes/index.html` loads
`html/js/app/main.js`, but the repository only contains `main.ts`. Without a build (or Vite) that
entry module is a 404, so `uv run micro-otter serve` needs a production build — see
[Build for Production](#build-for-production).

**Key Behaviors (Python server, `src/micro_otter/tools/serial_bridge.py`):**

- Root path `/` serves `index.html` from `_dist/webapp` (or the source tree when no build exists)
- `/html/*` paths serve UI assets (styles, js, locales, icons)
- `/device/*` paths serve device files (runtime, targets, node packages)
- Direct access protection (Sec-Fetch headers) blocks non-JS access to `/html/` and `/device/`

---

## Production Build System

### Vite Configuration

**Location**: `vite.config.js` (project root)

```javascript
import { defineConfig } from 'vite';
import { fileURLToPath } from 'url';
import { dirname, resolve } from 'path';
import { viteStaticCopy } from 'vite-plugin-static-copy';

const __dirname = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
    root: 'src/micro_otter/nodes',
    build: {
        // Repo-root build folder; the Python server resolves it as `_dist/webapp`.
        outDir: '../../../_dist/webapp',
        emptyOutDir: true,
        rollupOptions: {
            input: {
                main: resolve(__dirname, 'src/micro_otter/nodes/index.html'),
            },
        },
    },
    plugins: [
        // Excerpt: the real config also copies `html/{icons,locales,styles,vendor}`. `html/version.json`
        // is not copied; the `micro-otter-version-stamp` plugin writes it in `closeBundle`.
        viteStaticCopy({
            targets: [{ src: 'device', dest: '.' }],
        }),
    ],
});
```

**Configuration Details:**

| Setting                     | Value                        | Purpose                              |
| --------------------------- | ---------------------------- | ------------------------------------ |
| `root`                      | `src/micro_otter/nodes`      | Source directory for web app         |
| `build.outDir`              | `../../../_dist/webapp`      | Repo-root output dir (relative to root) |
| `build.emptyOutDir`         | `true`                       | Clean output dir before build        |
| `build.rollupOptions.input` | `index.html`                 | Entry point HTML file                |
| `plugins`                   | `viteStaticCopy`             | Copy runtime files to output         |

---

## Build Commands

### NPM Scripts

**Location**: `package.json`

```json
{
    "scripts": {
        "dev": "vite",
        "build": "vite build",
        "preview": "vite preview"
    }
}
```

### Build for Production

```bash
npm run build
```

**Output**: `_dist/webapp/` directory containing:

- `index.html` (processed)
- `assets/` (bundled and minified app scripts/CSS with content hashes)
- `device/` (device files copied as-is)
- `html/locales/` (translation files)
- `html/icons/` (UI icons)
- All other static assets from source

**Serving the build:** `uv run micro-otter serve` (and `mo serve`) pick `_dist/webapp` up
automatically whenever it contains an `index.html` — there is no copy step into the Python package.
The resolution order is `<repo>/_dist/webapp`, then a `dist/webapp` bundled next to an installed
package, then the source tree. Delete `_dist/webapp` to fall back to the source tree, which only
works behind `npm run dev` because the app entry point is TypeScript.

### Stale build warning

Because the build wins over the source tree, a forgotten `npm run build` silently serves an old
bundle — including the old `device/node_pkgs/**/manifest.json` files. The app then compares host
package versions from that stale bundle against the firmware and can report "firmware current" for
a package you just changed.

The server therefore detects the mismatch and says so:

- `micro_otter.tools.server_capabilities.detect_stale_static_root(static_root, package_version)`
  sits next to `resolve_static_root()` and compares `<static_root>/html/version.json` — the stamp
  the bundle carries from `vite build` — with `micro_otter.__version__`, the version hatch-vcs
  wrote at install time. It returns `(served_version, package_version)` when the served root is a
  `_dist/webapp` build and the versions differ (a missing or unreadable file yields `None`, never
  an error).
- At import time the module logs one `WARNING` naming both versions, and
  `uv run micro-otter serve` prints the same line to the console through
  `serve_nodes.warn_if_stale_webapp_build()` before the startup banner.
- `GET /api/server-capabilities` exposes `webappBuildServedVersion` /
  `webappBuildSourceVersion` (`null` while the build is current) so a client can surface the
  warning itself. The keys keep their names for payload compatibility; `SourceVersion` is the
  package version.

**To clear it:** run `npm run build`, or delete `_dist/webapp` and work behind `npm run dev`. The
resolution order itself is deliberately unchanged — switching to the source tree automatically
would break the Vite workflow.

**Optimizations Applied:**

- Application script bundling and minification
- CSS bundling and minification
- Tree-shaking (removes unused code)
- Code splitting (dynamic imports)
- Asset fingerprinting (cache-busting via content hashes)
- Source maps (for debugging, optional)
- **Logging optimization**: Debug/info logs removed in production (see below)

---

## Logging Optimization in Production Builds

Production builds automatically optimize logging to reduce bundle size and improve runtime performance.

### Build-Time Log Level Configuration

The build system uses Vite's define plugin to set a minimum log level at build time:

- **Development builds** (`npm run dev`, default): All log levels enabled (debug, info, warn, error)
- **Production builds** (`npm run build`, `NODE_ENV=production`): Only warn and error logs included (debug/info removed)

**How it works:**

1. **Define Plugin**: Vite replaces `__MIN_LOG_LEVEL__` with `'warn'` at build time in production
2. **Early Returns**: Logger checks global minimum level before any processing
3. **Tree Shaking**: Vite's tree-shaking removes unreachable debug/info branches
4. **Terser**: Dead code elimination removes unreachable log calls completely

**Result**: Debug and info logs are completely eliminated from production bundles, reducing both bundle size and runtime overhead.

### Configuration

The logging level is automatically determined by `NODE_ENV`:

```javascript
// vite.config.js
export default defineConfig({
    define: {
        __MIN_LOG_LEVEL__: JSON.stringify(
            process.env.NODE_ENV === 'production' ? 'warn' : 'debug'
        ),
    },
    build: {
        minify: 'terser',
        terserOptions: {
            compress: {
                dead_code: true,  // Remove unreachable code
                drop_debugger: true,
            },
        },
    },
});
```

### Override Minimum Level

Force a specific minimum level regardless of environment:

```bash
# Build with info minimum level
__MIN_LOG_LEVEL__=info npm run build

# Build with error minimum level
__MIN_LOG_LEVEL__=error npm run build
```

### Verification

Verify that debug logs are removed from production build:

```bash
# Build for production
npm run build

# Check bundle - debug/info logs should be absent
# Warn/error logs should remain for production debugging
grep -r "debug\|info" _dist/webapp/assets/*.js
grep -r "warn\|error" _dist/webapp/assets/*.js

# Compare bundle sizes
ls -lh _dist/webapp/assets/*.js
```

**Expected results:**
- No `debug` or `info` log calls in production bundles
- `warn` and `error` logs present for production debugging
- Smaller bundle size compared to development builds

---

## Preview Production Build

```bash
npm run preview
```

Starts local server to test production build before deployment.

### Development with Vite

```bash
npm run dev
```

Starts Vite dev server on port 5173 (default). `/device` is served from the source tree, except the
three request shapes only the backend synthesizes (the merged node-package index, a runtime
manifest, and an installed add-on's files) — those are proxied to `:8000` while the backend is up.
Without `npm run dev:backend` the same requests are answered from the checked-in files, so the
Firmware tab lists installed add-ons only next to a running backend.

---

## Dependency Management

### TypeScript/JavaScript Dependencies

**Location**: `package.json`

#### Runtime Dependencies (Bundled)

```json
{
    "dependencies": {
        "marked": "^17.0.1",
        "@mdi/font": "7.4.47"
    }
}
```

**Runtime dependencies** are bundled into production output by Vite:

- `marked`: Markdown parser for node info text formatting (MIT license, GPL-3.0 compatible)
- `@mdi/font`: Material Design Icons webfont (Apache-2.0 / Pictogrammers Free License). Exact-pinned because the vendored webfont and the generated index must stay in lockstep; it also feeds the About-dialog attribution list.

#### Development Dependencies

```json
{
    "devDependencies": {
        "vite": "^7.3.1",
        "vite-plugin-static-copy": "^3.1.6",
        "eslint": "^9.39.2",
        "prettier": "^3.7.4",
        "jsdom": "^27.4.0",
        "fake-indexeddb": "^6.2.5",
        "@mdi/svg": "7.4.47"
    }
}
```

**Development dependencies** are NOT included in production builds:

- `vite`: Bundler and dev server
- `vite-plugin-static-copy`: Copy runtime files to build output
- `eslint`: Code linting
- `prettier`: Code formatting
- `jsdom`: DOM simulation for tests
- `fake-indexeddb`: IndexedDB polyfill for tests
- `@mdi/svg`: MDI metadata (`meta.json`) used only by `tools/generate-mdi-icons.mjs` to generate `html/vendor/mdi/icon-index.json`; not shipped

### Python Dependencies

**Location**: `pyproject.toml`

Python dependencies are managed separately via `uv` and are NOT part of the web app build:

```toml
[project]
dependencies = [
    "esptool>=5.1.0",
    "micropython-esp32-stubs>=1.26.0.post1",
    "mpremote>=1.27.0",
    "typer>=0.12.5",
    "rich>=13.7.0",
]
```

### Firmware toolchain setup

The ESP-IDF / MicroPython / `mpy-cross` toolchain is resolved by the configuration resolver rather
than by fixed system paths. The supported setup path is:

```bash
uv run micro-otter doctor            # what is missing, with a remedy for each component
uv run micro-otter toolchain install # provision or repair the pinned toolchain
uv run micro-otter toolchain status  # resolved paths + the layer that supplied each one
```

`toolchain install` delegates to `deploy/toolchain/bootstrap.sh` and passes the child environment from
`Config.toolchain_env()` (`MICRO_OTTER_TOOLCHAIN_DIR`, `IDF_PATH`, `IDF_TOOLS_PATH`,
`MICROPYTHON_ROOT`). Point the toolchain somewhere else with `MICRO_OTTER_TOOLCHAIN_DIR`, a
`[paths] toolchain_dir` entry in `micro-otter.toml`, or `--dir`; the devcontainer keeps working with
zero configuration because `/opt` is part of the platform-default layer. See the
[Configuration Reference](../deployment/configuration.md) for the full precedence chain, the TOML
schema, and the platform defaults.

---

## Static Asset Handling

### Device Files

**Source**: `src/micro_otter/nodes/device/`

**Contents**:

- Device runtimes (MicroPython implementations)
- Node type packages (global and runtime-specific)
- Device target definitions
- Standard library modules
- Sample graphs

**Build Behavior**: Copied as-is to `_dist/webapp/device/` via `vite-plugin-static-copy`

**Purpose**: Web Serial deployment transfers these files to ESP32 devices during firmware deployment.

### UI Assets

**Source**: `src/micro_otter/nodes/html/`

**Structure**:

```
html/
├── index.html          # Entry point (processed by Vite)
├── js/                 # TypeScript app modules (bundled by Vite)
├── styles/             # CSS files (bundled by Vite)
├── locales/            # Translation JSON files (copied as-is)
├── icons/              # SVG icons + Apache-2.0 notice (copied as-is)
├── vendor/mdi/         # Vendored Material Design Icons (copied as-is)
└── favicon.ico         # Favicon (copied as-is)
```

**Build Behavior**:

- HTML files: Processed, script/link tags rewritten to point to bundled assets
- App scripts/CSS: Bundled, minified, fingerprinted
- Locales/Icons/Vendor: Copied as-is (accessed dynamically by app)

#### Vendored MDI Assets

The `icon` control offers a searchable Material Design Icons picker. The icons are
**vendored**, not fetched from a CDN: the web app works offline and inside a
Home-Assistant-hosted iframe without third-party requests.

| Path | Content | Source |
| --- | --- | --- |
| `html/vendor/mdi/materialdesignicons-webfont.woff2` | Icon webfont (~400 KB, all icons) | `@mdi/font` |
| `html/vendor/mdi/LICENSE` | Pictogrammers licence text | `@mdi/font` |
| `html/vendor/mdi/icon-index.json` | Minified `name → codepoint` plus `alias → name` map | generated from `@mdi/svg/meta.json` |
| `html/vendor/mdi/` (whole directory) | Copied to `_dist/webapp/html/vendor/mdi/` | `vite-plugin-static-copy` |

The index is loaded lazily by `js/data/mdi-icons.ts` the first time the picker opens,
so the JSON never lands in the main bundle.

**Single source of truth**: `MDI_VERSION` in `tools/generate-mdi-icons.mjs` (currently
`7.4.47`). `@mdi/font` (runtime, for About-dialog attribution) and `@mdi/svg`
(dev-only, provides `meta.json`) are both pinned to that exact version in
`package.json`. A version bump is therefore three small edits: both pins, the constant,
then regenerate.

```bash
npm run generate:mdi     # rewrite html/vendor/mdi/ (idempotent, writes only on change)
npm run check:mdi-generated  # regenerate + git diff gate used by CI
```

`check:ci-local` runs `check:mdi-generated` next to `check:oss-generated`, so a stale committed
index fails the pre-push hook instead of shipping a picker that disagrees with the webfont. The
generator exits non-zero with a readable message when `node_modules/@mdi/*` is missing, so a broken
`npm install` cannot silently produce an empty index.

#### Vendored icon sets and the About dialog

Two icon sets ship with the web app and both are attributed in **Info → About**
(`js/views/about-dialog-view.ts`): Material Design Icons through the `@mdi/font` runtime
dependency, and Google Material Symbols because its icons are downloaded as loose SVGs into
`html/icons/` and `node_pkgs/<package>/icons/`.

That list has one source, `tools/open-source-package-overrides.json`:

| Key | Filled from | Example |
| --- | --- | --- |
| `<package-id>` | every `dependencies` entry in `package.json` plus every `cdn.jsdelivr.net/npm/<pkg>@…` URL in `index.html`; the generator fails when one has no override | `marked`, `@mdi/font` |
| `vendoredAssets` | assets that are neither an npm package nor a CDN script, listed by hand as `{ name, license, url }` | `Google Material Symbols` |

`npm run generate:oss` rewrites `js/core/open-source-packages.generated.js` (rows sorted by display
name, duplicates dropped) and `check:oss-generated` is the CI gate. A new vendored set costs one
`vendoredAssets` entry plus the upstream licence text next to the files — for Material Symbols that
is `html/icons/LICENSE`, which names the covered directories and the one modification we make
(`fill="#e3e3e3"` on the root `<svg>`). The download-and-adapt recipe for both sets is
[the adding-icons workflow](../../workflow/adding-icons.md).

---

## Deployment

### Static Web Hosting

Two static outputs exist and are not interchangeable. `_dist/webapp` is built by `npm run build`
(every wheel build runs it), ships inside the wheel and is served by `mo serve`, so `/api/*` works.
`_dist/webapp-hosted` is built by `uv run mo webapp build` — no local server, WebSerial as the only
device path — and published with `uv run mo webapp upload`; its mode and CSP are documented in
[hosted-webapp.md](../deployment/hosted-webapp.md). Both output directories contain `privacy.html`,
copied verbatim from the source tree, including its English and German language sections. The
snippets below serve either directory.

The `_dist/webapp/` output is a **fully static site** deployable to any web server:

#### Nginx

```nginx
server {
    listen 80;
    server_name micro-otter.example.com;
    root /var/www/micro-otter;
    index index.html;

    location / {
        try_files $uri $uri/ /index.html;
    }

    # Optional: Enable gzip compression
    gzip on;
    gzip_types text/css application/javascript application/json;
}
```

#### Apache

```apache
<VirtualHost *:80>
    ServerName micro-otter.example.com
    DocumentRoot /var/www/micro-otter

    <Directory /var/www/micro-otter>
        Options -Indexes +FollowSymLinks
        AllowOverride None
        Require all granted

        # SPA fallback
        RewriteEngine On
        RewriteCond %{REQUEST_FILENAME} !-f
        RewriteCond %{REQUEST_FILENAME} !-d
        RewriteRule ^ index.html [L]
    </Directory>
</VirtualHost>
```

#### Cloudflare Pages / Netlify / Vercel

**Build Settings:**

- **Build command**: `npm run build`
- **Publish directory**: `_dist/webapp`
- **Node version**: 18+ (specified in `.nvmrc` or settings)

These platforms automatically detect Vite and apply optimizations (CDN, HTTP/2, compression).

---

## Packaging

The installable artifacts are the wheel, the runtime/compile images, and the Windows exe:

- `bash deploy/packaging/build-wheel.sh` builds the self-contained wheel (web app + toolchain assets)
  and inspects it with `tools/inspect_wheel.py`.
- `bash deploy/packaging/verify-wheel.sh` installs it into a throwaway venv and smokes `serve`; the
  same run checks the wheel's index metadata — summary, SPDX license expression, project URLs — with
  `tools/wheel_smoke.py`, so an unfinished `pyproject.toml` cannot reach an index.
- `deploy/packaging/build-exe.ps1` builds `micro-otter.exe` on Windows (PyInstaller).
- `deploy/docker/Dockerfile.runtime` / `Dockerfile.compile` + `compose.yaml` build the images; see
  [docker-images.md](../deployment/docker-images.md).

None of these artifacts carries a firmware image: the wheel, the exe and the images ship the web app,
the device tree and the toolchain assets only, and `tools/inspect_wheel.py` enforces that list. A
firmware release is one command — `tools/publish_firmware_release.py`, described in
[firmware-release-script.md](../firmware-compile/firmware-release-script.md) — run in the public
checkout; its `firmware-v*` tag is minted by `firmware-tag.yml` on the merge that commits the
release manifest and records, and stops there like `bump-version.yml` does for the app tag. The
wheel **and** the Windows exe are built by the release
workflow from an existing `v*` tag, on demand, and attached to the same **draft** release, which the
maintainer then publishes. That workflow creates the release only after both builds pass, so a failed
wheel or a failed exe build ends the run with no draft at all. From that release the wheel reaches
TestPyPI and, once the release is published, PyPI, through `pypi-publish.yml`, which uploads the file
the release already carries after re-verifying it: the wheel is never rebuilt for an index, because a
rebuild is a different file under the same version number. The rehearsal is the one run allowed to
read a draft, so a version can be tried on TestPyPI before it is published. See
[app.md](../../workflow/release/app.md) for the steps and
[details.md](../../workflow/release/details.md) for the reference.

---

## CI/CD Integration

### Repository CI baseline

[`.github/workflows/ci.yml`](../../../.github/workflows/ci.yml) validates every pull request and
every merge to `main`, and can be started on demand with **Run workflow**. A feature-branch push
starts no second run; the `push` trigger is
the post-merge check of `main`, which takes no direct pushes. It holds `contents: read` only,
cancels superseded runs on the same ref, caches `uv.lock` and `package-lock.json`, and publishes
nothing; the deployment example below is not wired into it. The documentation site is published by
a second workflow, described under [Documentation site publishing](#documentation-site-publishing).

Automatic runs carry a repository guard: every automatic job asserts
`if: github.repository == 'dodeka12/micro-otter' || github.event_name == 'workflow_dispatch'`, so the
jobs only build artifacts in that repository. A fork's pull request therefore runs the workflow but
skips every job; `workflow_dispatch` (**Run workflow**) runs the full gate on demand, and
`tests/test_ci_workflow.py` pins the guard.

The `windows` job is the one manual-only job: it runs when someone asks for it
(`if: github.event_name == 'workflow_dispatch'`), which is the independent check of a tag that is
already released. Its id stays in the required status-check set, where a skipped job satisfies the
check. The steps live in
[`build-windows-exe.yml`](../../../.github/workflows/build-windows-exe.yml), a `workflow_call`-only
file, because `release-draft.yml` runs the same build for the tag it is opening: the exe a release
carries is then the exe this job checks, not a second copy of the steps that could drift. Nothing is
passed to the call, so the build uses the ref this run was dispatched on. It checks out the full
history and fetches the tags explicitly, because hatch-vcs derives the package version from them; its
smoke step then fails unless the built commit is exactly a `v*` tag and the running exe reports that
version, so a build that fell back to `0.0.0` is never uploaded or attached.
`bump-version.yml` is not part of this gate at all; it is the tagging half of the app release
described below.

| Job | What it runs | Local equivalent |
| --- | --- | --- |
| `python` | `uv sync --group dev`, `uv run ruff check src/ tools/ tests/`, `uv run pytest` | `npm run lint:python && uv run pytest -q` |
| `web` | `npm ci`, `npm run check:lockfile-sync`, `check:oss-generated`, `check:mdi-generated`, `check:payload-docs`, `check:event-payload-emissions`, `lint`, `typecheck`, `test:vitest`, `uv sync --group dev --reinstall-package micro-otter`, `build` | `npm run check:ci-local:web && npm run typecheck && npm run test:node && npm run test:vitest && npm run build` |
| `docs` | `uv sync --group docs`, `uv run mkdocs build --strict`, `npm run check:docs-links`, upload `site/` as the `docs-site` artifact | `npm run check:docs && npm run check:docs-links` |
| `packaging` | `bash deploy/packaging/build-wheel.sh`, `bash deploy/packaging/verify-wheel.sh`, upload `dist/*.whl` | `bash deploy/packaging/build-wheel.sh && bash deploy/packaging/verify-wheel.sh` |
| `docker` | build `deploy/docker/Dockerfile.runtime`, start + smoke (uid `10001`, no idf.py/git/gh/gpg, `healthy`), `docker compose … config` | a host with a Docker daemon (see [docker-images.md](../deployment/docker-images.md)) |
| `windows` | **manual only**: calls `build-windows-exe.yml` — full-history checkout plus `git fetch --tags`, `pwsh -File deploy/packaging/build-exe.ps1`, smoke `--help` + `serve` with `api/version` equal to the tag, upload `dist/micro-otter.exe` | a Windows host (see [details.md](../../workflow/release/details.md#fallbacks-and-recovery)) |

The Node suite (`npm run test:node`) is **suspended in CI**, temporarily: it was 386 s of the ~400 s
`web` job, so every merge paid it twice — once on the pull request, once in the post-merge `push` run.
Run it locally before merging anything that touches `tools/`,
`tests/`, `src/micro_otter/` or `deploy/`. It is the only coverage for `tests/deployment/`, so a
firmware or packaging regression is now caught by that local run instead of the pull request. The exit
condition is recorded in
[testing-architecture.md](testing-architecture.md#temporary-ci-split). The `web` job never runs
`check:device-syntax`: mpy-cross is only available from the local toolchain build, so that gate stays
in `npm run check:ci-local` in the devcontainer and runs in the firmware compile image.

`npm run build` reads `src/micro_otter/_version.py`, which hatch-vcs writes during a Python install
and which is never tracked, so the otherwise Node-only `web` job sets up `uv` before the build. It
reinstalls the project explicitly because `uv sync` alone is a no-op once the environment already has
it installed and would not re-run the version hook. A fresh clone needs the same thing before a local
`npm run build`: `uv sync --group dev`.

### Documentation site publishing

[`.github/workflows/docs-deploy.yml`](../../../.github/workflows/docs-deploy.yml) publishes the user
documentation site (`user-docs/`). It is a separate workflow so `ci.yml` keeps its read-only,
publish-nothing shape, and it repeats only two things: the repository guard, and a `permissions`
block that is `contents: read` for the workflow and `contents: write` on each job, which is what lets
mike push the docs branch. Runs are serialized under one `docs-deploy` concurrency group, so a merge,
a release freeze and a manual run cannot race each other.

Three paths write the site:

| Trigger | Job | What it does |
| --- | --- | --- |
| a merge to `main`, or **Run workflow** | `deploy` | overwrites `latest`: `uv run mike deploy --push --title 'Latest' latest`, then `uv run mike set-default --push latest`; the job never runs for a release event |
| a **published release** whose tag starts with `v` | `freeze` | checks out the release tag and runs `uv run mike deploy --push --title "$VERSION" "$VERSION"` with `VERSION="${TAG#v}"` — no alias, so `latest` is untouched |

A `firmware-v*` tag does not start with `v`, so a firmware release freezes nothing. Both jobs check
out with `fetch-depth: 0` (mike commits onto the docs branch, and the prune reads its
`versions.json`), install with `uv sync --group docs`, and configure a commit identity before mike
runs. Both jobs then end with the same two steps, in this order:

1. `uv run python tools/prune_docs_versions.py`, with `GH_TOKEN: ${{ github.token }}` in its
   environment — `gh release list` needs a token, and Actions exports none for `gh`. It keeps
   `latest` plus the versions whose `v<version>` tag has a GitHub Release (a draft counts) and
   deletes the rest in one `mike delete --push`, so the prune is one commit.
2. `uv run python tools/squash_gh_pages.py`. It writes one root commit for the tip's tree and
   force-pushes it with a lease to `refs/heads/gh-pages`, so the branch never grows past the size of
   one snapshot. Only that ref can be pushed — `main` and every tag are out of its reach.

The retention rule is why the selector shows only released versions: an unreleased freeze is removed
by the next deploy, and a release that is withdrawn loses its version the same way. The history
collapse follows from the same idea: every deploy replaces one complete snapshot of the site, so
older commits of `gh-pages` hold nothing a reader or a build needs, and dropping them keeps the
branch at one commit's size instead of the sum of every deploy.

[mike](https://github.com/jimporter/mike) writes the built site to the `gh-pages` branch: one directory
per version, a redirect at the branch root to the default one, and `versions.json` for the theme's
version selector (`extra.version.provider: mike` in `mkdocs.yml`). GitHub Pages serves that branch
from its root. Two addresses follow from it:

- **the site root** redirects to the `latest` directory, which every merge overwrites, so a reader
  always sees the current docs;
- **a frozen copy per release** — the `freeze` job adds the pages built from the release tag under
  `/<version>/`, so someone on an older install can keep reading the docs it shipped with.

If Actions was unavailable when a release was published, freeze the version by hand from a clone with
push access — `git switch --detach v<version>`, `uv sync --group docs`,
`uv run mike deploy --push --title <version> <version>` — and run the two scripts above afterwards.
The fallback is valid only once a release for the version exists, because the prune deletes any
version no release names.

The deploy job does not repeat the validation: `ci.yml`'s `docs` job has already built the same tree
with `mkdocs build --strict` and run the link gate on the pull request.

Pages itself is repository configuration, not a file: **Settings → Pages → Source "Deploy from a
branch"**, branch `gh-pages`, folder `/ (root)`. A workflow cannot set it, so it is switched on once,
after the first deploy run has created the branch. The site address is `site_url` in `mkdocs.yml`;
mike rewrites it per version, which is what makes canonical links and the version selector resolve.


### App release pipeline

The app release is three workflows with one decision between them, plus one shared build. A merged
pull request mints the version tag and stops; the wheel, the Windows exe and the release a user can
see come from a run started by hand, and the upload to an index comes from a third run after that
release is published. A tagged version number is permanent, so it stays automatic, while anything a
user can download or install stays deliberate — and a published release here is immutable
([details.md](../../workflow/release/details.md)).

| Workflow | Job | Runs on | What it does |
| --- | --- | --- | --- |
| [`bump-version.yml`](../../../.github/workflows/bump-version.yml) | `tag` | `pull_request: closed` (merged), `workflow_dispatch` | derives the next version, pushes the `v*` tag, and nothing else |
| [`release-draft.yml`](../../../.github/workflows/release-draft.yml) | `prepare`, `wheel`, `windows`, `draft` | `workflow_dispatch` only | resolves an existing tag, refuses a tag that already has a release, builds the wheel **at that tag** and runs the shared exe build, and only then creates the draft release with both assets |
| [`build-windows-exe.yml`](../../../.github/workflows/build-windows-exe.yml) | `exe` | `workflow_call` only | builds and smokes `micro-otter.exe` from the ref the caller names; the build CI's `windows` job and the release draft share |
| [`pypi-publish.yml`](../../../.github/workflows/pypi-publish.yml) | `publish` | `workflow_dispatch` only | downloads the wheel from the release (a draft for the TestPyPI rehearsal, the published release for PyPI), re-verifies it, uploads it to TestPyPI or PyPI from the environment the index's trusted publisher names |

The version is the highest bump read from the merge: every line of the pull request title, body and
commit messages is scanned for a conventional `type(scope):` prefix (`feat` → minor,
`fix`/`chore`/`docs`/… → patch, `!` or `BREAKING CHANGE` → major). A merge into the public tree is
titled `chore(publish): …` and lists its commits as body bullets, so scanning only the subject line
would release it as a patch. `#major`, `#minor` or `#patch` in the description forces a level, and
`#none` skips tagging entirely for a merge that ships nothing.

The load-bearing details:

- **both artifacts are built from the tag, not from `main`** — hatch-vcs stamps the version from `git
  describe`, so a build of `main` after an untagged commit would carry `-dev`; the lookup's
  candidate set is restricted to the `v*` and `archive/v*` tags, because a `firmware-v*` tag shares
  the merge commit with the app tag, sorts first, and became the package version;
- **the release workflow never tags** — it takes a tag name or falls back to the newest `v*` tag, and
  refuses a name that does not exist, so a version number cannot be invented by a manual run;
- **the tag needs a baseline** — the action derives the next version from existing `v*` tags alone and
  falls back to `0.0.0`, so a checkout without one fails instead of minting `v0.0.1`;
- **a tag that already has a release is refused, never reused** — a draft is invisible to `gh release
  view` and to the by-tag endpoint, so before the guard a second run created a second draft for the
  same tag, and the upload step then counted two wheels. The guard reads the releases list — the one
  endpoint that returns a draft, and only to a write-scoped token — and names the release that is
  there, so deleting a duplicate stays a deliberate step. Reusing the existing draft would be worse
  than refusing: the wheel the TestPyPI rehearsal read would change under the same version number;
- **the release is created last** — both builds run first, and the draft exists only if both pass, so a
  failed build leaves no draft instead of one that is missing an asset or carries an unchecked one.
  The guard is read again immediately before the create, and only one release-draft run is allowed at
  a time, so a release created by hand during a build cannot become a second draft;
- **the release is a draft** — publishing is the last maintainer decision, because a published release
  here is immutable;
- **the index upload takes the released asset, not a fresh build** — it downloads the wheel from the
  release and re-verifies that file, so the bytes on TestPyPI and PyPI are the bytes on the release,
  and a version the index already holds fails the run instead of passing quietly. The TestPyPI run may
  read a **draft** release, because a rehearsal is worth most before publication; the PyPI run may not,
  because a version it accepted is permanent.

Every job is public-repository-only, and each raises the one permission it needs itself, because the
workflow default is `contents: read`: `contents: write` for the tag, for the two release-draft jobs
that read the releases list or create the draft, and, for the upload, `contents: write` (a draft
release is invisible without it) plus `id-token: write` for trusted publishing. The exe build raises
nothing at all: it reads the checkout and uploads a workflow artifact. A pull request opened from a
fork gets a read-only token even after it merges, so the tag push fails there and **Run workflow** on
the tagging workflow finishes the job instead. The bump classifier is exercised by
`tests/dev/bump-version-classify.test.js`; `tests/test_bump_version_workflow.py`,
`tests/test_release_draft_workflow.py` (its four jobs, the guard and the create-last order),
`tests/test_windows_exe_workflow.py` (the shared build), and `tests/test_pypi_publish_workflow.py`
pin the parts.

Which copy of a file runs is part of the contract. A `pull_request: closed` run takes the workflow
from the pull request's own branch, not from the `main` that stood before it, so a merge that reworks
the tag pipeline tags its own publication with the reworked pipeline. A `workflow_dispatch` run takes
the copy on the default branch, so **Run workflow** on `release-draft.yml` behaves as `main` has it
and an unmerged branch cannot be tried that way.


### Deployment example

This example is illustrative and is not used by this repository.

```yaml
name: Build and Deploy

on:
    push:
        branches: [main]

jobs:
    build:
        runs-on: ubuntu-latest
        steps:
            - uses: actions/checkout@v4
            - uses: actions/setup-node@v4
              with:
                  node-version: 20
                  cache: 'npm'
            - run: npm ci
            - run: npm run build
            - uses: actions/upload-artifact@v4
              with:
                  name: webapp
                  path: _dist/webapp/
```

---

## Development vs Production Differences

| Aspect              | Development (Python)        | Production (Vite)          |
| ------------------- | --------------------------- | -------------------------- |
| **Server**          | Python `serve_nodes.py`     | Any static web server      |
| **Bundling**        | None (native ES modules)    | Vite bundles app scripts/CSS |
| **Dependencies**    | Loaded from `node_modules/` | Bundled into `assets/*.js` |
| **Device files**    | Served via Python route     | Static files in `device/`  |
| **Hot reload**      | Browser refresh             | Not applicable (static)    |
| **Source maps**     | N/A (direct source)         | Optional (configurable)    |
| **File size**       | Individual files            | Minified bundles           |
| **Browser caching** | Minimal                     | Content-hash fingerprints  |

---

## Troubleshooting

### Build Errors

**"Cannot find module 'marked'"**

- **Cause**: Dependency not installed
- **Fix**: `npm install`

**"ENOENT: no such file or directory, open 'index.html'"**

- **Cause**: Vite `root` misconfigured
- **Fix**: Verify `root: 'src/micro_otter/nodes'` in `vite.config.js`

**"emptyOutDir: true" deletes unrelated files**

- **Cause**: `outDir` pointing to wrong directory
- **Fix**: Ensure `outDir: '../../../_dist/webapp'` is correct relative path

### Runtime Files Not Copied

**Runtime folder missing in build output**

- **Cause**: `vite-plugin-static-copy` not configured
- **Fix**: Verify plugin configuration in `vite.config.js`

**Runtime files outdated in build**

- **Cause**: Vite caches build artifacts
- **Fix**: Delete `_dist/webapp` and rebuild: `rm -rf _dist/webapp && npm run build`

### Development Server Issues

**Port 8000 already in use**

- **Cause**: Another process using port
- **Fix**: Kill process or change port in `serve_nodes.py`

**Runtime files not accessible**

- **Cause**: Path routing misconfigured
- **Fix**: Verify `APP_ROOT = Path(__file__).parent.parent / "nodes"` in `serve_nodes.py`

---

## Adding New Dependencies

### Runtime Dependency (Bundled in Production)

```bash
npm install <package-name>
```

**Example**: Adding a charting library:

```bash
npm install chart.js
```

Vite automatically includes it in the production bundle.

### Development-Only Dependency

```bash
npm install --save-dev <package-name>
```

**Example**: Adding a development utility:

```bash
npm install --save-dev eslint
```

Not included in production build.

---

## Build Output Structure

```
_dist/webapp/
├── index.html                       # Processed HTML entry point
├── assets/
│   ├── index-[hash].js              # Bundled main app JS
│   ├── main-[hash].css              # Bundled app CSS
│   ├── marked-[hash].js             # Bundled marked library
│   └── ...                          # Other chunked assets
├── device/
│   ├── manifest.json                # Device-level manifest
│   ├── node_pkgs/                   # Global node packages
│   │   ├── core/
│   │   └── stdmo/
│   ├── targets/                     # Target device configs (moved to device root)
│   │   └── *.json
│   └── runtime/
│       └── general/
│           ├── manifest.json        # Runtime manifest
│           ├── node_pkgs/           # Runtime-specific node packages
│           ├── libs/                # MicroPython libraries
│           ├── nodes/               # Node implementations
│           ├── app/                 # Application files
│           └── main.py              # Main entry point
├── html/
│   ├── locales/
│   │   ├── en.json
│   │   └── de.json
│   └── icons/
│       └── *.svg
└── favicon.ico
```

**File Size Estimates** (compressed):

- HTML: ~5 KB
- JS (bundled): ~200-400 KB
- CSS (bundled): ~20-40 KB
- Device files: ~500 KB - 2 MB (varies by packages)
- Icons/Locales: ~50-100 KB

**Total**: ~1-3 MB (typical)

---

## Performance Optimization

### Code Splitting

Vite automatically splits code at dynamic import boundaries:

```ts
// heavy-module.ts
// Dynamic import creates separate chunk
const module = await import('./heavy-module.js');
```

This reduces initial load time.

### Tree Shaking

Vite removes unused exports from dependencies:

```ts
// Only parse() is bundled, not the entire marked library
import { marked } from 'marked';
```

### Asset Optimization

- **Images**: Use WebP/AVIF for better compression
- **Icons**: SVG preferred (already in use)
- **Fonts**: Subset and preload if custom fonts added

### Caching Strategy

Production build uses content-hash filenames:

```
assets/index-a3f9d8c2.js
assets/main-7b4e1a5f.css
```

**Benefits**:

- Aggressive caching (1 year cache headers safe)
- Automatic cache invalidation on content change
- CDN-friendly

---

## Future Enhancements

### Potential Improvements

1. **Service Worker**: Offline support for web app UI
2. **PWA Manifest**: Install as desktop/mobile app
3. **Code Splitting**: Split by route/feature for faster initial load
4. **Compression**: Pre-compress with Brotli/Gzip
5. **Asset Preloading**: `<link rel="preload">` for critical resources

### Migration to Framework

If later migrating to React/Vue/Svelte:

- Vite config remains largely the same
- Update `root` and entry point as needed
- Framework-specific plugins available (e.g., `@vitejs/plugin-vue`)

---

## Related Documentation

- **[View System Architecture](../view-system/view-system-architecture.md)** - UI component structure
- **[I18n System Architecture](../core/i18n-architecture.md)** - Translation system
- **[Data Backbone Architecture](../core/data-backbone-architecture.md)** - Data model and persistence
- **[Node Definition Reference](../nodes/node-definition-reference.md)** - Node package format

---

## Reference Links

- **Vite Documentation**: https://vite.dev/
- **vite-plugin-static-copy**: https://github.com/sapphi-red/vite-plugin-static-copy
- **marked (Markdown parser)**: https://marked.js.org/
