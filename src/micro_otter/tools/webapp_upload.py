"""``mo webapp upload``: publish a built hosted bundle to any SFTP host.

The transfer is described first, then executed. :func:`plan_upload` turns the manifest of
:mod:`micro_otter.tools.webapp_manifest` into an :class:`UploadPlan` — every file with its absolute
local path, its remote path and its size, plus the remote directories it needs — and
:func:`sort_for_publication` fixes the order of that plan so an interrupted transfer can never leave
a site pointing at assets that are not there:

    assets (sorted) → ``html/version.json`` → ``webapp-build.json`` → ``index.html``

``index.html`` is the file a visitor loads first and ``html/version.json`` is the document a
verification step reads, so both are published last. ``webapp-build.json`` ships too: it tells a
future operator which build is live, and because it is second-to-last it never describes a tree that
is not there yet.

The plan is executed by the system ``sftp`` client through one batch file per pass, behind a
transport seam (:func:`run_sftp`) that a test replaces. No Python dependency is added and no
credential is stored: host, user, path, key and known-hosts arrive as flags or
``MICRO_OTTER_UPLOAD_*`` variables, and the password reaches ``sftp`` only through an askpass script
inside a temporary directory (see :func:`write_askpass`), never through an argv, a log line or a
``--json`` payload. ``micro-otter.toml`` is tracked in git, which is why it is never read for
credentials (locked decision 6).

Failures carry stable codes, all prefixed ``webapp-upload-``:

=============================  =====================================================
Code                           Raised when
=============================  =====================================================
``target-invalid``             host, user or remote path missing or unusable
``source-invalid``             the build output is missing, stale or escaping
``manifest-invalid``           ``webapp-build.json`` is absent or not a valid build
``prune-unsafe``               pruning would remove ``index.html``/``version.json``
``sftp-missing``               no ``sftp`` on ``PATH`` (OpenSSH client required)
``credentials-missing``        password auth cannot be driven without a terminal
``connect-failed``             ``sftp`` exited ``255`` (connection/auth failure)
``put-failed``                 ``sftp`` exited non-zero for any other reason
``verify-mismatch``            the host does not hold the files the manifest lists
``interrupted``                Ctrl-C during the transfer (exit code ``130``)
=============================  =====================================================
"""

from __future__ import annotations

import os
import posixpath
import re
import shlex
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
import time
from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from micro_otter.tools import webapp_manifest
from micro_otter.tools.webapp_errors import WebappError

UPLOAD_HOST_ENV = "MICRO_OTTER_UPLOAD_HOST"
"""Environment variable naming the SFTP host."""

UPLOAD_USER_ENV = "MICRO_OTTER_UPLOAD_USER"
"""Environment variable naming the SFTP user."""

UPLOAD_PATH_ENV = "MICRO_OTTER_UPLOAD_PATH"
"""Environment variable naming the remote directory to publish into (``/``, ``.`` or absolute)."""

UPLOAD_PORT_ENV = "MICRO_OTTER_UPLOAD_PORT"
"""Environment variable naming the SSH port when ``--port`` is absent."""

UPLOAD_IDENTITY_FILE_ENV = "MICRO_OTTER_UPLOAD_IDENTITY_FILE"
"""Environment variable naming the private key for publickey auth."""

UPLOAD_PASSWORD_ENV = "MICRO_OTTER_UPLOAD_PASSWORD"
"""Environment variable holding the SFTP password; the only place it may be supplied."""

UPLOAD_KNOWN_HOSTS_ENV = "MICRO_OTTER_UPLOAD_KNOWN_HOSTS"
"""Environment variable naming a ``known_hosts`` file to pin the host key against."""

UPLOAD_DEBUG_ENV = "MICRO_OTTER_UPLOAD_DEBUG"
"""Environment variable turning the diagnostic trace on when ``--debug`` is absent."""

DEFAULT_PORT = 22
"""SSH port used when neither ``--port`` nor ``MICRO_OTTER_UPLOAD_PORT`` says otherwise."""

INDEX_FILE = "index.html"
"""The entry point a visitor loads; always published last."""

VERSION_FILE = "html/version.json"
"""The version document a visitor's browser reads; always published second-to-last."""

PRUNE_FORBIDDEN: tuple[str, ...] = (INDEX_FILE, VERSION_FILE)
"""Relative paths ``--prune`` refuses to remove: a live site needs both."""

SESSION_ROOTS: tuple[str, ...] = ("/", ".")
"""Spellings of the directory an SFTP login opens in; both are handed to ``sftp`` verbatim."""

SFTP_TIMEOUT_SECONDS = 600
"""Wall-clock budget for one ``sftp`` invocation."""

KEEPALIVE_SECONDS = 15
"""Idle seconds before the client asks the server whether the connection is still alive."""

KEEPALIVE_RETRIES = 4
"""Unanswered keepalives before the client gives up, so a dead peer fails in about a minute."""

PROGRESS_HEARTBEAT_SECONDS = 15.0
"""Silent seconds before the progress report says the transfer is still running."""

ASKPASS_REQUIRE_SUPPORTED_PLATFORMS = ("darwin",)
"""Platforms whose ``ssh`` drives ``SSH_ASKPASS`` without ``setsid`` (macOS has no ``setsid``)."""

_ASKPASS_SCRIPT = (
    "#!/bin/sh\n"
    'case "$1" in\n'
    "  *password:*) printf '%s\\n' \"$MICRO_OTTER_UPLOAD_PASSWORD\" ;;\n"
    "  *) exit 1 ;;\n"
    "esac\n"
)
"""Body of the generated askpass helper: the password only for a password prompt.

OpenSSH passes its prompt text as the first argument. A host-key confirmation asks a yes/no
question instead, which this helper refuses, so ``confirm()`` fails closed instead of re-asking
forever with the password as its answer.
"""

_UNSAFE_QUOTED_CHARACTERS = ('"', "\n", "\r", "\0")
"""Characters a quoted ``sftp`` argument cannot survive, so a path holding one is refused."""

_LISTING_PATTERN = re.compile(
    r"^(?P<mode>[-dlbcps])(?P<permissions>[-rwxstST]{9})[.+@]?\s+(?:\d+|\?)\s+\S+\s+\S+\s+"
    r"(?P<size>\d+)\s+(?P<month>[A-Z][a-z]{2})\s+\d{1,2}\s+"
    r"(?P<stamp>\d{1,2}:\d{2}|\d{4})\s+(?P<name>.+?)\s*$"
)
"""One ``ls -l`` line; anything that does not match is ignored rather than guessed at.

The link-count field is ``?`` on the OpenSSH client, which cannot read a link count over SFTP
protocol 3, and a number on servers that can — both are accepted.
"""



