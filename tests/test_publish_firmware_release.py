"""Tests for ``tools/publish_firmware_release.py`` (the one-command firmware release).

Every case drives :func:`...publish_firmware_release.main` from a temporary
workspace holding the in-tree ``release.json`` and ``boards.json`` and replaces
the module's ``_run`` helper with a fake runner, so no test touches a repository,
a network or a toolchain. The fake build writes real images and sidecars into
the firmware directory and the index generator runs for real, so the release
directory, its generated documents and the gates are exercised against real
bytes.
"""

from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path

import pytest
from tools import publish_firmware_release as publisher

from micro_otter.tools.firmware_compile.firmware_package import FirmwarePackageError

REPO_ROOT = Path(__file__).resolve().parents[1]
RELEASE_JSON = REPO_ROOT / "src/micro_otter/nodes/device/firmware/release.json"
BOARDS_JSON = REPO_ROOT / "src/micro_otter/nodes/device/firmware/boards.json"
MANIFEST_RELATIVE = Path("src/micro_otter/nodes/device/firmware/release.json")
CATALOG_RELATIVE = Path("src/micro_otter/nodes/device/firmware/boards.json")

HEAD = "0" * 40
"""Commit the checkout stands on in every fixture."""

OTHER_COMMIT = "1" * 40
"""A different commit, used for the tag-moved cases."""

REMOTE = "https://github.com/dodeka12/micro-otter.git"
"""Origin URL the base-URL derivation is tested against."""

BASE_VERSION = str(json.loads(RELEASE_JSON.read_text(encoding="utf-8"))["releaseVersion"])
"""Firmware version the in-tree release manifest names; every fixture is built at it."""

TAG = f"firmware-v{BASE_VERSION}"
"""Release tag carrying the version the in-tree release manifest names."""

CONTENT_HASH = "0123456789ab"


def _completed(
    returncode: int = 0, stdout: str = "", stderr: str = ""
) -> subprocess.CompletedProcess[str]:
    """Return a finished-process stand-in with the given streams."""

    return subprocess.CompletedProcess(args=[], returncode=returncode, stdout=stdout, stderr=stderr)


def _image_name(slug: str, version: str) -> str:
    """Return the published filename for *slug* at *version*."""

    return f"1.26.0-{slug}-general-{version}-{CONTENT_HASH}.bin"


def _write_image(
    directory: Path,
    slug: str,
    *,
    version: str = BASE_VERSION,
    sidecar_version: str | None = None,
    components: bool = False,
) -> Path:
    """Write one image and its sidecar into *directory* and return the image path."""

    directory.mkdir(parents=True, exist_ok=True)
    image = directory / _image_name(slug, version)
    image.write_bytes(f"firmware:{slug}:{version}".encode())
    named = sidecar_version or version
    payload = {
        "schemaVersion": 2,
        "slug": slug,
        "runtime": {"id": "general"},
        "runtimeFirmwareVersion": named,
        "version": {
            "version": named,
            "baseVersion": named,
            "channel": "release",
            "versionSource": "tag",
        },
        "embeddedPackages": {"core": "1.29.0"},
        "addonPackages": {},
    }
    if components:
        payload["provenance"] = {
            "platformName": "ESP-IDF",
            "platformVersion": "5.5.2",
            "components": [
                {
                    "name": "esp-idf",
                    "version": "5.5.2",
                    "license": "Apache-2.0",
                    "covers": "platform",
                },
                {
                    "name": "micropython",
                    "version": "1.29.0",
                    "license": "MIT",
                    "covers": "interpreter",
                },
            ],
        }
    image.with_suffix(".manifest.json").write_text(json.dumps(payload), encoding="utf-8")
    return image


