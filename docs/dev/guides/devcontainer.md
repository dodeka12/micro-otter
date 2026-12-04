# Development Container

The repository ships a complete VS Code dev container in
[.devcontainer/devcontainer.json](../../../.devcontainer/devcontainer.json). It installs Python 3.12
through `uv`, the Node.js dependencies, the pinned ESP-IDF / MicroPython toolchain under `/opt`, the
editor extensions the workspace settings rely on, and a persistent container GPG keyring. It runs as an
unprivileged account whose numeric id is rewritten to yours on the host, so everything it creates in the
bind-mounted workspace stays yours (see *Container user and file ownership*).

## First start

1. Install Docker Desktop/Engine and the VS Code extension `Dev Containers`
   (`ms-vscode-remote.remote-containers`).
2. Open the repository in VS Code.
3. Run `Dev Containers: Reopen in Container` from the Command Palette.
4. Wait for the first build to finish (image pull + `uv sync` + `npm ci`).

`uv python install 3.12 && uv sync --all-groups --python 3.12` inside the container provisions or
repairs the interpreter and the host-side dependencies.

The container installs `charliermarsh.ruff`, `dbaeumer.vscode-eslint`, `esbenp.prettier-vscode`,
`ms-python.python`, `ms-python.vscode-pylance`, `ms-playwright.playwright` and `mhutchie.git-graph`,
so Python format-on-save, ESLint autofix and Prettier work in a fresh container without any manual
installation step.

## Configuration

`.devcontainer/devcontainer.json` mounts this workspace, plus the `${HOME}/micro_otter/{opt,cline}` host
folders documented below, and names the account the container runs as (`remoteUser` and `containerUser`
are `ubuntu`, `updateRemoteUserUID` is on). The file is kept in two variants that differ only by the
maintainer's clone mount — the copy that ships is the portable one — so a container change has to reach
both, and neither may carry a comment, because the publication check parses them as plain JSON.

## Container user and file ownership

The container runs as the image's own `ubuntu` account, and `updateRemoteUserUID` rewrites that account's
numeric id to your id on the host when the container is created. The workspace is a bind mount, so this
is what keeps both sides on one owner: a file the container creates — a dependency tree, the Python
environment, a source file an agent writes — belongs to you on the host, and you can edit or delete it
there.

The account needs no elevated rights: it only writes into its own home and the bind-mounted workspace.
`idf.py` is linked into the mounted toolchain root (`/opt/bin`) rather than a system directory, so no
`sudo` is installed or needed anywhere in the image.

### Migrating an existing checkout

A container that ran as root before this change left root-owned files in the workspace, the toolchain
root, and the GPG keyring volume. Existing files do not become yours by themselves, so hand them back
once, from the host (the host owns the bind-mounted trees):

1. `chown -R $(id -u):$(id -g) <checkout> ~/micro_otter/opt`.
2. Reclaim the root-owned keyring volume, which keeps the key already imported into it:

   ```
   docker run --rm -v micro-otter-gnupg:/k --entrypoint chown \
       mcr.microsoft.com/playwright:v1.58.2-noble -R $(id -u):$(id -g) /k
   ```

   Deleting it instead (`docker volume rm micro-otter-gnupg`) is the quicker path when no key has been
   imported yet, and re-importing the key afterwards works too. A volume created from the current image
   comes back writable either way, because the image creates `~/.gnupg` for the container account.
3. Rebuild the container (`Dev Containers: Rebuild Container`). Reopening is not enough: it re-attaches
   to the existing container without re-running the create command, so a container that was created
   while the trees were still root-owned stays unconfigured until it is rebuilt.
4. Verify: `find <checkout> -uid 0` prints nothing, `id -u` inside the container is your host id, and
   `ls -ld ~/.gnupg` reports the container account.

The first start after the switch reinstalls the Node dependencies and the Python environment under the
new owner, so expect one slower create.

## USB serial access from Windows