@dataclass(frozen=True)
class UploadTarget:
    """Where a publication goes and how to authenticate against it."""

    host: str
    """Host name or address of the SFTP server."""

    user: str
    """User to authenticate as."""

    remote_path: str
    """Remote directory the bundle is published into, normalised (absolute, ``/`` or ``.``)."""

    port: int = DEFAULT_PORT
    """SSH port."""

    identity_file: Path | None = None
    """Private key for publickey auth; ``None`` lets OpenSSH pick from its defaults."""

    known_hosts: Path | None = None
    """``known_hosts`` file to pin the host key against; ``None`` keeps OpenSSH's default."""

    accept_new_host_key: bool = False
    """Whether an unknown host key may be accepted (``StrictHostKeyChecking=accept-new``)."""

    def __post_init__(self) -> None:
        """Normalise the remote path and reject an unusable target.

        Raises:
            WebappError: ``webapp-upload-target-invalid`` for an empty host or user, an
                out-of-range port, or a remote path that is not an absolute directory, ``/`` or
                ``.``.
        """

        for name, value in (("host", self.host), ("user", self.user)):
            if not value.strip():
                raise _fail(
                    "webapp-upload-target-invalid",
                    f"the SFTP {name} is empty",
                    f"pass --{name} or set "
                    f"{UPLOAD_HOST_ENV if name == 'host' else UPLOAD_USER_ENV}",
                )
        if not 1 <= self.port <= 65535:
            raise _fail(
                "webapp-upload-target-invalid",
                f"port {self.port} is outside 1-65535",
                f"pass --port or set {UPLOAD_PORT_ENV}",
            )
        object.__setattr__(self, "remote_path", normalise_remote_path(self.remote_path))

    @property
    def destination(self) -> str:
        """Return the ``user@host`` argument handed to ``sftp``."""

        return f"{self.user}@{self.host}"


def normalise_remote_path(value: str) -> str:
    """Return *value* as a remote directory an ``sftp`` batch can use verbatim.

    Three shapes survive:

    * ``/`` — the root of the SFTP session, which is the site folder when the account is jailed;
    * ``.`` — the directory the login opens in, which needs no assumption about whether the server
      jails the account;
    * ``/www/example`` — an absolute directory, unchanged from earlier releases.

    Anything else is refused: an empty value, a relative path other than ``.``, or a path holding an
    empty, ``.`` or ``..`` segment would either name somewhere unintended or let the batch reach
    outside the directory the operator named.

    Raises:
        WebappError: ``webapp-upload-target-invalid`` when the path cannot be used as given.
    """

    hint = (
        "give an absolute directory such as `/www/example`, "
        "or `.` to publish into the directory the SFTP login opens in"
    )
    raw = value.strip()
    if not raw:
        raise _fail(
            "webapp-upload-target-invalid",
            "the remote path is empty",
            f"{hint}, or set {UPLOAD_PATH_ENV}",
        )
    if raw.startswith("/") and not raw.strip("/"):
        return "/"
    if posixpath.normpath(raw) == ".":
        return "."
    if not raw.startswith("/"):
        raise _fail(
            "webapp-upload-target-invalid",
            f"the remote path {value!r} is relative",
            hint,
        )
    # A trailing separator is what people paste from a browser, so it is the one thing normalised
    # away here; everything else has to be right already, because the path is used verbatim.
    trimmed = raw.rstrip("/")
    segments = trimmed.split("/")[1:]
    for segment in segments:
        if segment in ("", ".", ".."):
            raise _fail(
                "webapp-upload-target-invalid",
                f"the remote path {value!r} holds an empty, `.` or `..` segment",
                hint,
            )
    return trimmed


def is_session_root(remote_path: str) -> bool:
    """Return whether *remote_path* names the directory the SFTP login opens in.

    ``/`` is that directory on a jail (``ChrootDirectory``); ``.`` is it on an account whose home
    already is the site folder. Both are resolved by ``sftp`` against the session, so the tool never
    assumes an absolute path outside the login.
    """

    return remote_path in SESSION_ROOTS


@dataclass(frozen=True)
class UploadFile:
    """One file of a publication."""

    local: Path
    """Absolute path of the file on this machine."""

    remote: str
    """Absolute path of the file on the host."""

    size: int
    """Size in bytes, as recorded by the manifest."""

    sha256: str
    """SHA-256 of the file, as recorded by the manifest."""


@dataclass(frozen=True)
class UploadPlan:
    """Everything a publication decides: what goes where, in which order."""

    target: UploadTarget
    """Host, user and directory the plan publishes into."""

    files: tuple[UploadFile, ...]
    """Files in publication order; the last entry is always ``index.html``."""

    directories: tuple[str, ...]
    """Remote directories the files need, parents first, including the target root."""

    manifest_path: Path
    """Absolute path of the ``webapp-build.json`` the plan was derived from."""


def _fail(code: str, message: str, hint: str, *, exit_code: int = 1) -> WebappError:
    """Return an upload failure carrying *code*, *message*, *hint* and an exit code."""

    return WebappError(code, message, hint=hint, exit_code=exit_code)


def _source_error(message: str, hint: str) -> WebappError:
    """Return a ``webapp-upload-source-invalid`` failure about the build output."""

    return _fail("webapp-upload-source-invalid", message, hint)


def redact(text: str, secret: str | None) -> str:
    """Return *text* with every occurrence of *secret* replaced by ``***``.

    Applied to the ``sftp`` diagnostics, to the ``--json`` payload and to every message the CLI
    prints, so a password can never reach a log, a terminal or a CI transcript.
    """

    if not secret:
        return text
    return text.replace(secret, "***")


def format_size(count: int) -> str:
    """Return *count* bytes as a short human-readable size, e.g. ``3.4 MB``.

    Decimal units are deliberately not used: the manifest counts bytes, and a progress line that
    says ``3.4 MiB`` next to a table of bytes invites the wrong comparison. The value is rounded to
    one decimal place above the byte unit, and a size below a kilobyte stays exact.
    """

    size = float(count)
    for unit in ("B", "KB", "MB", "GB"):
        if size < 1024 or unit == "GB":
            return f"{int(size)} B" if unit == "B" else f"{size:.1f} {unit}"
        size /= 1024
    return f"{size:.1f} GB"


def _quote(path: str, *, code: str) -> str:
    """Return *path* quoted for an ``sftp`` batch line.

    Args:
        path: Absolute local (native) or remote (POSIX) path.
        code: Failure code to raise when the path cannot be quoted safely.

    Raises:
        WebappError: *code* when the path holds ``"``, a newline, a carriage return or NUL — any
            of which would rewrite the batch instead of naming a file.
    """

    for character in _UNSAFE_QUOTED_CHARACTERS:
        if character in path:
            raise _fail(
                code,
                f"the path {path!r} contains {character!r}, which an sftp batch cannot quote",
                "rename the file or directory so it holds no quote and no newline",
            )
    return f'"{path}"'


def _remote_join(root: str, relative: str) -> str:
    """Return the remote path of *relative* inside *root*, always POSIX."""

    return posixpath.join(root, relative)


def _relative_to_root(remote: str, root: str) -> str:
    """Return *remote* relative to *root* as a POSIX path."""

    return posixpath.relpath(remote, root)


def sort_for_publication(files: Sequence[UploadFile], *, root: str) -> tuple[UploadFile, ...]:
    """Order *files* so a failed transfer cannot leave a broken site behind.

    Hashed assets and everything else keep their sorted order first, then ``html/version.json``,
    then ``webapp-build.json``, then ``index.html``. *root* is the remote directory the plan
    publishes into, which is what makes the three hoisted names unambiguous.
    """

    hoisted = (VERSION_FILE, webapp_manifest.MANIFEST_NAME, INDEX_FILE)
    assets = sorted(
        (item for item in files if _relative_to_root(item.remote, root) not in hoisted),
        key=lambda item: item.remote,
    )
    tail = [
        item
        for name in hoisted
        for item in files
        if _relative_to_root(item.remote, root) == name
    ]
    return (*assets, *tail)


