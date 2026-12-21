"""Tests for ``tools/check_firmware_release.py``, including its ``--require-records`` mode.

Every case drives :func:`...check_firmware_release.main` against a temporary git repository
holding a fixture ``release.json`` and real local ``firmware-v*`` tags. The release constituents
are stubbed at the module boundary because resolving real ones needs the board catalog and a
staged device tree; the comparison itself is the real
:func:`...release_records.records_cover_source`.
"""

from __future__ import annotations

import json
import subprocess
from pathlib import Path

import pytest
from tools import check_firmware_release as checker

RELEASE_REL = Path("src/micro_otter/nodes/device/firmware/release.json")

CONSTITUENTS = {
    "esp32s3.general": {
        "micropythonVersion": "1.27.0",
        "runtimeSourceVersion": "1.19.0",
        "deviceToolsVersion": "0.4.0",
        "nodePackages": {"core": "1.0.0"},
        "runtimeAssetsVersion": "0.9.0",
    }
}
"""The constituents the stubbed device source reports for the one fixture board."""


def _git(root: Path, *args: str) -> str:
    """Run a git command in *root*, asserting success, and return stripped stdout."""

    result = subprocess.run(
        ["git", *args],
        cwd=root,
        check=True,
        capture_output=True,
        text=True,
    )
    return result.stdout.strip()


def _write_release(root: Path, version: str) -> None:
    """Write a valid ``release.json`` naming *version* into *root*."""

    payload = {
        "schemaVersion": 1,
        "releaseVersion": version,
        "kind": "stable",
        "releasedAtUtc": None,
        "tag": None,
    }
    path = root / RELEASE_REL
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")


def _make_repo(tmp_path: Path, version: str = "1.0.0") -> Path:
    """Create a git repository with one commit carrying a fixture ``release.json``."""

    root = tmp_path / "repo"
    root.mkdir()
    _git(root, "init")
    _git(root, "config", "user.email", "test@example.com")
    _git(root, "config", "user.name", "Test")
    _git(root, "config", "commit.gpgsign", "false")
    _write_release(root, version)
    _git(root, "add", ".")
    _git(root, "commit", "-m", "chore: base", "--no-gpg-sign")
    return root


def _stub_records(
    monkeypatch: pytest.MonkeyPatch,
    *,
    recorded: dict | None,
) -> None:
    """Stub the record sources; *recorded* is the lineage entry at the manifest version."""

    lineage: dict = {"schemaVersion": 1, "lineage": {}}
    if recorded is not None:
        lineage["lineage"] = {"esp32s3.general": {"1.0.0": recorded}}
    monkeypatch.setattr(checker, "load_runtime_lineage", lambda path: lineage)
    monkeypatch.setattr(checker, "collect_release_constituents", lambda root: CONSTITUENTS)


@pytest.fixture(autouse=True)
def _clear_github_ref(monkeypatch: pytest.MonkeyPatch) -> None:
    """Keep a runner's ambient ``GITHUB_REF`` out of the tag check."""

    monkeypatch.delenv("GITHUB_REF", raising=False)


def test_default_mode_only_checks_the_manifest(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    root = _make_repo(tmp_path)

    assert checker.main(["--root", str(root)]) == 0
    assert capsys.readouterr().out == "check_firmware_release: ok (1.0.0, kind=stable, tag=unset)\n"


def test_default_mode_still_refuses_a_mismatched_checked_out_tag(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    root = _make_repo(tmp_path)
    monkeypatch.setenv("GITHUB_REF", "refs/tags/firmware-v9.9.9")

    assert checker.main(["--root", str(root)]) == 1
    assert "must be exactly 'firmware-v1.0.0'" in capsys.readouterr().err


def test_fresh_records_report_mint(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    root = _make_repo(tmp_path)
    _stub_records(monkeypatch, recorded=dict(CONSTITUENTS["esp32s3.general"]))

    assert checker.main(["--require-records", "--root", str(root)]) == 0
    assert (
        capsys.readouterr().out.strip() == "check_firmware_release: action=mint tag=firmware-v1.0.0"
    )


def test_existing_equal_tag_reports_exists(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    root = _make_repo(tmp_path)
    _git(root, "tag", "firmware-v1.0.0")
    _stub_records(monkeypatch, recorded=dict(CONSTITUENTS["esp32s3.general"]))

    assert checker.main(["--require-records", "--root", str(root)]) == 0
    assert (
        capsys.readouterr().out.strip()
        == "check_firmware_release: action=exists tag=firmware-v1.0.0"
    )


def test_stale_records_refuse_with_the_mismatch_line(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    root = _make_repo(tmp_path)
    stale = dict(CONSTITUENTS["esp32s3.general"])
    stale["runtimeSourceVersion"] = "1.18.0"
    _stub_records(monkeypatch, recorded=stale)

    assert checker.main(["--require-records", "--root", str(root)]) == 1
    captured = capsys.readouterr()
    assert "do not cover the device source at 1.0.0" in captured.err
    assert "esp32s3.general runtimeSourceVersion: recorded 1.18.0, current 1.19.0" in captured.err
    assert "action=" not in captured.out, "a refusal must never offer a tag action"


def test_missing_lineage_entry_refuses(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    root = _make_repo(tmp_path)
    _stub_records(monkeypatch, recorded=None)

    assert checker.main(["--require-records", "--root", str(root)]) == 1
    assert "esp32s3.general no lineage entry" in capsys.readouterr().err


def test_manifest_older_than_the_newest_tag_refuses(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    root = _make_repo(tmp_path, version="1.0.0")
    _git(root, "tag", "firmware-v1.1.0")
    _stub_records(monkeypatch, recorded=dict(CONSTITUENTS["esp32s3.general"]))

    assert checker.main(["--require-records", "--root", str(root)]) == 1
    captured = capsys.readouterr()
    assert "releaseVersion 1.0.0 is older than the newest firmware tag firmware-v1.1.0" in (
        captured.err
    )
    assert "action=" not in captured.out


def test_manifest_newer_than_the_newest_tag_reports_mint(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    root = _make_repo(tmp_path, version="1.0.0")
    _git(root, "tag", "firmware-v0.9.0")
    _stub_records(monkeypatch, recorded=dict(CONSTITUENTS["esp32s3.general"]))

    assert checker.main(["--require-records", "--root", str(root)]) == 0
    assert (
        capsys.readouterr().out.strip() == "check_firmware_release: action=mint tag=firmware-v1.0.0"
    )
