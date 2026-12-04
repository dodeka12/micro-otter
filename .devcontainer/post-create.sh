#!/usr/bin/env bash
set -euo pipefail

# The workspace and any repository bind-mounted beside it are owned by the host user, and the
# container runs as that same account (updateRemoteUserUID), so git normally finds the repository
# usable without help. Register every repository next to the workspace as a safe directory anyway:
# that match depends on the create-time id rewrite having taken effect, and the git commands below
# abort with "fatal: not in a git directory" whenever it did not.
_repo_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)"

# Report a path the container account cannot write, with the host command that hands it back.
# Arguments: $1 - path to check (absent paths are skipped); $2 - "fatal" to stop, "warn" to continue;
#            $3 - command to print as the fix, run on the host.
report_foreign_ownership() {
    local path="$1"
    local mode="$2"
    local remedy="$3"

    if [[ ! -e "${path}" ]] || [[ -w "${path}" ]]; then
        return 0
    fi

    if [[ "${mode}" == "fatal" ]]; then
        printf 'error: %s is not writable by %s (uid %s)\n' "${path}" "$(id -un)" "$(id -u)" >&2
    else
        printf 'warning: %s is not writable by %s (uid %s)\n' "${path}" "$(id -un)" "$(id -u)" >&2
    fi
    printf 'an earlier container ran as root and left it owned by root; hand it back on the host:\n' >&2
    printf '    %s\n' "${remedy}" >&2

    if [[ "${mode}" == "fatal" ]]; then
        exit 1
    fi

    return 0
}

# The dependency installs write into the checkout, so a checkout owned by another account has to stop
# the setup here: npm and uv would otherwise fail deep inside themselves with a bare "Permission
# denied". The remedy is the host-side sweep from "Migrating an existing checkout" in the guide.
_hand_back_checkout='chown -R $(id -u):$(id -g) <checkout>'
report_foreign_ownership "${_repo_root}" fatal "${_hand_back_checkout}"
for _repo_path in .git .venv node_modules hooks; do
    report_foreign_ownership "${_repo_root}/${_repo_path}" fatal "${_hand_back_checkout}"
done

# Signing is opt-in, so a keyring the account cannot write is reported but never stops the setup. The
# keyring is a volume, and a volume created by the root-era container keeps its ownership: reclaim it
# from the host rather than deleting it, because the imported key lives there.
_keyring_reclaim='docker run --rm -v micro-otter-gnupg:/k --entrypoint chown'
_keyring_reclaim="${_keyring_reclaim} mcr.microsoft.com/playwright:v1.58.2-noble"
_keyring_reclaim="${_keyring_reclaim} -R \$(id -u):\$(id -g) /k"
report_foreign_ownership "${HOME}/.gnupg" warn "${_keyring_reclaim}"
unset _hand_back_checkout _repo_path _keyring_reclaim

# Register one directory as a safe directory when it is a repository root.
# Arguments: $1 - candidate directory; non-repository paths are ignored.
register_safe_directory() {
    local dir="$1"

    [[ -d "${dir}/.git" ]] || return 0

    if git config --global --get-all safe.directory | grep -qxF -- "${dir}"; then
        return 0
    fi

    git config --global --add safe.directory "${dir}"
}