def plan_directories(root: str, remotes: Sequence[str]) -> tuple[str, ...]:
    """Return every remote directory *remotes* need, parents first, including *root*."""

    wanted = {root}
    for remote in remotes:
        parent = posixpath.dirname(remote)
        while parent.startswith(root) and parent not in wanted:
            wanted.add(parent)
            if parent == root:
                break
            parent = posixpath.dirname(parent)
    return tuple(sorted(wanted, key=lambda path: (path.count("/"), path)))



def plan_upload(
    source_dir: Path,
    manifest: Mapping[str, Any],
    target: UploadTarget,
) -> UploadPlan:
    """Describe the transfer of *source_dir* to *target* from *manifest*.

    The manifest is validated again here, so a caller can never plan a tree the build would not
    have written. Every listed file is resolved under *source_dir* (a path that escapes it, a
    missing file or a file whose size no longer matches is refused), and ``webapp-build.json`` is
    added to the publication because it tells an operator which build is live.

    Args:
        source_dir: Build output directory holding ``webapp-build.json``.
        manifest: A ``webapp-build/v1`` document, typically from
            :func:`micro_otter.tools.webapp_manifest.read_manifest`.
        target: Host, user and remote directory to publish into.

    Returns:
        The plan, with :func:`sort_for_publication`'s order applied.

    Raises:
        WebappError: ``webapp-upload-manifest-invalid`` for an unusable manifest and
            ``webapp-upload-source-invalid`` for a missing, stale or escaping file.
    """

    webapp_manifest.validate_manifest(manifest)
    source = source_dir.resolve()
    if not source.is_dir():
        raise _source_error(
            f"{source_dir} is not a directory",
            "run `mo webapp build` first, or pass --source",
        )

    planned: list[UploadFile] = []
    for entry in manifest["files"]:
        relative = entry["path"]
        local = (source / relative).resolve()
        if not local.is_relative_to(source):
            raise _source_error(
                f"the manifest path {relative!r} resolves outside {source}",
                "rebuild with `mo webapp build`",
            )
        if not local.is_file():
            raise _source_error(
                f"{local} is listed in the manifest but does not exist",
                "rebuild with `mo webapp build`",
            )
        size = local.stat().st_size
        if size != entry["size"]:
            raise _source_error(
                f"{local} is {size} bytes but the manifest lists {entry['size']}",
                "rebuild with `mo webapp build`",
            )
        planned.append(
            UploadFile(
                local=local,
                remote=_remote_join(target.remote_path, relative),
                size=size,
                sha256=entry["sha256"],
            )
        )

    if INDEX_FILE not in {entry["path"] for entry in manifest["files"]}:
        raise _source_error(
            f"the manifest lists no {INDEX_FILE}",
            "rebuild with `mo webapp build`; a publication without index.html is not a site",
        )

    manifest_local = source / webapp_manifest.MANIFEST_NAME
    if not manifest_local.is_file():
        raise _source_error(
            f"{manifest_local} does not exist",
            "run `mo webapp build` first; it writes webapp-build.json last",
        )
    planned.append(
        UploadFile(
            local=manifest_local.resolve(),
            remote=_remote_join(target.remote_path, webapp_manifest.MANIFEST_NAME),
            size=manifest_local.stat().st_size,
            sha256=webapp_manifest.sha256_file(manifest_local),
        )
    )

    files = sort_for_publication(planned, root=target.remote_path)
    return UploadPlan(
        target=target,
        files=files,
        directories=plan_directories(target.remote_path, [item.remote for item in files]),
        manifest_path=manifest_local.resolve(),
    )


def _published_top_level(root: str, planned: Iterable[str]) -> frozenset[str]:
    """Return the top-level directories under *root* that *planned* files live in."""

    names: set[str] = set()
    for remote in planned:
        head, _, rest = _relative_to_root(remote, root).partition("/")
        if rest and head not in ("", ".", ".."):
            names.add(head)
    return frozenset(names)


def prune_candidates(plan: UploadPlan, remote_files: Mapping[str, int]) -> tuple[str, ...]:
    """Return the remote paths under the plan's root that the plan does not publish.

    *remote_files* maps remote paths to the size the host reports. Only names the host shows can be
    candidates — nothing is guessed — and the caller decides whether to act on them.

    At a session root (``/`` or ``.``) a listing cannot tell a build artefact from a file that
    belongs to the site, so only files inside a top-level directory the plan publishes into are
    candidates: a stale hashed asset goes, while ``robots.txt``, ``.htaccess`` or a challenge
    directory at the root is never touched.
    """

    planned = {item.remote for item in plan.files}
    root = plan.target.remote_path
    scoped = _published_top_level(root, planned) if is_session_root(root) else None
    candidates: list[str] = []
    for path in remote_files:
        if path in planned:
            continue
        relative = _relative_to_root(path, root)
        if relative == ".." or relative.startswith("../"):
            continue
        if scoped is not None and relative.partition("/")[0] not in scoped:
            continue
        candidates.append(path)
    return tuple(sorted(candidates))



@dataclass(frozen=True)
class UploadResult:
    """What one ``mo webapp upload`` did.

    Credentials and the raw remote listing are deliberately absent: this object is what the CLI
    renders and what ``--json-output`` serialises, so it must be safe to print anywhere.
    """

    file_count: int
    """Number of files the plan published (including ``webapp-build.json``)."""

    byte_count: int
    """Total size of those files in bytes."""

    directories: int
    """Number of remote directories the plan creates or reuses."""

    pruned: tuple[str, ...]
    """Remote paths that were removed after a successful transfer."""

    verified: bool
    """Whether the post-upload checks ran and passed."""

    dry_run: bool
    """Whether nothing was transferred because ``--dry-run`` was passed."""

    manifest_path: Path
    """Absolute path of the manifest the plan was derived from."""

    plan: UploadPlan
    """The publication itself, so the CLI can print it without rebuilding it."""

    checks: tuple[str, ...] = ()
    """Human-readable outcome of the prune and verify phases, in that order."""


def render_sftp_batch(plan: UploadPlan, *, prune: Sequence[str] = ()) -> str:
    """Render the ``sftp -b`` batch that publishes *plan*.

    Every directory is created first (the leading ``-`` makes an existing directory a non-error,
    the only tolerated failure in the batch), then every file is ``put -p`` in plan order, then the
    ``prune`` candidates are removed. A session root is never created: ``/`` exists by definition
    and ``.`` is where the session already is. The result ends with a newline and no blank line.

    Args:
        plan: The publication to render.
        prune: Remote paths to delete after the transfer.

    Raises:
        WebappError: ``webapp-upload-target-invalid``/``webapp-upload-source-invalid`` for a path an
            ``sftp`` batch cannot quote safely.
    """

    remote_code = "webapp-upload-target-invalid"
    lines = [
        f"-mkdir {_quote(directory, code=remote_code)}"
        for directory in plan.directories
        if not is_session_root(directory)
    ]
    lines.extend(
        f"put -p {_quote(str(item.local), code='webapp-upload-source-invalid')} "
        f"{_quote(item.remote, code=remote_code)}"
        for item in plan.files
    )
    lines.extend(f"-rm {_quote(path, code=remote_code)}" for path in prune)
    return "\n".join(lines) + "\n"


def render_listing_batch(directory: str) -> str:
    """Render the one-line batch that lists a single remote directory.

    One listing per invocation is deliberate: ``sftp`` prints a directory listing without naming
    the directory it came from, so a single batch over several directories could not be attributed
    back to them.
    """

    return f"-ls -l {_quote(directory, code='webapp-upload-target-invalid')}\n"