Linux hosts see the board as `/dev/ttyUSB*` or `/dev/ttyACM*`; Windows needs one more hop:

1. Install `usbipd-win` on the Windows host.
2. Attach the device to WSL before using it from the container.
3. For the CP210x adapters used with this repository, run
   `./tools/attach-cp210x-to-wsl.ps1` from Windows PowerShell.
4. See [../../tools/windows-cp210x-wsl-setup.md](../../tools/windows-cp210x-wsl-setup.md) for the
   full setup and verification steps, and
   [../../tools/windows-usb-forwarding.md](../../tools/windows-usb-forwarding.md) for the general
   forwarding flow.

## Git commit signing (opt-in)

Commit and tag signing is **off by default** in the dev container: day-to-day commits are unsigned,
and only the release commit and the `v*` tag must be signed. Enable signing
by setting `GIT_SIGNING_ENABLED=1` on the host before the container starts:

1. `export GIT_SIGNING_ENABLED=1` (persist it, for example:
   `echo 'export GIT_SIGNING_ENABLED=1' >> ~/.profile`).
2. Rebuild/reopen the dev container.

With `GIT_SIGNING_ENABLED=1`, post-create configures `gpg.program`, `gpg.format`,
`commit.gpgsign=true`, and `tag.gpgSign=true`, and keeps the keyring at `/home/ubuntu/.gnupg`, backed by
the `micro-otter-gnupg` volume. GPG runs entirely inside the container, so the private key is
imported once and survives rebuilds. A key imported while the container still ran as `root` is kept when
the volume is handed back (see *Migrating an existing checkout*), because the volume name did not change.
The host-side key recipe (Windows/Gpg4win, GitHub trust, agent
caching) is in [../../general/git-gpg-signing.md](../../general/git-gpg-signing.md).

Signing-key and identity setup (read unconditionally by post-create):

1. On the host, export the signing key id so post-create configures `user.signingkey`:
   - `export GIT_SIGNING_KEY_ID=<your-long-key-id>`
   - persist it, for example: `echo 'export GIT_SIGNING_KEY_ID=<your-long-key-id>' >> ~/.profile`
2. On the host, export the Git identity so post-create configures `user.name` and `user.email`:
   - `export GIT_USER_NAME="Your Name"`
   - `export GIT_USER_EMAIL="you@example.com"`
   - persist them the same way.
3. Inside the container, import the private key once:
   - `gpg --import /path/to/your-secret-key.asc`
   - confirm it is present: `gpg --list-secret-keys --keyid-format long`
4. Verify signing:
   - `git commit -S --allow-empty -m "test: signed commit"`
   - `git --no-pager log -1 --pretty=format:'%h %G? %GK %s'` (expect `G`)

Notes:

- To export the secret key from the host:
  `gpg --export-secret-keys <your-long-key-id> > /tmp/mykey.asc`, then import that file inside the
  container.
- Without `GIT_SIGNING_KEY_ID`, signing fails when `GIT_SIGNING_ENABLED=1` until `user.signingkey`
  is set.
- Signing needs `GPG_TTY` to name the terminal being typed in, or pinentry cannot draw the passphrase
  prompt. Post-create writes a guarded export into `~/.bashrc` **and** `~/.profile`, so interactive
  and login shells (including the VS Code default profile) both get it. A terminal opened before
  post-create last ran needs `export GPG_TTY=$(tty)` once, or must be reopened.

## Cline chat history persistence

Cline stores its conversation history inside the container under `/home/ubuntu/.cline` (sessions live in
`/home/ubuntu/.cline/data/sessions/`). The dev container bind-mounts the host folder
`~/micro_otter/cline` (i.e. `${HOME}/micro_otter/cline`) onto `/home/ubuntu/.cline` so the history
survives rebuilds.

- The host folder only has to belong to your user; it is mounted into the container account's home, so
  the same account owns it on both sides.
