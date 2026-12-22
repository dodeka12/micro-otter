"""Tests for ``micro_otter.tools.webapp_upload``.

Nothing here touches a network: the plan, the rendered batch, the argv and the verification are pure
functions, and the end-to-end cases run ``tests/fixtures/bin/sftp`` — a POSIX ``sh`` script that
records the invocation and replays a canned directory listing — through the real transport seam.
"""

from __future__ import annotations

import inspect
import os
import shutil
import stat
import subprocess
import sys
import time
from collections.abc import Sequence
from pathlib import Path
from types import MappingProxyType
from typing import Any

import pytest

from micro_otter.tools import webapp_manifest, webapp_upload
from micro_otter.tools.webapp_errors import WebappError
from micro_otter.tools.webapp_upload import (
    UPLOAD_HOST_ENV,
    UPLOAD_IDENTITY_FILE_ENV,
    UPLOAD_PASSWORD_ENV,
    UPLOAD_PATH_ENV,
    UPLOAD_PORT_ENV,
    UPLOAD_USER_ENV,
    UploadFile,
    UploadPlan,
    UploadTarget,
    build_child_env,
    build_sftp_argv,
    format_size,
    is_session_root,
    list_remote,
    normalise_remote_path,
    parse_remote_listing,
    plan_directories,
    plan_upload,
    prune_candidates,
    redact,
    render_listing_batch,
    render_sftp_batch,
    require_password_support,
    resolve_target,
    run_sftp,
    run_webapp_upload,
    sort_for_publication,
    verify_remote,
    write_askpass,
)

BUNDLE = Path(__file__).resolve().parent / "fixtures" / "webapp" / "bundle"
"""The fixture build: ``index.html``, ``privacy.html``, ``html/version.json`` and
``html/locales/en.json``."""

FAKE_BIN = Path(__file__).resolve().parent / "fixtures" / "bin"
"""Directory holding the fake ``sftp`` that prefixing ``PATH`` makes the transport use."""

ROOT = "/www/example"
"""Remote directory every plan in this module publishes into."""


def _build(tmp_path: Path) -> Path:
    """Copy the fixture bundle, add a hashed asset and write a matching manifest."""

    tree = tmp_path / "dist"
    shutil.copytree(BUNDLE, tree)
    (tree / "assets").mkdir()
    (tree / "assets" / "main-abc123.js").write_text(
        "console.log('otter');\n", encoding="utf-8"
    )
    document = webapp_manifest.payload(
        "1.43.0",
        hosted=True,
        files=webapp_manifest.collect_files(tree),
    )
    webapp_manifest.write_manifest(tree, document)
    return tree


def _manifest(tree: Path) -> dict[str, Any]:
    """Return the manifest of *tree*."""

    return webapp_manifest.read_manifest(tree / webapp_manifest.MANIFEST_NAME)


def _target(**overrides: Any) -> UploadTarget:
    """Return a target for ``example.invalid`` with *overrides* applied."""

    values: dict[str, Any] = {"host": "example.invalid", "user": "deploy", "remote_path": ROOT}
    values.update(overrides)
    return UploadTarget(**values)


def _plan(tree: Path, root: str = ROOT) -> UploadPlan:
    """Return the plan that publishes *tree* to *root*."""

    return plan_upload(tree, _manifest(tree), _target(remote_path=root))


def _under(root: str, relative: str) -> str:
    """Return the remote path of *relative* inside *root*, spelled as a plan spells it."""

    return f"{root.rstrip('/')}/{relative}" if relative else root


def _relative(remote: str, root: str) -> str:
    """Return *remote* relative to *root*, for plans that publish into either spelling of a root."""

    return remote.removeprefix(root.rstrip("/") + "/")


def _relatives(plan: UploadPlan, root: str = ROOT) -> list[str]:
    """Return the plan's remote paths relative to *root*, in publication order."""

    return [item.remote.removeprefix(root + "/") for item in plan.files]


class FakeRunner:
    """Stand in for the client runner: record the call, keep the batch, replay a result.

    *lines* are replayed through the ``on_line`` callback the way ``sftp`` reports each batch
    command it starts on, so a test can watch the progress report without a client.
    """

    def __init__(
        self,
        *,
        returncode: int = 0,
        stdout: str = "",
        stderr: str = "",
        error: BaseException | None = None,
        lines: Sequence[str] = (),
        idle: Sequence[float] = (),
    ) -> None:
        self.calls: list[dict[str, Any]] = []
        self.batch_text = ""
        self.batch_mode = 0
        self.batch_file: Path | None = None
        self.returncode = returncode
        self.stdout = stdout
        self.stderr = stderr
        self.error = error
        self.lines = tuple(lines)
        self.idle = tuple(idle)

    def __call__(self, argv: list[str], **kwargs: Any) -> subprocess.CompletedProcess[str]:
        """Record *argv* and the batch file it names, then return the canned result."""

        batch_file = Path(argv[argv.index("-b") + 1])
        self.batch_file = batch_file
        self.batch_text = batch_file.read_text(encoding="utf-8")
        self.batch_mode = stat.S_IMODE(batch_file.stat().st_mode)
        self.calls.append({"argv": list(argv), **kwargs})
        on_line = kwargs.get("on_line")
        if on_line is not None:
            for line in self.lines:
                on_line(line)
        on_idle = kwargs.get("on_idle")
        if on_idle is not None:
            for seconds in self.idle:
                on_idle(seconds)
        if self.error is not None:
            raise self.error
        return subprocess.CompletedProcess(list(argv), self.returncode, self.stdout, self.stderr)


def test_plan_publishes_assets_first_and_index_html_last(tmp_path: Path) -> None:
    plan = _plan(_build(tmp_path))

    assert _relatives(plan) == [
        "assets/main-abc123.js",
        "html/locales/en.json",
        "privacy.html",
        "html/version.json",
        "webapp-build.json",
        "index.html",
    ]


def test_plan_lists_every_remote_directory_parents_first(tmp_path: Path) -> None:
    plan = _plan(_build(tmp_path))

    assert plan.directories == (
        ROOT,
        f"{ROOT}/assets",
        f"{ROOT}/html",
        f"{ROOT}/html/locales",
    )


def test_plan_sizes_and_hashes_come_from_the_manifest(tmp_path: Path) -> None:
    tree = _build(tmp_path)
    plan = _plan(tree)

    entries = {entry["path"]: entry for entry in _manifest(tree)["files"]}
    for item in plan.files:
        relative = item.remote.removeprefix(ROOT + "/")
        assert item.local == (tree / relative).resolve()
        assert item.size == (tree / relative).stat().st_size
        if relative in entries:
            assert item.sha256 == entries[relative]["sha256"]
    manifest_entry = plan.files[4]
    assert manifest_entry.remote.endswith(webapp_manifest.MANIFEST_NAME)
    assert manifest_entry.size == (tree / webapp_manifest.MANIFEST_NAME).stat().st_size


def test_plan_records_the_manifest_path(tmp_path: Path) -> None:
    tree = _build(tmp_path)

    assert _plan(tree).manifest_path == (tree / webapp_manifest.MANIFEST_NAME).resolve()


def test_plan_refuses_a_file_the_build_no_longer_has(tmp_path: Path) -> None:
    tree = _build(tmp_path)
    (tree / "html" / "locales" / "en.json").unlink()

    with pytest.raises(WebappError) as raised:
        _plan(tree)

    assert raised.value.code == "webapp-upload-source-invalid"
    assert "does not exist" in str(raised.value)


def test_plan_refuses_a_file_that_changed_since_the_build(tmp_path: Path) -> None:
    tree = _build(tmp_path)
    with (tree / "index.html").open("a", encoding="utf-8") as handle:
        handle.write("<!-- edited after the build -->\n")

    with pytest.raises(WebappError) as raised:
        _plan(tree)

    assert raised.value.code == "webapp-upload-source-invalid"
    assert "bytes but the manifest lists" in str(raised.value)


def test_plan_refuses_a_path_that_resolves_outside_the_source(tmp_path: Path) -> None:
    tree = _build(tmp_path)
    outside = tmp_path / "outside.json"
    outside.write_text('{"outside": true}\n', encoding="utf-8")
    locale = tree / "html" / "locales" / "en.json"
    locale.unlink()
    locale.symlink_to(outside)

    with pytest.raises(WebappError) as raised:
        _plan(tree)

    assert raised.value.code == "webapp-upload-source-invalid"
    assert "resolves outside" in str(raised.value)