def _echoed_put(line: str) -> str | None:
    """Return the remote path of the ``put`` that *line* reports, or ``None``.

    ``sftp`` in batch mode prints each command it reads before running it, so the echoed line is
    the only progress signal a batch client gives: it names the file whose transfer has just
    started. Anything else the client prints — a listing, a ``-mkdir``, an error — returns ``None``.
    """

    if not line.startswith("sftp> "):
        return None
    try:
        parts = shlex.split(line[len("sftp> ") :])
    except ValueError:
        return None
    if len(parts) < 2 or parts[0] != "put":
        return None
    return parts[-1]


class UploadProgress:
    """Report a publication while it runs: one line to start, one per file, one to finish.

    The sink is the only thing that decides whether anything is shown: a ``None`` sink makes every
    method a no-op, which is what ``--json-output`` and the library caller want. Lines are plain
    text with no markup, so the caller can send them to stderr and leave stdout to the tables. A
    silent stretch is reported as waiting for the client before the first file starts, and as the
    file in flight once one has.

    Args:
        plan: The publication being transferred; its files fix the numbering and the total size.
        sink: Receives one finished line at a time, or ``None`` to stay silent.
    """

    def __init__(self, plan: UploadPlan, sink: Callable[[str], None] | None) -> None:
        self._sink = sink
        self._total = len(plan.files)
        self._size = format_size(sum(item.size for item in plan.files))
        self._destination = f"{plan.target.destination}:{plan.target.remote_path}"
        self._order = {item.remote: index for index, item in enumerate(plan.files, start=1)}
        self._root = plan.target.remote_path
        self._in_flight: str | None = None
        self._started = 0

    @property
    def active(self) -> bool:
        """Return whether a sink is listening; ``False`` makes the transfer silent."""

        return self._sink is not None

    @property
    def started(self) -> int:
        """Return how many files the client has reported starting their transfer."""

        return self._started

    def _emit(self, line: str) -> None:
        """Hand *line* to the sink, if there is one."""

        if self._sink is not None:
            self._sink(line)

    def start(self) -> None:
        """Report what is about to be transferred and where, before the client starts."""

        self._emit(f"Uploading {self._total} files ({self._size}) to {self._destination}")

    def note(self, text: str) -> None:
        """Report a phase boundary that is not a file, e.g. the start of verification."""

        self._emit(text)

    def on_output(self, line: str) -> None:
        """Report the file whose transfer just started, read from the client's echoed batch line."""

        remote = _echoed_put(line)
        if remote is None:
            return
        self._started += 1
        self._in_flight = _relative_to_root(remote, self._root)
        index = self._order.get(remote)
        position = f"{index:>3}" if index is not None else "  ?"
        self._emit(f"[{position}/{self._total}] {self._in_flight}")

    def on_idle(self, seconds: float) -> None:
        """Report a silent stretch, naming the file in flight or saying the batch has not started.

        Before the first echoed ``put`` the client has not begun transferring: a login or host-key
        check is holding it up, and saying so avoids reading a stalled login as progress.
        """

        if self._in_flight is None:
            self._emit(
                f"    waiting for sftp after {seconds:.0f} s — no file has started yet "
                "(a login or host-key check is the usual cause; re-run with --debug)"
            )
            return
        self._emit(f"    still transferring {self._in_flight} after {seconds:.0f} s")

    def finish(self, seconds: float) -> None:
        """Report the completed transfer and how long it took."""

        self._emit(f"Uploaded {self._total} files ({self._size}) in {seconds:.1f} s")


def build_sftp_argv(
    plan: UploadPlan, *, batch_file: Path, password: bool, debug: bool = False
) -> list[str]:
    """Return the ``sftp`` argv for *plan*, reading its commands from *batch_file*.

    Key auth is the default (``BatchMode=yes`` plus ``publickey``); ``password`` switches to
    password auth, which the caller must drive through an askpass helper — and which needs
    ``BatchMode=no`` ahead of ``-b``, because ``sftp -b`` turns batch mode on itself and a client in
    batch mode never offers a password. A password run decides the host-key policy up front:
    ``StrictHostKeyChecking=yes`` refuses an unknown key and ``accept-new`` trusts one only when the
    target says so, because the askpass helper cannot answer OpenSSH's yes/no question and the
    client would otherwise ask forever. An unknown host key in key mode is only accepted when the
    target says so. The default run asks for ``LogLevel=ERROR`` rather than ``-q``, which silences
    even fatal errors; ``debug`` swaps that option for ``-v`` so OpenSSH prints its own negotiation
    and authentication log — the trace an operator needs when a login that works elsewhere is
    refused here.

    Args:
        plan: The publication being transferred.
        batch_file: File holding :func:`render_sftp_batch`'s output.
        password: Whether to authenticate with a password instead of a key.
        debug: Whether to ask the client for its verbose log instead of staying quiet.
    """

    target = plan.target
    # ``sftp -b`` already sets the client's quiet flag and drops its progress meter, so ``-q`` adds
    # nothing there and only silences ``ssh`` itself: OpenSSH's QUIET level hides even fatal errors.
    # ``LogLevel=ERROR`` keeps host-key, credential and connection failures readable.
    argv = ["sftp", "-v"] if debug else ["sftp", "-o", "LogLevel=ERROR"]
    if password:
        # ``sftp -b`` adds ``-obatchmode yes`` to the client it starts, and ssh keeps the *first*
        # value of a repeated option, so this override has to come before ``-b``: left in batch
        # mode, the client skips every interactive method and fails before it offers the password.
        argv += ["-o", "BatchMode=no"]
    argv += ["-b", str(batch_file), "-P", str(target.port), "-o", "ConnectTimeout=20"]
    # A stalled transfer has to fail on its own: without keepalives a dead peer looks exactly like a
    # slow host, and the upload would sit silent until the whole timeout budget runs out.
    argv += [
        "-o",
        f"ServerAliveInterval={KEEPALIVE_SECONDS}",
        "-o",
        f"ServerAliveCountMax={KEEPALIVE_RETRIES}",
    ]
    if password:
        # A batch client cannot answer OpenSSH's yes/no host-key question, and the askpass helper
        # answers only a password prompt: left at ``ask``, an unknown or changed key would loop
        # without printing anything. Decide up front instead; a changed key is always refused.
        host_key = "accept-new" if target.accept_new_host_key else "yes"
        argv += [
            "-o",
            "PreferredAuthentications=password",
            "-o",
            "PubkeyAuthentication=no",
            "-o",
            "NumberOfPasswordPrompts=1",
            "-o",
            f"StrictHostKeyChecking={host_key}",
        ]
    else:
        argv += ["-o", "BatchMode=yes", "-o", "PreferredAuthentications=publickey"]
        if target.identity_file is not None:
            argv += ["-i", str(target.identity_file)]
    if target.known_hosts is not None:
        argv += ["-o", f"UserKnownHostsFile={target.known_hosts}"]
    if target.accept_new_host_key and not password:
        argv += ["-o", "StrictHostKeyChecking=accept-new"]
    argv.append(target.destination)
    return argv


def _use_setsid(use_setsid: bool | None) -> bool:
    """Return whether ``setsid`` is available, unless the caller decided it already."""

    if use_setsid is not None:
        return use_setsid
    return shutil.which("setsid") is not None


CLIENT_NOISE_PREFIXES: tuple[str, ...] = ("debug1:", "debug2:", "debug3:", "OpenSSH_")
"""Lines ``sftp -v`` adds to describe the client itself rather than the failure."""