- Rebuild/reopen the container after adding or removing this mount.

## Preconfigured Git settings

`post-create.sh` also:

- points Git at the repository hooks (`git config core.hooksPath hooks`) and marks
  `hooks/commit-msg`, `hooks/pre-commit` and `hooks/pre-push` executable, so the
  [git-hooks.md](git-hooks.md) gate runs without manual setup;
- enables `commit.gpgSign` and `tag.gpgSign` **only when `GIT_SIGNING_ENABLED=1`**;
- registers the workspace and the repositories beside it as `safe.directory` entries — a safety net for
  the sibling public clone and for a tree whose ownership has not been handed back yet, not the
  mechanism that makes the workspace usable;
- bridges Git's credential helper to the GitHub CLI (`gh auth setup-git`) when `gh` is already
  authenticated. The authentication state belongs to the container account, so a container rebuilt from
  an earlier generation starts unauthenticated: run `gh auth login`, then rerun
  `bash .devcontainer/post-create.sh`.

## Everyday commands

- `npm run dev:all` — Vite plus the Python backend
- `npm run test:browser` — Playwright suite
- `uv run micro-otter serve` — production-style server on `_dist/webapp`
- `uv run micro-otter doctor` — which toolchain component is missing and how to fix it

## Troubleshooting

- Rebuild after config/dependency changes: `Dev Containers: Rebuild Container`.
- Full clean rebuild (stale or broken image): `docker ps -a`, `docker rm <container-id>`,
  `docker image prune -f`, then reopen with `Dev Containers: Reopen in Container`.
- Playwright browser mismatch: run `npx playwright install` inside the container.
- Python/interpreter problems: `uv python install 3.12 && uv sync --all-groups --python 3.12`.
- `npm ci` failures after lockfile updates: run `npm ci` again inside the container after a rebuild.
- Docker permission errors on Linux: ensure your user is in the `docker` group.
- USB devices missing: forward them first (see *USB serial access from Windows*); the general flow is
  [../../tools/windows-usb-forwarding.md](../../tools/windows-usb-forwarding.md).
- Post-create setup failed: rerun `bash .devcontainer/post-create.sh` from the container root.
- The setup never ran — no git identity, no dependency tree, no `idf.py` on `PATH`: the create chain
  stops at its first failure and `post-create.sh` runs last, so read the toolchain bootstrap and
  `.devcontainer/link-idf-launcher.sh` output and rebuild. A reopen does not re-run the create command.
- *Permission denied* on a folder your user owns: an earlier container ran as root and created the files
  as root. Hand the trees back once from the host — `chown -R $(id -u):$(id -g) <checkout>
  ~/micro_otter/opt` — then rebuild; see *Migrating an existing checkout* above. The setup now stops
  with that command instead of failing inside `npm`/`uv`.
- `gpg` cannot write the keyring: `~/.gnupg` is still root-owned because the volume predates the
  switch. Reclaim it from the host (step 2 of *Migrating an existing checkout*), which keeps the key.
- `uv: command not found`: the image predates the shared-path install of `uv`. Rebuild the container.
- `gpg`/`git commit` fails with *Inappropriate ioctl for device*: pinentry has no terminal. Check
  `echo "GPG_TTY=[$GPG_TTY]"` and fix it with `export GPG_TTY=$(tty)` or a new terminal; if a
  `gpg-agent` started by a terminal-less process (editor task, script, background tool) is serving
  the session, run `gpgconf --kill gpg-agent` and retry. `gpg-connect-agent 'GETINFO
  std_startup_env' /bye` shows the environment the running agent inherited.

## Related documentation

- [build-and-deployment.md](build-and-deployment.md) — dev server, production build, hosting
- [coding-style-guide.md](coding-style-guide.md#tooling) — lint and format commands
- [updating-micropython-idf-toolchain.md](updating-micropython-idf-toolchain.md) — refreshing the
  pinned toolchain
