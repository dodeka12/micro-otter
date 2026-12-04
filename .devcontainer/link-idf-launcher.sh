#!/usr/bin/env bash
# Link the repository-owned ESP-IDF launcher onto PATH inside the devcontainer.
#
# The image embeds no launcher copy: deploy/toolchain/esp-idf/idf.py is the single implementation and
# this script points the mounted toolchain root's bin/idf.py at it (default /opt/bin/idf.py).
# postCreateCommand runs it between the toolchain bootstrap and post-create.sh. It installs nothing,
# needs no root (it links into the user-owned mounted toolchain), and is idempotent.
#
# Contract: docs/dev/deployment/deploy-layout.md
set -euo pipefail

_link_source="${BASH_SOURCE[0]}"
_link_dir="${_link_source%/*}"
if [[ "${_link_dir}" == "${_link_source}" ]]; then
    _link_dir="."
fi
readonly _script_dir="$(cd -- "${_link_dir}" && pwd -P)"
readonly _repo_root="$(cd -- "${_script_dir}/.." && pwd -P)"
readonly _launcher="${_repo_root}/deploy/toolchain/esp-idf/idf.py"
readonly _link_path="${MICRO_OTTER_TOOLCHAIN_DIR:-/opt}/bin/idf.py"

if [[ ! -f "${_launcher}" ]]; then
    printf 'error: ESP-IDF launcher not found at %s\n' "${_launcher}" >&2
    printf 'expected the repository launcher at deploy/toolchain/esp-idf/idf.py\n' >&2
    exit 1
fi

_link_parent="$(dirname "${_link_path}")"

# The toolchain root is a bind mount the host user owns. A root-era container leaves it root-owned,
# and the account has no elevated rights here, so say what to run on the host instead of letting
# mkdir fail with a bare "Permission denied" that hides which tree is wrong.
if ! mkdir -p -- "${_link_parent}" 2>/dev/null || [[ ! -w "${_link_parent}" ]]; then
    printf 'error: cannot write into %s\n' "${_link_parent}" >&2
    printf '%s is not writable by %s (uid %s).\n' "${_link_parent}" "$(id -un)" "$(id -u)" >&2
    printf 'an earlier container ran as root and left the toolchain root owned by root;\n' >&2
    printf 'hand it back on the host, or point MICRO_OTTER_TOOLCHAIN_DIR at a writable root:\n' >&2
    printf '    chown -R $(id -u):$(id -g) ~/micro_otter/opt\n' >&2
    exit 1
fi

ln -sfn "${_launcher}" "${_link_path}"
printf 'Linked %s -> %s\n' "${_link_path}" "${_launcher}"