CLIENT_NOISE_LINES: tuple[str, ...] = ("Connection closed",)
"""Trailing ``sftp`` lines that follow every failure and explain nothing."""

QUIET_CLIENT_NOTE = "it printed nothing of its own (a batch client stays quiet)"
"""Stands in for a missing diagnostic; ``--debug`` prints the raw client trace."""

HOST_KEY_MARKERS: tuple[str, ...] = (
    "Host key verification failed",
    "REMOTE HOST IDENTIFICATION HAS CHANGED",
    "No matching host key type found",
)
"""``sftp`` messages that mean the refusal came from host-key checking, not a credential."""


def _client_diagnostics(stderr: str, secret: str | None) -> str:
    """Return the readable lines of *stderr* that explain a failure, without the verbose log.

    A ``--debug`` run asks for ``sftp -v``, whose thousands of ``debug1:`` lines are already on the
    trace sink. Repeating them inside the raised error would bury the one line that matters, so the
    message keeps the last few lines an operator can read.
    """

    lines = [
        stripped
        for stripped in (line.strip() for line in stderr.splitlines())
        if stripped
        and not stripped.startswith(CLIENT_NOISE_PREFIXES)
        and stripped not in CLIENT_NOISE_LINES
    ]
    return redact(" | ".join(lines[-3:]), secret)


def _timeout_stderr(error: subprocess.TimeoutExpired) -> str:
    """Return the timed-out client's stderr as text, whichever form the runner kept it in.

    ``TimeoutExpired.stderr`` is ``bytes`` when a runner captured the raw stream, and a text runner
    may leave it ``None``. Normalising both lets the diagnostics and the trace quote it alike.
    """

    raw = error.stderr
    if raw is None:
        return ""
    if isinstance(raw, bytes):
        return raw.decode("utf-8", errors="replace")
    return raw


def _connect_hint(stderr: str, *, password: bool) -> str:
    """Return the hint naming what a refused connection most likely needs.

    Three causes account for nearly every ``255``: a host key that is missing, new or changed; a
    password the host did not accept; and a key-only run that offered no key at all — the common
    case in a fresh container whose ``~/.ssh`` is empty and whose agent is not running. Naming the
    cause is the difference between a one-line fix and a guessing game.
    """

    trace = "re-run with --debug to see sftp's own log"
    if any(marker in stderr for marker in HOST_KEY_MARKERS):
        return (
            "sftp refused the host key: pass --known-hosts to pin the expected key, or "
            f"--accept-new-host-key to trust a new host; {trace}"
        )
    if password:
        return (
            "sftp refused the password: check MICRO_OTTER_UPLOAD_PASSWORD, --user and --port; "
            f"{trace}"
        )
    return (
        "sftp offered no key the host accepted: pass --identity-file, load a key into your "
        "agent, or set MICRO_OTTER_UPLOAD_PASSWORD for a password host; check --user and "
        f"--port; {trace}"
    )


def _trace(report: Callable[[str], None] | None, text: str, secret: str | None = None) -> None:
    """Hand one diagnostic line to *report* with *secret* redacted out.

    A ``None`` sink drops the line, so the transfer stays silent unless the caller asked for the
    trace. Redaction lives here rather than in the caller: the value that must never be printed is
    only known to this module.
    """

    if report is not None:
        report(redact(text, secret))


def _kill_client(process: subprocess.Popen[str]) -> None:
    """Kill the client and the ``ssh`` it forked, which would otherwise outlive it.

    ``sftp`` runs the transfer in a child ``ssh``. Killing only the process this module started
    leaves that ``ssh`` alive: it keeps the output pipes open, so the readers never see the end of
    the stream and a timed-out upload would keep the terminal (and the transfer) alive for as long
    as the orphan lives. The client is therefore started as its own session leader — the same
    detachment ``setsid`` gives the password path — and killed by process group.
    """

    if hasattr(os, "killpg"):
        try:
            os.killpg(os.getpgid(process.pid), signal.SIGKILL)
        except (ProcessLookupError, PermissionError):
            # Already gone, or not ours to signal: the fallback below covers both.
            pass
    process.kill()
    process.wait()


def _spawn_sftp(
    argv: Sequence[str],
    *,
    env: Mapping[str, str],
    timeout: int,
    on_line: Callable[[str], None] | None = None,
    on_idle: Callable[[float], None] | None = None,
) -> subprocess.CompletedProcess[str]:
    """Run the client, handing each line it prints to *on_line* while it is still running.

    A finished process cannot tell an operator whether a slow host is working or gone, so the
    client is started with pipes and read by two threads: stdout goes to *on_line* line by line,
    stderr is collected for the error message. The reader threads are what make the output live —
    ``sftp`` flushes its batch echo, so each echoed ``put`` arrives before its file is transferred.

    *on_idle* is called with the elapsed seconds whenever the client has printed nothing for
    :data:`PROGRESS_HEARTBEAT_SECONDS`, which is how a stall in one large file stays visible. The
    call is repeated on every later interval until output resumes, and never stands in for progress.

    Args:
        argv: The client command line, already ``setsid``-prefixed when password auth needs it.
        env: Environment for the child, including the askpass wiring.
        timeout: Seconds the client may run; the child is killed when it is exceeded.
        on_line: Receives each stdout line without its newline, or ``None`` to stay quiet.
        on_idle: Receives the elapsed seconds of a silent stretch, or ``None`` to stay quiet.

    Returns:
        The completed process, with the whole stdout and stderr it printed.

    Raises:
        subprocess.TimeoutExpired: The client was still running after *timeout* seconds; the
            exception carries the stdout and stderr it had printed before it was killed.
    """

    started = time.monotonic()
    last_output = [started]
    # ``setsid`` is already in *argv* for password auth and puts the client in a new session on its
    # own. Asking Python for a second session would make ``setsid`` a process-group leader, so it
    # forks, exits ``0`` immediately and the client's exit status is lost — a failed upload would
    # report success. Exactly one detachment, and ``process`` has to stay the client itself.
    session: dict[str, Any] = {}
    if argv[0] != "setsid" and hasattr(os, "killpg"):
        session["start_new_session"] = True
    process = subprocess.Popen(
        list(argv),
        env=dict(env),
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        bufsize=1,
        **session,
    )
    stdout: list[str] = []
    stderr: list[str] = []

    def collect(stream: Any, sink: list[str], callback: Callable[[str], None] | None) -> None:
        """Append every line of *stream* to *sink* and forward it to *callback* as it arrives."""

        for line in stream:
            sink.append(line)
            last_output[0] = time.monotonic()
            if callback is not None:
                try:
                    callback(line.rstrip("\n"))
                except OSError:
                    # A closed stderr must not stop the transfer from being read.
                    pass

    readers = [
        threading.Thread(target=collect, args=(process.stdout, stdout, on_line), daemon=True),
        threading.Thread(target=collect, args=(process.stderr, stderr, None), daemon=True),
    ]
    for reader in readers:
        reader.start()
    expired: subprocess.TimeoutExpired | None = None
    try:
        while True:
            remaining = timeout - (time.monotonic() - started)
            if remaining <= 0:
                expired = subprocess.TimeoutExpired(list(argv), timeout)
                # Kill before the readers are joined: a live child would keep them blocked.
                _kill_client(process)
                break
            try:
                process.wait(timeout=min(remaining, PROGRESS_HEARTBEAT_SECONDS))
                break
            except subprocess.TimeoutExpired:
                idle = time.monotonic() - last_output[0]
                if on_idle is not None and idle >= PROGRESS_HEARTBEAT_SECONDS:
                    last_output[0] = time.monotonic()
                    try:
                        on_idle(time.monotonic() - started)
                    except OSError:
                        pass
    except BaseException:
        # The child runs in its own session, so Ctrl-C never reaches it and only a group kill stops
        # both the client and the ``ssh`` it started.
        _kill_client(process)
        raise
    finally:
        for reader in readers:
            reader.join(timeout=5.0)
        for stream in (process.stdout, process.stderr):
            if stream is not None:
                stream.close()
    if expired is not None:
        expired.stdout = "".join(stdout)
        expired.stderr = "".join(stderr)
        raise expired
    return subprocess.CompletedProcess(
        list(argv), process.returncode, "".join(stdout), "".join(stderr)
    )


