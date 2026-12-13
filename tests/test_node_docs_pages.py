"""Tests for the node reference page renderer (:mod:`micro_otter.tools.node_docs_pages`).

The renderer owns the page layout, so these tests pin the bytes: a two-type fixture package has to
render the exact expected Markdown, a type without a dropdown must gain no option table, a
narrowing dropdown must state what each option reveals, and a fact the model does not carry must
print an em dash rather than an empty cell.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from micro_otter.tools.node_docs import PackageSource, build_package_docs, resolve_package_sources
from micro_otter.tools.node_docs_pages import (
    FORMAT_BOTH,
    FORMAT_JSON,
    FORMAT_MARKDOWN,
    INDEX_PAGE_NAME,
    build_pages,
    is_generated_file,
    render_package_artefact,
)

SPLIT_DEFINITION: dict[str, object] = {
    "title": {"en": "Split", "de": "Teilen"},
    "info": {"en": "Routes one value to the port the mode names."},
    "category": "logic",
    "inputs": [
        {
            "id": "in",
            "name": {"en": "In"},
            "allowedTypes": ["float"],
            "initialTypes": ["float"],
            "description": {"en": "Value to route."},
        },
        {
            "id": "left",
            "name": {"en": "Left"},
            "allowedTypes": ["float"],
            "initialTypes": ["float"],
            "description": {"en": "Receives the value when the mode is left."},
        },
        {
            "id": "right",
            "name": {"en": "Right"},
            "allowedTypes": ["float"],
            "initialTypes": ["float"],
            "description": {"en": "Receives the value when the mode is right."},
        },
    ],
    "outputs": [
        {
            "id": "out",
            "name": {"en": "Out"},
            "outputType": "float",
            "initialTypes": ["float"],
            "phase": "loop",
            "description": {"en": "The routed value."},
        }
    ],
    "controls": [
        {
            "id": "mode",
            "type": "dropdown",
            "label": {"en": "Mode"},
            "description": {"en": "Which port receives the value."},
            "default": "left",
            "affectsInputs": True,
            "options": [
                {
                    "value": "left",
                    "label": {"en": "Left"},
                    "description": {"en": "Sends the value to the left port."},
                    "activeInputs": ["in", "left"],
                },
                {
                    "value": "right",
                    "label": {"en": "Right"},
                    "description": {"en": "Sends the value to the right port."},
                    "activeInputs": ["in", "right"],
                },
            ],
        }
    ],
}
"""A type whose dropdown hides one of two ports at every selection."""

PLAIN_DEFINITION: dict[str, object] = {
    "title": {"en": "Plain"},
    "info": {"en": "Keeps one value."},
    "category": "data",
    "inputs": [{"id": "value", "name": {"en": "Value"}, "allowedTypes": ["float"]}],
    "outputs": [{"id": "value", "name": {"en": "Value"}, "outputType": "float"}],
}
"""A type with no control at all, so its page must gain no option table."""


def _write_json(path: Path, payload: object) -> None:
    """Write *payload* as JSON to *path*, creating parents."""

    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload), encoding="utf-8")


def device_root(tmp_path: Path, node_types: dict[str, object]) -> Path:
    """Write a device tree holding one package ``probe`` with *node_types* and return its root."""

    root = tmp_path / "device"
    package_dir = root / "node_pkgs" / "probe"
    _write_json(
        root / "node_pkgs" / "index.json",
        {"version": 1, "packages": [{"id": "probe", "manifest": "probe/manifest.json"}]},
    )
    _write_json(
        package_dir / "manifest.json",
        {"id": "probe", "name": "Probe Nodes", "version": "1.2.3"},
    )
    _write_json(
        package_dir / "node_definitions.json",
        {"nodeTypes": node_types},
    )
    return root


def fixture_pages(tmp_path: Path, node_types: dict[str, object]) -> dict[str, str]:
    """Render the pages of one fixture device tree."""

    device = device_root(tmp_path, node_types)
    return build_pages(resolve_package_sources(device), definitions_base=device)


GOLDEN_PAGE_PATH = Path(__file__).resolve().parent / "fixtures" / "node-docs" / "probe-page.md"
"""The exact page of the two-type fixture package, English text in the order it declares.