class FakeRunner:
    """Records every command and answers the ``git``, ``uv`` and ``gh`` calls of a run.

    The index generator call is forwarded to a real subprocess, so the release
    directory holds documents produced by the real generator; every other
    program is answered here.

    Attributes:
        commands: Every argument vector in call order.
        envs: The ``env`` mapping of every call (``None`` when inherited).
        switched_to: Tag ``git switch --detach`` was called with.
        gh_created: Tag ``gh release create`` was called with.
        gh_viewed: Whether ``gh release view`` ran.
    """

    def __init__(
        self,
        *,
        dirty: str = "",
        tag_exists: bool = True,
        tag_commit: str = HEAD,
        tag_on_origin: bool = True,
        remote: str = REMOTE,
        release_exists: bool = False,
        build_exit: int = 0,
        build_version: str = BASE_VERSION,
        sidecar_version: str | None = None,
        sidecar_components: bool = False,
        fail_board: str | None = None,
        create_exit: int = 0,
    ) -> None:
        """Start a runner answering the given fixture state.

        ``tag_exists`` is the local tag; ``tag_on_origin`` answers ``git fetch
        origin tag`` when the local tag is absent, so ``tag_exists=False`` with
        ``tag_on_origin=True`` is a fresh clone of a tagged merge.
        """

        self.dirty = dirty
        self.tag_exists = tag_exists
        self.tag_commit = tag_commit
        self.tag_on_origin = tag_on_origin
        self.remote = remote
        self.release_exists = release_exists
        self.build_exit = build_exit
        self.build_version = build_version
        self.sidecar_version = sidecar_version
        self.sidecar_components = sidecar_components
        self.fail_board = fail_board
        self.create_exit = create_exit
        self.commands: list[list[str]] = []
        self.envs: list[dict[str, str] | None] = []
        self.captures: list[bool] = []
        self.switched_to: str | None = None
        self.gh_created: str | None = None
        self.gh_viewed = False

    def __call__(
        self,
        args: list[str] | tuple[str, ...],
        *,
        cwd: Path | None = None,
        env: dict[str, str] | None = None,
        capture: bool = True,
    ) -> subprocess.CompletedProcess[str]:
        """Record the command and answer it like the real program would."""

        command = [str(item) for item in args]
        self.commands.append(command)
        self.envs.append(dict(env) if env is not None else None)
        self.captures.append(capture)
        program = command[0]
        if program == "git":
            return self._git(command[1:])
        if program == "uv":
            return self._build(command, env)
        if program == "gh":
            return self._gh(command[1:])
        return subprocess.run(
            command, cwd=str(cwd) if cwd else None, capture_output=True, text=True, check=False
        )

    def _git(self, words: list[str]) -> subprocess.CompletedProcess[str]:
        """Answer one ``git`` invocation."""

        if words[:2] == ["status", "--porcelain"]:
            return _completed(stdout=self.dirty)
        if words[0] == "rev-list":
            if not self.tag_exists:
                return _completed(returncode=1, stderr="unknown revision")
            return _completed(stdout=f"{self.tag_commit}\n")
        if words == ["rev-parse", "HEAD"]:
            return _completed(stdout=f"{HEAD}\n")
        if words[:2] == ["remote", "get-url"]:
            return _completed(stdout=f"{self.remote}\n")
        if words[0] == "fetch":
            if not self.tag_on_origin:
                return _completed(returncode=1, stderr="couldn't find remote ref")
            self.tag_exists = True
            self.tag_commit = HEAD
            return _completed()
        if words[:2] == ["switch", "--detach"]:
            self.switched_to = words[2]
            return _completed()
        return _completed()

    def _build(
        self, command: list[str], env: dict[str, str] | None
    ) -> subprocess.CompletedProcess[str]:
        """Write the board's image and sidecar into the build environment's publish root.

        The build receives the catalog board *name* (``ESP32_GENERIC_S3``) and the image
        it writes is named by the lowercase slug, as the real build names it.
        """

        assert env is not None  # the build always gets an explicit environment
        board_name = command[command.index("--board") + 1]
        slug = board_name.lower()
        exit_code = self.build_exit if self.fail_board in (None, slug) else 0
        if exit_code == 0:
            _write_image(
                Path(env["MICRO_OTTER_FIRMWARE_DIR"]),
                slug,
                version=self.build_version,
                sidecar_version=self.sidecar_version,
                components=self.sidecar_components,
            )
        return _completed(returncode=exit_code, stderr="build failed")

    def _gh(self, words: list[str]) -> subprocess.CompletedProcess[str]:
        """Answer one ``gh`` invocation."""

        if words[:2] == ["release", "view"]:
            self.gh_viewed = True
            return _completed(returncode=0 if self.release_exists else 1)
        if words[:2] == ["release", "create"]:
            self.gh_created = words[2]
            if self.create_exit:
                return _completed(returncode=self.create_exit, stderr="gh: upload failed")
        return _completed()

    def programs(self) -> list[str]:
        """Return the program of every recorded command."""

        return [command[0] for command in self.commands]