def run_sftp(
    *,
    plan: UploadPlan,
    batch_text: str,
    password: bool,
    env: Mapping[str, str] | None = None,
    secret: str | None = None,
    timeout: int = SFTP_TIMEOUT_SECONDS,
    run: Callable[..., subprocess.CompletedProcess[str]] = _spawn_sftp,
    use_setsid: bool | None = None,
    debug: bool = False,
    report: Callable[[str], None] | None = None,
    on_line: Callable[[str], None] | None = None,
    on_idle: Callable[[float], None] | None = None,
) -> subprocess.CompletedProcess[str]:
    """Run the system ``sftp`` over *batch_text* and return the completed process.

    The batch is written to a ``0o600`` file inside a temporary directory that is removed
    afterwards, so no leftover file describes the transfer. In password mode the call is detached
    with ``setsid`` when it is available, which is what lets OpenSSH reach the askpass helper
    instead of the terminal.

    Args:
        plan: The publication the batch describes.
        batch_text: Output of :func:`render_sftp_batch` or :func:`render_listing_batch`.
        password: Whether the run authenticates with a password.
        env: Child environment; defaults to the process environment.
        secret: Value to redact from every diagnostic this function reports.
        timeout: Seconds ``sftp`` may run.
        run: Callable that starts the client and feeds it *on_line*/*on_idle*, injected by tests;
            defaults to :func:`_spawn_sftp`.
        use_setsid: Force the ``setsid`` decision; defaults to "use it when installed".
        debug: Whether to ask the client for its verbose log and report the whole exchange.
        report: Sink for the diagnostic lines, called once per line; ``None`` prints nothing.
        on_line: Sink for each line the client prints while it runs, so a caller can show progress.
        on_idle: Sink for the elapsed seconds of a silent stretch of the client.

    Returns:
        The completed process, successful by definition (a failure is raised).

    Raises:
        WebappError: ``webapp-upload-sftp-missing`` when no client is installed,
            ``webapp-upload-connect-failed`` for exit ``255`` or a timeout, and
            ``webapp-upload-put-failed`` for any other non-zero exit.
    """

    if shutil.which("sftp") is None:
        raise _fail(
            "webapp-upload-sftp-missing",
            "sftp was not found on PATH",
            "install the OpenSSH client, which provides `sftp`",
        )

    temp_dir = Path(tempfile.mkdtemp(prefix="micro-otter-webapp-upload-"))
    try:
        batch_file = temp_dir / "upload.batch"
        batch_file.write_text(batch_text, encoding="utf-8")
        batch_file.chmod(0o600)
        argv = build_sftp_argv(plan, batch_file=batch_file, password=password, debug=debug)
        if password and _use_setsid(use_setsid):
            argv = ["setsid", *argv]
        _trace(report, f"sftp$ {shlex.join(argv)}", secret)
        for line in batch_text.splitlines():
            _trace(report, f"sftp< {line}", secret)
        try:
            completed = run(
                argv,
                env=dict(env) if env is not None else dict(os.environ),
                timeout=timeout,
                on_line=on_line,
                on_idle=on_idle,
            )
        except subprocess.TimeoutExpired as error:
            raw = _timeout_stderr(error)
            diagnostics = _client_diagnostics(raw, secret) or QUIET_CLIENT_NOTE
            _trace(report, f"sftp! timed out after {timeout} seconds", secret)
            for line in raw.splitlines():
                _trace(report, f"sftp! {line}", secret)
            if any(marker in raw for marker in HOST_KEY_MARKERS):
                hint = _connect_hint(raw, password=password)
            else:
                hint = (
                    "sftp stopped printing before the budget ran out: check the login, --user, "
                    "--port and the host, and re-run with --debug to see what the client printed"
                )
            raise _fail(
                "webapp-upload-connect-failed",
                f"sftp did not finish within {timeout} seconds: {diagnostics}",
                hint,
            ) from error
    finally:
        shutil.rmtree(temp_dir, ignore_errors=True)

    _trace(report, f"sftp exit {completed.returncode}", secret)
    for line in (completed.stdout or "").splitlines():
        # The client echoes its own batch lines with the prompt already attached, so only prefix
        # what it did not label itself; the trace stays one readable direction marker per line.
        _trace(report, line if line.startswith("sftp> ") else f"sftp> {line}", secret)
    for line in (completed.stderr or "").splitlines():
        _trace(report, f"sftp! {line}", secret)

    if completed.returncode == 0:
        return completed

    diagnostics = _client_diagnostics(completed.stderr or "", secret) or QUIET_CLIENT_NOTE
    if completed.returncode == 255:
        raise _fail(
            "webapp-upload-connect-failed",
            f"sftp could not connect to {plan.target.destination}: {diagnostics}",
            _connect_hint(completed.stderr or "", password=password),
        )
    raise _fail(
        "webapp-upload-put-failed",
        f"sftp exited with code {completed.returncode} while uploading to "
        f"{plan.target.destination}: {diagnostics}",
        "re-run the upload; files already in place are overwritten; if sftp reported a "
        "permission or path error, check --remote-path — `.` publishes into the directory the "
        "SFTP login opens in",
    )


def parse_remote_listing(text: str) -> dict[str, int]:
    """Parse ``ls -l`` output into ``{name: size}``.

    Lines that are not regular files (directories, symlinks, devices, unparseable diagnostics) and
    the ``.``/``..`` entries are dropped: the caller compares only what it can see and never
    guesses a size. ``sftp`` echoes each entry as the path it was asked about — ``./index.html``
    for a relative listing, ``/srv/site/index.html`` for an absolute one — so only the last
    component is kept and the caller rebuilds the full path from the directory it listed.
    """

    listing: dict[str, int] = {}
    for line in text.splitlines():
        match = _LISTING_PATTERN.match(line)
        if match is None or match.group("mode") in ("d", "l"):
            continue
        name = posixpath.basename(match.group("name"))
        if name in ("", ".", ".."):
            continue
        listing[name] = int(match.group("size"))
    return listing


def list_remote(
    plan: UploadPlan,
    *,
    password: bool,
    env: Mapping[str, str] | None = None,
    secret: str | None = None,
    run: Callable[..., subprocess.CompletedProcess[str]] = _spawn_sftp,
    use_setsid: bool | None = None,
    debug: bool = False,
    report: Callable[[str], None] | None = None,
) -> dict[str, int]:
    """Return ``{absolute remote path: size}`` for every directory *plan* uses.

    Each directory is listed in its own ``sftp`` invocation so the printed names stay attributable
    to it. A directory that does not exist yet is not an error: ``-ls`` tolerates it. ``debug`` and
    ``report`` are forwarded to :func:`run_sftp`, so a listing pass is traced like the transfer.
    """

    listing: dict[str, int] = {}
    for directory in plan.directories:
        completed = run_sftp(
            plan=plan,
            batch_text=render_listing_batch(directory),
            password=password,
            env=env,
            secret=secret,
            run=run,
            use_setsid=use_setsid,
            debug=debug,
            report=report,
        )
        for name, size in parse_remote_listing(completed.stdout or "").items():
            listing[_remote_join(directory, name)] = size
    return listing


