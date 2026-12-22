# Hosted web app

`mo webapp build` produces a browser-only build of the editor that runs with no local server, and
`mo webapp upload` publishes that bundle to any SFTP host. Neither command knows a domain: the
destination arrives at upload time as a flag or a `MICRO_OTTER_UPLOAD_*` variable, and nothing about
it is stored in the tree.

## What the hosted build is

`_dist/webapp-hosted` is the same editor, compiled with `MICRO_OTTER_HOSTED=1`: no `mo serve`, no
`/api/*`, and WebSerial as the only device path. `_dist/webapp` keeps its old meaning — the payload
inside the wheel that `mo serve` hands to a browser.

| | `_dist/webapp` | `_dist/webapp-hosted` |
|---|---|---|
| Built by | `npm run build`, which every wheel build runs | `uv run mo webapp build` |
| Served by | `micro-otter serve`, out of the installed wheel | any static host the bundle is uploaded to |
| `/api/*` | yes — capabilities, version, firmware, serial bridge | no: nothing on the host can answer it |

The collection deploy path with its `missing` / `override-required` source upload is unchanged in both
builds; hosted mode gates local-server firmware features only. See
[deployment-system-architecture.md](deployment-system-architecture.md).

## Building it

```bash
uv run mo webapp build
```

| Option | Default | Meaning |
|---|---|---|
| `--out PATH` | `_dist/webapp-hosted` | publication directory; `_dist/webapp` and anything inside it are refused |
| `--no-build` | off | skip `npm run build` and re-write the manifest of an existing `--out` |
| `--json-output` | off | print `{outDir, appVersion, fileCount, manifestPath}` instead of the summary |
| `--config PATH` | discovered | `micro-otter.toml` to read instead of the discovered one |

The command takes no destination: there is no URL to record and no page to render, so a build is a
pure function of the source tree. Before npm runs it checks the checkout (`package.json`,
`vite.config.js`), that `npm` is on `PATH`, that `node_modules` exists, and that the output directory
is safe. `npm run build` then runs with the environment seam below, and afterwards
`webapp-build.json` is written.

| Variable | Read by | Set by | Meaning |
|---|---|---|---|
| `MICRO_OTTER_HOSTED=1` | `vite.config.js` | `mo webapp build` only | injects `globalThis.__MICRO_OTTER_HOSTED__` and the CSP `<meta>` |
| `MICRO_OTTER_WEBAPP_OUT` | `vite.config.js` | `mo webapp build` only | absolute output directory, set from `--out`; a value in the shell never overrides the flag |

The seam is a Vite `define`, not `import.meta.env`: the values are compile-time constants that
tree-shaking can collapse, and no `import.meta.env` access exists under `src/` to follow. The build
therefore has exactly one entry point (`npm run build` with an environment), not a second npm script
that could drift. The project's public URLs are not part of that seam: they are compile-time literals
in `js/core/project-links.ts`, never build inputs, so neither an environment variable nor a flag can
retarget them.

`_dist/webapp` is the wheel payload (`tools/inspect_wheel.py` pins its file list), so writing a hosted
build into it is refused twice: `run_webapp_build` raises `webapp-build-out-dir-unsafe` before npm
runs, and `vite.config.js` refuses `MICRO_OTTER_WEBAPP_OUT` or `vite build --outDir` pointing there.

## What hosted mode turns off

Hosted mode closes the server channels in two places: `main.ts` starts no server monitor, and the
Firmware tab skips its own attach-time refreshes. The Firmware tab therefore requests none of
`/api/server-capabilities`, `/api/serial-ports` or the `WS /firmware` socket, and there is no
title-bar badge or 15-second reconnect dialog.

| File | What it does when hosted |
|---|---|
| `js/app/main.ts` | passes `serverConnection: null` instead of a `ServerConnectionMonitor`, so `WorkspaceView` renders without the badge |
| `js/core/app-meta.ts` | skips the `/api/version` hop and reads `/html/version.json` directly |
| `js/firmware/server-capabilities.ts` | makes no probe: the Firmware tab never calls its capability refresh, so `SERVER_CAPABILITIES_URL` is never requested |
| `js/firmware/firmware-client.ts` | opens no socket: the Firmware tab never calls the inventory refresh, so `WS /firmware` is never reached |
| `js/views/firmware-build-view.ts` | skips the capability, serial-port and inventory refreshes in `afterAttach()`, then shows the existing offline explainer with the hosted body (`firmwareBuild.hosted.body`), the desktop-install line (`firmwareBuild.hosted.installLink`, rendered as `Download Micro-Otter for desktop: <url>`) and the releases line (`firmwareBuild.hosted.releaseLink`), both built from `PROJECT_LINKS` |
| `js/core/project-links.ts` | is the single source of the project's public URLs — repository, issues, releases, docs and install docs; the values are frozen literals and not build inputs, so a fork edits that file |