def test_plan_refuses_a_manifest_without_index_html(tmp_path: Path) -> None:
    tree = _build(tmp_path)
    document = _manifest(tree)
    document["files"] = [
        entry for entry in document["files"] if entry["path"] != "index.html"
    ]
    webapp_manifest.write_manifest(tree, document)

    with pytest.raises(WebappError) as raised:
        _plan(tree)

    assert raised.value.code == "webapp-upload-source-invalid"
    assert "no index.html" in str(raised.value)


def test_plan_refuses_a_v1_manifest(tmp_path: Path) -> None:
    tree = _build(tmp_path)
    document = _manifest(tree)
    document["schemaVersion"] = "webapp-build/v1"
    webapp_manifest.write_manifest(tree, document)

    with pytest.raises(WebappError) as raised:
        _plan(tree)

    assert raised.value.code == "webapp-upload-manifest-invalid"
    assert "webapp-build/v2" in str(raised.value)


def test_plan_refuses_a_manifest_that_is_not_an_object(tmp_path: Path) -> None:
    tree = _build(tmp_path)
    (tree / webapp_manifest.MANIFEST_NAME).write_text("[]\n", encoding="utf-8")

    with pytest.raises(WebappError) as raised:
        _plan(tree)

    assert raised.value.code == "webapp-upload-manifest-invalid"


def test_plan_refuses_a_source_that_is_not_a_directory(tmp_path: Path) -> None:
    tree = _build(tmp_path)

    with pytest.raises(WebappError) as raised:
        plan_upload(tmp_path / "missing", _manifest(tree), _target())

    assert raised.value.code == "webapp-upload-source-invalid"


def _upload_file(remote: str, size: int = 1) -> UploadFile:
    """Return an upload file entry for the ordering tests."""

    return UploadFile(
        local=Path("/tmp") / remote.replace("/", "_"),
        remote=remote,
        size=size,
        sha256="0" * 64,
    )


def test_sort_for_publication_hoists_version_manifest_and_index() -> None:
    files = [
        _upload_file(f"{ROOT}/index.html"),
        _upload_file(f"{ROOT}/webapp-build.json"),
        _upload_file(f"{ROOT}/html/version.json"),
        _upload_file(f"{ROOT}/assets/b.js"),
        _upload_file(f"{ROOT}/assets/a.js"),
    ]

    ordered = sort_for_publication(files, root=ROOT)

    assert [item.remote.removeprefix(ROOT + "/") for item in ordered] == [
        "assets/a.js",
        "assets/b.js",
        "html/version.json",
        "webapp-build.json",
        "index.html",
    ]


def test_sort_for_publication_tolerates_a_missing_manifest_file() -> None:
    files = [_upload_file(f"{ROOT}/index.html"), _upload_file(f"{ROOT}/assets/a.js")]

    assert [item.remote for item in sort_for_publication(files, root=ROOT)] == [
        f"{ROOT}/assets/a.js",
        f"{ROOT}/index.html",
    ]


def test_plan_directories_keeps_parents_first() -> None:
    directories = plan_directories(
        ROOT,
        [f"{ROOT}/html/locales/en.json", f"{ROOT}/device/firmware/boards.json"],
    )

    assert directories == (
        ROOT,
        f"{ROOT}/device",
        f"{ROOT}/html",
        f"{ROOT}/device/firmware",
        f"{ROOT}/html/locales",
    )


@pytest.mark.parametrize("root", ["/", "."])
def test_a_session_root_plan_publishes_in_order_and_lists_its_directories(
    tmp_path: Path, root: str
) -> None:
    plan = _plan(_build(tmp_path), root)

    assert [_relative(item.remote, root) for item in plan.files] == [
        "assets/main-abc123.js",
        "html/locales/en.json",
        "privacy.html",
        "html/version.json",
        "webapp-build.json",
        "index.html",
    ]
    assert plan.directories == (
        root,
        _under(root, "assets"),
        _under(root, "html"),
        _under(root, "html/locales"),
    )


def test_prune_candidates_lists_only_unplanned_paths_under_the_root(tmp_path: Path) -> None:
    plan = _plan(_build(tmp_path))
    listing = MappingProxyType(
        {
            f"{ROOT}/index.html": 1,
            f"{ROOT}/old.html": 12,
            f"{ROOT}/assets/stale.js": 7,
            "/elsewhere/other.html": 3,
        }
    )

    assert prune_candidates(plan, listing) == (
        f"{ROOT}/assets/stale.js",
        f"{ROOT}/old.html",
    )


@pytest.mark.parametrize("root", ["/", "."])
def test_prune_at_a_session_root_keeps_what_the_build_does_not_own(
    tmp_path: Path, root: str
) -> None:
    plan = _plan(_build(tmp_path), root)
    listing = MappingProxyType(
        {
            **{item.remote: item.size for item in plan.files},
            _under(root, "html/assets/old-build.js"): 7,
            _under(root, "assets/old-build.js"): 9,
            _under(root, "robots.txt"): 4,
            _under(root, ".htaccess"): 4,
            _under(root, ".well-known/acme-challenge/token"): 4,
            _under(root, "device/firmware/old.bin"): 4,
        }
    )

    assert prune_candidates(plan, listing) == (
        _under(root, "assets/old-build.js"),
        _under(root, "html/assets/old-build.js"),
    )



def test_remote_path_is_normalised_without_a_trailing_separator() -> None:
    assert normalise_remote_path("/www/example/") == "/www/example"
    assert normalise_remote_path("  /www/example  ") == "/www/example"
    assert normalise_remote_path("/www/example") == "/www/example"


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("/", "/"),
        ("//", "/"),
        ("  /  ", "/"),
        (".", "."),
        ("./", "."),
        ("./.", "."),
        ("  .  ", "."),
    ],
)
def test_a_session_root_is_accepted_in_both_spellings(value: str, expected: str) -> None:
    assert normalise_remote_path(value) == expected


@pytest.mark.parametrize("value", ["/", ".", "./"])
def test_both_spellings_name_the_directory_the_login_opens_in(value: str) -> None:
    assert is_session_root(normalise_remote_path(value)) is True


@pytest.mark.parametrize("value", ["", "/www/example", "www/example"])
def test_a_named_directory_is_not_a_session_root(value: str) -> None:
    assert is_session_root(value) is False


def test_a_session_root_is_normalised_as_is() -> None:
    assert UploadTarget(host="example.invalid", user="deploy", remote_path="./").remote_path == "."


@pytest.mark.parametrize(
    "value",
    [
        "",
        "   ",
        "www/example",
        "../x",
        "..",
        "./sub",
        "/www/../example",
        "/www//example",
        "/www/./x",
        "/../x",
    ],
)
def test_an_unusable_remote_path_is_refused(value: str) -> None:
    with pytest.raises(WebappError) as raised:
        normalise_remote_path(value)

    assert raised.value.code == "webapp-upload-target-invalid"
    assert raised.value.hint


@pytest.mark.parametrize(
    ("overrides", "message"),
    [({"port": 0}, "outside 1-65535"), ({"port": 70000}, "outside 1-65535")],
)
def test_an_impossible_port_is_refused(overrides: dict[str, Any], message: str) -> None:
    with pytest.raises(WebappError) as raised:
        _target(**overrides)

    assert raised.value.code == "webapp-upload-target-invalid"
    assert message in str(raised.value)


def test_the_destination_is_user_at_host() -> None:
    assert _target().destination == "deploy@example.invalid"


def test_render_sftp_batch_is_exact(tmp_path: Path) -> None:
    plan = _plan(_build(tmp_path))

    batch = render_sftp_batch(plan, prune=(f"{ROOT}/old.html",))

    local = plan.files[0].local.parent.parent
    assert batch == (
        f'-mkdir "{ROOT}"\n'
        f'-mkdir "{ROOT}/assets"\n'
        f'-mkdir "{ROOT}/html"\n'
        f'-mkdir "{ROOT}/html/locales"\n'
        f'put -p "{local}/assets/main-abc123.js" "{ROOT}/assets/main-abc123.js"\n'
        f'put -p "{local}/html/locales/en.json" "{ROOT}/html/locales/en.json"\n'
        f'put -p "{local}/privacy.html" "{ROOT}/privacy.html"\n'
        f'put -p "{local}/html/version.json" "{ROOT}/html/version.json"\n'
        f'put -p "{local}/webapp-build.json" "{ROOT}/webapp-build.json"\n'
        f'put -p "{local}/index.html" "{ROOT}/index.html"\n'
        f'-rm "{ROOT}/old.html"\n'
    )
    assert "\n\n" not in batch