def _environment_value(name: str) -> str | None:
    """Return *name* from the environment, or ``None`` when it is unset or blank."""

    value = os.environ.get(name, "").strip()
    return value or None


def _path_value(value: Path | None, name: str) -> Path | None:
    """Return the flag value, else the path in *name*, expanded for ``~``."""

    if value is not None:
        return value
    from_env = _environment_value(name)
    return Path(from_env).expanduser() if from_env is not None else None


def resolve_target(
    *,
    host: str | None,
    user: str | None,
    remote_path: str | None,
    port: int | None,
    identity_file: Path | None,
    known_hosts: Path | None,
    accept_new_host_key: bool,
) -> UploadTarget:
    """Return the :class:`UploadTarget` a flag, ``MICRO_OTTER_UPLOAD_*`` or a default describes.

    The precedence is flag → environment → default, and a missing required value names itself
    instead of failing generically. Nothing is read from ``micro-otter.toml``: the file is tracked
    in git, so it can never hold a credential (locked decision 6).

    Raises:
        WebappError: ``webapp-upload-target-invalid`` naming the value that is missing or unusable.
    """

    resolved_host = (host or "").strip() or _environment_value(UPLOAD_HOST_ENV)
    if not resolved_host:
        raise _fail(
            "webapp-upload-target-invalid",
            "no SFTP host given",
            f"pass --host or set {UPLOAD_HOST_ENV}",
        )
    resolved_user = (user or "").strip() or _environment_value(UPLOAD_USER_ENV)
    if not resolved_user:
        raise _fail(
            "webapp-upload-target-invalid",
            "no SFTP user given",
            f"pass --user or set {UPLOAD_USER_ENV}",
        )
    resolved_path = (remote_path or "").strip() or _environment_value(UPLOAD_PATH_ENV)
    if not resolved_path:
        raise _fail(
            "webapp-upload-target-invalid",
            "no remote path given",
            f"pass --remote-path or set {UPLOAD_PATH_ENV}, for example --remote-path /www/example, "
            "or --remote-path . to publish into the directory the SFTP login opens in",
        )

    resolved_port = port
    if resolved_port is None:
        raw_port = _environment_value(UPLOAD_PORT_ENV)
        if raw_port is not None:
            try:
                resolved_port = int(raw_port)
            except ValueError as error:
                raise _fail(
                    "webapp-upload-target-invalid",
                    f"{UPLOAD_PORT_ENV}={raw_port!r} is not a port number",
                    f"set {UPLOAD_PORT_ENV} to a number between 1 and 65535",
                ) from error

    return UploadTarget(
        host=resolved_host,
        user=resolved_user,
        remote_path=resolved_path,
        port=DEFAULT_PORT if resolved_port is None else resolved_port,
        identity_file=_path_value(identity_file, UPLOAD_IDENTITY_FILE_ENV),
        known_hosts=_path_value(known_hosts, UPLOAD_KNOWN_HOSTS_ENV),
        accept_new_host_key=accept_new_host_key,
    )


def write_askpass(directory: Path) -> Path:
    """Write the ``0o700`` askpass helper into *directory* and return its path.

    OpenSSH runs the helper instead of prompting the terminal; it prints the password from
    ``MICRO_OTTER_UPLOAD_PASSWORD`` only when the prompt asks for a password and exits non-zero for
    any other question, which is what makes a host-key refusal fail instead of looping. The password
    only ever lives in the child environment of one ``sftp`` call.
    """

    path = directory / "askpass.sh"
    path.write_text(_ASKPASS_SCRIPT, encoding="utf-8")
    path.chmod(0o700)
    return path


def build_child_env(password: str | None, askpass: Path | None) -> dict[str, str]:
    """Return the environment handed to ``sftp``.

    With a password it carries ``SSH_ASKPASS``, ``SSH_ASKPASS_REQUIRE=force`` (OpenSSH 8.4+) and
    the password itself, which the helper script reads. Without one it is the process environment
    unchanged, so key and agent auth behave exactly as in a normal ``ssh`` session.
    """

    env = dict(os.environ)
    if password and askpass is not None:
        env["SSH_ASKPASS"] = str(askpass)
        env["SSH_ASKPASS_REQUIRE"] = "force"
        env[UPLOAD_PASSWORD_ENV] = password
    return env


def require_password_support(*, use_setsid: bool | None = None) -> None:
    """Require a way to answer OpenSSH's password prompt without a terminal.

    ``sftp -b`` never reads the terminal, so a password only works through ``SSH_ASKPASS``; the
    helper has to survive the caller's terminal going away, which is what ``setsid`` provides.
    macOS drives askpass without it, so that platform is exempt.

    Raises:
        WebappError: ``webapp-upload-credentials-missing`` when the helper could not be detached.
    """

    if sys.platform in ASKPASS_REQUIRE_SUPPORTED_PLATFORMS:
        return
    if _use_setsid(use_setsid):
        return
    raise _fail(
        "webapp-upload-credentials-missing",
        "password authentication needs an askpass helper detached from the terminal, and `setsid` "
        "is not installed",
        "use key auth (--identity-file or MICRO_OTTER_UPLOAD_IDENTITY_FILE); the batch mode used "
        "here needs SSH_ASKPASS_REQUIRE=force from OpenSSH 8.4 or newer for a password to work",
    )



def _first_paths(paths: Sequence[str], limit: int = 10) -> str:
    """Return up to *limit* paths as one comma-separated string, noting what was left out."""

    shown = ", ".join(paths[:limit])
    if len(paths) <= limit:
        return shown
    return f"{shown} (+{len(paths) - limit} more)"


def verify_remote(plan: UploadPlan, listing: Mapping[str, int]) -> None:
    """Check that every planned file exists on the host with the size the manifest records.

    Args:
        plan: The publication that was just transferred.
        listing: ``{absolute remote path: size}`` as :func:`list_remote` reports it.

    Raises:
        WebappError: ``webapp-upload-verify-mismatch`` naming the first ten offending paths and the
            two counts.
    """

    missing = [item.remote for item in plan.files if item.remote not in listing]
    differing = [
        item.remote
        for item in plan.files
        if item.remote in listing and listing[item.remote] != item.size
    ]
    if not missing and not differing:
        return
    offenders = _first_paths([*missing, *differing])
    raise _fail(
        "webapp-upload-verify-mismatch",
        f"{len(missing)} of {len(plan.files)} files are missing and {len(differing)} differ in "
        f"size on {plan.target.destination}: {offenders}",
        "re-run the upload; if it keeps failing check the remote quota and the target directory",
    )