The notice is the Firmware tab's own offline section — the same `CollapsibleView` + `MarkdownView`
surface as the local offline case — so hosted mode adds no view, dialog or badge variant.

## Content Security Policy

A hosted build carries this policy in a `<meta http-equiv="Content-Security-Policy">` as the first
child of `<head>`:

```http
default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; object-src 'none'
```

The constant is `HOSTED_CSP_POLICY` in `tools/vite-hosted-csp.mjs`, which is the only copy of the
string in the tree, and `hostedCspPlugin` injects it into `index.html` only. It is a `<meta>` element
because a static bundle
cannot set response headers on shared hosting — a `.htaccess` or server snippet is optional
reinforcement, never the source of truth. `frame-ancestors` cannot be delivered by `<meta>` at all; a
host that wants it adds it as a header.

Making `script-src 'self'` true required three removals, all shipped:

- the inline `<style>` block moved to `html/styles/standard/initial-loading.css`;
- the inline splash `<script>` moved to `js/app/initial-loading.ts`, a module loaded before `main.js`;
- the three `eval()` probes in `js/core/feature-requirements.ts` replaced by direct syntax checks.

The built `index.html` therefore holds no `<style>` element, no `<script>` without `src`, and no
`style="…"` attribute; styles reach the page from linked stylesheets and, after load, from the CSSOM,
which `style-src` does not restrict. A host may repeat the policy as a response header, but must never
widen it with `unsafe-eval` or `unsafe-inline`.

`privacy.html` is the bundle's other document and ships verbatim: it carries its own inline `<style>`
and receives no policy `<meta>`, because `style-src 'self'` would block that style. That is safe
because the page loads no script or external resource — no `<script>`, `<link>`, `<img>` or absolute
URL — so a policy would restrict nothing. Its languages are script-free `<article>` sections selected
by URL fragment (`/privacy.html#de`); an unmatched fragment leaves the English default visible. The
app's title-bar menu, About dialog and first-run notice pass the active locale through one helper,
and the page's own language links change only the fragment. The picker repeats the app's flag icons
as inline SVG, because the page may not load any asset. `hostedCspPlugin` transforms `index.html`
only.

One consequence is deliberate: the KaTeX CDN (`cdn.jsdelivr.net`) is a third-party script and style
source, so math in documentation areas does not render in a hosted build. `katex-loader.ts` reports
`unavailable` and the renderer falls back to readable source text.

## The retired `/firmware/` page

