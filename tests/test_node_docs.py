"""Tests for the server-side node documentation model (:mod:`micro_otter.tools.node_docs`).

The model answers the questions the page renderer needs — which ports a type declares in which
order, which of them a dropdown selection hides, and which control values a document may leave
out — and it has to answer them the way the app does. These tests cover the reader, the rules and
the artefact; ``test_node_docs_golden.py`` holds the whole model against the app's own answers.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from micro_otter.tools.node_docs import (
    NODE_DOCS_SCHEMA_VERSION,
    NodeDocsError,
    PackageSource,
    build_package_docs,
    node_docs_payload,
    option_description_coverage,
    resolve_package_sources,
)

DEVICE_ROOT = Path(__file__).resolve().parents[1] / "src" / "micro_otter" / "nodes" / "device"

BUILTIN_PACKAGE_IDS = (
    "core",
    "stdmo",
    "webview",
    "audio",
    "power",
    "mqtt",
    "hass",
    "vars",
    "led",
    "time",
    "irq",
)
"""Built-in packages in the order ``node_pkgs/index.json`` lists them."""


def _write_json(path: Path, payload: object) -> None:
    """Write *payload* as JSON to *path*, creating parents."""

    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload), encoding="utf-8")


def _device_root(tmp_path: Path, packages: list[tuple[str, dict[str, object]]]) -> Path:
    """Write a device tree whose index declares *packages* as ``(id, node types)`` pairs."""

    device_root = tmp_path / "device"
    packages_dir = device_root / "node_pkgs"
    _write_json(
        packages_dir / "index.json",
        {
            "version": 1,
            "packages": [
                {"id": package_id, "manifest": f"{package_id}/manifest.json"}
                for package_id, _ in packages
            ],
        },
    )
    for package_id, node_types in packages:
        _write_json(
            packages_dir / package_id / "manifest.json",
            {"id": package_id, "name": package_id.title(), "version": "1.2.3"},
        )
        _write_json(
            packages_dir / package_id / "node_definitions.json",
            {"nodeTypes": node_types},
        )
    return device_root


def _add_on(addons_root: Path, package_id: str, node_types: dict[str, object]) -> Path:
    """Write one installed-looking add-on with a definitions file and return its folder."""

    package_dir = addons_root / package_id
    _write_json(
        package_dir / "manifest.json",
        {
            "id": package_id,
            "name": package_id.title(),
            "version": "9.9.9",
            "manifestVersion": 2,
            "variants": {"py": {"mpAssets": {"*": [f"moa_{package_id}/__init__.py"]}}},
        },
    )
    _write_json(package_dir / "node_definitions.json", {"nodeTypes": node_types})
    return package_dir


def _single_type_source(tmp_path: Path, definition: dict[str, object]) -> PackageSource:
    """Write one synthetic definition and return the source that documents it."""

    definitions = tmp_path / "node_definitions.json"
    _write_json(definitions, {"nodeTypes": {"probe": definition}})
    manifest = tmp_path / "manifest.json"
    _write_json(manifest, {"id": "probe", "name": "Probe", "version": "0.0.1"})
    return PackageSource(
        id="probe",
        manifest_path=manifest,
        definitions_path=definitions,
        name="Probe",
        version="0.0.1",
        is_addon=False,
    )


def _documented_type(tmp_path: Path, definition: dict[str, object]):
    """Document one synthetic definition through the public builder."""

    source = _single_type_source(tmp_path, definition)
    (package,) = build_package_docs((source,))
    (node_type,) = package.types
    return node_type


def _ports(*port_ids: str) -> list[dict[str, object]]:
    """Return input definitions for *port_ids*, each declaring a name and a type."""

    return [
        {
            "id": port_id,
            "name": port_id.upper(),
            "allowedTypes": ["number"],
            "initialTypes": ["number"],
        }
        for port_id in port_ids
    ]


DROPDOWN_DEFINITION: dict[str, object] = {
    "title": "Probe",
    "category": "logic",
    "icon": "probe.svg",
    "info": {"en": "Probe node.", "de": "Testknoten."},
    "inputs": _ports("a", "b", "c"),
    "outputs": [{"id": "out", "name": "Out", "outputType": "number"}],
    "controls": [
        {
            "id": "mode",
            "type": "dropdown",
            "label": {"en": "Mode"},
            "default": "mid",
            "affectsInputs": True,
            "options": [
                {"value": "first", "label": "First", "activeInputs": ["a"]},
                {"value": "mid", "label": "Mid", "activeInputs": ["b"]},
                {"value": "last", "label": "Last", "activeInputs": ["c"]},
            ],
        }
    ],
}
"""A type whose one dropdown hides two of its three ports at every selection."""


def test_resolve_package_sources_lists_builtin_packages_in_index_order() -> None:
    sources = resolve_package_sources(DEVICE_ROOT)

    assert tuple(source.id for source in sources) == BUILTIN_PACKAGE_IDS
    assert sources.warnings == ()
    assert all(source.is_addon is False for source in sources)
    assert all(source.definitions_path.is_file() for source in sources)
    assert sources.sources[0].name
    assert sources.sources[0].version


def test_resolve_package_sources_appends_installed_add_ons(tmp_path: Path) -> None:
    addons_root = tmp_path / "addons"
    _add_on(addons_root, "zeta_probe", {"probe": {"title": "Probe"}})

    sources = resolve_package_sources(DEVICE_ROOT, addons_root)

    assert tuple(source.id for source in sources) == (*BUILTIN_PACKAGE_IDS, "zeta_probe")
    addon = sources.sources[-1]
    assert addon.is_addon is True
    assert addon.definitions_path == addons_root / "zeta_probe" / "node_definitions.json"


def test_resolve_package_sources_drops_an_add_on_that_shadows_a_builtin(tmp_path: Path) -> None:
    addons_root = tmp_path / "addons"
    _add_on(addons_root, "vars", {"shadow": {"title": "Shadow"}})

    sources = resolve_package_sources(DEVICE_ROOT, addons_root)

    assert tuple(source.id for source in sources) == BUILTIN_PACKAGE_IDS
    shadowed = sources.sources[BUILTIN_PACKAGE_IDS.index("vars")]
    assert shadowed.is_addon is False


def test_resolve_package_sources_without_addons_root_matches_builtin_only() -> None:
    assert resolve_package_sources(DEVICE_ROOT) == resolve_package_sources(DEVICE_ROOT, None)


def test_resolve_package_sources_warns_and_skips_a_broken_manifest(tmp_path: Path) -> None:
    device_root = _device_root(tmp_path, [("probe", {"probe": {"title": "Probe"}})])
    manifest = device_root / "node_pkgs" / "probe" / "manifest.json"
    manifest.write_text("{not json", encoding="utf-8")

    sources = resolve_package_sources(device_root)

    assert sources.sources == ()
    (warning,) = sources.warnings
    assert warning.package_id == "probe"
    assert warning.path == manifest
    assert "manifest" in warning.message


def test_resolve_package_sources_raises_in_strict_mode(tmp_path: Path) -> None:
    device_root = _device_root(tmp_path, [("probe", {"probe": {"title": "Probe"}})])
    definitions = device_root / "node_pkgs" / "probe" / "node_definitions.json"
    definitions.write_text("[]", encoding="utf-8")

    with pytest.raises(NodeDocsError) as error:
        resolve_package_sources(device_root, strict=True)

    assert "definitions" in str(error.value)


def test_resolve_package_sources_keeps_a_package_whose_definitions_are_absent(
    tmp_path: Path,
) -> None:
    device_root = _device_root(tmp_path, [])
    packages_dir = device_root / "node_pkgs"
    _write_json(
        packages_dir / "index.json",
        {"packages": [{"id": "runtime_only", "manifest": "runtime_only/manifest.json"}]},
    )
    _write_json(
        packages_dir / "runtime_only" / "manifest.json",
        {"id": "runtime_only", "name": "Runtime Only", "version": "1.0.0"},
    )

    sources = resolve_package_sources(device_root)

    assert tuple(source.id for source in sources) == ("runtime_only",)
    assert sources.warnings == ()
    assert (
        sources.sources[0].definitions_path
        == packages_dir / "runtime_only" / "node_definitions.json"
    )


def test_port_index_follows_the_declaration_even_when_an_option_hides_the_middle(
    tmp_path: Path,
) -> None:
    node_type = _documented_type(tmp_path, DROPDOWN_DEFINITION)

    assert [(port.index, port.id) for port in node_type.inputs] == [(0, "a"), (1, "b"), (2, "c")]
    assert [port.shown_for for port in node_type.inputs] == [
        ("mode=first",),
        ("mode=mid",),
        ("mode=last",),
    ]
    assert [port.always for port in node_type.inputs] == [False, False, False]
    assert node_type.seeded_control_values == {"mode": "mid"}


def test_option_without_active_inputs_marks_every_port_always(tmp_path: Path) -> None:
    definition = {
        **DROPDOWN_DEFINITION,
        "controls": [
            {
                "id": "mode",
                "type": "dropdown",
                "default": "x",
                "affectsInputs": True,
                "options": [{"value": "x", "label": "X"}],
            }
        ],
    }

    node_type = _documented_type(tmp_path, definition)

    assert all(port.always for port in node_type.inputs)
    assert all(port.shown_for == ("mode=x",) for port in node_type.inputs)


def test_empty_active_inputs_list_hides_nothing(tmp_path: Path) -> None:
    definition = {
        **DROPDOWN_DEFINITION,
        "controls": [
            {
                "id": "mode",
                "type": "dropdown",
                "default": "x",
                "affectsInputs": True,
                "options": [{"value": "x", "activeInputs": []}],
            }
        ],
    }

    node_type = _documented_type(tmp_path, definition)

    assert all(port.always for port in node_type.inputs)


def test_two_affecting_dropdowns_union_their_reveals(tmp_path: Path) -> None:
    definition = {
        **DROPDOWN_DEFINITION,
        "controls": [
            {
                "id": "first",
                "type": "dropdown",
                "default": "v1",
                "affectsInputs": True,
                "options": [{"value": "v1", "activeInputs": ["a"]}],
            },
            {
                "id": "second",
                "type": "dropdown",
                "default": "v2",
                "affectsInputs": True,
                "options": [
                    {"value": "v2", "activeInputs": ["b"]},
                    {"value": "v3", "activeInputs": ["b", "c"]},
                ],
            },
        ],
    }

    node_type = _documented_type(tmp_path, definition)

    # The dropdown that is not being varied stays at its default, so both reveals are unioned:
    # `a` and `b` are visible under all three selections, and only the `v3` selection shows `c`.
    assert [port.shown_for for port in node_type.inputs] == [
        ("first=v1", "second=v2", "second=v3"),
        ("first=v1", "second=v2", "second=v3"),
        ("second=v3",),
    ]


def test_multi_dropdown_with_affects_inputs_does_not_narrow_ports(tmp_path: Path) -> None:
    definition = {
        **DROPDOWN_DEFINITION,
        "controls": [
            {
                "id": "mode",
                "type": "multi-dropdown",
                "default": ["a"],
                "affectsInputs": True,
                "options": [{"value": "a", "activeInputs": ["a"]}],
            }
        ],
    }

    node_type = _documented_type(tmp_path, definition)

    assert all(port.always for port in node_type.inputs)
    assert node_type.controls[0].type == "multi-dropdown"
    assert node_type.controls[0].default == ["a"]


def test_input_row_picker_appears_as_an_affecting_control_but_narrows_no_port(
    tmp_path: Path,
) -> None:
    definition = {
        **DROPDOWN_DEFINITION,
        "controls": [],
        "inputs": [
            {
                "id": "value",
                "name": "Value",
                "allowedTypes": ["number"],
                "defaultControl": {
                    "id": "valueMode",
                    "type": "dropdown",
                    "default": "number",
                    "affectsInputs": True,
                    "options": [{"value": "number", "activeInputs": ["value"]}],
                },
            }
        ],
    }

    node_type = _documented_type(tmp_path, definition)

    (port,) = node_type.inputs
    assert port.default_control == "valueMode"
    assert port.always is True
    (picker,) = node_type.controls
    assert picker.id == "valueMode"
    assert picker.origin == "input:value"
    assert picker.affects_inputs is True
    assert node_type.seeded_control_values == {}


def test_seeded_control_values_match_the_declared_defaults(tmp_path: Path) -> None:
    definition = {
        **DROPDOWN_DEFINITION,
        "controls": [
            {"id": "mode", "type": "dropdown", "default": "b", "options": [{"value": "b"}]},
            {"id": "note", "type": "text"},
            {"id": "count", "type": "number"},
            {"id": "enabled", "type": "checkbox"},
        ],
    }

    node_type = _documented_type(tmp_path, definition)

    assert node_type.seeded_control_values == {"mode": "b", "note": "", "count": 0}


def test_number_default_is_clamped_and_snapped(tmp_path: Path) -> None:
    definition = {
        **DROPDOWN_DEFINITION,
        "controls": [
            {"id": "stepped", "type": "number", "default": 7, "min": 0, "max": 10, "step": 4},
            {"id": "clamped", "type": "number", "default": 90, "min": 5, "max": 10},
            {"id": "words", "type": "number", "default": "abc", "min": 2},
        ],
    }

    node_type = _documented_type(tmp_path, definition)

    assert node_type.seeded_control_values == {"stepped": 8, "clamped": 10, "words": 2}
    stepped = node_type.controls[0]
    assert (stepped.min, stepped.max, stepped.step) == (0, 10, 4)


def test_blank_localized_text_is_absent_and_a_blank_entry_is_dropped(tmp_path: Path) -> None:
    definition = {
        **DROPDOWN_DEFINITION,
        "controls": [
            {
                "id": "mode",
                "type": "dropdown",
                "default": "x",
                "label": {"en": "Mode"},
                "description": "   ",
                "options": [
                    {"value": "x", "description": "", "label": {"en": "X", "de": ""}},
                    {"value": "y", "description": {"en": "Uses y.", "de": "  "}},
                ],
            }
        ],
    }

    node_type = _documented_type(tmp_path, definition)

    (control,) = node_type.controls
    assert control.description == {}
    assert control.label == {"en": "Mode"}
    assert control.options[0].description == {}
    assert control.options[0].label == {"en": "X"}
    assert control.options[1].description == {"en": "Uses y."}
    assert node_type.info == {"en": "Probe node.", "de": "Testknoten."}


def test_payload_is_byte_identical_across_two_builds() -> None:
    first = json.dumps(node_docs_payload(resolve_package_sources(DEVICE_ROOT)))
    second = json.dumps(node_docs_payload(resolve_package_sources(DEVICE_ROOT)))

    assert first == second


def test_payload_carries_the_schema_version_and_its_generator() -> None:
    payload = node_docs_payload(resolve_package_sources(DEVICE_ROOT))

    assert payload["schemaVersion"] == NODE_DOCS_SCHEMA_VERSION
    generator = payload["generator"]
    assert isinstance(generator, dict)
    assert generator["name"] == "micro-otter node-docs"
    packages = payload["packages"]
    assert isinstance(packages, list)
    assert [package["id"] for package in packages] == list(BUILTIN_PACKAGE_IDS)


def test_payload_follows_the_index_order_rather_than_the_filesystem(tmp_path: Path) -> None:
    device_root = _device_root(
        tmp_path,
        [("zeta", {"one": {"title": "One"}}), ("alpha", {"two": {"title": "Two"}})],
    )

    payload = node_docs_payload(resolve_package_sources(device_root))

    assert [package["id"] for package in payload["packages"]] == ["zeta", "alpha"]
    assert [package["types"][0]["typeId"] for package in payload["packages"]] == [
        "zeta.one",
        "alpha.two",
    ]


def test_payload_keeps_a_package_that_declares_no_types(tmp_path: Path) -> None:
    device_root = _device_root(tmp_path, [("runtime_only", {})])

    payload = node_docs_payload(resolve_package_sources(device_root))

    (package,) = payload["packages"]
    assert package["id"] == "runtime_only"
    assert package["types"] == []


def test_payload_records_ports_controls_and_seeded_values(tmp_path: Path) -> None:
    source = _single_type_source(tmp_path, DROPDOWN_DEFINITION)

    payload = node_docs_payload((source,))

    (package,) = payload["packages"]
    (node_type,) = package["types"]
    assert node_type["typeId"] == "probe.probe"
    assert node_type["localTypeId"] == "probe"
    assert node_type["seededControlValues"] == {"mode": "mid"}
    ports = node_type["inputs"]
    assert [(port["index"], port["id"], port["always"]) for port in ports] == [
        (0, "a", False),
        (1, "b", False),
        (2, "c", False),
    ]
    assert ports[1]["shownFor"] == ["mode=mid"]
    assert ports[0]["phase"] == "both"
    (control,) = node_type["controls"]
    assert control["origin"] == "control"
    assert [option["value"] for option in control["options"]] == ["first", "mid", "last"]


def test_execution_phase_keeps_a_declared_phase_and_defaults_to_run(tmp_path: Path) -> None:
    declared = _documented_type(
        tmp_path / "declared", {**DROPDOWN_DEFINITION, "executionPhase": "init"}
    )
    undeclared = _documented_type(tmp_path / "undeclared", DROPDOWN_DEFINITION)

    assert declared.execution_phase == "init"
    assert undeclared.execution_phase == "run"


DESCRIBED_DROPDOWN_DEFINITION: dict[str, object] = {
    **DROPDOWN_DEFINITION,
    "controls": [
        {
            "id": "mode",
            "type": "dropdown",
            "label": {"en": "Mode"},
            "default": "first",
            "affectsInputs": True,
            "options": [
                {
                    "value": "first",
                    "label": "First",
                    "description": {"en": "Keeps the first port."},
                    "activeInputs": ["a"],
                },
                {
                    "value": "last",
                    "label": "Last",
                    "description": {"en": "Keeps the last port."},
                    "activeInputs": ["c"],
                },
            ],
        }
    ],
}
"""The same narrowing dropdown with a description on every option, so the gate passes."""


def _coverage(tmp_path: Path, definition: dict[str, object]):
    """Document one synthetic definition and return the coverage of its option descriptions."""

    packages = build_package_docs((_single_type_source(tmp_path, definition),))
    return option_description_coverage(packages)


def test_coverage_reports_an_undescribed_option_with_its_coordinates(tmp_path: Path) -> None:
    coverage = _coverage(tmp_path, DROPDOWN_DEFINITION)

    assert not coverage.complete
    coordinates = [
        (gap.package_id, gap.type_id, gap.control_id, gap.value) for gap in coverage.missing
    ]
    assert coordinates == [
        ("probe", "probe.probe", "mode", "first"),
        ("probe", "probe.probe", "mode", "mid"),
        ("probe", "probe.probe", "mode", "last"),
    ]
    assert coverage.missing[1].selection_key == "mode=mid"
    assert coverage.dynamic == ()


def test_coverage_is_complete_when_every_option_describes_itself(tmp_path: Path) -> None:
    coverage = _coverage(tmp_path, DESCRIBED_DROPDOWN_DEFINITION)

    assert coverage.complete
    assert coverage.missing == ()


def test_coverage_reports_a_run_time_dropdown_as_dynamic_rather_than_missing(
    tmp_path: Path,
) -> None:
    definition = {
        **DESCRIBED_DROPDOWN_DEFINITION,
        "controls": [
            {
                "id": "store",
                "type": "dropdown",
                "label": {"en": "Store"},
                "default": "default",
                "affectsControls": True,
                "dynamicOptions": {"source": "varStores"},
            }
        ],
    }

    coverage = _coverage(tmp_path, definition)

    assert coverage.complete
    assert [(entry.type_id, entry.control_id, entry.source) for entry in coverage.dynamic] == [
        ("probe.probe", "store", "varStores")
    ]


def test_coverage_reads_a_dynamic_dropdown_that_names_its_source_as_a_string(
    tmp_path: Path,
) -> None:
    definition = {
        **DESCRIBED_DROPDOWN_DEFINITION,
        "controls": [
            {
                "id": "store",
                "type": "dropdown",
                "label": {"en": "Store"},
                "default": "default",
                "affectsControls": True,
                "dynamicOptions": "varStores",
            }
        ],
    }

    coverage = _coverage(tmp_path, definition)

    assert [entry.source for entry in coverage.dynamic] == ["varStores"]


def test_coverage_ignores_a_dropdown_that_hides_nothing(tmp_path: Path) -> None:
    definition = {
        **DESCRIBED_DROPDOWN_DEFINITION,
        "controls": [
            {
                "id": "mode",
                "type": "dropdown",
                "label": {"en": "Mode"},
                "default": "first",
                "options": [{"value": "first", "label": "First"}],
            }
        ],
    }

    coverage = _coverage(tmp_path, definition)

    assert coverage.complete
    assert coverage.dynamic == ()


def test_coverage_leaves_an_output_only_dropdown_out_of_scope(tmp_path: Path) -> None:
    definition = {
        **DESCRIBED_DROPDOWN_DEFINITION,
        "controls": [
            {
                "id": "rows",
                "type": "dropdown",
                "label": {"en": "Rows"},
                "default": 1,
                "affectsOutputs": True,
                "options": [{"value": 1, "label": "1", "activeOutputs": ["out"]}],
            }
        ],
    }

    coverage = _coverage(tmp_path, definition)

    assert coverage.complete


def test_the_built_in_packages_describe_every_option_of_a_narrowing_dropdown() -> None:
    """The corpus gate: the shipped definitions leave no narrowing option blank."""

    packages = build_package_docs(resolve_package_sources(DEVICE_ROOT))

    coverage = option_description_coverage(packages)

    assert coverage.missing == ()
    assert [entry.package_id for entry in coverage.dynamic], "the run-time dropdowns are reported"