@pytest.fixture
def workspace(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """Return a temporary checkout holding the in-tree release manifest and catalog."""

    for relative, source in (
        (MANIFEST_RELATIVE, RELEASE_JSON),
        (CATALOG_RELATIVE, BOARDS_JSON),
    ):
        target = tmp_path / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(source, target)
    monkeypatch.chdir(tmp_path)
    return tmp_path


def _invoke(
    monkeypatch: pytest.MonkeyPatch,
    runner: FakeRunner,
    capsys: pytest.CaptureFixture[str],
    *extra: str,
) -> tuple[int, str, str]:
    """Run ``main`` with *runner* installed and return ``(code, stdout, stderr)``."""

    monkeypatch.setattr(publisher, "_run", runner)
    code = publisher.main(list(extra))
    captured = capsys.readouterr()
    return code, captured.out, captured.err


def _assert_no_git_writes(runner: FakeRunner) -> None:
    """Fail when the run created, pushed or inspected a tag on a remote."""

    forbidden = [
        command
        for command in runner.commands
        if command[:2] in (["git", "tag"], ["git", "push"], ["git", "ls-remote"])
    ]
    assert forbidden == [], f"the script must never create or push a tag: {forbidden}"


def _catalog_boards(workspace: Path) -> list[dict[str, str]]:
    """Return the catalog's ``slug``/``name`` pairs, in catalog order."""

    payload = json.loads((workspace / CATALOG_RELATIVE).read_text(encoding="utf-8"))
    return [{"slug": entry["slug"], "name": entry["name"]} for entry in payload["boards"]]


def _catalog_slugs(workspace: Path) -> list[str]:
    """Return the board slugs the in-tree catalog lists, in catalog order."""

    return [board["slug"] for board in _catalog_boards(workspace)]


def _built_boards(runner: FakeRunner) -> list[str]:
    """Return the ``--board`` argument of every build command *runner* recorded."""

    return [
        command[command.index("--board") + 1]
        for command in runner.commands
        if command[:2] == ["uv", "run"]
    ]


def _release_dir(workspace: Path) -> Path:
    """Return the release directory for *workspace*."""

    return workspace / "dist" / f"release-{BASE_VERSION}"


def test_help_lists_every_documented_option(capsys: pytest.CaptureFixture[str]) -> None:
    """``--help`` exits ``0`` and names every option the pages quote."""

    with pytest.raises(SystemExit) as excinfo:
        publisher.main(["--help"])

    assert excinfo.value.code == 0
    output = capsys.readouterr().out
    for option in (
        "--tag",
        "--checkout",
        "--skip-build",
        "--firmware-dir",
        "--release-dir",
        "--base-url",
        "--dry-run",
    ):
        assert option in output


def test_full_run_builds_every_board_and_creates_the_release(
    workspace: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """One run builds every catalog board, collects five documents per board and publishes."""

    runner = FakeRunner(tag_exists=False)
    code, out, err = _invoke(monkeypatch, runner, capsys)

    assert code == 0, err
    slugs = _catalog_slugs(workspace)
    assert _built_boards(runner) == [board["name"] for board in _catalog_boards(workspace)]

    release_dir = _release_dir(workspace)
    names = sorted(path.name for path in release_dir.iterdir())
    for slug in slugs:
        stem = f"1.26.0-{slug}-general-{BASE_VERSION}-{CONTENT_HASH}"
        assert f"{stem}.bin" in names
        assert f"{stem}.manifest.json" in names
        assert f"{stem}.firmware.zip" in names
    assert {"index.json", "release-notes.md", "NOTICES.md"} <= set(names)

    index = json.loads((release_dir / "index.json").read_text(encoding="utf-8"))
    assert index["release"]["version"] == BASE_VERSION
    for entry in index["firmware"]:
        assert entry["url"].startswith(
            f"https://github.com/dodeka12/micro-otter/releases/download/{TAG}/"
        )

    _assert_no_git_writes(runner)
    assert runner.gh_created == TAG
    create = next(c for c in runner.commands if c[:3] == ["gh", "release", "create"])
    assert "--verify-tag" in create
    assert "--latest=false" in create
    assert str(release_dir / "release-notes.md") in create
    assert str(release_dir / "NOTICES.md") in create
    assert "Remaining manual step:" in out
    assert "releasedAtUtc" not in out


def test_builds_each_board_by_its_catalog_name_not_its_slug(
    workspace: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """``--board`` receives the catalog name: a slug is no board the toolchain knows."""

    boards = _catalog_boards(workspace)
    misnamed = [board for board in boards if board["name"] != board["slug"]]
    runner = FakeRunner(tag_exists=False)
    code, _, err = _invoke(monkeypatch, runner, capsys)

    assert code == 0, err
    assert misnamed, "the catalog must hold a board whose name differs from its slug"
    built = _built_boards(runner)
    assert built == [board["name"] for board in boards]
    assert not [board for board in misnamed if board["slug"] in built]


def test_export_writes_one_package_per_board(
    workspace: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """Each selected image is exported exactly once into the release directory."""

    runner = FakeRunner()
    code, _, err = _invoke(monkeypatch, runner, capsys)

    assert code == 0, err
    packages = sorted(_release_dir(workspace).glob("*.firmware.zip"))
    assert [path.name for path in packages] == sorted(
        f"1.26.0-{slug}-general-{BASE_VERSION}-{CONTENT_HASH}.firmware.zip"
        for slug in _catalog_slugs(workspace)
    )


def test_build_requests_compiled_mpy_packaging_mode(
    workspace: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """Every board build asks for compiled modules instead of frozen sources."""

    runner = FakeRunner()
    code, _, err = _invoke(monkeypatch, runner, capsys)

    assert code == 0, err
    builds = [command for command in runner.commands if command[:2] == ["uv", "run"]]
    assert builds
    for command in builds:
        mode_index = command.index("--module-packaging-mode")
        assert command[mode_index + 1] == "compiled-mpy"


def test_build_environment_is_pinned_to_the_release_directory(
    workspace: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """The build writes into ``--firmware-dir`` and ignores a version override in the shell."""

    monkeypatch.setenv("MICRO_OTTER_FIRMWARE_VERSION", "9.9.9")
    runner = FakeRunner()
    code, _, err = _invoke(
        monkeypatch, runner, capsys, "--firmware-dir", str(workspace / "work-fw")
    )

    assert code == 0, err
    build_envs = [
        env
        for command, env in zip(runner.commands, runner.envs, strict=True)
        if command[:2] == ["uv", "run"]
    ]
    assert build_envs
    for env in build_envs:
        assert env is not None
        assert env["MICRO_OTTER_FIRMWARE_DIR"] == str(workspace / "work-fw")
        assert "MICRO_OTTER_FIRMWARE_VERSION" not in env


def test_dry_run_performs_no_gh_call(
    workspace: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """A dry run does the local work and only prints the ``gh`` command."""

    runner = FakeRunner()
    code, out, err = _invoke(monkeypatch, runner, capsys, "--dry-run")

    assert code == 0, err
    _assert_no_git_writes(runner)
    assert runner.gh_created is None
    assert not runner.gh_viewed
    assert "gh" not in runner.programs()
    assert "dry-run: gh release create" in out
    assert "git tag" not in out
    assert "git push" not in out
    # The local steps still produced the release directory.
    assert (_release_dir(workspace) / "index.json").is_file()


def test_skip_build_reuses_the_images_in_the_publish_root(
    workspace: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """``--skip-build`` publishes images that are already in ``--firmware-dir``."""

    firmware_dir = workspace / "prebuilt"
    for slug in _catalog_slugs(workspace):
        _write_image(firmware_dir, slug)

    runner = FakeRunner()
    code, _, err = _invoke(
        monkeypatch,
        runner,
        capsys,
        "--skip-build",
        "--firmware-dir",
        str(firmware_dir),
        "--base-url",
        f"https://example.invalid/{TAG}",
    )

    assert code == 0, err
    assert "uv" not in runner.programs()
    assert runner.gh_created == TAG


def test_checkout_detaches_at_the_existing_tag(
    workspace: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """``--checkout`` switches the checkout to the tag before building."""

    runner = FakeRunner()
    code, _, err = _invoke(monkeypatch, runner, capsys, "--checkout")

    assert code == 0, err
    assert runner.switched_to == TAG
    _assert_no_git_writes(runner)
    switches = [c for c in runner.commands if c[:3] == ["git", "switch", "--detach"]]
    assert len(switches) == 1
    assert not any(c[:2] == ["git", "fetch"] for c in runner.commands)


@pytest.mark.parametrize(
    ("remote", "expected"),
    [
        (
            "https://github.com/dodeka12/micro-otter.git",
            f"https://github.com/dodeka12/micro-otter/releases/download/{TAG}",
        ),
        (
            "https://github.com/dodeka12/micro-otter",
            f"https://github.com/dodeka12/micro-otter/releases/download/{TAG}",
        ),
        (
            "git@github.com:dodeka12/micro-otter.git",
            f"https://github.com/dodeka12/micro-otter/releases/download/{TAG}",
        ),
        (
            "ssh://git@github.com/dodeka12/micro-otter.git",
            f"https://github.com/dodeka12/micro-otter/releases/download/{TAG}",
        ),
        ("https://gitlab.com/dodeka12/micro-otter.git", None),
        ("", None),
    ],
)
def test_parse_remote_base_url(remote: str, expected: str | None) -> None:
    """Only a GitHub remote yields a release download URL."""

    assert publisher.parse_remote_base_url(remote, TAG) == expected


def test_dirty_tree_is_refused_before_anything_else(
    workspace: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """An uncommitted change stops the run at the very first command."""

    runner = FakeRunner(dirty=" M src/micro_otter/app.py\n")
    code, _, err = _invoke(monkeypatch, runner, capsys)

    assert code == 1
    assert publisher.CODE_DIRTY_TREE in err
    assert "src/micro_otter/app.py" in err
    assert runner.commands[-1] == ["git", "status", "--porcelain"]
    assert "uv" not in runner.programs()
    assert "gh" not in runner.programs()


def test_tag_outside_the_firmware_space_is_refused(
    workspace: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """A plain ``v*`` tag is refused: it would rewrite the Python package version."""

    runner = FakeRunner()
    code, _, err = _invoke(monkeypatch, runner, capsys, "--tag", "v1.0.0")

    assert code == 1
    assert publisher.CODE_TAG_PREFIX in err
    assert runner.commands == []


def test_tag_that_disagrees_with_release_json_is_refused(
    workspace: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """The tag and ``release.json`` must quote the same version."""

    runner = FakeRunner()
    code, _, err = _invoke(monkeypatch, runner, capsys, "--tag", "firmware-v9.9.9")

    assert code == 1
    assert publisher.CODE_MANIFEST_MISMATCH in err
    assert TAG in err


def test_tag_at_another_commit_is_refused(
    workspace: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """HEAD must stand at the tag's commit, because the image is built from HEAD."""

    runner = FakeRunner(tag_commit=OTHER_COMMIT)
    code, _, err = _invoke(monkeypatch, runner, capsys)

    assert code == 1
    assert publisher.CODE_TAG_MOVED in err
    assert "--checkout" in err
    assert "uv" not in runner.programs()
    assert "gh" not in runner.programs()


def test_tag_on_origin_is_fetched_when_missing_locally(
    workspace: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """A fresh clone fetches the tag the merge workflow minted on origin."""

    runner = FakeRunner(tag_exists=False, tag_on_origin=True)
    code, _, err = _invoke(monkeypatch, runner, capsys)

    assert code == 0, err
    fetched = [c for c in runner.commands if c[:2] == ["git", "fetch"]]
    assert fetched == [["git", "fetch", "origin", "tag", TAG]]
    assert runner.switched_to is None
    assert "uv" in runner.programs()
    assert runner.gh_created == TAG


def test_missing_tag_everywhere_is_refused(
    workspace: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """Without the tag anywhere the run refuses instead of building a ``-dev`` image."""

    runner = FakeRunner(tag_exists=False, tag_on_origin=False)
    code, _, err = _invoke(monkeypatch, runner, capsys)

    assert code == 1
    assert publisher.CODE_TAG_MISSING in err
    assert "uv" not in runner.programs()
    assert "gh" not in runner.programs()
    assert not _release_dir(workspace).exists()


def test_missing_tag_cannot_be_checked_out(
    workspace: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """``--checkout`` refuses a tag that exists neither locally nor on origin."""

    runner = FakeRunner(tag_exists=False, tag_on_origin=False)
    code, _, err = _invoke(monkeypatch, runner, capsys, "--checkout")

    assert code == 1
    assert publisher.CODE_TAG_MISSING in err
    assert runner.switched_to is None


def test_catalog_without_boards_is_refused(
    workspace: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """A catalog listing no board has nothing to release."""

    (workspace / CATALOG_RELATIVE).write_text(
        json.dumps({"schemaVersion": 2, "boards": []}), encoding="utf-8"
    )
    runner = FakeRunner()
    code, _, err = _invoke(monkeypatch, runner, capsys)

    assert code == 1
    assert publisher.CODE_NO_BOARDS in err
    assert "uv" not in runner.programs()
    assert "gh" not in runner.programs()


def test_failed_build_is_refused(
    workspace: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """A non-zero build exit names the board that failed."""

    runner = FakeRunner(build_exit=1)
    code, _, err = _invoke(monkeypatch, runner, capsys)

    assert code == 1
    assert publisher.CODE_BUILD_FAILED in err
    assert _catalog_slugs(workspace)[0] in err
    assert "gh" not in runner.programs()


def test_board_without_an_image_is_refused(
    workspace: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """``--skip-build`` on an empty publish root names the missing board."""

    runner = FakeRunner()
    code, _, err = _invoke(
        monkeypatch,
        runner,
        capsys,
        "--skip-build",
        "--firmware-dir",
        str(workspace / "empty"),
    )

    assert code == 1
    assert publisher.CODE_IMAGE_MISSING in err
    assert _catalog_slugs(workspace)[0] in err
    _assert_no_git_writes(runner)


def test_failed_package_export_is_refused(
    workspace: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """A package exporter that refuses leaves the run refused with its code named."""

    def _refuse(image: Path, *, destination_dir: Path, force: bool) -> Path:
        """Fail the export the way the package layer does."""

        raise FirmwarePackageError("no space left on device", code="firmware-package-invalid")

    monkeypatch.setattr(publisher, "export_firmware_package_to_directory", _refuse)
    runner = FakeRunner()
    code, _, err = _invoke(monkeypatch, runner, capsys)

    assert code == 1
    assert publisher.CODE_EXPORT_FAILED in err
    _assert_no_git_writes(runner)


def test_refused_index_generation_is_reported(
    workspace: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """A stray image the generator refuses stops the run as ``index-failed``."""

    release_dir = _release_dir(workspace)
    release_dir.mkdir(parents=True, exist_ok=True)
    (release_dir / "1.26.0-esp32-general-0.9.0-aaaaaaaaaaaa.bin").write_bytes(b"stale")
    runner = FakeRunner()
    code, _, err = _invoke(monkeypatch, runner, capsys)

    assert code == 1
    assert publisher.CODE_INDEX_FAILED in err
    assert "release-index-" in err
    _assert_no_git_writes(runner)


def test_dev_artifact_in_the_release_directory_is_refused(
    workspace: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """A stale ``-dev`` sidecar copied into the directory stops the release."""

    release_dir = _release_dir(workspace)
    release_dir.mkdir(parents=True, exist_ok=True)
    stray = release_dir / f"1.26.0-esp32-general-{BASE_VERSION}-dev.1.manifest.json"
    stray.write_text("{}", encoding="utf-8")
    runner = FakeRunner()
    code, _, err = _invoke(monkeypatch, runner, capsys)

    assert code == 1
    assert publisher.CODE_DEV_ARTIFACT in err
    assert stray.name in err
    _assert_no_git_writes(runner)


def test_stray_release_file_is_refused(
    workspace: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """A file that belongs to no board and no generated document is refused."""

    release_dir = _release_dir(workspace)
    release_dir.mkdir(parents=True, exist_ok=True)
    stray = release_dir / "notes.txt"
    stray.write_text("from an earlier attempt", encoding="utf-8")
    runner = FakeRunner()
    code, _, err = _invoke(monkeypatch, runner, capsys)

    assert code == 1
    assert publisher.CODE_UNEXPECTED_FILE in err
    assert "notes.txt" in err
    _assert_no_git_writes(runner)


def test_sidecar_naming_another_version_is_refused(
    workspace: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """An image whose sidecar describes an earlier build is refused before publishing."""

    runner = FakeRunner(sidecar_version="0.9.0")
    code, _, err = _invoke(monkeypatch, runner, capsys)

    assert code == 1
    assert publisher.CODE_VERSION_MISMATCH in err
    assert "0.9.0" in err
    _assert_no_git_writes(runner)


def test_incomplete_notices_refuse_the_release(
    workspace: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """A release without its generated notice is refused before the push."""

    monkeypatch.setattr(publisher, "_run_index_generator", lambda request: None)
    runner = FakeRunner()
    code, _, err = _invoke(monkeypatch, runner, capsys)

    assert code == 1
    assert publisher.CODE_NOTICES_INCOMPLETE in err
    _assert_no_git_writes(runner)


def test_notices_with_recorded_components_pass_the_gate(
    workspace: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """The recorded-components table in ``NOTICES.md`` is no licence record per image."""

    runner = FakeRunner(tag_exists=False, sidecar_components=True)
    code, _, err = _invoke(monkeypatch, runner, capsys)

    assert code == 0, err
    notices = (_release_dir(workspace) / "NOTICES.md").read_text(encoding="utf-8")
    assert "## Recorded components" in notices
    table_rows = [line for line in notices.splitlines() if line.startswith("| ")]
    assert len(table_rows) > len(_catalog_slugs(workspace)) + 2


def test_short_image_table_refuses_the_release_even_with_components(
    workspace: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """One missing image row is refused whatever the components table holds."""

    original = publisher._run_index_generator

    def _drop_one_image_row(request: object) -> None:
        """Run the real index generator, then remove one row from its image table."""

        original(request)
        notices = request.release_dir / "NOTICES.md"
        lines = notices.read_text(encoding="utf-8").splitlines()
        inside_images = False
        for index, line in enumerate(lines):
            if line.startswith("## "):
                inside_images = line.strip() == "## Images"
                continue
            if inside_images and line.startswith("| ") and not line.startswith("| ---"):
                if line.startswith("| Board"):
                    continue
                del lines[index]
                break
        notices.write_text("\n".join(lines) + "\n", encoding="utf-8")

    monkeypatch.setattr(publisher, "_run_index_generator", _drop_one_image_row)
    runner = FakeRunner(tag_exists=False, sidecar_components=True)
    code, _, err = _invoke(monkeypatch, runner, capsys)

    assert code == 1
    assert publisher.CODE_NOTICES_INCOMPLETE in err
    assert "lists 2 image(s), expected 3" in err
    _assert_no_git_writes(runner)


def test_non_github_remote_is_refused(
    workspace: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """An origin the base URL cannot be derived from asks for ``--base-url``."""

    runner = FakeRunner(remote="https://gitlab.com/dodeka12/micro-otter.git")
    code, _, err = _invoke(monkeypatch, runner, capsys)

    assert code == 1
    assert publisher.CODE_REMOTE_UNRECOGNISED in err
    assert "--base-url" in err


def test_existing_release_is_refused(
    workspace: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """A tag that already carries a GitHub Release is not released twice."""

    runner = FakeRunner(release_exists=True)
    code, _, err = _invoke(monkeypatch, runner, capsys)

    assert code == 1
    assert publisher.CODE_RELEASE_EXISTS in err
    assert runner.gh_created is None


def test_failed_release_creation_leaves_the_tag_alone(
    workspace: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """A ``gh`` failure says the tag is untouched, because a rerun continues there."""

    runner = FakeRunner(create_exit=1)
    code, _, err = _invoke(monkeypatch, runner, capsys)

    assert code == 1
    assert publisher.CODE_GITHUB_FAILED in err
    assert "untouched" in err
    _assert_no_git_writes(runner)


def test_existing_tag_at_head_needs_no_new_tag(
    workspace: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """A tag already at HEAD is used as it is, never created or pushed."""

    runner = FakeRunner()
    code, _, err = _invoke(monkeypatch, runner, capsys)

    assert code == 0, err
    _assert_no_git_writes(runner)
    assert runner.switched_to is None
    assert runner.gh_created == TAG
    assert not any(c[:2] == ["git", "fetch"] for c in runner.commands)


def test_second_board_failure_stops_before_export_or_publish(
    workspace: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """A failing second board ends the run before any artifact is collected."""

    second = _catalog_boards(workspace)[1]
    runner = FakeRunner(tag_exists=False, build_exit=1, fail_board=second["slug"])
    code, _, err = _invoke(monkeypatch, runner, capsys)

    assert code == 1
    assert publisher.CODE_BUILD_FAILED in err
    assert _built_boards(runner)[-1] == second["name"]
    _assert_no_git_writes(runner)
    assert runner.gh_created is None
    assert "gh" not in runner.programs()
    assert not _release_dir(workspace).exists()


def test_happy_path_command_order(
    workspace: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """Fetch the tag, build, index, verify the release is absent, create it — in that order."""

    runner = FakeRunner(tag_exists=False)
    code, _, err = _invoke(monkeypatch, runner, capsys)

    assert code == 0, err
    stages: list[str] = []
    for command in runner.commands:
        if command[:2] == ["git", "fetch"]:
            stages.append("fetch")
        elif command[:2] == ["uv", "run"]:
            stages.append("build")
        elif any(str(part).endswith("make_release_index.py") for part in command):
            stages.append("index")
        elif command[:3] == ["gh", "release", "view"]:
            stages.append("view")
        elif command[:3] == ["gh", "release", "create"]:
            stages.append("create")
    collapsed = [stage for position, stage in enumerate(stages) if stage not in stages[:position]]
    assert collapsed == ["fetch", "build", "index", "view", "create"]

    create = runner.commands[-1]
    assert create[:3] == ["gh", "release", "create"]
    assert not any(name.endswith(("index.json", ".manifest.json")) for name in create)