The hosted bundle ships no firmware page. Prebuilt images are published on the project's
[GitHub releases page](https://github.com/dodeka12/micro-otter/releases), and the hosted Firmware
notice links there, so a visitor always reaches the current release instead of a page generated at
build time. Manual installation is documented once, in the product docs and in each GitHub Release
body; the release index still feeds that body, so `tools/make_release_index.py` and
[firmware-index.md](../firmware-compile/firmware-index.md) are unaffected by the removal.

## `webapp-build.json`

The manifest is written into the publication directory **after** everything else and never lists
itself, so its `files` list is a description of the finished tree — the list `mo webapp upload` sends
and verifies, instead of walking the directory.

| Field | Type | Meaning |
|---|---|---|
| `schemaVersion` | string | `webapp-build/v2`; a v1 manifest is refused, because it describes a `/firmware/` page that no longer exists and lists no `privacy.html` |
| `appVersion` | string | the `version` from the built `html/version.json` — exactly what the host serves |
| `hosted` | boolean | always `true`, because this command only builds with `MICRO_OTTER_HOSTED=1` |
| `builtAt` | string | ISO-8601 UTC with `Z`; `SOURCE_DATE_EPOCH` wins when set, so a rebuild can be byte-identical |
| `files` | array | `{path, size, sha256}` for every other file, sorted by POSIX path |

The document is serialised with `indent=2, sort_keys=True` and a trailing newline, and it describes
nothing but the tree: no destination host, no page. `files` covers the whole tree, so `--no-build`
rewrites the same list from what is on disk.

## Publishing

```bash
uv run mo webapp upload --host app.example.invalid --user deploy \
    --remote-path /var/www/app.example.invalid --identity-file ~/.ssh/id_ed25519 --verify
```

| Option | Default | Meaning |
|---|---|---|
| `--source PATH` | `_dist/webapp-hosted` | build directory holding `webapp-build.json` |
| `--host HOST` | `MICRO_OTTER_UPLOAD_HOST` | SFTP host |
| `--user USER` | `MICRO_OTTER_UPLOAD_USER` | SFTP user |
| `--remote-path PATH` | `MICRO_OTTER_UPLOAD_PATH` | directory to publish into: absolute, or `/` / `.` for the directory the SFTP login opens in |
| `--port PORT` | `MICRO_OTTER_UPLOAD_PORT` or `22` | SSH port |
| `--identity-file FILE` | `MICRO_OTTER_UPLOAD_IDENTITY_FILE` | private key for publickey auth |
| `--known-hosts FILE` | `MICRO_OTTER_UPLOAD_KNOWN_HOSTS` | `known_hosts` file to pin the host key against |
| `--accept-new-host-key` | off | accept an unknown host key (`StrictHostKeyChecking=accept-new`) |
| `--prune` | off | delete remote files the manifest does not list, after confirmation |
| `--verify` | off | compare the host with the manifest |
| `--dry-run` | off | print the ordered plan and exit `0` without connecting or reading a credential |
| `--yes` | off | skip the prune confirmation; the plan is still printed |
| `--debug` | `MICRO_OTTER_UPLOAD_DEBUG` | print the `sftp` command, its batch and its whole output to stderr, and ask the client for its `-v` log |
| `--json-output` | off | print `{fileCount, byteCount, directories, pruned, verified, dryRun, manifestPath}` |
| `--config PATH` | discovered | `micro-otter.toml` to read instead of the discovered one |

| Variable | Meaning |
|---|---|
| `MICRO_OTTER_UPLOAD_HOST` | SFTP host |
| `MICRO_OTTER_UPLOAD_USER` | SFTP user |
| `MICRO_OTTER_UPLOAD_PATH` | remote directory to publish into (absolute, `/` or `.`) |
| `MICRO_OTTER_UPLOAD_PORT` | SSH port |
| `MICRO_OTTER_UPLOAD_IDENTITY_FILE` | private key |
| `MICRO_OTTER_UPLOAD_KNOWN_HOSTS` | `known_hosts` file |
| `MICRO_OTTER_UPLOAD_PASSWORD` | SFTP password — the only way to supply one without a prompt |
| `MICRO_OTTER_UPLOAD_DEBUG` | any of `1`, `true`, `yes`, `on` turns `--debug` on |

A flag wins over its variable; a missing host, user or remote path is `webapp-upload-target-invalid`
before any connection is attempted.

### Publishing into the login directory

A shared host often gives an account whose SFTP login already opens in the site folder — the
`ChrootDirectory` jail, or a home directory that *is* the document root. Two spellings name it, and
both are handed to `sftp` verbatim:

| Value | Resolves to | Use when |
|---|---|---|
| `.` | the directory the session already sits in | always safe: it assumes nothing about jail layout |
| `/` | the session root | the same directory on a jailed login, so `.` is the one to prefer |

There is nothing to create for either: the batch skips `-mkdir` for the session root and creates only
the subdirectories the build needs, so `index.html` lands beside whatever the host already keeps
(`robots.txt`, `.htaccess`, an ACME challenge directory). Every other spelling is refused — a path
holding an empty, `.` or `..` segment, a relative path other than `.`, or an empty value — because the
string reaches `sftp` unchanged.

### Publication order

The upload is one `sftp -b` batch, built from the manifest, with parents created first:

1. **Hashed assets and fixed-name files** — `assets/*`, `device/*`, `firmware/*`, `html/*` except
   `html/version.json`, and `privacy.html`, sorted by remote path. New names, so a visitor still on
   the old `index.html` never requests them.
2. **`html/version.json`** — the version anchor: a served site advertises the new version only once
   the assets behind it exist.
3. **`webapp-build.json`** — the record of what was published, for the next run and for `--verify`.
4. **`index.html`** — last, because it is the pointer to all of the above.

Each directory gets its own `-mkdir` pass, parents before children, then `put -p` for its files;
pruning is a later batch of `-rm` lines, so a failed put never deletes anything.

### Prune safety

`--prune` compares a remote listing per directory with the manifest and removes only files the
manifest does not list — after a fully successful upload, and never `index.html` or
`html/version.json`. Directories are left in place, and the confirmation lists every candidate unless
`--yes` (or `--json-output`) is given.

At a session root (`.` or `/`) the listing cannot tell a build artefact from a file the site owns, so
the scope narrows: a file is a candidate only when it sits inside a top-level directory the manifest
publishes into (`html/assets/<old hash>.js`, say). `robots.txt`, `.htaccess` and `.well-known/…` at
the root are never touched, and nothing at the root itself is ever a candidate. With a named
directory the older rule stands: anything under it that the manifest does not list.

### Verify semantics

`--verify` re-lists the remote tree and compares each file's size with the manifest, so a publish is
confirmed without leaving the SFTP session: no HTTP request is made, and the command has no idea what
URL the site is served under. Hashes are what `webapp-build.json` stores; the transport check compares
sizes, which is what SFTP lists cheaply. What it deliberately no longer checks is a stale cache in
front of the site, because that needs the site's public URL; fetching `html/version.json` from the
public address and comparing it with `appVersion` is a manual post-publish step in the release
procedure.

The listing is read from the client's own output, which echoes every entry as the path that was
listed and prints `?` for a link count it cannot read over SFTP; a file is matched by its last path
component under the directory that produced it, so a named directory, `.` and `/` all compare the
same way. Anything the parser cannot read is ignored rather than guessed at, which keeps a
misreadable line out of the "missing" count.

## Passwords and host keys

Key auth is the supported path: `--identity-file` (or your agent) is used by the system `sftp` client,
and no password is read at all. The password path exists for hosts that only accept one:

- pass it in `MICRO_OTTER_UPLOAD_PASSWORD`, or answer one hidden prompt — never in a flag, which would
  land in the shell history and in `ps`;
- the client is driven through `SSH_ASKPASS` with `SSH_ASKPASS_REQUIRE=force` (OpenSSH 8.4+) and a
  generated helper that prints the password only when the prompt asks for one and exits non-zero for
  any other question; on Linux the call is detached with `setsid`, because `ssh` only consults askpass
  when it has no terminal;
- batch mode has to be off for that to work, and `sftp -b` turns it on itself, so `BatchMode=no` is
  passed *before* `-b`: a repeated option keeps its first value, and a client left in batch mode
  offers no interactive method at all and reports `Permission denied` without trying once;
- every line the command prints, every error message and every `--json-output` payload replaces the
  password with `***`.

Host keys are verified as usual. `--known-hosts` points the client at a specific file, and only
`--accept-new-host-key` relaxes an unknown key to `StrictHostKeyChecking=accept-new`; a changed key is
never accepted. A password run never asks about a host key: the askpass helper cannot answer a yes/no
question, so the client is given `StrictHostKeyChecking=yes` up front (or `accept-new` when the flag
is passed) and an unknown or changed key fails at once instead of re-asking the helper. Credentials
live in the environment or your SSH configuration — `micro-otter.toml` is tracked in git and holds
none of them, and no destination is ever written into the tree.

### Diagnosing a refused transfer

A login that works in a terminal can still be refused here, because the command differs: fixed
options and a batch file instead of a terminal. `--debug` shows that command instead of leaving it to
guesswork. It prints the exact `sftp` argv (including any `setsid` prefix and every `-o` option), the
batch line by line, the exit code, and the client's stdout and stderr; the default `LogLevel=ERROR`
becomes `-v`, so OpenSSH's own negotiation and authentication log is part of the output.
`LogLevel=ERROR` rather than `-q` is deliberate: `sftp -b` already quiets the client's progress
meter, while `-q` silences `ssh` itself down to fatal errors and would hide the reason a login was
refused. `MICRO_OTTER_UPLOAD_DEBUG=1` does the same for a run whose command line cannot change, such
as a CI job.

The trace goes to stderr, so `--json-output` stays parseable, and the password is replaced by `***`
before any line is printed. `--dry-run --debug` shows the batch a real run would send without
starting a client or reading a credential.

The error itself stays short: it carries the readable lines of the client's output (a
`Permission denied (publickey,password).`, say) and a hint naming the likely cause — a refused host
key, a refused password, or a key-only run that offered no key at all — while the verbose log is left
to the trace above it. A run that outlives the transfer budget quotes the client's last readable
stderr lines in the error and trace, or says that the client printed nothing, instead of reporting
only the elapsed time. While the transfer runs, a silent stretch says either that the client is still
waiting for the login (no file has started yet) or which file is transferring, so a stalled login is
not mistaken for slow progress.

