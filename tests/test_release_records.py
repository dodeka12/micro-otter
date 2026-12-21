"""Tests for release constituents and the committed firmware release records."""

from __future__ import annotations

import copy
import json
import subprocess
from pathlib import Path

import pytest

from micro_otter.tools.firmware_compile.release_records import (
    ReleaseRecordsError,
    apply_release_bump,
    collect_release_constituents,
    constituent_mismatches,
    device_change_severity,
    fold_release_records,
    is_release_relevant_path,
    records_cover_source,
    resolve_release_micropython_version,
)
from micro_otter.tools.firmware_compile.version_registry import (
    load_latest_versions,
    load_runtime_lineage,
    write_latest_versions,
    write_runtime_lineage,
)

PIN_REL = Path("deploy/toolchain/versions.env")
DEVICE_REL = Path("src/micro_otter/nodes/device")


def _write(path: Path, content: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(content, encoding="utf-8")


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


def _make_repo(tmp_path: Path) -> tuple[Path, str]:
    """Create a git repository with one base commit and return ``(root, base_sha)``."""

    root = tmp_path / "repo"
    root.mkdir()
    _git(root, "init")
    _git(root, "config", "user.email", "test@example.com")
    _git(root, "config", "user.name", "Test")
    _git(root, "config", "commit.gpgsign", "false")
    _write(root / PIN_REL, "MICROPYTHON_VERSION=1.27.0\n")
    _write(root / DEVICE_REL / "runtime" / "general" / "main.py", "x = 1\n")
    _git(root, "add", ".")
    _git(root, "commit", "-m", "chore: base", "--no-gpg-sign")
    return root, _git(root, "rev-parse", "HEAD")


def _commit(root: Path, message: str, rel_path: str, content: str | None = None) -> None:
    """Write *rel_path* with fresh content (unless given) and commit it with *message*."""

    _write(root / rel_path, content if content is not None else f"value = {message!r}\n")
    _git(root, "add", ".")
    _git(root, "commit", "-m", message, "--no-gpg-sign")


def _publish_squashed(
    root: Path,
    base: str,
    rel_path: str,
    content: str,
    *,
    tag: str,
) -> None:
    """Mimic a squashed publication: commit *content* on a side branch and merge it back.

    The commit sits on a ``public`` branch off *base*, carries the same *content* as the
    private commit that produced it, and is tagged ``firmware-v<tag>``. Merging it back
    leaves the private commit in the history of ``HEAD`` without being an ancestor of the
    tag, which is what the published repository looks like from the development checkout.
    """

    current = _git(root, "rev-parse", "--abbrev-ref", "HEAD")
    _git(root, "checkout", "-b", "public", base)
    _write(root / rel_path, content)
    _git(root, "add", ".")
    _git(root, "commit", "-m", "chore(publish): publish the squashed work", "--no-gpg-sign")
    _git(root, "tag", f"firmware-v{tag}")
    _git(root, "checkout", current)
    _git(root, "merge", "--no-gpg-sign", "-m", "Merge the published tag", "public")


def _constituents(**overrides) -> dict:
    """Return one constituent dict with the release fields defaulted."""

    values = {
        "micropythonVersion": "1.27.0",
        "runtimeSourceVersion": "1.19.0",
        "deviceToolsVersion": "0.3.0",
        "nodePackages": {"core": "1.5.0"},
        "addonPackages": {},
        "packageVariants": {"core": "py"},
        "runtimeAssetsVersion": "1.2.2",
    }
    values.update(overrides)
    return values


def _lineage_entry(**overrides) -> dict:
    """Return one legacy-shaped lineage entry for target ``esp32-general``."""

    entry = {
        "micropythonVersion": "1.27.0",
        "runtimeSourceVersion": "1.19.0",
        "deviceToolsVersion": "0.3.0",
        "nodePackages": {"core": "1.5.0"},
        "addonPackages": {},
        "packageVariants": {"core": "py"},
        "runtimeAssetsVersion": "1.2.2",
        "contentHash": "0123456789ab",
        "channel": "dev",
        "createdAtUtc": "2026-10-25T00:00:00Z",
        "gitSource": {"branch": "main", "commitHash": "abc", "shallow": False},
        "versionSource": "legacy-lineage",
    }
    entry.update(overrides)
    return entry


def test_resolve_release_micropython_version_env_wins_and_strips_v(monkeypatch, tmp_path):
    monkeypatch.setenv("MICROPYTHON_VERSION", "v1.29.0")
    _write(tmp_path / PIN_REL, "MICROPYTHON_VERSION=1.27.0\n")

    assert resolve_release_micropython_version(tmp_path) == "1.29.0"


def test_resolve_release_micropython_version_ignores_malformed_env(monkeypatch, tmp_path):
    monkeypatch.setenv("MICROPYTHON_VERSION", "latest")
    _write(tmp_path / PIN_REL, "MICROPYTHON_VERSION=v1.27.0\n")

    assert resolve_release_micropython_version(tmp_path) == "1.27.0"


def test_resolve_release_micropython_version_reads_the_pin(monkeypatch, tmp_path):
    monkeypatch.delenv("MICROPYTHON_VERSION", raising=False)
    _write(tmp_path / PIN_REL, '# comment\nMICROPYTHON_VERSION="1.28.1"\n')

    assert resolve_release_micropython_version(tmp_path) == "1.28.1"


def test_resolve_release_micropython_version_falls_back_to_checkout(monkeypatch, tmp_path):
    monkeypatch.delenv("MICROPYTHON_VERSION", raising=False)
    monkeypatch.setattr(
        "micro_otter.tools.firmware_compile.release_records.resolve_micropython_root",
        lambda workspace_root: tmp_path,
    )
    monkeypatch.setattr(
        "micro_otter.tools.firmware_compile.release_records.resolve_micropython_version",
        lambda micropython_root: "1.26.0",
    )

    assert resolve_release_micropython_version(tmp_path) == "1.26.0"


def test_constituent_mismatches_reports_missing_entry():
    assert constituent_mismatches(None, _constituents()) == ["no lineage entry"]


def test_constituent_mismatches_ignores_local_only_fields():
    entry = _lineage_entry(addonPackages={"hello": "0.2.0"}, packageVariants={"core": "viper"})
    mismatched = _constituents()

    assert constituent_mismatches(entry, mismatched) == []


def test_records_cover_source_lists_each_changed_field():
    lineage = {
        "schemaVersion": 3,
        "lineage": {"esp32-general": {"1.0.0": _lineage_entry(runtimeSourceVersion="0.4.0")}},
    }
    constituents = {"esp32-general": _constituents(runtimeSourceVersion="0.5.0")}

    lines = records_cover_source(lineage, "1.0.0", constituents)

    assert lines == ["esp32-general runtimeSourceVersion: recorded 0.4.0, current 0.5.0"]


def test_records_cover_source_reports_a_missing_target():
    lineage = {"schemaVersion": 3, "lineage": {}}
    constituents = {"esp32-general": _constituents()}

    assert records_cover_source(lineage, "1.0.0", constituents) == [
        "esp32-general no lineage entry"
    ]


def test_records_cover_source_is_empty_when_covered():
    lineage = {"schemaVersion": 3, "lineage": {"esp32-general": {"1.0.0": _lineage_entry()}}}
    constituents = {"esp32-general": _constituents()}

    assert records_cover_source(lineage, "1.0.0", constituents) == []


def _latest_fixture() -> dict:
    """Return a v2 latest-versions payload carrying one dev channel for ``esp32-general``."""

    return {
        "schemaVersion": 2,
        "targets": {
            "esp32-general": {
                "boardId": "esp32",
                "runtimeId": "general",
                "channels": {
                    "dev": {
                        "version": "0.9.0-dev.2.gabc1234",
                        "fullVersion": "1.27.0-esp32-general-0.9.0-dev.2.gabc1234",
                        "contentHash": None,
                        "micropythonVersion": "1.27.0",
                        "versionSource": "git-dev",
                        "updatedAtUtc": "2026-10-25T00:00:00Z",
                    }
                },
            }
        },
    }


def test_fold_release_records_appends_lineage_and_latest_entries():
    lineage = {"schemaVersion": 3, "lineage": {"esp32-general": {"0.9.0": _lineage_entry()}}}
    latest = _latest_fixture()
    constituents = {"esp32-general": _constituents()}

    folded_lineage, folded_latest = fold_release_records(
        lineage,
        latest,
        "1.0.0",
        constituents,
        kind="stable",
        created_at_utc="2026-12-01T00:00:00Z",
    )

    entry = folded_lineage["lineage"]["esp32-general"]["1.0.0"]
    assert entry["channel"] == "release"
    assert entry["kind"] == "stable"
    assert entry["contentHash"] is None
    assert entry["createdAtUtc"] == "2026-12-01T00:00:00Z"
    assert entry["runtimeSourceVersion"] == "1.19.0"
    assert entry["nodePackages"] == {"core": "1.5.0"}
    assert "gitSource" not in entry
    assert "versionSource" not in entry
    assert "0.9.0" in folded_lineage["lineage"]["esp32-general"]

    target = folded_latest["targets"]["esp32-general"]
    assert target["boardId"] == "esp32"
    assert target["runtimeId"] == "general"
    assert "dev" in target["channels"]
    release = target["channels"]["release"]
    assert release["version"] == "1.0.0"
    assert release["fullVersion"] == "1.27.0-esp32-general-1.0.0"
    assert release["micropythonVersion"] == "1.27.0"
    assert release["contentHash"] is None
    assert release["updatedAtUtc"] == "2026-12-01T00:00:00Z"


def test_fold_release_records_is_pure_and_idempotent():
    lineage = {"schemaVersion": 3, "lineage": {}}
    latest = _latest_fixture()
    constituents = {"esp32-general": _constituents()}
    line_before = copy.deepcopy(lineage)
    latest_before = copy.deepcopy(latest)

    first = fold_release_records(
        lineage,
        latest,
        "1.0.0",
        constituents,
        kind="prerelease",
        created_at_utc="2026-12-01T00:00:00Z",
    )
    second = fold_release_records(
        *first,
        "1.0.0",
        constituents,
        kind="prerelease",
        created_at_utc="2026-12-01T00:00:00Z",
    )

    assert lineage == line_before
    assert latest == latest_before
    assert second == first


def test_fold_release_records_keeps_recorded_timestamps_on_a_later_rerun():
    constituents = {"esp32-general": _constituents()}
    first = fold_release_records(
        {"schemaVersion": 3, "lineage": {}},
        _latest_fixture(),
        "1.0.0",
        constituents,
        kind="stable",
        created_at_utc="2026-12-01T00:00:00Z",
    )
    second = fold_release_records(
        *first,
        "1.0.0",
        constituents,
        kind="stable",
        created_at_utc="2026-12-02T00:00:00Z",
    )

    assert second == first
    entry = second[0]["lineage"]["esp32-general"]["1.0.0"]
    assert entry["createdAtUtc"] == "2026-12-01T00:00:00Z"
    claim = second[1]["targets"]["esp32-general"]["channels"]["release"]
    assert claim["updatedAtUtc"] == "2026-12-01T00:00:00Z"


def test_fold_release_records_refuses_a_kind_change_at_the_same_version():
    constituents = {"esp32-general": _constituents()}
    folded = fold_release_records(
        {"schemaVersion": 3, "lineage": {}},
        _latest_fixture(),
        "1.0.0",
        constituents,
        kind="prerelease",
        created_at_utc="2026-12-01T00:00:00Z",
    )

    with pytest.raises(ReleaseRecordsError, match="immutable"):
        fold_release_records(
            *folded,
            "1.0.0",
            constituents,
            kind="stable",
            created_at_utc="2026-12-02T00:00:00Z",
        )


def test_fold_release_records_refuses_a_conflicting_entry():
    lineage = {
        "schemaVersion": 3,
        "lineage": {"esp32-general": {"1.0.0": _lineage_entry(runtimeSourceVersion="0.1.0")}},
    }
    constituents = {"esp32-general": _constituents()}

    with pytest.raises(ReleaseRecordsError, match="immutable"):
        fold_release_records(
            lineage,
            _latest_fixture(),
            "1.0.0",
            constituents,
            kind="stable",
            created_at_utc="2026-12-01T00:00:00Z",
        )


def test_device_change_severity_maps_commit_subjects(tmp_path):
    root, base = _make_repo(tmp_path)

    _commit(root, "fix: correct runtime start-up", f"{DEVICE_REL}/runtime/general/main.py")
    assert device_change_severity(root, base) == "patch"

    _commit(root, "feat: add runtime helper", f"{DEVICE_REL}/tools/helper.py")
    assert device_change_severity(root, base) == "minor"

    _commit(root, "feat!: rewrite runtime layout", f"{DEVICE_REL}/runtime/general/main.py")
    assert device_change_severity(root, base) == "major"


def test_device_change_severity_ignores_non_device_changes(tmp_path):
    root, base = _make_repo(tmp_path)

    _commit(root, "feat: document the device tree", f"{DEVICE_REL}/README.md")

    assert device_change_severity(root, base) is None


def test_device_change_severity_takes_the_highest_of_mixed_commits(tmp_path):
    root, base = _make_repo(tmp_path)

    _commit(root, "fix: adjust runtime start-up", f"{DEVICE_REL}/runtime/general/main.py")
    _commit(root, "feat: add device tool", f"{DEVICE_REL}/tools/helper.py")
    _commit(root, "fix: tweak runtime constant", f"{DEVICE_REL}/runtime/general/main.py")

    assert device_change_severity(root, base) == "minor"


def test_device_change_severity_treats_a_pin_change_as_at_least_minor(tmp_path):
    root, base = _make_repo(tmp_path)

    _commit(root, "chore: bump pin", PIN_REL.as_posix(), "MICROPYTHON_VERSION=1.28.0\n")

    assert device_change_severity(root, base) == "minor"


def test_device_change_severity_keeps_a_major_when_the_pin_changes(tmp_path):
    root, base = _make_repo(tmp_path)

    _commit(root, "feat!: rewrite runtime layout", f"{DEVICE_REL}/runtime/general/main.py")
    _commit(root, "chore: bump pin", PIN_REL.as_posix(), "MICROPYTHON_VERSION=1.28.0\n")

    assert device_change_severity(root, base) == "major"


def test_device_change_severity_rejects_an_unknown_ref(tmp_path):
    root, _ = _make_repo(tmp_path)

    with pytest.raises(ReleaseRecordsError, match="git history"):
        device_change_severity(root, "no-such-ref")


def test_is_release_relevant_path_names_the_device_and_build_roots():
    assert is_release_relevant_path(f"{DEVICE_REL}/runtime/general/main.py")
    assert is_release_relevant_path(f"{DEVICE_REL}/tools/helper.py")
    assert is_release_relevant_path("src/micro_otter/tools/firmware_compile/compile_command.py")
    assert is_release_relevant_path("src/micro_otter/tools/firmware_compile/runtime_assets/a.json")
    assert is_release_relevant_path("tools/publish_firmware_release.py")

    assert not is_release_relevant_path(f"{DEVICE_REL}/firmware/release.json")
    assert not is_release_relevant_path("tools/make_release_index.py")
    assert not is_release_relevant_path("docs/workflow/release/details.md")
    assert not is_release_relevant_path("tests/test_release_records.py")


def test_device_change_severity_counts_release_build_changes(tmp_path):
    root, base = _make_repo(tmp_path)

    _commit(
        root,
        "fix: request compiled modules in release builds",
        "src/micro_otter/tools/firmware_compile/compile_command.py",
    )
    assert device_change_severity(root, base) == "patch"

    _commit(
        root,
        "feat: add a packaging mode to the release script",
        "tools/publish_firmware_release.py",
    )
    assert device_change_severity(root, base) == "minor"


def test_device_change_severity_ignores_docs_tests_and_the_release_index(tmp_path):
    root, base = _make_repo(tmp_path)

    _commit(root, "feat: document the release", "docs/workflow/release/details.md")
    _commit(root, "feat: cover the release script", "tests/test_release_records.py")
    _commit(root, "feat: extend the release index", "tools/make_release_index.py")

    assert device_change_severity(root, base) is None


def test_device_change_severity_ignores_private_commits_already_in_the_tag(tmp_path):
    root, base = _make_repo(tmp_path)
    helper = f"{DEVICE_REL}/tools/helper.py"
    _commit(root, "feat: add device tool", helper, "value = 1\n")
    _publish_squashed(root, base, helper, "value = 1\n", tag="1.0.0")

    assert device_change_severity(root, "firmware-v1.0.0") is None

    _commit(root, "fix: correct runtime start-up", f"{DEVICE_REL}/runtime/general/main.py")
    assert device_change_severity(root, "firmware-v1.0.0") == "patch"


def test_device_change_severity_uses_only_the_commit_that_set_the_current_content(tmp_path):
    root, base = _make_repo(tmp_path)
    helper = f"{DEVICE_REL}/tools/helper.py"
    _commit(root, "feat: add device tool", helper, "value = 1\n")
    _commit(root, "fix: correct the device tool", helper, "value = 2\n")

    assert device_change_severity(root, base) == "patch"


def test_device_change_severity_is_none_when_the_content_returns_to_the_tag(tmp_path):
    root, base = _make_repo(tmp_path)
    main = f"{DEVICE_REL}/runtime/general/main.py"
    _commit(root, "feat: rewrite runtime start-up", main, "value = 1\n")
    _commit(root, "revert: restore runtime start-up", main, "x = 1\n")

    assert device_change_severity(root, base) is None


def test_device_change_severity_counts_a_deleted_device_file(tmp_path):
    root, _ = _make_repo(tmp_path)
    helper = f"{DEVICE_REL}/tools/helper.py"
    _commit(root, "chore: add device tool", helper, "value = 1\n")
    tagged = _git(root, "rev-parse", "HEAD")
    _git(root, "rm", "--quiet", helper)
    _git(root, "commit", "-m", "fix: drop the unused device tool", "--no-gpg-sign")

    assert device_change_severity(root, tagged) == "patch"


def test_apply_release_bump_maps_each_severity():
    assert apply_release_bump("1.2.3", "patch") == "1.2.4"
    assert apply_release_bump("1.2.3", "minor") == "1.3.0"
    assert apply_release_bump("1.2.3", "major") == "2.0.0"
    assert apply_release_bump("1.9.9", "patch") == "1.9.10"
    assert apply_release_bump("1.9.9", "minor") == "1.10.0"
    assert apply_release_bump("1.9.9", "major") == "2.0.0"
    assert apply_release_bump("0.1.0", "patch") == "0.1.1"
    assert apply_release_bump("0.1.0", "minor") == "0.2.0"
    assert apply_release_bump("0.1.0", "major") == "1.0.0"
    with pytest.raises(ValueError):
        apply_release_bump("1.2.3", "huge")


def test_fold_release_records_payloads_load_through_the_registry(tmp_path):
    lineage, latest = fold_release_records(
        {"schemaVersion": 3, "lineage": {"esp32-general": {"0.9.0": _lineage_entry()}}},
        _latest_fixture(),
        "1.0.0",
        {"esp32-general": _constituents()},
        kind="stable",
        created_at_utc="2026-12-01T00:00:00Z",
    )
    lineage_path = tmp_path / "runtime_lineage.json"
    latest_path = tmp_path / "latest_versions.json"

    write_runtime_lineage(lineage_path, lineage)
    write_latest_versions(latest_path, latest)

    assert load_runtime_lineage(lineage_path) == lineage
    assert load_latest_versions(latest_path) == latest


def test_collect_release_constituents_resolves_every_board(tmp_path, monkeypatch):
    monkeypatch.delenv("MICROPYTHON_VERSION", raising=False)
    workspace = tmp_path / "workspace"
    device = workspace / DEVICE_REL
    _write(workspace / PIN_REL, "MICROPYTHON_VERSION=1.27.0\n")
    _write(
        device / "firmware" / "boards.json",
        json.dumps(
            {
                "schemaVersion": 2,
                "boards": [
                    {
                        "name": "ESP32",
                        "slug": "esp32",
                        "displayName": "ESP32",
                        "chip": "esp32",
                        "buildBackend": "esp-idf",
                        "flashBackend": "esptool",
                        "build": {},
                        "flash": {},
                    }
                ],
            }
        ),
    )
    _write(
        device / "runtime" / "general" / "manifest.json",
        json.dumps({"version": "1.19.0", "nodePackages": {"global": ["core"]}}),
    )
    _write(device / "tools" / "manifest.json", json.dumps({"version": "0.3.0"}))
    _write(
        device / "node_pkgs" / "index.json",
        json.dumps({"packages": [{"id": "core", "manifest": "core/manifest.json"}]}),
    )
    _write(
        device / "node_pkgs" / "core" / "manifest.json",
        json.dumps(
            {"id": "core", "version": "1.5.0", "manifestVersion": 2, "variants": {"py": {}}}
        ),
    )

    constituents = collect_release_constituents(workspace)

    assert constituents["esp32-general"]["micropythonVersion"] == "1.27.0"
    assert constituents["esp32-general"]["runtimeSourceVersion"] == "1.19.0"
    assert constituents["esp32-general"]["deviceToolsVersion"] == "0.3.0"
    assert constituents["esp32-general"]["nodePackages"] == {"core": "1.5.0"}