def run_webapp_upload(
    *,
    source_dir: Path,
    target: UploadTarget,
    password: str | None = None,
    prune: bool = False,
    verify: bool = False,
    dry_run: bool = False,
    assume_yes: bool = False,
    confirm: Callable[[str], bool] | None = None,
    run: Callable[..., subprocess.CompletedProcess[str]] = _spawn_sftp,
    use_setsid: bool | None = None,
    debug: bool = False,
    report: Callable[[str], None] | None = None,
    progress: Callable[[str], None] | None = None,
) -> UploadResult:
    """Publish *source_dir* to *target*, in the order that cannot break the live site.

    The manifest is read and validated (never the directory walked), the plan is built, and only
    then does anything leave the machine. ``--prune`` first lists the directories the plan uses,
    proposes the names the manifest does not contain, and deletes them **after** a fully successful
    transfer — never ``index.html`` or ``html/version.json``. ``--verify`` compares the host against
    the manifest.

    Each directory is listed in its own ``sftp`` call, because ``sftp`` prints a listing without
    naming the directory it came from; ``--verify`` therefore costs one connection per directory
    and ``--prune`` twice that. Both are opt-in, so the plain upload stays one connection.

    Args:
        source_dir: Build output directory holding ``webapp-build.json``.
        target: Host, user, remote directory and authentication material.
        password: SFTP password from the environment or a hidden prompt, or ``None`` for key auth.
        prune: Remove remote files the manifest does not list, after confirmation.
        verify: Check the host against the manifest after the transfer.
        dry_run: Build and return the plan without connecting or prompting.
        assume_yes: Skip the prune confirmation; never skips the plan.
        confirm: Confirmation callable; when ``None`` a prune proposal is kept, not applied.
        run: Callable that starts the client, injected by tests; defaults to :func:`_spawn_sftp`.
        use_setsid: Force the ``setsid`` decision in :func:`require_password_support`.
        debug: Whether to ask ``sftp`` for its verbose log on every call.
        report: Sink for the diagnostic trace; ``None`` keeps the transfer silent.
        progress: Sink for the progress report — a start line, one line per file as its transfer
            begins, an elapsed line whenever the client falls silent (naming the file in flight or
            saying the batch has not started yet) and a closing line; ``None`` keeps it silent.

    Returns:
        An :class:`UploadResult` describing what was transferred and verified.

    Raises:
        WebappError: Any ``webapp-upload-*`` failure; ``webapp-upload-interrupted`` carries exit
            code ``130``.
    """

    source = source_dir.resolve()
    manifest_path = source / webapp_manifest.MANIFEST_NAME
    manifest = webapp_manifest.read_manifest(manifest_path)
    webapp_manifest.validate_manifest(manifest)
    plan = plan_upload(source, manifest, target)

    file_count = len(plan.files)
    byte_count = sum(item.size for item in plan.files)
    if dry_run:
        _trace(report, "sftp$ (dry run: no client is started)")
        try:
            planned_batch = render_sftp_batch(plan)
        except WebappError as error:
            _trace(report, f"sftp< batch not rendered: {error}")
        else:
            for line in planned_batch.splitlines():
                _trace(report, f"sftp< {line}")
        return UploadResult(
            file_count=file_count,
            byte_count=byte_count,
            directories=len(plan.directories),
            pruned=(),
            verified=False,
            dry_run=True,
            manifest_path=manifest_path,
            plan=plan,
            checks=("Dry run: nothing was transferred",),
        )

    checks: list[str] = []
    approved: tuple[str, ...] = ()
    verified = False
    temp_dir = Path(tempfile.mkdtemp(prefix="micro-otter-webapp-credentials-"))
    try:
        askpass: Path | None = None
        if password:
            require_password_support(use_setsid=use_setsid)
            askpass = write_askpass(temp_dir)
        env = build_child_env(password, askpass)
        run_kwargs: dict[str, Any] = {
            "password": bool(password),
            "env": env,
            "secret": password,
            "run": run,
            "use_setsid": use_setsid,
            "debug": debug,
            "report": report,
        }
        # Only `--prune` needs to know what the host already holds: `--verify` reads the state
        # after the transfer, so a second listing pass would only cost connections.
        listing = list_remote(plan, **run_kwargs) if prune else {}
        candidates = prune_candidates(plan, listing) if prune else ()
        if candidates:
            forbidden = [
                path
                for path in candidates
                if _relative_to_root(path, target.remote_path) in PRUNE_FORBIDDEN
            ]
            if forbidden:
                raise _fail(
                    "webapp-upload-prune-unsafe",
                    f"pruning would remove {_first_paths(forbidden)}",
                    "index.html and html/version.json are what a live site needs; "
                    "rebuild with `mo webapp build` and re-run without --prune",
                )
            approved = candidates
            if not assume_yes:
                question = f"Delete {len(candidates)} stale remote file(s)?"
                if confirm is None or not confirm(question):
                    approved = ()
                    checks.append(
                        f"Prune: {len(candidates)} stale files kept "
                        "(needs --yes or a confirmation)"
                    )
        if approved:
            checks.append(f"Prune: removed {len(approved)} stale files")
        tracker = UploadProgress(plan, progress)
        try:
            tracker.start()
            started = time.monotonic()
            run_sftp(
                plan=plan,
                batch_text=render_sftp_batch(plan, prune=approved),
                on_line=tracker.on_output,
                on_idle=tracker.on_idle,
                **run_kwargs,
            )
            tracker.finish(time.monotonic() - started)
        except KeyboardInterrupt as error:
            raise _fail(
                "webapp-upload-interrupted",
                f"upload interrupted after {tracker.started} of {file_count} planned files "
                "started; index.html was not published, so the site still serves its previous "
                "release",
                "re-run the upload; files already in place are overwritten",
                exit_code=130,
            ) from error
        if verify:
            tracker.note("Verifying the host against the manifest …")
            verify_remote(plan, list_remote(plan, **run_kwargs))
            checks.append(f"Files: {file_count} of {file_count} match the manifest")
            verified = True
    finally:
        shutil.rmtree(temp_dir, ignore_errors=True)

    return UploadResult(
        file_count=file_count,
        byte_count=byte_count,
        directories=len(plan.directories),
        pruned=approved,
        verified=verified,
        dry_run=False,
        manifest_path=manifest_path,
        plan=plan,
        checks=tuple(checks),
    )


__all__ = [
    "ASKPASS_REQUIRE_SUPPORTED_PLATFORMS",
    "DEFAULT_PORT",
    "INDEX_FILE",
    "KEEPALIVE_RETRIES",
    "KEEPALIVE_SECONDS",
    "PRUNE_FORBIDDEN",
    "PROGRESS_HEARTBEAT_SECONDS",
    "QUIET_CLIENT_NOTE",
    "SESSION_ROOTS",
    "SFTP_TIMEOUT_SECONDS",
    "UPLOAD_DEBUG_ENV",
    "UPLOAD_HOST_ENV",
    "UPLOAD_IDENTITY_FILE_ENV",
    "UPLOAD_KNOWN_HOSTS_ENV",
    "UPLOAD_PASSWORD_ENV",
    "UPLOAD_PATH_ENV",
    "UPLOAD_PORT_ENV",
    "UPLOAD_USER_ENV",
    "VERSION_FILE",
    "UploadFile",
    "UploadPlan",
    "UploadProgress",
    "UploadResult",
    "UploadTarget",
    "build_child_env",
    "build_sftp_argv",
    "format_size",
    "is_session_root",
    "list_remote",
    "normalise_remote_path",
    "parse_remote_listing",
    "plan_directories",
    "plan_upload",
    "prune_candidates",
    "redact",
    "render_listing_batch",
    "render_sftp_batch",
    "require_password_support",
    "resolve_target",
    "run_sftp",
    "run_webapp_upload",
    "sort_for_publication",
    "verify_remote",
    "write_askpass",
]