## Host requirements

The app must be served from **the root of a vhost or a dedicated subdomain**. Every runtime fetch is
root-absolute — `/html/version.json`, `/html/locales/*.json`, `/html/icons/*`, `/html/styles/*`,
`/html/vendor/*`, `/device/*` — so an install under `/otter/` would 404 on all of them. Base-URL
support is a separate change, not a configuration knob.

| Requirement | Why |
|---|---|
| TLS (`https://`) | Web Serial is only exposed in a secure context; `http://localhost` is the sole exception |
| Root-absolute static serving | the fetches listed above; no SPA rewrite is needed, every file exists |
| Correct MIME types | `application/javascript` for `.js`, `application/json` for `.json`, `text/css` for `.css`, `image/svg+xml` for `.svg`, `font/woff2` for `.woff2` — a module or locale served as `text/plain` fails to load |
| Correct caching | see below; a cached `index.html` is what makes a publish look half-applied |

| Path | Cache-Control |
|---|---|
| `assets/*` (content-hashed names) | `public, max-age=31536000, immutable` |
| `index.html` | `no-store` |
| `privacy.html` | `no-store` |
| `html/version.json` | `no-store` |
| `webapp-build.json` | `no-store` |
| everything else (`html/*`, `device/*`, `firmware/*`) | `no-cache` — revalidate, they keep their names |