register_safe_directory "${_repo_root}"
for _sibling in "${_repo_root%/*}"/*/; do
    register_safe_directory "${_sibling%/}"
done

# Commit/tag signing is dev-opt-in. Default: unsigned. `GIT_SIGNING_ENABLED=1`
# restores today's signing defaults exactly; the artifacts that must be signed
# are the release commit and the `v*` tag, not the
# devcontainer's day-to-day commits. Hook installation, identity wiring, and
# GPG_TTY stay unconditional so flipping the switch is the only step needed.
if [[ "${GIT_SIGNING_ENABLED:-0}" == "1" ]]; then
    git config --global gpg.program /usr/bin/gpg
    git config --global gpg.format openpgp
    git config --global commit.gpgsign true
    git config --global tag.gpgSign true

    # Keep signing key user-specific; set via host env var GIT_SIGNING_KEY_ID if present.
    if [[ -n "${GIT_SIGNING_KEY_ID:-}" ]]; then
        git config --global user.signingkey "$GIT_SIGNING_KEY_ID"
    fi
fi

# Keep git identity user-specific; set via host env vars when present. This runs before the
# dependency installs below so the identity is wired even if those installs are slow or interrupted.
if [[ -n "${GIT_USER_NAME:-}" ]]; then
    git config --global user.name "$GIT_USER_NAME"
fi

if [[ -n "${GIT_USER_EMAIL:-}" ]]; then
    git config --global user.email "$GIT_USER_EMAIL"
fi

if [[ -f package-lock.json ]]; then
    npm ci
else
    npm install
fi

uv python install 3.12
uv sync --all-groups --python 3.12
npx playwright install

# GPG runs entirely inside the container against the persistent ~/.gnupg keyring
# (the micro-otter-gnupg volume). Import your private key once manually:
#   gpg --import /path/to/your-secret-key.asc
# The key persists across container rebuilds, so this only needs to be done once.
mkdir -p ~/.gnupg
# The image creates ~/.gnupg for the container account, so a volume created from this image is
# writable here and these lines are a no-op. A volume created before the switch is still root-owned;
# the preflight above has already printed the host command that reclaims it, so the keyring stays
# best-effort instead of a hard stop - signing is opt-in and everything else still works.
chmod 700 ~/.gnupg 2>/dev/null || true
rm -f ~/.gnupg/S.gpg-agent 2>/dev/null || true

# Signing needs a named key as well as a usable keyring. With no `user.signingkey` git hands the
# committer identity ("Name <mail>") to gpg as the key selector, and gpg only accepts a key whose
# user id carries that same name: a key imported under a different display name makes every signed
# commit fail with "No secret key", while a manual sign that names no key still succeeds and makes
# the keyring look healthy. The container home is not a volume, so a key named by hand here does not
# survive a rebuild - print what to run rather than let the first signed commit fail without a clue.
# Silent without a secret key, so a container that never signs stays as quiet as before. The note
# names no key: the fingerprint belongs to whoever imported one, so it points at the listing.
if [[ -z "$(git config --global --get user.signingkey 2>/dev/null || true)" ]] &&
    gpg --list-secret-keys 2>/dev/null | grep -q '^sec'; then
    printf '\nA secret key is in this container, but git names none for signing, so commits\n'
    printf 'and tags signed from here fail with "No secret key".\n'
    printf 'Name it again after every rebuild:\n'
    printf '    git config --global user.signingkey <fingerprint>\n'
    printf 'List the fingerprints with: gpg --list-secret-keys --keyid-format=long\n\n'
fi

# pinentry-curses can only prompt for a passphrase on a real terminal: git hands the terminal it
# signs from to gpg as GPG_TTY, and gpg fails with "Inappropriate ioctl for device" whenever that
# variable is missing - even in a perfectly healthy terminal. Interactive bash reads ~/.bashrc,
# while login shells (bash -l, sh -l, and the default profile of the VS Code terminal) read
# ~/.profile, so the same guarded block goes into both. The tty is resolved at every shell start
# because the device name changes with each terminal.
_gpg_tty_marker='# micro-otter: export GPG_TTY for pinentry'
_gpg_tty_block="${_gpg_tty_marker}
if [ -t 0 ] || [ -t 1 ]; then
    if _micro_otter_tty=\$(tty 2>/dev/null) && [ -n \"\${_micro_otter_tty}\" ]; then
        export GPG_TTY=\"\${_micro_otter_tty}\"
    fi
    unset _micro_otter_tty
fi"

for _gpg_rc in ~/.bashrc ~/.profile; do
    touch "${_gpg_rc}"
    # Replace the unguarded line written by earlier container generations.
    if grep -qxF 'export GPG_TTY=$(tty)' "${_gpg_rc}"; then
        grep -vxF 'export GPG_TTY=$(tty)' "${_gpg_rc}" > "${_gpg_rc}.micro-otter" || true
        mv "${_gpg_rc}.micro-otter" "${_gpg_rc}"
    fi
    if ! grep -qxF "${_gpg_tty_marker}" "${_gpg_rc}"; then
        printf '%s\n' "${_gpg_tty_block}" >> "${_gpg_rc}"
    fi
done
unset _gpg_tty_block _gpg_tty_marker _gpg_rc

# Point git at the repository's managed hooks directory so the commit-msg hook
# (device_version_hook.py) and pre-commit / pre-push scripts run automatically.
git config core.hooksPath hooks
chmod +x hooks/commit-msg hooks/pre-commit hooks/pre-push

# Bridge git's credential helper to the GitHub CLI so HTTPS git operations use
# the gh auth token instead of the VS Code-injected credential helper. The gh
# auth state itself is not baked into the image, so only wire it up when the CLI
# is already authenticated for this container.
if gh auth status >/dev/null 2>&1; then
    gh auth setup-git
    echo "Configured git to use gh as the credential helper for GitHub."
else
    echo "gh is not authenticated; skipping 'gh auth setup-git'. Run 'gh auth login' then 'gh auth setup-git'."
fi
