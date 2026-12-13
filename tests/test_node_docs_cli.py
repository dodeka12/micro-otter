"""Tests for ``micro-otter nodes docs``.

The command is a thin shell over the model and the renderer, so these tests pin its surface: what
a run writes, what ``--check`` refuses, which exit code a usage error gets, and that an add-on is
documented by default but excluded on request.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from typer.testing import CliRunner

from micro_otter.cli import app

runner = CliRunner()

DEVICE_SUBDIR = Path("src") / "micro_otter" / "nodes" / "device"
"""Device root inside a fixture workspace."""

GENERATED_SUBDIR = Path("docs") / "dev" / "nodes" / "generated"
"""Default output folder inside a fixture workspace."""

FAST_DEFINITIONS: dict[str, object] = {
    "nodeTypes": {
        "ping": {
            "title": {"en": "Ping"},
            "info": {"en": "Sends one value."},
            "inputs": [{"id": "in", "name": {"en": "In"}, "allowedTypes": ["float"]}],
            "outputs": [{"id": "out", "name": {"en": "Out"}, "outputType": "float"}],
        }
    }
}
"""A one-type package, enough to produce three files."""


def _write_json(path: Path, payload: object) -> None:
    """Write *payload* as JSON to *path*, creating parents."""

    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload), encoding="utf-8")


def _package(folder: Path, package_id: str, node_types: dict[str, object]) -> None:
    """Write one package — a manifest and its definitions — into *folder*."""

    _write_json(
        folder / package_id / "manifest.json",
        {"id": package_id, "name": package_id.title(), "version": "1.0.0"},
    )
    _write_json(folder / package_id / "node_definitions.json", {"nodeTypes": node_types})


def workspace(tmp_path: Path) -> Path:
    """Build a workspace whose device tree holds the built-in package ``probe``."""

    root = tmp_path / "workspace"
    packages = root / DEVICE_SUBDIR / "node_pkgs"
    _write_json(
        packages / "index.json",
        {"version": 1, "packages": [{"id": "probe", "manifest": "probe/manifest.json"}]},
    )
    _package(packages, "probe", FAST_DEFINITIONS)
    return root


def addons_root(tmp_path: Path) -> Path:
    """Build an add-ons folder holding one installed package ``extra``."""

    root = tmp_path / "addons"
    package = root / "extra"
    _write_json(
        package / "manifest.json",
        {
            "id": "extra",
            "name": "Extra",
            "version": "0.9.0",
            "variants": {"py": {}},
        },
    )
    _write_json(package / "node_definitions.json", {"nodeTypes": FAST_DEFINITIONS["nodeTypes"]})
    return root


def invoke(
    monkeypatch: pytest.MonkeyPatch,
    workspace_root: Path,
    addons: Path,
    *args: str,
) -> tuple[int, str]:
    """Run ``nodes docs`` against *workspace_root* and *addons*, returning the code and output."""

    monkeypatch.setenv("MICRO_OTTER_WORKSPACE", str(workspace_root))
    monkeypatch.setenv("MICRO_OTTER_ADDONS_DIR", str(addons))
    monkeypatch.setenv("MICRO_OTTER_HOME", str(workspace_root.parent / "home"))
    monkeypatch.delenv("MICRO_OTTER_CONFIG", raising=False)
    result = runner.invoke(app, ["nodes", "docs", *args])
    return result.exit_code, result.stdout + result.stderr


def test_a_run_writes_a_page_an_artefact_and_the_index_for_every_package(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    root = workspace(tmp_path)
    out = tmp_path / "out"

    code, output = invoke(monkeypatch, root, addons_root(tmp_path), "--out", str(out))

    assert code == 0, output
    assert sorted(path.name for path in out.iterdir()) == [
        "extra.json",
        "extra.md",
        "index.md",
        "probe.json",
        "probe.md",
    ]
    assert "5 changed" in output


def test_a_rerun_changes_nothing(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    root = workspace(tmp_path)
    addons = addons_root(tmp_path)
    out = tmp_path / "out"
    assert invoke(monkeypatch, root, addons, "--out", str(out))[0] == 0

    code, output = invoke(monkeypatch, root, addons, "--out", str(out))

    assert code == 0, output
    assert "0 changed, 5 unchanged" in output


def test_no_addons_documents_the_built_in_packages_only(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    root = workspace(tmp_path)
    out = tmp_path / "out"

    code, output = invoke(
        monkeypatch, root, addons_root(tmp_path), "--out", str(out), "--no-addons"
    )

    assert code == 0, output
    assert sorted(path.name for path in out.iterdir()) == ["index.md", "probe.json", "probe.md"]


def test_check_passes_on_a_fresh_folder_and_writes_nothing(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    root = workspace(tmp_path)
    addons = addons_root(tmp_path)
    out = tmp_path / "out"
    assert invoke(monkeypatch, root, addons, "--out", str(out))[0] == 0
    before = {path.name: path.read_text(encoding="utf-8") for path in out.iterdir()}

    code, output = invoke(monkeypatch, root, addons, "--out", str(out), "--check")

    assert code == 0, output
    assert "up to date" in output
    assert {path.name: path.read_text(encoding="utf-8") for path in out.iterdir()} == before


def test_check_reports_an_empty_folder_as_missing(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    root = workspace(tmp_path)
    out = tmp_path / "out"

    code, output = invoke(
        monkeypatch, root, addons_root(tmp_path), "--out", str(out), "--check", "--no-addons"
    )

    assert code == 1, output
    assert "missing" in output
    assert "uv run mo nodes docs" in output
    assert not out.exists(), "a check never creates the folder"


def test_check_names_a_hand_edited_file(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    root = workspace(tmp_path)
    addons = addons_root(tmp_path)
    out = tmp_path / "out"
    assert invoke(monkeypatch, root, addons, "--out", str(out))[0] == 0
    page = out / "probe.md"
    page.write_text(page.read_text(encoding="utf-8") + "\nedited\n", encoding="utf-8")

    code, output = invoke(monkeypatch, root, addons, "--out", str(out), "--check")

    assert code == 1, output
    assert "probe.md" in output
    assert "out of date" in output
    assert page.read_text(encoding="utf-8").endswith("\nedited\n"), "a check never rewrites"


def test_writing_removes_a_page_that_no_longer_belongs_to_a_package(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    root = workspace(tmp_path)
    addons = addons_root(tmp_path)
    out = tmp_path / "out"
    assert invoke(monkeypatch, root, addons, "--out", str(out), "--no-addons")[0] == 0
    assert invoke(monkeypatch, root, addons, "--out", str(out))[0] == 0
    (addons / "extra" / "node_definitions.json").unlink()
    (addons / "extra" / "manifest.json").unlink()
    (addons / "extra").rmdir()

    code, output = invoke(monkeypatch, root, addons, "--out", str(out))

    assert code == 0, output
    assert "removed" in output
    assert not (out / "extra.md").exists()
    assert (out / "probe.md").is_file()


def test_a_hand_written_file_in_the_output_folder_survives(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    root = workspace(tmp_path)
    addons = addons_root(tmp_path)
    out = tmp_path / "out"
    out.mkdir()
    notes = out / "notes.md"
    notes.write_text("# How to read these pages\n", encoding="utf-8")

    code, output = invoke(monkeypatch, root, addons, "--out", str(out))

    assert code == 0, output
    assert notes.read_text(encoding="utf-8") == "# How to read these pages\n"


def test_package_selects_one_package(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    root = workspace(tmp_path)
    out = tmp_path / "out"

    code, output = invoke(
        monkeypatch, root, addons_root(tmp_path), "--out", str(out), "--package", "probe"
    )

    assert code == 0, output
    assert sorted(path.name for path in out.iterdir()) == ["index.md", "probe.json", "probe.md"]
    index = (out / "index.md").read_text(encoding="utf-8")
    assert "probe" in index
    assert "extra" not in index


def test_an_unknown_package_id_is_a_usage_error(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    root = workspace(tmp_path)
    out = tmp_path / "out"

    code, output = invoke(
        monkeypatch, root, addons_root(tmp_path), "--out", str(out), "--package", "ghost"
    )

    assert code == 2, output
    assert "unknown package id(s): ghost" in output
    assert "probe" in output, "the error lists the ids the run could have documented"
    assert not out.exists()


def test_format_json_writes_the_artefacts_only(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    root = workspace(tmp_path)
    out = tmp_path / "out"

    code, output = invoke(
        monkeypatch,
        root,
        addons_root(tmp_path),
        "--out",
        str(out),
        "--format",
        "json",
        "--no-addons",
    )

    assert code == 0, output
    assert sorted(path.name for path in out.iterdir()) == ["probe.json"]


def test_format_markdown_writes_the_pages_only(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    root = workspace(tmp_path)
    out = tmp_path / "out"

    code, output = invoke(
        monkeypatch, root, addons_root(tmp_path), "--out", str(out), "--format", "md", "--no-addons"
    )

    assert code == 0, output
    assert sorted(path.name for path in out.iterdir()) == ["index.md", "probe.md"]


def test_an_unknown_format_is_a_usage_error(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    root = workspace(tmp_path)

    code, output = invoke(
        monkeypatch, root, addons_root(tmp_path), "--format", "pdf", "--out", str(tmp_path / "out")
    )

    assert code == 2, output
    assert "unknown format 'pdf'" in output


def test_the_default_output_is_the_workspace_reference_folder(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    root = workspace(tmp_path)

    code, output = invoke(monkeypatch, root, addons_root(tmp_path), "--no-addons")

    assert code == 0, output
    assert (root / GENERATED_SUBDIR / "probe.md").is_file()
    assert (root / GENERATED_SUBDIR / "index.md").is_file()


def test_an_addons_dir_option_replaces_the_configured_folder(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    root = workspace(tmp_path)
    out = tmp_path / "out"
    other = tmp_path / "other-addons"
    package = other / "extra"
    _write_json(
        package / "manifest.json",
        {"id": "extra", "name": "Extra", "version": "0.9.0", "variants": {"py": {}}},
    )
    _write_json(package / "node_definitions.json", {"nodeTypes": FAST_DEFINITIONS["nodeTypes"]})

    code, output = invoke(
        monkeypatch,
        root,
        tmp_path / "absent-addons",
        "--out",
        str(out),
        "--addons-dir",
        str(other),
    )

    assert code == 0, output
    assert (out / "extra.md").is_file(), "the option wins over the configured folder"


def test_a_broken_package_is_skipped_with_a_warning(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    root = workspace(tmp_path)
    out = tmp_path / "out"
    broken = root / DEVICE_SUBDIR / "node_pkgs" / "probe" / "node_definitions.json"
    broken.write_text("{ not json", encoding="utf-8")

    code, output = invoke(
        monkeypatch, root, addons_root(tmp_path), "--out", str(out), "--no-addons"
    )

    assert code == 0, output
    assert "warning:" in output
    assert "probe" in output
    assert not (out / "probe.md").exists(), "an undescribable package gets no page"


def test_strict_turns_a_broken_package_into_a_failure(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    root = workspace(tmp_path)
    out = tmp_path / "out"
    broken = root / DEVICE_SUBDIR / "node_pkgs" / "probe" / "node_definitions.json"
    broken.write_text("{ not json", encoding="utf-8")

    code, output = invoke(
        monkeypatch, root, addons_root(tmp_path), "--out", str(out), "--no-addons", "--strict"
    )

    assert code == 1, output
    assert "node-docs:" in output
    assert not out.exists()


def narrowing_definitions(descriptions: bool) -> dict[str, object]:
    """Return node types whose port-changing dropdown describes one option and not the other.

    The ``store`` dropdown resolves its options at run time, so no run can describe it inline; it
    has to pass the gate untouched.
    """

    first_option: dict[str, object] = {
        "value": "first",
        "label": "First",
        "activeInputs": ["a"],
    }
    if descriptions:
        first_option["description"] = {
            "en": "Forwards the first input.",
            "de": "Leitet den ersten Eingang weiter.",
        }
    return {
        "pick": {
            "title": "Pick",
            "info": {"en": "Forwards one of two inputs."},
            "inputs": [
                {"id": "a", "name": "A", "allowedTypes": ["number"]},
                {"id": "b", "name": "B", "allowedTypes": ["number"]},
            ],
            "outputs": [{"id": "out", "name": "Out", "outputType": "number"}],
            "controls": [
                {
                    "id": "mode",
                    "type": "dropdown",
                    "label": {"en": "Mode"},
                    "default": "first",
                    "affectsInputs": True,
                    "options": [
                        first_option,
                        {
                            "value": "last",
                            "label": "Last",
                            "description": {
                                "en": "Forwards the second input.",
                                "de": "Leitet den zweiten Eingang weiter.",
                            },
                            "activeInputs": ["b"],
                        },
                    ],
                },
                {
                    "id": "store",
                    "type": "dropdown",
                    "label": {"en": "Store"},
                    "default": "default",
                    "affectsInputs": True,
                    "dynamicOptions": {"source": "varStores"},
                },
            ],
        }
    }


def narrowing_workspace(tmp_path: Path, descriptions: bool) -> Path:
    """Build a workspace whose built-in package ``probe`` carries the narrowing dropdown."""

    root = tmp_path / "workspace"
    packages = root / DEVICE_SUBDIR / "node_pkgs"
    _write_json(
        packages / "index.json",
        {"version": 1, "packages": [{"id": "probe", "manifest": "probe/manifest.json"}]},
    )
    _package(packages, "probe", narrowing_definitions(descriptions))
    return root


def test_an_undescribed_option_fails_the_run(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    root = narrowing_workspace(tmp_path, descriptions=False)
    out = tmp_path / "out"

    code, output = invoke(monkeypatch, root, tmp_path / "addons", "--out", str(out), "--no-addons")

    assert code == 1, output
    assert "Option descriptions missing" in output
    assert "probe.pick" in output and "mode" in output and "first" in output
    assert "uv run mo nodes docs" in output
    assert not out.exists(), "the gate stops the run before anything is written"
    assert "last" not in output.split("Option descriptions missing")[1], "a described option passes"


def test_described_options_pass_the_gate(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    root = narrowing_workspace(tmp_path, descriptions=True)
    out = tmp_path / "out"

    code, output = invoke(monkeypatch, root, tmp_path / "addons", "--out", str(out), "--no-addons")

    assert code == 0, output
    assert (out / "probe.md").is_file()


def test_check_fails_on_an_undescribed_option_too(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    root = narrowing_workspace(tmp_path, descriptions=False)
    out = tmp_path / "out"

    code, output = invoke(
        monkeypatch, root, tmp_path / "addons", "--out", str(out), "--check", "--no-addons"
    )

    assert code == 1, output
    assert "Option descriptions missing" in output
    assert not out.exists()


def test_a_run_time_dropdown_does_not_trip_the_gate(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    root = narrowing_workspace(tmp_path, descriptions=True)
    out = tmp_path / "out"

    code, output = invoke(monkeypatch, root, tmp_path / "addons", "--out", str(out), "--no-addons")

    assert code == 0, output
    page = (out / "probe.md").read_text(encoding="utf-8")
    assert "resolved at run time from `varStores`" in page


def test_the_committed_reference_folder_is_up_to_date(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The drift gate: the pages in the checkout match the built-in definitions.

    ``--no-addons`` mirrors the repository script, so an add-on installed on the machine running
    the suite cannot turn the gate red.
    """

    monkeypatch.delenv("MICRO_OTTER_WORKSPACE", raising=False)
    monkeypatch.delenv("MICRO_OTTER_ADDONS_DIR", raising=False)
    monkeypatch.delenv("MICRO_OTTER_CONFIG", raising=False)

    result = runner.invoke(app, ["nodes", "docs", "--check", "--no-addons"])

    assert result.exit_code == 0, result.stdout + (result.stderr or "")
    assert "up to date" in result.stdout


def test_the_generated_folder_is_what_the_script_generates() -> None:
    """The committed folder holds one artefact per package page and nothing else."""

    folder = Path(__file__).resolve().parents[1] / "docs" / "dev" / "nodes" / "generated"

    committed = sorted(path.name for path in folder.iterdir() if path.is_file())
    pages = [name for name in committed if name.endswith(".md")]
    artefacts = [name for name in committed if name.endswith(".json")]

    assert "index.md" in pages
    assert artefacts == sorted(
        f"{name.removesuffix('.md')}.json" for name in pages if name != "index.md"
    )
    assert len(pages) + len(artefacts) == len(committed), "the folder holds pages only"