def test_render_sftp_batch_without_prune_removes_nothing(tmp_path: Path) -> None:
    batch = render_sftp_batch(_plan(_build(tmp_path)))

    assert "-rm" not in batch
    assert batch.endswith('"\n')


def test_render_sftp_batch_refuses_a_path_it_cannot_quote(tmp_path: Path) -> None:
    plan = _plan(_build(tmp_path))

    with pytest.raises(WebappError) as raised:
        render_sftp_batch(plan, prune=(f'{ROOT}/od"d.html',))

    assert raised.value.code == "webapp-upload-target-invalid"


def test_render_listing_batch_lists_one_directory() -> None:
    assert render_listing_batch(f"{ROOT}/html") == f'-ls -l "{ROOT}/html"\n'


@pytest.mark.parametrize("root", ["/", "."])
def test_a_session_root_batch_creates_no_root_directory(tmp_path: Path, root: str) -> None:
    plan = _plan(_build(tmp_path), root)

    batch = render_sftp_batch(plan)

    assert f'-mkdir "{root}"' not in batch
    assert batch.startswith(f'-mkdir "{_under(root, "assets")}"')
    assert batch.count("-mkdir ") == len(plan.directories) - 1
    assert f'"{_under(root, "index.html")}"' in batch
    assert render_listing_batch(root).rstrip("\n") == f'-ls -l "{root}"'


def test_argv_for_key_auth_without_an_identity_file(tmp_path: Path) -> None:
    plan = _plan(_build(tmp_path))

    argv = build_sftp_argv(plan, batch_file=Path("/tmp/batch"), password=False)

    assert argv == [
        "sftp",
        "-o",
        "LogLevel=ERROR",
        "-b",
        "/tmp/batch",
        "-P",
        "22",
        "-o",
        "ConnectTimeout=20",
        "-o",
        "ServerAliveInterval=15",
        "-o",
        "ServerAliveCountMax=4",
        "-o",
        "BatchMode=yes",
        "-o",
        "PreferredAuthentications=publickey",
        "deploy@example.invalid",
    ]


def test_argv_asks_the_client_to_notice_a_dead_connection(tmp_path: Path) -> None:
    plan = _plan(_build(tmp_path))

    argv = build_sftp_argv(plan, batch_file=Path("/tmp/batch"), password=True)

    # A dead peer must fail on its own: without keepalives a stalled transfer is indistinguishable
    # from a slow one and the tool would sit there until the whole budget runs out.
    assert f"ServerAliveInterval={webapp_upload.KEEPALIVE_SECONDS}" in argv
    assert f"ServerAliveCountMax={webapp_upload.KEEPALIVE_RETRIES}" in argv
    assert webapp_upload.KEEPALIVE_SECONDS * webapp_upload.KEEPALIVE_RETRIES <= 120


def test_argv_for_key_auth_with_an_identity_file(tmp_path: Path) -> None:
    tree = _build(tmp_path)
    plan = plan_upload(
        tree,
        _manifest(tree),
        _target(identity_file=Path("/home/deploy/.ssh/id_ed25519"), port=2222),
    )

    argv = build_sftp_argv(plan, batch_file=Path("/tmp/batch"), password=False)

    assert argv[argv.index("-P") + 1] == "2222"
    assert argv[argv.index("-i") + 1] == "/home/deploy/.ssh/id_ed25519"
    assert "BatchMode=yes" in argv


def test_argv_for_password_auth_disables_publickey(tmp_path: Path) -> None:
    plan = _plan(_build(tmp_path))

    argv = build_sftp_argv(plan, batch_file=Path("/tmp/batch"), password=True)

    assert "PreferredAuthentications=password" in argv
    assert "PubkeyAuthentication=no" in argv
    assert "NumberOfPasswordPrompts=1" in argv
    assert "BatchMode=yes" not in argv
    assert "PreferredAuthentications=publickey" not in argv
    assert "StrictHostKeyChecking=yes" in argv
    assert "StrictHostKeyChecking=accept-new" not in argv


def test_argv_for_password_auth_turns_batch_mode_off_before_the_batch(tmp_path: Path) -> None:
    # `sftp -b` adds its own `-obatchmode yes` and ssh keeps the first value of a repeated option,
    # so an override placed after `-b` never reaches the client and no password is ever offered.
    plan = _plan(_build(tmp_path))

    argv = build_sftp_argv(plan, batch_file=Path("/tmp/batch"), password=True)

    assert argv.index("BatchMode=no") < argv.index("-b")


def test_argv_pins_known_hosts_and_never_accepts_a_new_key_by_default(
    tmp_path: Path,
) -> None:
    tree = _build(tmp_path)
    pinned = plan_upload(
        tree, _manifest(tree), _target(known_hosts=Path("/etc/known_hosts"))
    )

    argv = build_sftp_argv(pinned, batch_file=Path("/tmp/batch"), password=False)

    assert "UserKnownHostsFile=/etc/known_hosts" in argv
    assert "StrictHostKeyChecking=accept-new" not in argv


def test_argv_accepts_a_new_host_key_only_when_asked(tmp_path: Path) -> None:
    tree = _build(tmp_path)
    plan = plan_upload(tree, _manifest(tree), _target(accept_new_host_key=True))

    argv = build_sftp_argv(plan, batch_file=Path("/tmp/batch"), password=False)

    assert "StrictHostKeyChecking=accept-new" in argv


def test_argv_for_password_auth_never_asks_about_a_host_key(tmp_path: Path) -> None:
    tree = _build(tmp_path)
    plan = plan_upload(tree, _manifest(tree), _target(accept_new_host_key=True))

    argv = build_sftp_argv(plan, batch_file=Path("/tmp/batch"), password=True)

    assert argv.count("StrictHostKeyChecking=accept-new") == 1
    assert "StrictHostKeyChecking=yes" not in argv


def test_argv_for_debug_asks_the_client_for_its_own_log(tmp_path: Path) -> None:
    plan = _plan(_build(tmp_path))
    batch = Path("/tmp/batch")

    quiet = build_sftp_argv(plan, batch_file=batch, password=False)
    verbose = build_sftp_argv(plan, batch_file=batch, password=False, debug=True)

    assert verbose[:2] == ["sftp", "-v"]
    assert "-q" not in verbose
    assert quiet[:3] == ["sftp", "-o", "LogLevel=ERROR"]
    assert verbose[2:] == quiet[3:]



LISTING = """\
-rw-r--r--    ? deploy deploy     530 Nov 26 09:00 ./index.html
-rw-r--r--    ? deploy deploy      26 Nov 26 09:00 ./a file with spaces.json
drwxr-xr-x    ? deploy deploy    4096 Nov 26 09:00 ./assets
lrwxrwxrwx    ? deploy deploy       9 Nov 26 09:00 ./link.html -> index.html
drwxr-xr-x    ? deploy deploy    4096 Nov 26 09:00 ./.
drwxr-xr-x    ? deploy deploy    4096 Nov 26 09:00 ./..
-rw-r--r--    ? deploy deploy    1234 Nov 26  2025 ./version.json
-rw-r--r--    1 deploy deploy     530 Nov 26 09:00 /srv/site/index-absolute.html
Connection closed
"""
"""A realistic ``ls -l`` payload: files, spaces, a directory, a symlink, ``.``/``..``, noise."""


def test_parse_remote_listing_keeps_regular_files_only() -> None:
    assert parse_remote_listing(LISTING) == {
        "index.html": 530,
        "a file with spaces.json": 26,
        "version.json": 1234,
        "index-absolute.html": 530,
    }


@pytest.mark.parametrize(
    "line",
    [
        "-rw-r--r-- 1 deploy deploy Nov 26 09:00 truncated.html",
        "-rw-r--r-- 1 deploy deploy 12 Nov 26 09:00",
        "Couldn't stat remote file: No such file or directory",
        "",
    ],
)
def test_parse_remote_listing_ignores_what_it_cannot_read(line: str) -> None:
    assert parse_remote_listing(line) == {}