## Error codes

Both commands print `<code>: <message>` and `hint: <hint>` on stderr and exit `1`, except an
interrupted upload (`130`) and a configuration error (`2`, before either command's own checks).

| Code | Cause | Fix |
|---|---|---|
| `webapp-build-source-missing` | the workspace has no `package.json` / `vite.config.js` | run `mo webapp build` in a source checkout |
| `webapp-build-tool-missing` | `npm` is not on `PATH` | install Node.js |
| `webapp-build-dependencies-missing` | `node_modules` is absent | run `npm ci` |
| `webapp-build-out-dir-unsafe` | `--out` is `_dist/webapp` or inside it | pick another directory; it is the wheel payload |
| `webapp-build-output-missing` | `--no-build` with no `index.html` or `privacy.html` in `--out` | build first, or drop `--no-build` |
| `webapp-build-manifest-invalid` | the manifest just written failed validation | re-run; report it if it repeats |
| `webapp-build-failed` | `npm run build` failed, the bundle lacks `index.html` or `privacy.html`, or `html/version.json` is missing, unreadable or version-less | fix the reported error and re-run |
| `webapp-upload-target-invalid` | host, user or remote path missing, or a remote path that cannot be quoted | pass the flag or its `MICRO_OTTER_UPLOAD_*` variable |
| `webapp-upload-source-invalid` | `--source` has no `webapp-build.json` or no files | point `--source` at a finished build |
| `webapp-upload-manifest-invalid` | the manifest fails validation or names a file that is missing or does not match | rebuild, then upload again |
| `webapp-upload-prune-unsafe` | a prune candidate would remove `index.html` / `html/version.json` | fix the source tree, then re-run |
| `webapp-upload-sftp-missing` | no `sftp` client on `PATH` | install the OpenSSH client |
| `webapp-upload-credentials-missing` | no key, no password, and no terminal to prompt on | pass `--identity-file` or set `MICRO_OTTER_UPLOAD_PASSWORD` |
| `webapp-upload-connect-failed` | `sftp` exited `255`, or the connection timed out | the hint names the cause — host key, password, no key offered, or a client that stopped printing; `--debug` prints the client's own log |
| `webapp-upload-put-failed` | any other `sftp` failure during the batch | re-run; nothing was pruned, and `index.html` was not reached |
| `webapp-upload-verify-mismatch` | a remote size disagrees with the manifest | upload again; check the quota and any partial write |
| `webapp-upload-interrupted` | the transfer died on `SIGINT` (exit `130`) | re-run; the previous `index.html` is still served |

## Trying it locally

```bash
python3 -m http.server -d _dist/webapp-hosted
```

Then check, in a Chromium-based desktop browser on `http://localhost:8000`:

1. the splash screen appears, the editor loads, and the About dialog's four links (documentation,
   repository, issue tracker, privacy notice) resolve;
2. the title bar shows no server badge, and opening the Firmware tab makes no request to `/api/*`;
3. `/privacy.html` loads and is byte-identical to `src/micro_otter/nodes/privacy.html`; its English
   and German links switch the article without a reload, and `/privacy.html#de` opens the German text;
4. the Firmware tab shows the hosted notice with the desktop-install and releases lines, and devtools
   reports no CSP violation.

`file://` cannot work: the app is an ES module that fetches the locale, icon and version files, and
those are same-origin requests a `file://` page cannot satisfy.

## Deferred

No CI workflow, no GitHub Pages deployment, no default domain, no hosted firmware page, no
browser-side flasher, no analytics, and no custom-domain automation. The publish is a maintainer
command run where the credentials are.