A file rather than a literal, so the expected bytes are reviewable as Markdown and the
fixture keeps the lines a table row needs.
"""


def test_package_page_matches_the_golden_bytes(tmp_path: Path) -> None:
    pages = fixture_pages(tmp_path, {"split": SPLIT_DEFINITION, "plain": PLAIN_DEFINITION})

    assert pages["probe.md"] == GOLDEN_PAGE_PATH.read_text(encoding="utf-8")


def test_two_runs_render_the_same_bytes(tmp_path: Path) -> None:
    first = fixture_pages(tmp_path, {"split": SPLIT_DEFINITION})
    second = fixture_pages(tmp_path, {"split": SPLIT_DEFINITION})

    assert first == second


def test_page_ends_with_one_newline_and_is_marked_as_generated(tmp_path: Path) -> None:
    page = fixture_pages(tmp_path, {"plain": PLAIN_DEFINITION})["probe.md"]

    assert page.startswith("<!-- Generated file."), "the page is marked as generated"
    assert page.endswith("\n") and not page.endswith("\n\n"), "exactly one trailing newline"


def test_index_page_links_every_type_and_states_its_counts(tmp_path: Path) -> None:
    pages = fixture_pages(tmp_path, {"split": SPLIT_DEFINITION, "plain": PLAIN_DEFINITION})

    index = pages[INDEX_PAGE_NAME]
    assert "| [`probe`](probe.md) | Probe Nodes | `1.2.3` | 2 |" in index
    assert "| [`probe.split`](probe.md#probesplit) | Split | `logic` | 3 / 1 |" in index
    assert "| [`probe.plain`](probe.md#probeplain) | Plain | `data` | 1 / 1 |" in index


def test_a_type_without_a_dropdown_gains_no_options_section(tmp_path: Path) -> None:
    page = fixture_pages(tmp_path, {"plain": PLAIN_DEFINITION})["probe.md"]

    assert "### Options" not in page
    assert "### Connectors" in page
    assert "This type has no controls." in page


def test_option_table_states_the_ports_each_option_reveals(tmp_path: Path) -> None:
    page = fixture_pages(tmp_path, {"split": SPLIT_DEFINITION})["probe.md"]

    assert "| `left` | Left | Sends the value to the left port. | `0 in`, `1 left` | — |" in page
    assert (
        "| `right` | Right | Sends the value to the right port. | `0 in`, `2 right` | — |" in page
    )
    assert "| 1 | `left` | in | Left | `float` | `float` | `both` |" in page
    assert "| `mode=left` |" in page, "a port states the selections that show it"
    assert "| always |" in page, "a port no option hides reads always"


def test_a_control_without_a_description_renders_an_em_dash(tmp_path: Path) -> None:
    definition = {
        "title": {"en": "Bare"},
        "inputs": [{"id": "in", "name": {"en": "In"}, "allowedTypes": ["float"]}],
        "controls": [{"id": "gain", "type": "number", "default": 1, "min": 0, "max": 4, "step": 1}],
    }

    page = fixture_pages(tmp_path, {"bare": definition})["probe.md"]

    assert "| `gain` | `number` | `0` … `4`, step `1` | — | `control` |" in page


def test_an_input_row_picker_is_listed_with_its_origin_and_a_note(tmp_path: Path) -> None:
    definition = {
        "title": {"en": "Labelled"},
        "inputs": [
            {
                "id": "title",
                "name": {"en": "Title"},
                "allowedTypes": ["string"],
                "defaultControl": {
                    "id": "title",
                    "type": "text",
                    "label": {"en": "Title"},
                    "description": {"en": "Text shown above the value."},
                    "default": "",
                },
            }
        ],
        "outputs": [{"id": "out", "name": {"en": "Out"}, "outputType": "string"}],
    }

    page = fixture_pages(tmp_path, {"labelled": definition})["probe.md"]

    assert "| `title` | `text` | — | Text shown above the value. | input `title` |" in page
    assert "`inputDefaults`" in page, "the page says where a picker's value is stored"
    assert "### Options" not in page, "a picker that narrows nothing gains no option table"


def test_a_control_that_narrows_outputs_states_what_each_option_keeps(tmp_path: Path) -> None:
    definition = {
        "title": {"en": "Counter"},
        "inputs": [{"id": "in", "name": {"en": "In"}, "allowedTypes": ["float"]}],
        "outputs": [
            {"id": "one", "name": {"en": "One"}, "outputType": "float"},
            {"id": "two", "name": {"en": "Two"}, "outputType": "float"},
        ],
        "controls": [
            {
                "id": "count",
                "type": "dropdown",
                "label": {"en": "Count"},
                "description": {"en": "How many outputs are visible."},
                "default": 1,
                "affectsOutputs": True,
                "options": [
                    {"value": 1, "label": {"en": "1"}, "activeOutputs": ["one"]},
                    {"value": 2, "label": {"en": "2"}, "activeOutputs": ["one", "two"]},
                ],
            }
        ],
    }

    page = fixture_pages(tmp_path, {"counter": definition})["probe.md"]

    assert "| Value | Label | Description | Shows ports | Shows controls | Shows outputs |" in page
    assert "because `count` narrows the output" in page
    assert "| `2` | 2 | — | — | — | `one`, `two` |" in page


def test_a_run_time_dropdown_states_its_source_instead_of_an_option_table(
    tmp_path: Path,
) -> None:
    definition = {
        "title": {"en": "Reader"},
        "inputs": [{"id": "in", "name": {"en": "In"}, "allowedTypes": ["float"]}],
        "controls": [
            {
                "id": "name",
                "type": "dropdown",
                "label": {"en": "Name"},
                "description": {"en": "Entry to read."},
                "default": "a",
                "affectsControls": True,
                "dynamicOptions": {"source": "varNames"},
            }
        ],
    }

    page = fixture_pages(tmp_path, {"reader": definition})["probe.md"]

    assert "resolved at run time from `varNames`" in page, "the Values cell names the source"
    assert "The option list of `name` is resolved at run time from `varNames`" in page
    assert "| Value | Label | Description |" not in page, "a run-time dropdown tables no option"


def test_build_pages_writes_the_requested_formats(tmp_path: Path) -> None:
    device = device_root(tmp_path, {"plain": PLAIN_DEFINITION})
    sources = resolve_package_sources(device)

    both = build_pages(sources, definitions_base=device, formats=(FORMAT_BOTH,))
    assert sorted(both) == ["index.md", "probe.json", "probe.md"]

    markdown = build_pages(sources, definitions_base=device, formats=(FORMAT_MARKDOWN,))
    assert sorted(markdown) == ["index.md", "probe.md"]

    artefacts = build_pages(sources, definitions_base=device, formats=(FORMAT_JSON,))
    assert sorted(artefacts) == ["probe.json"]
    assert "schemaVersion" in artefacts["probe.json"]


def test_build_pages_refuses_an_unknown_format(tmp_path: Path) -> None:
    device = device_root(tmp_path, {"plain": PLAIN_DEFINITION})

    with pytest.raises(ValueError, match="unknown node documentation format"):
        build_pages(resolve_package_sources(device), formats=("pdf",))


def test_artefact_carries_the_versioned_envelope_of_one_package(tmp_path: Path) -> None:
    device = device_root(tmp_path, {"plain": PLAIN_DEFINITION})
    (package,) = build_package_docs(resolve_package_sources(device))

    payload = json.loads(render_package_artefact(package))

    assert payload["schemaVersion"] == 1
    assert payload["generator"]["name"] == "micro-otter node-docs"
    (entry,) = payload["packages"]
    assert entry["id"] == "probe"
    assert [node_type["typeId"] for node_type in entry["types"]] == ["probe.plain"]


def test_an_add_on_page_names_its_definitions_inside_its_own_package(tmp_path: Path) -> None:
    package_dir = tmp_path / "addons" / "extra"
    definitions = package_dir / "node_definitions.json"
    manifest = package_dir / "manifest.json"
    _write_json(manifest, {"id": "extra", "name": "Extra", "version": "0.1.0"})
    _write_json(definitions, {"nodeTypes": {"plain": PLAIN_DEFINITION}})
    source = PackageSource(
        id="extra",
        manifest_path=manifest,
        definitions_path=definitions,
        name="Extra",
        version="0.1.0",
        is_addon=True,
    )

    page = build_pages((source,), definitions_base=tmp_path / "device")["extra.md"]

    assert "| Definitions | `extra/node_definitions.json` |" in page


def test_is_generated_file_recognises_only_the_renderers_own_output(tmp_path: Path) -> None:
    pages = fixture_pages(tmp_path, {"plain": PLAIN_DEFINITION})

    assert is_generated_file("probe.md", pages["probe.md"])
    assert is_generated_file("probe.json", pages["probe.json"])
    assert not is_generated_file("notes.md", "# Hand-written notes\n")
    assert not is_generated_file("notes.txt", pages["probe.md"])