def test_run_sftp_requires_the_openssh_client(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(webapp_upload.shutil, "which", lambda _name: None)

    with pytest.raises(WebappError) as raised:
        run_sftp(plan=_plan(_build(tmp_path)), batch_text="", password=False)

    assert raised.value.code == "webapp-upload-sftp-missing"
    assert "OpenSSH" in (raised.value.hint or "")


def test_run_sftp_writes_a_private_batch_and_removes_it(tmp_path: Path) -> None:
    runner = FakeRunner()

    run_sftp(
        plan=_plan(_build(tmp_path)),
        batch_text='put -p "/a" "/b"\n',
        password=False,
        env={"MICRO_OTTER_UPLOAD_TEST": "1"},
        run=runner,
        use_setsid=False,
    )

    assert runner.batch_text == 'put -p "/a" "/b"\n'
    assert runner.batch_mode == 0o600
    assert runner.batch_file is not None and not runner.batch_file.exists()
    call = runner.calls[0]
    assert call["env"] == {"MICRO_OTTER_UPLOAD_TEST": "1"}
    assert call["timeout"] == webapp_upload.SFTP_TIMEOUT_SECONDS


def test_run_sftp_prefixes_setsid_only_for_password_auth(tmp_path: Path) -> None:
    plan = _plan(_build(tmp_path))
    password_runner = FakeRunner()
    key_runner = FakeRunner()

    run_sftp(plan=plan, batch_text="", password=True, run=password_runner, use_setsid=True)
    run_sftp(plan=plan, batch_text="", password=False, run=key_runner, use_setsid=True)

    assert password_runner.calls[0]["argv"][0] == "setsid"
    assert password_runner.calls[0]["argv"][1] == "sftp"
    assert key_runner.calls[0]["argv"][0] == "sftp"


def test_run_sftp_maps_exit_255_to_a_connection_failure(tmp_path: Path) -> None:
    runner = FakeRunner(returncode=255, stderr="deploy@example.invalid: Permission denied")

    with pytest.raises(WebappError) as raised:
        run_sftp(plan=_plan(_build(tmp_path)), batch_text="", password=False, run=runner)

    assert raised.value.code == "webapp-upload-connect-failed"
    assert "Permission denied" in str(raised.value)
    assert "deploy@example.invalid" in str(raised.value)


def test_run_sftp_maps_other_failures_to_a_transfer_failure(tmp_path: Path) -> None:
    runner = FakeRunner(returncode=1, stderr="Couldn't write to remote file")

    with pytest.raises(WebappError) as raised:
        run_sftp(plan=_plan(_build(tmp_path)), batch_text="", password=False, run=runner)

    assert raised.value.code == "webapp-upload-put-failed"
    assert "code 1" in str(raised.value)
    assert "Couldn't write to remote file" in str(raised.value)


def test_run_sftp_redacts_the_password_from_its_diagnostics(tmp_path: Path) -> None:
    runner = FakeRunner(returncode=255, stderr="password hunter2 rejected")

    with pytest.raises(WebappError) as raised:
        run_sftp(
            plan=_plan(_build(tmp_path)),
            batch_text="",
            password=True,
            secret="hunter2",
            run=runner,
        )

    assert "hunter2" not in str(raised.value)
    assert "*** rejected" in str(raised.value)


def test_a_debug_failure_keeps_the_error_message_readable(tmp_path: Path) -> None:
    runner = FakeRunner(
        returncode=255,
        stderr=(
            "OpenSSH_9.6p1 Ubuntu-3ubuntu13.14, OpenSSL 3.0.13 30 Jan 2024\n"
            "debug1: Reading configuration data /etc/ssh/ssh_config\n"
            "debug1: Authenticating to example.invalid:22 as 'deploy'\n"
            "debug1: identity file /root/.ssh/id_ed25519 type -1\n"
            "debug1: No more authentication methods to try.\n"
            "deploy@example.invalid: Permission denied (publickey,password).\n"
            "Connection closed\n"
        ),
    )
    seen: list[str] = []

    with pytest.raises(WebappError) as raised:
        run_sftp(
            plan=_plan(_build(tmp_path)),
            batch_text="",
            password=False,
            run=runner,
            debug=True,
            report=seen.append,
        )

    message = str(raised.value)
    assert message.count("Permission denied") == 1
    assert "debug1:" not in message
    assert "OpenSSH_" not in message
    assert "Connection closed" not in message
    # The whole log still reaches the operator, on the trace rather than in the error.
    assert any("debug1: identity file" in line for line in seen)


def test_the_hint_names_the_missing_credential_when_no_key_was_offered(tmp_path: Path) -> None:
    runner = FakeRunner(
        returncode=255, stderr="deploy@example.invalid: Permission denied (publickey,password)."
    )

    with pytest.raises(WebappError) as raised:
        run_sftp(plan=_plan(_build(tmp_path)), batch_text="", password=False, run=runner)

    hint = raised.value.hint or ""
    assert "--identity-file" in hint
    assert "MICRO_OTTER_UPLOAD_PASSWORD" in hint
    assert "--known-hosts" not in hint


def test_the_hint_names_the_password_when_the_password_path_was_used(tmp_path: Path) -> None:
    runner = FakeRunner(
        returncode=255, stderr="deploy@example.invalid: Permission denied (publickey,password)."
    )

    with pytest.raises(WebappError) as raised:
        run_sftp(plan=_plan(_build(tmp_path)), batch_text="", password=True, run=runner)

    hint = raised.value.hint or ""
    assert "MICRO_OTTER_UPLOAD_PASSWORD" in hint
    assert "--identity-file" not in hint


@pytest.mark.parametrize(
    "stderr",
    [
        "Host key verification failed.",
        "@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@\n"
        "@    WARNING: REMOTE HOST IDENTIFICATION HAS CHANGED!     @\n"
        "@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@\n"
        "Host key verification failed.",
    ],
)
def test_the_hint_names_the_host_key_when_that_is_the_cause(
    tmp_path: Path, stderr: str
) -> None:
    runner = FakeRunner(returncode=255, stderr=stderr)

    with pytest.raises(WebappError) as raised:
        run_sftp(
            plan=_plan(_build(tmp_path)),
            batch_text="",
            password=True,
            secret="hunter2",
            run=runner,
        )

    hint = raised.value.hint or ""
    assert "--known-hosts" in hint
    assert "--accept-new-host-key" in hint
    assert "MICRO_OTTER_UPLOAD_PASSWORD" not in hint


def test_a_put_failure_drops_the_verbose_log_too(tmp_path: Path) -> None:
    runner = FakeRunner(
        returncode=1,
        stderr=(
            "debug1: Sending command: put -p \"/a\" \"/b\"\n"
            "Couldn't write to remote file \"/b\": Permission denied\n"
        ),
    )

    with pytest.raises(WebappError) as raised:
        run_sftp(
            plan=_plan(_build(tmp_path)),
            batch_text="",
            password=False,
            run=runner,
            debug=True,
        )

    assert "Couldn't write to remote file" in str(raised.value)
    assert "debug1:" not in str(raised.value)


def test_run_sftp_reports_a_timeout_as_a_connection_failure(tmp_path: Path) -> None:
    runner = FakeRunner(error=subprocess.TimeoutExpired("sftp", 600))

    with pytest.raises(WebappError) as raised:
        run_sftp(
            plan=_plan(_build(tmp_path)), batch_text="", password=False, run=runner, timeout=600
        )

    assert raised.value.code == "webapp-upload-connect-failed"
    assert "600 seconds" in str(raised.value)
    assert webapp_upload.QUIET_CLIENT_NOTE in str(raised.value)


def test_a_timed_out_client_quotes_what_it_printed(tmp_path: Path) -> None:
    runner = FakeRunner(
        error=subprocess.TimeoutExpired(
            "sftp", 600, stderr="deploy@example.invalid: Permission denied (password).\n"
        )
    )
    seen: list[str] = []

    with pytest.raises(WebappError) as raised:
        run_sftp(
            plan=_plan(_build(tmp_path)),
            batch_text="",
            password=True,
            run=runner,
            timeout=600,
            report=seen.append,
        )

    message = str(raised.value)
    assert raised.value.code == "webapp-upload-connect-failed"
    assert "600 seconds" in message
    assert "Permission denied (password)" in message
    hint = raised.value.hint or ""
    assert "stopped printing" in hint
    assert "--debug" in hint
    assert any(
        line.startswith("sftp! ") and "Permission denied (password)" in line for line in seen
    )


def test_a_timed_out_client_that_named_the_host_key_gets_the_host_key_hint(
    tmp_path: Path,
) -> None:
    runner = FakeRunner(
        error=subprocess.TimeoutExpired("sftp", 600, stderr="Host key verification failed.\n")
    )

    with pytest.raises(WebappError) as raised:
        run_sftp(
            plan=_plan(_build(tmp_path)),
            batch_text="",
            password=True,
            run=runner,
            timeout=600,
        )

    hint = raised.value.hint or ""
    assert "--known-hosts" in hint
    assert "--accept-new-host-key" in hint


def test_a_timed_out_client_redacts_the_password_from_what_it_printed(tmp_path: Path) -> None:
    runner = FakeRunner(
        error=subprocess.TimeoutExpired("sftp", 600, stderr="password hunter2 rejected\n")
    )
    seen: list[str] = []

    with pytest.raises(WebappError) as raised:
        run_sftp(
            plan=_plan(_build(tmp_path)),
            batch_text="",
            password=True,
            secret="hunter2",
            run=runner,
            timeout=600,
            report=seen.append,
        )

    assert "hunter2" not in str(raised.value)
    assert "*** rejected" in str(raised.value)
    assert not any("hunter2" in line for line in seen)


def test_a_timed_out_client_reports_bytes_stderr_as_text(tmp_path: Path) -> None:
    runner = FakeRunner(
        error=subprocess.TimeoutExpired("sftp", 600, stderr=b"Permission denied\n")
    )

    with pytest.raises(WebappError) as raised:
        run_sftp(
            plan=_plan(_build(tmp_path)),
            batch_text="",
            password=False,
            run=runner,
            timeout=600,
        )

    assert "Permission denied" in str(raised.value)


def test_run_sftp_hands_each_printed_line_to_the_caller_while_it_runs(
    tmp_path: Path,
) -> None:
    runner = FakeRunner(lines=('sftp> put -p "/tmp/index.html" "/www/example/index.html"',))
    seen: list[str] = []

    run_sftp(
        plan=_plan(_build(tmp_path)),
        batch_text="",
        password=False,
        run=runner,
        on_line=seen.append,
    )

    assert seen == ['sftp> put -p "/tmp/index.html" "/www/example/index.html"']
    assert runner.calls[0]["on_line"] is not None


def test_spawn_sftp_reads_the_client_while_it_still_runs() -> None:
    seen: list[str] = []

    completed = webapp_upload._spawn_sftp(
        [sys.executable, "-c", "print('first'); print('second')"],
        env=dict(os.environ),
        timeout=60,
        on_line=seen.append,
    )

    assert seen == ["first", "second"]
    assert completed.returncode == 0
    assert completed.stdout == "first\nsecond\n"


def test_spawn_sftp_kills_a_client_that_overruns_its_budget() -> None:
    started = time.monotonic()

    with pytest.raises(subprocess.TimeoutExpired):
        webapp_upload._spawn_sftp(
            [sys.executable, "-c", "import time; time.sleep(60)"],
            env=dict(os.environ),
            timeout=0.3,
        )

    assert time.monotonic() - started < 15


def test_spawn_sftp_carries_partial_output_on_a_timeout() -> None:
    with pytest.raises(subprocess.TimeoutExpired) as raised:
        webapp_upload._spawn_sftp(
            [
                sys.executable,
                "-c",
                "import sys, time; print('first', flush=True); "
                "print('oops', file=sys.stderr, flush=True); time.sleep(60)",
            ],
            env=dict(os.environ),
            timeout=1.0,
        )

    assert "first" in (raised.value.stdout or "")
    assert "oops" in (raised.value.stderr or "")
    assert isinstance(raised.value.stdout, str)
    assert isinstance(raised.value.stderr, str)


def test_spawn_sftp_reports_a_silent_client_as_elapsed_time_not_progress(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(webapp_upload, "PROGRESS_HEARTBEAT_SECONDS", 0.05)
    lines: list[str] = []
    idle: list[float] = []

    webapp_upload._spawn_sftp(
        [sys.executable, "-c", "import time; time.sleep(0.5); print('done')"],
        env=dict(os.environ),
        timeout=60,
        on_line=lines.append,
        on_idle=idle.append,
    )

    assert lines == ["done"]
    assert idle and idle[0] >= 0.05


def test_format_size_keeps_bytes_exact_and_larger_units_short() -> None:
    assert format_size(0) == "0 B"
    assert format_size(512) == "512 B"
    assert format_size(2048) == "2.0 KB"
    assert format_size(3 * 1024 * 1024 + 512 * 1024) == "3.5 MB"


def test_run_sftp_traces_the_command_the_batch_and_the_output(tmp_path: Path) -> None:
    runner = FakeRunner(
        stdout="Uploading index.html\n", stderr="Connected to example.invalid.\n"
    )
    batch = '-mkdir "/www/example/assets"\nput -p "/tmp/index.html" "/www/example/index.html"\n'
    seen: list[str] = []

    run_sftp(
        plan=_plan(_build(tmp_path)),
        batch_text=batch,
        password=False,
        run=runner,
        use_setsid=False,
        debug=True,
        report=seen.append,
    )

    assert seen[0].startswith("sftp$ sftp -v -b ")
    assert seen[0].endswith("deploy@example.invalid")
    assert "ConnectTimeout=20" in seen[0]
    assert seen[1] == 'sftp< -mkdir "/www/example/assets"'
    assert seen[2] == 'sftp< put -p "/tmp/index.html" "/www/example/index.html"'
    assert seen[3] == "sftp exit 0"
    assert "sftp> Uploading index.html" in seen
    assert "sftp! Connected to example.invalid." in seen


def test_run_sftp_never_traces_the_password(tmp_path: Path) -> None:
    runner = FakeRunner(returncode=255, stderr="deploy@example.invalid: hunter2 rejected\n")
    seen: list[str] = []

    with pytest.raises(WebappError):
        run_sftp(
            plan=_plan(_build(tmp_path)),
            batch_text='put -p "/a" "/b"\n',
            password=True,
            secret="hunter2",
            run=runner,
            use_setsid=False,
            debug=True,
            report=seen.append,
        )

    assert any("***" in line for line in seen)
    assert not any("hunter2" in line for line in seen)


def test_run_sftp_traces_a_timeout(tmp_path: Path) -> None:
    runner = FakeRunner(error=subprocess.TimeoutExpired("sftp", 600))
    seen: list[str] = []

    with pytest.raises(WebappError):
        run_sftp(
            plan=_plan(_build(tmp_path)),
            batch_text="",
            password=False,
            run=runner,
            timeout=600,
            report=seen.append,
        )

    assert "sftp! timed out after 600 seconds" in seen


def test_list_remote_attributes_each_name_to_its_directory(tmp_path: Path) -> None:
    plan = _plan(_build(tmp_path))
    listing = (
        "-rw-r--r-- 1 deploy deploy 530 Nov 26 09:00 index.html\n"
        "-rw-r--r-- 1 deploy deploy 7 Nov 26 09:00 main-abc123.js\n"
    )
    runner = FakeRunner(stdout=listing)

    result = list_remote(plan, password=False, run=runner, use_setsid=False)

    assert len(runner.calls) == len(plan.directories)
    assert result[f"{ROOT}/index.html"] == 530
    assert result[f"{ROOT}/assets/main-abc123.js"] == 7



def test_resolve_target_uses_flags_before_the_environment(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv(UPLOAD_HOST_ENV, "env.invalid")
    monkeypatch.setenv(UPLOAD_USER_ENV, "envuser")
    monkeypatch.setenv(UPLOAD_PATH_ENV, "/env/path")
    monkeypatch.setenv(UPLOAD_PORT_ENV, "2200")
    monkeypatch.setenv(UPLOAD_IDENTITY_FILE_ENV, "/env/id_ed25519")

    target = resolve_target(
        host="flag.invalid",
        user="flaguser",
        remote_path="/flag/path",
        port=2222,
        identity_file=Path("/flag/id_ed25519"),
        known_hosts=Path("/flag/known_hosts"),
        accept_new_host_key=True,
    )

    assert target.host == "flag.invalid"
    assert target.user == "flaguser"
    assert target.remote_path == "/flag/path"
    assert target.port == 2222
    assert target.identity_file == Path("/flag/id_ed25519")
    assert target.known_hosts == Path("/flag/known_hosts")
    assert target.accept_new_host_key is True


def test_resolve_target_falls_back_to_the_environment(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv(UPLOAD_HOST_ENV, "env.invalid")
    monkeypatch.setenv(UPLOAD_USER_ENV, "envuser")
    monkeypatch.setenv(UPLOAD_PATH_ENV, "/env/path/")
    monkeypatch.setenv(UPLOAD_PORT_ENV, "2200")
    monkeypatch.setenv(UPLOAD_IDENTITY_FILE_ENV, "~/keys/id_ed25519")

    target = resolve_target(
        host=None,
        user=None,
        remote_path=None,
        port=None,
        identity_file=None,
        known_hosts=None,
        accept_new_host_key=False,
    )

    assert target.host == "env.invalid"
    assert target.user == "envuser"
    assert target.remote_path == "/env/path"
    assert target.port == 2200
    assert target.identity_file == Path("~/keys/id_ed25519").expanduser()
    assert target.known_hosts is None
    assert target.accept_new_host_key is False


def test_resolve_target_defaults_the_port_to_twenty_two(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    for name in (UPLOAD_HOST_ENV, UPLOAD_USER_ENV, UPLOAD_PATH_ENV, UPLOAD_PORT_ENV):
        monkeypatch.delenv(name, raising=False)

    target = resolve_target(
        host="example.invalid",
        user="deploy",
        remote_path=ROOT,
        port=None,
        identity_file=None,
        known_hosts=None,
        accept_new_host_key=False,
    )

    assert target.port == 22


@pytest.mark.parametrize(
    ("argument", "env_name", "flag"),
    [
        ("host", UPLOAD_HOST_ENV, "--host"),
        ("user", UPLOAD_USER_ENV, "--user"),
        ("remote_path", UPLOAD_PATH_ENV, "--remote-path"),
    ],
)
def test_resolve_target_names_the_value_that_is_missing(
    monkeypatch: pytest.MonkeyPatch, argument: str, env_name: str, flag: str
) -> None:
    values: dict[str, Any] = {"host": "example.invalid", "user": "deploy", "remote_path": ROOT}
    values[argument] = None
    for name in (UPLOAD_HOST_ENV, UPLOAD_USER_ENV, UPLOAD_PATH_ENV):
        monkeypatch.delenv(name, raising=False)

    with pytest.raises(WebappError) as raised:
        resolve_target(
            port=None,
            identity_file=None,
            known_hosts=None,
            accept_new_host_key=False,
            **values,
        )

    assert raised.value.code == "webapp-upload-target-invalid"
    assert flag in (raised.value.hint or "")
    assert env_name in (raised.value.hint or "")


def test_an_unparsable_env_port_is_refused(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv(UPLOAD_PORT_ENV, "not-a-port")

    with pytest.raises(WebappError) as raised:
        resolve_target(
            host="example.invalid",
            user="deploy",
            remote_path=ROOT,
            port=None,
            identity_file=None,
            known_hosts=None,
            accept_new_host_key=False,
        )

    assert raised.value.code == "webapp-upload-target-invalid"
    assert "not a port number" in str(raised.value)


def test_write_askpass_prints_only_the_password(tmp_path: Path) -> None:
    path = write_askpass(tmp_path)

    body = path.read_text(encoding="utf-8")
    assert stat.S_IMODE(path.stat().st_mode) == 0o700
    assert body.startswith("#!/bin/sh\n")
    assert body.count("\n") == 5
    assert f'${UPLOAD_PASSWORD_ENV}' in body
    assert "*password:*" in body
    assert "exit 1" in body


@pytest.mark.skipif(shutil.which("sh") is None, reason="requires a POSIX shell")
def test_the_askpass_helper_answers_only_a_password_prompt(tmp_path: Path) -> None:
    path = write_askpass(tmp_path)
    shell = shutil.which("sh") or "sh"
    env = {**os.environ, UPLOAD_PASSWORD_ENV: "hunter2"}

    answer = subprocess.run(
        [shell, str(path), "deploy@example.invalid's password: "],
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )
    question = subprocess.run(
        [shell, str(path), "Are you sure you want to continue connecting (yes/no)? "],
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )

    assert answer.returncode == 0
    assert answer.stdout == "hunter2\n"
    assert question.returncode != 0
    assert question.stdout == ""


def test_build_child_env_carries_the_askpass_contract(tmp_path: Path) -> None:
    askpass = write_askpass(tmp_path)

    env = build_child_env("hunter2", askpass)

    assert env["SSH_ASKPASS"] == str(askpass)
    assert env["SSH_ASKPASS_REQUIRE"] == "force"
    assert env[UPLOAD_PASSWORD_ENV] == "hunter2"


def test_build_child_env_is_unchanged_without_a_password() -> None:
    env = build_child_env(None, None)

    assert env == dict(os.environ)
    assert "SSH_ASKPASS" not in env
    assert "SSH_ASKPASS_REQUIRE" not in env


def test_redact_replaces_every_occurrence() -> None:
    assert redact("a hunter2 b hunter2", "hunter2") == "a *** b ***"
    assert redact("nothing to hide", None) == "nothing to hide"
    assert redact("nothing to hide", "") == "nothing to hide"


def test_password_auth_needs_a_detached_terminal(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(webapp_upload.sys, "platform", "linux")

    with pytest.raises(WebappError) as raised:
        require_password_support(use_setsid=False)

    assert raised.value.code == "webapp-upload-credentials-missing"
    assert "--identity-file" in (raised.value.hint or "")
    assert "SSH_ASKPASS_REQUIRE" in (raised.value.hint or "")


@pytest.mark.parametrize(
    ("platform", "setsid"),
    [("linux", True), ("darwin", False)],
)
def test_password_auth_is_allowed_when_askpass_can_be_driven(
    monkeypatch: pytest.MonkeyPatch, platform: str, setsid: bool
) -> None:
    monkeypatch.setattr(webapp_upload.sys, "platform", platform)

    require_password_support(use_setsid=setsid)



def _full_listing(plan: UploadPlan, *, sizes: dict[str, int] | None = None) -> dict[str, int]:
    """Return the listing a successful upload produces, with optional size overrides."""

    overrides = sizes or {}
    return {item.remote: overrides.get(item.remote, item.size) for item in plan.files}


def test_verify_remote_accepts_a_full_match(tmp_path: Path) -> None:
    plan = _plan(_build(tmp_path))

    verify_remote(plan, _full_listing(plan))


def test_verify_remote_names_a_file_whose_size_differs(tmp_path: Path) -> None:
    plan = _plan(_build(tmp_path))
    listing = _full_listing(plan, sizes={f"{ROOT}/index.html": 1})

    with pytest.raises(WebappError) as raised:
        verify_remote(plan, listing)

    assert raised.value.code == "webapp-upload-verify-mismatch"
    assert f"{ROOT}/index.html" in str(raised.value)
    assert "0 of 6 files are missing" in str(raised.value)
    assert "1 differ in size" in str(raised.value)


def test_verify_remote_counts_missing_files_and_shows_ten(tmp_path: Path) -> None:
    plan = _plan(_build(tmp_path))
    listing = _full_listing(plan)
    for item in plan.files[:2]:
        del listing[item.remote]

    with pytest.raises(WebappError) as raised:
        verify_remote(plan, listing)

    message = str(raised.value)
    assert "2 of 6 files are missing" in message
    assert plan.files[0].remote in message
    assert plan.files[1].remote in message


def test_verify_remote_truncates_a_long_list_of_offenders(tmp_path: Path) -> None:
    files = tuple(_upload_file(f"{ROOT}/asset-{index}.js") for index in range(12))
    plan = UploadPlan(
        target=_target(),
        files=files,
        directories=(ROOT,),
        manifest_path=tmp_path / "webapp-build.json",
    )

    with pytest.raises(WebappError) as raised:
        verify_remote(plan, {})

    assert "12 of 12 files are missing" in str(raised.value)
    assert "(+2 more)" in str(raised.value)


def test_no_public_probe_remains_in_the_module() -> None:
    source = inspect.getsource(webapp_upload)

    assert not hasattr(webapp_upload, "verify_public")
    assert "urllib" not in source
    assert "verify_public" not in source


def test_dry_run_returns_the_plan_without_a_transport(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    def explode(*_args: Any, **_kwargs: Any) -> Any:  # pragma: no cover - must not run
        raise AssertionError("a dry run must not start a process")

    monkeypatch.setattr(webapp_upload.sys, "platform", "linux")
    result = run_webapp_upload(
        source_dir=_build(tmp_path),
        target=_target(),
        password="hunter2",
        dry_run=True,
        run=explode,
        use_setsid=False,
    )

    assert result.dry_run is True
    assert result.file_count == 6
    assert result.byte_count == sum(item.size for item in result.plan.files)
    assert result.directories == 4
    assert result.pruned == ()
    assert result.verified is False
    assert result.checks == ("Dry run: nothing was transferred",)


def test_a_missing_manifest_names_the_directory(tmp_path: Path) -> None:
    with pytest.raises(WebappError) as raised:
        run_webapp_upload(source_dir=tmp_path, target=_target(), dry_run=True)

    assert raised.value.code == "webapp-upload-manifest-invalid"
    assert str(tmp_path) in str(raised.value)
    assert "mo webapp build" in (raised.value.hint or "")


def test_an_interrupted_transfer_carries_exit_code_130(tmp_path: Path) -> None:
    def interrupt(*_args: Any, **_kwargs: Any) -> Any:
        raise KeyboardInterrupt

    with pytest.raises(WebappError) as raised:
        run_webapp_upload(
            source_dir=_build(tmp_path), target=_target(), run=interrupt, use_setsid=False
        )

    error = raised.value
    assert error.code == "webapp-upload-interrupted"
    assert error.exit_code == 130
    assert "after 0 of 6 planned files started" in str(error)
    assert "index.html was not published" in str(error)


def test_an_interrupted_transfer_counts_the_files_it_started(tmp_path: Path) -> None:
    tree = _build(tmp_path)
    plan = _plan(tree)
    runner = FakeRunner(
        lines=tuple(f'sftp> put -p "/tmp/x" "{item.remote}"' for item in plan.files),
        error=KeyboardInterrupt(),
    )

    with pytest.raises(WebappError) as raised:
        run_webapp_upload(
            source_dir=tree, target=_target(), run=runner, use_setsid=False
        )

    error = raised.value
    assert error.code == "webapp-upload-interrupted"
    assert "after 6 of 6 planned files started" in str(error)
    assert "index.html was not published" in str(error)


@pytest.fixture()
def fake_sftp(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> dict[str, Path]:
    """Put the fake ``sftp`` first on ``PATH`` and return its log and listing files."""

    log = tmp_path / "sftp.log"
    listing = tmp_path / "listing.txt"
    monkeypatch.setenv("PATH", f"{FAKE_BIN}{os.pathsep}{os.environ['PATH']}")
    monkeypatch.setenv("FAKE_SFTP_LOG", str(log))
    monkeypatch.setenv("FAKE_SFTP_LISTING_FILE", str(listing))
    return {"log": log, "listing": listing}


def _write_listing(
    target_file: Path,
    plan: UploadPlan,
    *,
    sizes: dict[str, int] | None = None,
    extra: tuple[str, ...] = (),
) -> None:
    """Write the fake ``sftp`` listing: every planned file, plus *extra* stale paths."""

    overrides = sizes or {}
    lines = [
        f"{item.remote}|-rw-r--r-- 1 deploy deploy "
        f"{overrides.get(item.remote, item.size)} Nov 26 09:00 "
        f"{item.remote.rsplit('/', 1)[-1]}"
        for item in plan.files
    ]
    lines.extend(
        f"{path}|-rw-r--r-- 1 deploy deploy 4 Nov 26 09:00 {path.rsplit('/', 1)[-1]}"
        for path in extra
    )
    target_file.write_text("\n".join(lines) + "\n", encoding="utf-8")


def _log_text(log: Path) -> str:
    """Return the fake ``sftp`` log, or an empty string when it was never invoked."""

    return log.read_text(encoding="utf-8") if log.exists() else ""


def _logged(log: Path, prefix: str) -> list[str]:
    """Return the logged batch lines starting with *prefix*, in order."""

    return [line for line in _log_text(log).splitlines() if line.startswith(prefix)]


def _remote_paths(lines: list[str]) -> list[str]:
    """Return the remote path of each logged ``put -p`` line."""

    return [line.rsplit('" "', 1)[-1].strip('"') for line in lines]


def test_upload_publishes_in_publication_order(
    tmp_path: Path, fake_sftp: dict[str, Path]
) -> None:
    result = run_webapp_upload(source_dir=_build(tmp_path), target=_target())

    assert _remote_paths(_logged(fake_sftp["log"], "put -p ")) == [
        f"{ROOT}/assets/main-abc123.js",
        f"{ROOT}/html/locales/en.json",
        f"{ROOT}/privacy.html",
        f"{ROOT}/html/version.json",
        f"{ROOT}/webapp-build.json",
        f"{ROOT}/index.html",
    ]
    assert all("-o LogLevel=ERROR" in line for line in _logged(fake_sftp["log"], "ARGS "))
    assert result.pruned == ()
    assert result.verified is False
    assert result.checks == ()


def test_the_upload_reports_each_file_as_its_transfer_starts(
    tmp_path: Path, fake_sftp: dict[str, Path]
) -> None:
    tree = _build(tmp_path)
    plan = _plan(tree)
    seen: list[str] = []

    run_webapp_upload(source_dir=tree, target=_target(), progress=seen.append)

    assert seen[0].startswith(f"Uploading {len(plan.files)} files (")
    assert seen[0].endswith(f"to deploy@example.invalid:{ROOT}")
    assert seen[1:-1] == [
        f"[{index:>3}/{len(plan.files)}] {item.remote.removeprefix(f'{ROOT}/')}"
        for index, item in enumerate(plan.files, start=1)
    ]
    assert seen[-1].startswith(f"Uploaded {len(plan.files)} files (")
    assert seen[-1].endswith(" s")
    assert _remote_paths(_logged(fake_sftp["log"], "put -p "))[-1] == f"{ROOT}/index.html"


def test_a_silent_client_is_reported_as_elapsed_time_not_as_progress(tmp_path: Path) -> None:
    runner = FakeRunner(
        lines=(f'sftp> put -p "/tmp/dist/index.html" "{ROOT}/index.html"',), idle=(45.0,)
    )
    seen: list[str] = []

    run_webapp_upload(
        source_dir=_build(tmp_path), target=_target(), run=runner, progress=seen.append
    )

    assert "    still transferring index.html after 45 s" in seen


def test_a_client_that_never_started_is_reported_as_waiting(tmp_path: Path) -> None:
    runner = FakeRunner(idle=(15.0,))
    seen: list[str] = []

    run_webapp_upload(
        source_dir=_build(tmp_path), target=_target(), run=runner, progress=seen.append
    )

    waiting = [line for line in seen if "waiting for sftp" in line]
    assert len(waiting) == 1
    assert "after 15 s" in waiting[0]
    assert "no file has started yet" in waiting[0]
    assert not any("still transferring" in line for line in seen)


def test_verify_announces_itself_before_it_lists_the_host(
    tmp_path: Path, fake_sftp: dict[str, Path]
) -> None:
    tree = _build(tmp_path)
    _write_listing(fake_sftp["listing"], _plan(tree))
    seen: list[str] = []

    run_webapp_upload(source_dir=tree, target=_target(), verify=True, progress=seen.append)

    assert "Verifying the host against the manifest …" in seen
    assert seen[-1] == "Verifying the host against the manifest …"


def test_a_dry_run_reports_no_progress(tmp_path: Path) -> None:
    seen: list[str] = []

    run_webapp_upload(
        source_dir=_build(tmp_path), target=_target(), dry_run=True, progress=seen.append
    )

    assert seen == []


def test_upload_with_debug_traces_every_call_without_changing_the_transfer(
    tmp_path: Path, fake_sftp: dict[str, Path]
) -> None:
    tree = _build(tmp_path)
    plan = _plan(tree)
    _write_listing(fake_sftp["listing"], plan)
    seen: list[str] = []

    result = run_webapp_upload(
        source_dir=tree, target=_target(), verify=True, debug=True, report=seen.append
    )

    commands = [line for line in seen if line.startswith("sftp$ ")]
    assert len(commands) == 1 + len(plan.directories)
    assert all(" -v " in command for command in commands)
    puts = [line for line in seen if line.startswith("sftp< put -p ")]
    assert [line.rsplit('" "', 1)[-1].strip('"') for line in puts] == [
        item.remote for item in plan.files
    ]
    assert any(line.startswith("sftp> -rw-") for line in seen)
    assert "sftp exit 0" in seen
    assert result.verified is True
    assert _remote_paths(_logged(fake_sftp["log"], "put -p ")) == [
        item.remote for item in plan.files
    ]


def test_a_dry_run_with_debug_shows_the_batch_and_starts_no_client(
    tmp_path: Path, fake_sftp: dict[str, Path]
) -> None:
    tree = _build(tmp_path)
    seen: list[str] = []

    result = run_webapp_upload(
        source_dir=tree, target=_target(), dry_run=True, debug=True, report=seen.append
    )

    assert result.dry_run is True
    assert seen[0] == "sftp$ (dry run: no client is started)"
    assert [line for line in seen if line.startswith("sftp< put -p ")][-1].endswith('index.html"')
    assert _log_text(fake_sftp["log"]) == ""


@pytest.mark.parametrize("root", ["/", "."])
def test_upload_into_the_login_directory_publishes_index_html_last(
    tmp_path: Path, fake_sftp: dict[str, Path], root: str
) -> None:
    tree = _build(tmp_path)
    _write_listing(fake_sftp["listing"], _plan(tree, root))

    result = run_webapp_upload(source_dir=tree, target=_target(remote_path=root), verify=True)

    assert result.verified is True
    assert _remote_paths(_logged(fake_sftp["log"], "put -p "))[-1] == _under(root, "index.html")
    assert f'-mkdir "{root}"' not in _log_text(fake_sftp["log"])
    assert result.pruned == ()


def test_prune_at_the_login_directory_keeps_what_the_build_does_not_own(
    tmp_path: Path, fake_sftp: dict[str, Path]
) -> None:
    tree = _build(tmp_path)
    _write_listing(
        fake_sftp["listing"],
        _plan(tree, "."),
        extra=("./assets/old-build.js", "./robots.txt"),
    )

    result = run_webapp_upload(
        source_dir=tree, target=_target(remote_path="."), prune=True, assume_yes=True
    )

    assert result.pruned == ("./assets/old-build.js",)
    assert _logged(fake_sftp["log"], "-rm ") == ['-rm "./assets/old-build.js"']


def test_upload_verifies_the_host_against_the_manifest(
    tmp_path: Path, fake_sftp: dict[str, Path]
) -> None:
    tree = _build(tmp_path)
    _write_listing(fake_sftp["listing"], _plan(tree))

    result = run_webapp_upload(source_dir=tree, target=_target(), verify=True)

    assert result.verified is True
    assert result.checks == ("Files: 6 of 6 match the manifest",)


def test_upload_verification_names_a_size_that_does_not_match(
    tmp_path: Path, fake_sftp: dict[str, Path]
) -> None:
    tree = _build(tmp_path)
    _write_listing(
        fake_sftp["listing"], _plan(tree), sizes={f"{ROOT}/index.html": 3}
    )

    with pytest.raises(WebappError) as raised:
        run_webapp_upload(source_dir=tree, target=_target(), verify=True)

    assert raised.value.code == "webapp-upload-verify-mismatch"
    assert f"{ROOT}/index.html" in str(raised.value)



def test_a_connect_failure_is_coded_and_quoted(
    tmp_path: Path, fake_sftp: dict[str, Path], monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("FAKE_SFTP_EXIT", "255")
    monkeypatch.setenv("FAKE_SFTP_STDERR", "deploy@example.invalid: Permission denied (publickey).")

    with pytest.raises(WebappError) as raised:
        run_webapp_upload(source_dir=_build(tmp_path), target=_target())

    assert raised.value.code == "webapp-upload-connect-failed"
    assert raised.value.exit_code == 1
    assert "Permission denied (publickey)." in str(raised.value)


def test_prune_removes_exactly_the_files_the_manifest_does_not_list(
    tmp_path: Path, fake_sftp: dict[str, Path]
) -> None:
    tree = _build(tmp_path)
    _write_listing(
        fake_sftp["listing"],
        _plan(tree),
        extra=(f"{ROOT}/old.html", f"{ROOT}/assets/stale.js"),
    )

    result = run_webapp_upload(
        source_dir=tree, target=_target(), prune=True, assume_yes=True
    )

    assert result.pruned == (f"{ROOT}/assets/stale.js", f"{ROOT}/old.html")
    assert result.checks == ("Prune: removed 2 stale files",)
    assert _logged(fake_sftp["log"], "-rm ") == [
        f'-rm "{ROOT}/assets/stale.js"',
        f'-rm "{ROOT}/old.html"',
    ]
    text = _log_text(fake_sftp["log"])
    assert text.rindex("put -p ") < text.index("-rm ")


def test_prune_can_be_declined(tmp_path: Path, fake_sftp: dict[str, Path]) -> None:
    tree = _build(tmp_path)
    _write_listing(fake_sftp["listing"], _plan(tree), extra=(f"{ROOT}/old.html",))
    asked: list[str] = []

    def decline(question: str) -> bool:
        asked.append(question)
        return False

    result = run_webapp_upload(source_dir=tree, target=_target(), prune=True, confirm=decline)

    assert asked == ["Delete 1 stale remote file(s)?"]
    assert result.pruned == ()
    assert result.checks == ("Prune: 1 stale files kept (needs --yes or a confirmation)",)
    assert _logged(fake_sftp["log"], "-rm ") == []


def test_prune_without_a_confirmation_keeps_the_files(
    tmp_path: Path, fake_sftp: dict[str, Path]
) -> None:
    tree = _build(tmp_path)
    _write_listing(fake_sftp["listing"], _plan(tree), extra=(f"{ROOT}/old.html",))

    result = run_webapp_upload(source_dir=tree, target=_target(), prune=True)

    assert result.pruned == ()
    assert "stale files kept" in result.checks[0]
    assert _logged(fake_sftp["log"], "-rm ") == []


def test_prune_refuses_to_remove_the_version_document(
    tmp_path: Path, fake_sftp: dict[str, Path]
) -> None:
    tree = _build(tmp_path)
    document = _manifest(tree)
    document["files"] = [
        entry for entry in document["files"] if entry["path"] != "html/version.json"
    ]
    webapp_manifest.write_manifest(tree, document)
    _write_listing(
        fake_sftp["listing"], _plan(tree), extra=(f"{ROOT}/html/version.json",)
    )

    with pytest.raises(WebappError) as raised:
        run_webapp_upload(
            source_dir=tree, target=_target(), prune=True, assume_yes=True
        )

    assert raised.value.code == "webapp-upload-prune-unsafe"
    assert "html/version.json" in str(raised.value)
    assert _logged(fake_sftp["log"], "put -p ") == []


def test_prune_at_the_login_directory_still_refuses_the_version_document(
    tmp_path: Path, fake_sftp: dict[str, Path]
) -> None:
    tree = _build(tmp_path)
    document = _manifest(tree)
    document["files"] = [
        entry for entry in document["files"] if entry["path"] != "html/version.json"
    ]
    webapp_manifest.write_manifest(tree, document)
    _write_listing(fake_sftp["listing"], _plan(tree, "."), extra=("./html/version.json",))

    with pytest.raises(WebappError) as raised:
        run_webapp_upload(
            source_dir=tree, target=_target(remote_path="."), prune=True, assume_yes=True
        )

    assert raised.value.code == "webapp-upload-prune-unsafe"
    assert "html/version.json" in str(raised.value)


def test_a_dry_run_never_invokes_the_transport(
    tmp_path: Path, fake_sftp: dict[str, Path]
) -> None:
    result = run_webapp_upload(source_dir=_build(tmp_path), target=_target(), dry_run=True)

    assert result.dry_run is True
    assert fake_sftp["log"].exists() is False


def test_the_password_never_reaches_a_message(
    tmp_path: Path, fake_sftp: dict[str, Path], monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("FAKE_SFTP_EXIT", "255")
    monkeypatch.setenv("FAKE_SFTP_STDERR", "password hunter2 rejected")
    # Forcing the macOS branch keeps the test independent of whether `setsid` is installed; the
    # fake `sftp` is then spawned directly, and it records the environment it received.
    monkeypatch.setattr(webapp_upload.sys, "platform", "darwin")

    with pytest.raises(WebappError) as raised:
        run_webapp_upload(
            source_dir=_build(tmp_path), target=_target(), password="hunter2"
        )

    assert "hunter2" not in str(raised.value)
    assert "*** rejected" in str(raised.value)
    assert "PASSWORD hunter2" in _log_text(fake_sftp["log"])

