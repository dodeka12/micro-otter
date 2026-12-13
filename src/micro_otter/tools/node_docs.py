"""Describe every node type the server can serve, as structured documentation data.

The node-docs pipeline needs the facts the app itself reads from a package's
``node_definitions.json``: the ports with their declaration index, the outputs, the controls
with their options, and the rule that decides which ports a dropdown selection leaves
visible. This module reads them from the merged package view the server serves
(:func:`micro_otter.tools.addon_store.merged_index_payload`), so a built-in package and an
installed add-on are described by the same code path.

Three rules keep the model honest:

* **Read-only.** Nothing here writes a file or repairs a definition; a broken package is
  skipped with a collected warning, and only ``strict`` turns that into an error.
* **The app owns the semantics.** Port visibility reproduces ``resolveActiveInputIds()`` and
  the seeded control values reproduce the runtime patch
  (``buildControlValuesForRuntimeSnapshot()``), including each control type's own default
  normalization. ``tests/test_node_docs_golden.py`` holds both against a fixture the app's own
  code generates, so a divergence fails instead of drifting.
* **Nothing is flattened.** Localized text stays a ``{lang: text}`` map and a blank or absent
  text stays absent, the rule ``hasLocalizedText()`` applies in the app; the renderer decides
  which language a page shows.

The model is also what the option-description gate reads
(:func:`option_description_coverage`): a dropdown that changes which ports or controls show has to
describe each of its options, and a dropdown whose options are resolved at run time is reported as
not authorable instead of missing.

The module is deliberately dependency-free (standard library plus the add-on inventory), so
the CLI can render it without importing Typer or Rich.
"""

from __future__ import annotations

import json
import math
from collections.abc import Iterator, Mapping, Sequence
from dataclasses import dataclass
from pathlib import Path

from micro_otter.tools.addon_store import (
    ADDON_INDEX_ROOT,
    BUILTIN_INDEX_RELATIVE,
    merged_index_payload,
)

NODE_DOCS_SCHEMA_VERSION = 1
"""Version of the JSON artefact :func:`node_docs_payload` emits.

A consumer that cannot read this number must refuse the file rather than guess at its shape.
"""

NODE_DOCS_GENERATOR: Mapping[str, object] = {
    "name": "micro-otter node-docs",
    "module": "micro_otter.tools.node_docs",
}
"""Provenance the artefact records.

Deliberately free of versions and timestamps: the artefact is compared byte for byte, so any
run-dependent value would make the comparison useless.
"""

DEFAULT_DEFINITIONS_NAME = "node_definitions.json"
"""Definitions file a package manifest names through ``nodeDefs``, when it names none."""

DEFINITIONS_FIELD = "nodeDefs"
"""Manifest key naming the definitions file, relative to the manifest's own folder."""

MANIFEST_FIELD = "manifest"
"""Index-entry key naming the manifest path, relative to the entry's root."""

ENTRY_ROOT_FIELD = "root"
"""Index-entry key naming which root the entry's ``manifest`` path resolves against."""

BUILTIN_PACKAGES_RELATIVE = BUILTIN_INDEX_RELATIVE.parent
"""Folder the built-in index's ``manifest`` paths resolve against.

An index entry's ``manifest`` is ``node_pkgs``-relative — ``"<id>/manifest.json"`` — while the
entry's ``root`` says which folder joins it: this one for a built-in package, the addons root
for an installed one.
"""

NODE_TYPES_FIELD = "nodeTypes"
"""Definitions key whose dict holds one definition per local type id."""

DROPDOWN_TYPE = "dropdown"
"""Control type that narrows ports when it declares ``affectsInputs``."""

MULTI_DROPDOWN_TYPE = "multi-dropdown"
"""Control type the app models with the dropdown class but never counts as narrowing ports."""

DYNAMIC_OPTIONS_FIELD = "dynamicOptions"
"""Control key that resolves the option list at run time instead of declaring it inline."""

DYNAMIC_OPTIONS_SOURCE_FIELD = "source"
"""``dynamicOptions`` key naming where the options come from, which a page can print."""

NUMBER_TYPE = "number"
"""Control type whose default the app coerces, clamps to its bounds and snaps to its step."""

TEXT_TYPE = "text"
"""Control type whose default the app coerces to a string."""

CONTROL_ORIGIN_DECLARED = "control"
"""``ControlDoc.origin`` of a control declared in the definition's ``controls`` array."""

CONTROL_ORIGIN_INPUT_PREFIX = "input:"
"""Prefix of ``ControlDoc.origin`` for a picker declared by an input row's ``defaultControl``."""

CONNECTOR_PHASES = ("init", "loop", "both")
"""Accepted connector phases; anything else normalizes to :data:`DEFAULT_CONNECTOR_PHASE`."""

DEFAULT_CONNECTOR_PHASE = "both"
"""Phase the app assumes for a connector that declares none, or declares an unknown one."""

EXECUTION_PHASES = CONNECTOR_PHASES
"""Accepted ``executionPhase`` values of a node type, the same three a connector accepts."""

DEFAULT_EXECUTION_PHASE = "run"
"""What a page prints for a type that declares no ``executionPhase``.

The app runs such a type in the loop phase; the page keeps the historical word so an unchanged
definition keeps an unchanged page.
"""

_MISSING = object()
"""Marker for a key that is absent, as opposed to present with a JSON ``null`` value.

The app's control classes distinguish ``undefined`` from ``null`` (``Number(undefined)`` is
``NaN``, ``Number(null)`` is ``0``), so the reader has to keep the difference.
"""


class NodeDocsError(RuntimeError):
    """Raised by :func:`resolve_package_sources` in ``strict`` mode.

    Strict mode is what the add-on CI path uses: a package that cannot be documented has to
    fail the run instead of quietly disappearing from the generated pages.
    """


LocalizedText = Mapping[str, str]
"""Localized text as the definitions carry it: a locale code mapped to its text."""


@dataclass(frozen=True)
class PackageSource:
    """One node package, with the files the documentation model is read from.

    The record is immutable because it is the answer to "what does this server serve?", which
    a later phase may print, cache or hand to a subprocess without re-reading the index.
    """

    id: str
    """Package id, which is also the first half of every fully qualified type id."""

    manifest_path: Path
    """Path of the manifest the package was declared through."""

    definitions_path: Path
    """Path the manifest's ``nodeDefs`` resolves to, or the default definitions path.

    It may not exist: a package that ships only a runtime module declares no types.
    """

    name: str
    """Human-readable package name from the manifest, falling back to the id."""

    version: str
    """Package version from the manifest, or an empty string when it declares none."""

    is_addon: bool
    """Whether the package was installed under the addons root instead of shipping built in."""


@dataclass(frozen=True)
class NodeDocsWarning:
    """A package the run could not describe, and why."""

    package_id: str
    """Id of the package the warning is about; empty when the index entry carried none."""

    path: Path
    """File the reader gave up on."""

    message: str
    """One sentence a user can act on."""


@dataclass(frozen=True)
class PackageSources:
    """The packages one documentation run describes, plus the warnings it collected."""

    sources: tuple[PackageSource, ...]
    """Package records in index order."""

    warnings: tuple[NodeDocsWarning, ...]
    """Packages that were skipped, in index order; empty on a healthy tree."""

    def __iter__(self) -> Iterator[PackageSource]:
        """Iterate the package records, so a caller can skip the ``.sources`` hop."""

        return iter(self.sources)

    def __len__(self) -> int:
        """Return how many packages the run describes."""

        return len(self.sources)


@dataclass(frozen=True)
class OptionDoc:
    """One dropdown option: its value, its texts, and what choosing it reveals."""

    value: object
    """The option's value, as the definition declares it (``null`` when it declares none)."""

    label: LocalizedText
    """Localized option label; empty when the option declares none."""

    description: LocalizedText
    """Localized one-sentence description; empty when the option declares none."""

    active_inputs: tuple[str, ...]
    """Port ids this option reveals, in declaration order and without duplicates."""

    active_controls: tuple[str, ...]
    """Control ids this option reveals, in declaration order and without duplicates."""

    active_outputs: tuple[str, ...]
    """Output ids this option reveals, in declaration order and without duplicates."""


@dataclass(frozen=True)
class ControlDoc:
    """One documented control, either declared by the type or by an input row."""

    id: str
    """Control id, which is also the key the app stores its value under."""

    type: str
    """Declared control type (``dropdown``, ``number``, ``text``, ``checkbox``, …)."""

    origin: str
    """``"control"`` for the ``controls`` array, ``"input:<portId>"`` for an input-row picker."""

    label: LocalizedText
    """Localized control label; empty when the control declares none."""

    description: LocalizedText
    """Localized description; empty when the control declares none or describes itself blank."""

    default: object
    """The value a freshly created node holds, after the app's own normalization for the type."""

    min: float | int | None
    """Declared lower bound of a numeric control, or ``None``."""

    max: float | int | None
    """Declared upper bound of a numeric control, or ``None``."""

    step: float | int | None
    """Declared step of a numeric control, or ``None`` when absent or not positive."""

    affects_inputs: bool
    """Whether selecting an option narrows the visible ports."""

    affects_controls: bool
    """Whether selecting an option hides other controls."""

    affects_outputs: bool
    """Whether selecting an option narrows the visible outputs."""

    options: tuple[OptionDoc, ...]
    """Declared options in declaration order; empty for a control without options."""

    dynamic: bool
    """Whether the option list is resolved at run time rather than declared inline."""

    dynamic_source: str
    """Named source the run-time options come from, or an empty string when it names none."""


@dataclass(frozen=True)
class PortDoc:
    """One input port, its declaration slot and the selections that show it."""

    index: int
    """Declaration index, which is the connector number a document writes."""

    id: str
    """Declared port id, matching the ``activeInputs`` entries that reveal it."""

    name: LocalizedText
    """Localized port name; empty when the port declares none."""

    description: LocalizedText
    """Localized port description; empty when the port declares none."""

    allowed_types: tuple[str, ...]
    """Data types the port accepts, as declared; empty when it declares none."""

    initial_types: tuple[str, ...]
    """Data types the port starts with, as declared; empty when it declares none."""

    phase: str
    """Connector phase (``init``, ``loop`` or ``both``), normalized like the app's connector."""

    default_control: str | None
    """Id of the input row's ``defaultControl`` picker, modelled in ``controls``, or ``None``."""

    shown_for: tuple[str, ...]
    """Selection keys (``"<controlId>=<value>"``) that leave this port visible.

    Empty with ``always`` set, which is the case for a type whose dropdowns narrow nothing.
    """

    always: bool
    """Whether every selection shows this port, so no page has to qualify it."""


@dataclass(frozen=True)
class OutputDoc:
    """One output port."""

    index: int
    """Declaration index, which is the connector number a document writes."""

    id: str
    """Declared output id."""

    name: LocalizedText
    """Localized port name; empty when the port declares none."""

    description: LocalizedText
    """Localized port description; empty when the port declares none."""

    allowed_types: tuple[str, ...]
    """Types the output can carry: its ``allowedTypes``, else the single ``outputType``."""

    initial_types: tuple[str, ...]
    """Types the output starts with; empty when the output declares none."""

    phase: str
    """Connector phase the output declares, normalized like an input's phase."""

    type_input_sources: tuple[str, ...]
    """Ports whose type this output unions; empty unless the output declares a union."""


@dataclass(frozen=True)
class NodeTypeDoc:
    """One documented node type."""

    type_id: str
    """Fully qualified id in the ``<package>.<local>`` form a document writes."""

    local_id: str
    """Type id inside its package, the key of the definitions file."""

    package_id: str
    """Id of the package that declares the type."""

    title: LocalizedText
    """Localized node title; empty when the definition declares none."""

    category: str
    """Declared palette category, or an empty string."""

    icon: str
    """Declared icon path, or an empty string."""

    execution_phase: str
    """``executionPhase`` as the definition declares it, or ``run`` when it declares none.

    The value a page prints: a type that declares no phase runs in the loop phase, and the pages
    keep the historical word ``run`` for that case so an unchanged definition keeps a page.
    """

    info: LocalizedText
    """Localized node description shown in the info panel."""

    inputs: tuple[PortDoc, ...]
    """Input ports in declaration order."""

    outputs: tuple[OutputDoc, ...]
    """Output ports in declaration order."""

    controls: tuple[ControlDoc, ...]
    """Declared controls in declaration order, then the input-row pickers in port order."""

    seeded_control_values: Mapping[str, object]
    """Values the app fills in for a document that omits this node's ``controlValues``.

    An input row's ``defaultControl`` picker seeds the input's ``inputDefaults`` entry instead,
    so it never appears here; a control whose default is absent or ``null`` seeds nothing.
    """

    seeded_input_values: Mapping[str, object]
    """Values an unwired input contributes, keyed by input id.

    The transpiler reads ``inputDefaults[inputId]`` first and falls back to the input row's
    ``defaultControl.default``, so this map is what a document has to write into ``inputDefaults``
    to restate the seeded state, and what the page names for an author who wants to know what an
    unwired port contributes. A port without a ``defaultControl`` picker, or whose picker declares
    no default, contributes nothing and is absent here.
    """


@dataclass(frozen=True)
class PackageDoc:
    """One documented package and the types it declares."""

    id: str
    """Package id."""

    name: str
    """Human-readable package name from the manifest, falling back to the id."""

    version: str
    """Package version from the manifest, or an empty string when it declares none."""

    types: tuple[NodeTypeDoc, ...]
    """Declared types in declaration order; empty for a package that ships only a runtime."""


@dataclass(frozen=True)
class MissingOptionDescription:
    """One option of a port-changing dropdown that does not describe itself."""

    package_id: str
    """Package that declares the type offering the option."""

    type_id: str
    """Fully qualified id of the type offering the option."""

    control_id: str
    """Id of the control — a declared dropdown or an input row's picker — offering the option."""

    value: object
    """The option's value, as the definition declares it."""

    @property
    def selection_key(self) -> str:
        """Return the ``"<controlId>=<value>"`` key the pages document the option under."""

        return _selection_key(self.control_id, self.value)


@dataclass(frozen=True)
class DynamicOptionSource:
    """A dropdown whose options are resolved at run time, so no inline option can describe them."""

    package_id: str
    """Package that declares the type offering the options."""

    type_id: str
    """Fully qualified id of the type offering the options."""

    control_id: str
    """Id of the control whose options are resolved at run time."""

    source: str
    """Named source the app resolves the options from, or an empty string when it names none."""


@dataclass(frozen=True)
class OptionCoverage:
    """What the option-description gate found: the gaps, and the controls it cannot check."""

    missing: tuple[MissingOptionDescription, ...]
    """Every undescribed option of an in-scope control, in model order."""

    dynamic: tuple[DynamicOptionSource, ...]
    """The in-scope controls that resolve their options at run time, in model order.

    They are listed rather than reported as missing: there is no inline option in the definition
    to describe, so a report that counted them would ask for work that cannot be done.
    """

    @property
    def complete(self) -> bool:
        """Whether every option of every in-scope control describes itself."""

        return not self.missing


def resolve_package_sources(
    device_root: Path,
    addons_root: Path | None = None,
    *,
    strict: bool = False,
) -> PackageSources:
    """Return one :class:`PackageSource` per package the server can serve, in index order.

    The packages are taken from the merged index the server itself serves, so the documented
    set equals the served set: built-in packages first, then installed add-ons in id order,
    with an add-on that shadows a built-in id dropped by the merge.

    *device_root* is the device tree (``src/micro_otter/nodes/device``); *addons_root* is the
    user's addons folder, or ``None`` for an installation without add-ons. A package whose
    manifest, definitions file or ``nodeTypes`` object cannot be read is skipped with a
    :class:`NodeDocsWarning`; *strict* raises :class:`NodeDocsError` on the first such package
    instead, which is what the add-on CI path needs.

    An **absent** definitions file is not a warning: a package may ship only runtime modules
    and then declares zero types, and that package still belongs in the documented list.
    """

    device_root = Path(device_root)
    addons_root_path = None if addons_root is None else Path(addons_root)
    payload = merged_index_payload(device_root, addons_root_path)
    declared = payload.get("packages")
    entries: list[object] = list(declared) if isinstance(declared, list) else []

    sources: list[PackageSource] = []
    warnings: list[NodeDocsWarning] = []
    for entry in entries:
        resolved = _resolve_entry(device_root, addons_root_path, entry)
        if isinstance(resolved, NodeDocsWarning):
            if strict:
                raise NodeDocsError(resolved.message)
            warnings.append(resolved)
            continue
        sources.append(resolved)

    return PackageSources(sources=tuple(sources), warnings=tuple(warnings))


def _resolve_entry(
    device_root: Path,
    addons_root: Path | None,
    entry: object,
) -> PackageSource | NodeDocsWarning:
    """Resolve one index entry, returning either its source record or the reason it failed."""

    if not isinstance(entry, Mapping):
        return NodeDocsWarning(
            package_id="",
            path=device_root,
            message=f"the package index of {device_root} contains an entry that is not an object",
        )

    package_id = _text_field(entry, "id") or ""
    declared_manifest = _text_field(entry, MANIFEST_FIELD)
    if not package_id or declared_manifest is None:
        return NodeDocsWarning(
            package_id=package_id,
            path=device_root,
            message="a package index entry declares no id or no manifest path",
        )

    is_addon = entry.get(ENTRY_ROOT_FIELD) == ADDON_INDEX_ROOT
    if is_addon and addons_root is None:
        return NodeDocsWarning(
            package_id=package_id,
            path=device_root,
            message=f"package '{package_id}' is an add-on but no addons root was given",
        )

    root = (
        addons_root
        if is_addon and addons_root is not None
        else device_root / BUILTIN_PACKAGES_RELATIVE
    )
    manifest_path = _resolve_declared(root, declared_manifest)
    manifest = _read_json_object(manifest_path)
    if manifest is None:
        return NodeDocsWarning(
            package_id=package_id,
            path=manifest_path,
            message=(
                f"the manifest of package '{package_id}' at {manifest_path} "
                "is missing or not JSON"
            ),
        )

    declared_definitions = _text_field(manifest, DEFINITIONS_FIELD)
    definitions_path = _resolve_declared(
        manifest_path.parent,
        declared_definitions or DEFAULT_DEFINITIONS_NAME,
    )
    problem = _definitions_problem(package_id, definitions_path)
    if problem is not None:
        return problem

    return PackageSource(
        id=package_id,
        manifest_path=manifest_path,
        definitions_path=definitions_path,
        name=_text_field(manifest, "name") or package_id,
        version=_text_field(manifest, "version") or "",
        is_addon=is_addon,
    )


def _definitions_problem(package_id: str, definitions_path: Path) -> NodeDocsWarning | None:
    """Return why *definitions_path* cannot be documented, or ``None`` when it can.

    An absent file is fine — the package then declares no types — but a file that exists and
    does not parse, or whose ``nodeTypes`` is not an object, is a broken package.
    """

    if not definitions_path.is_file():
        return None
    definitions = _read_json_object(definitions_path)
    if definitions is None:
        return NodeDocsWarning(
            package_id=package_id,
            path=definitions_path,
            message=(
                f"the node definitions of package '{package_id}' at {definitions_path} "
                "are not a JSON object"
            ),
        )
    declared = definitions.get(NODE_TYPES_FIELD)
    if declared is not None and not isinstance(declared, Mapping):
        return NodeDocsWarning(
            package_id=package_id,
            path=definitions_path,
            message=(
                f"the node definitions of package '{package_id}' at {definitions_path} "
                "declare a nodeTypes value that is not an object"
            ),
        )
    return None


def _read_json_object(path: Path) -> Mapping[str, object] | None:
    """Return the JSON object stored at *path*, or ``None`` when it is missing or not an object.

    The add-on inventory keeps its own reader private, and this module must stay importable
    without reaching into another module's internals, so the tolerant read is repeated here.
    """

    try:
        payload = json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return payload if isinstance(payload, dict) else None


def _resolve_declared(base_dir: Path, declared: str) -> Path:
    """Join a manifest-declared relative path (with ``/`` separators) onto *base_dir*."""

    segments = [segment for segment in declared.split("/") if segment]
    return Path(base_dir).joinpath(*segments) if segments else Path(base_dir)


def _text_field(source: Mapping[str, object], key: str) -> str | None:
    """Return the stripped string *key* of *source*, or ``None`` when absent or not text."""

    value = source.get(key)
    if not isinstance(value, str):
        return None
    return value.strip() or None


def build_package_docs(
    sources: PackageSources | Sequence[PackageSource],
) -> tuple[PackageDoc, ...]:
    """Return one documented package per source, in the order the sources are given.

    Accepts either the :class:`PackageSources` a resolution returns or a plain sequence, so a
    test can document a single hand-made source without building an index for it.
    """

    return tuple(_build_package(source) for source in _iter_sources(sources))


def build_node_type_docs(
    sources: PackageSources | Sequence[PackageSource],
) -> tuple[NodeTypeDoc, ...]:
    """Return every documented node type, packages in order and types in declaration order."""

    return tuple(doc for package in build_package_docs(sources) for doc in package.types)


def option_description_coverage(packages: Sequence[PackageDoc]) -> OptionCoverage:
    """Return the option descriptions still missing, and the controls the gate cannot check.

    The scope is every dropdown — a declared control or an input row's picker — that declares
    ``affectsInputs`` or ``affectsControls``: a selection of such a control hides ports or controls,
    so its options are the ones a hand-author has to choose between and the ones a reader cannot
    work out from the page. A ``multi-dropdown`` never narrows ports in the app, and a dropdown that
    declares ``affectsOutputs`` alone hides outputs while still listing every option value in the
    page's *Values* cell, so neither is in scope; a description there is welcome and renders.

    A control that declares ``dynamicOptions`` holds no inline option at all — the app fills the
    list in at run time — so it is reported in :attr:`OptionCoverage.dynamic` with the source it
    resolves against, and never as a missing description.
    """

    missing: list[MissingOptionDescription] = []
    dynamic: list[DynamicOptionSource] = []
    for package in packages:
        for node_type in package.types:
            for control in node_type.controls:
                if not (control.affects_inputs or control.affects_controls):
                    continue
                if control.type != DROPDOWN_TYPE:
                    continue
                if control.dynamic:
                    dynamic.append(
                        DynamicOptionSource(
                            package_id=package.id,
                            type_id=node_type.type_id,
                            control_id=control.id,
                            source=control.dynamic_source,
                        )
                    )
                    continue
                missing.extend(
                    MissingOptionDescription(
                        package_id=package.id,
                        type_id=node_type.type_id,
                        control_id=control.id,
                        value=option.value,
                    )
                    for option in control.options
                    if not option.description
                )
    return OptionCoverage(missing=tuple(missing), dynamic=tuple(dynamic))


def _iter_sources(
    sources: PackageSources | Sequence[PackageSource],
) -> tuple[PackageSource, ...]:
    """Return the package records of *sources*, whichever container shape was passed."""

    return sources.sources if isinstance(sources, PackageSources) else tuple(sources)


def _build_package(source: PackageSource) -> PackageDoc:
    """Read the definitions file of *source* and document every type it declares."""

    definitions = _read_json_object(source.definitions_path) or {}
    declared = definitions.get(NODE_TYPES_FIELD)
    types: list[NodeTypeDoc] = []
    if isinstance(declared, Mapping):
        for local_id, definition in declared.items():
            if not isinstance(local_id, str):
                continue
            raw = definition if isinstance(definition, Mapping) else {}
            types.append(_build_node_type(source, local_id, raw))
    return PackageDoc(
        id=source.id,
        name=source.name,
        version=source.version,
        types=tuple(types),
    )


def _build_node_type(
    source: PackageSource,
    local_id: str,
    definition: Mapping[str, object],
) -> NodeTypeDoc:
    """Document one node type of *source*, including the ports each selection reveals."""

    input_definitions = _object_list(definition.get("inputs"))
    control_definitions = _object_list(definition.get("controls"))
    port_ids = tuple(_text_or_empty(item.get("id")) for item in input_definitions)
    selections = _visibility_selections(control_definitions, port_ids)

    controls: list[ControlDoc] = [
        _build_control(control, CONTROL_ORIGIN_DECLARED) for control in control_definitions
    ]

    ports: list[PortDoc] = []
    seeded_inputs: dict[str, object] = {}
    for index, port_definition in enumerate(input_definitions):
        port_id = _text_or_empty(port_definition.get("id"))
        picker = port_definition.get("defaultControl")
        picker_id = None
        if isinstance(picker, Mapping):
            picker_id = _text_or_empty(picker.get("id")) or None
            if picker_id:
                controls.append(_build_control(picker, f"{CONTROL_ORIGIN_INPUT_PREFIX}{port_id}"))
            seeded_value = _control_default(picker)
            if seeded_value is not None:
                seeded_inputs[port_id] = seeded_value
        shown_for = tuple(key for key, visible in selections if port_id in visible)
        ports.append(
            PortDoc(
                index=index,
                id=port_id,
                name=_localized(port_definition.get("name")),
                description=_localized(port_definition.get("description")),
                allowed_types=_string_list(port_definition.get("allowedTypes")),
                initial_types=_string_list(port_definition.get("initialTypes")),
                phase=_connector_phase(port_definition.get("phase")),
                default_control=picker_id,
                shown_for=shown_for,
                always=len(shown_for) == len(selections),
            )
        )

    outputs = [
        OutputDoc(
            index=index,
            id=_text_or_empty(output_definition.get("id")),
            name=_localized(output_definition.get("name")),
            description=_localized(output_definition.get("description")),
            allowed_types=_output_types(output_definition),
            initial_types=_string_list(output_definition.get("initialTypes")),
            phase=_connector_phase(output_definition.get("phase")),
            type_input_sources=_id_list(output_definition.get("typeInputSources")),
        )
        for index, output_definition in enumerate(_object_list(definition.get("outputs")))
    ]

    seeded = {
        control.id: control.default
        for control in controls
        if control.origin == CONTROL_ORIGIN_DECLARED and control.default is not None
    }

    return NodeTypeDoc(
        type_id=f"{source.id}.{local_id}",
        local_id=local_id,
        package_id=source.id,
        title=_localized(definition.get("title")),
        category=_text_or_empty(definition.get("category")),
        icon=_text_or_empty(definition.get("icon")),
        execution_phase=_execution_phase(definition.get("executionPhase")),
        info=_localized(definition.get("info")),
        inputs=tuple(ports),
        outputs=tuple(outputs),
        controls=tuple(controls),
        seeded_control_values=seeded,
        seeded_input_values=seeded_inputs,
    )


def _build_control(control: Mapping[str, object], origin: str) -> ControlDoc:
    """Document one control definition, normalizing its default like the app's control class."""

    control_type = _text_or_empty(control.get("type"))
    is_number = control_type == NUMBER_TYPE
    dynamic_options = control.get(DYNAMIC_OPTIONS_FIELD)
    return ControlDoc(
        id=_text_or_empty(control.get("id")),
        type=control_type,
        origin=origin,
        label=_localized(control.get("label")),
        description=_localized(control.get("description")),
        default=_control_default(control),
        min=_number_bound(control.get("min")) if is_number else None,
        max=_number_bound(control.get("max")) if is_number else None,
        step=_step_bound(control.get("step")) if is_number else None,
        affects_inputs=bool(control.get("affectsInputs")),
        affects_controls=bool(control.get("affectsControls")),
        affects_outputs=bool(control.get("affectsOutputs")),
        options=tuple(_build_option(option) for option in _object_list(control.get("options"))),
        dynamic=bool(dynamic_options),
        dynamic_source=_dynamic_options_source(dynamic_options),
    )


def _dynamic_options_source(dynamic_options: object) -> str:
    """Return the named source a ``dynamicOptions`` descriptor resolves against.

    The app reads the descriptor as an object and looks the option list up by ``source``; a
    definition that declares the key as a plain string still names one, so both shapes are read.
    """

    if isinstance(dynamic_options, Mapping):
        return _text_or_empty(dynamic_options.get(DYNAMIC_OPTIONS_SOURCE_FIELD))
    return _text_or_empty(dynamic_options)


def _build_option(option: Mapping[str, object]) -> OptionDoc:
    """Document one dropdown option, keeping the reveal declarations as declared."""

    return OptionDoc(
        value=option.get("value"),
        label=_localized(option.get("label")),
        description=_localized(option.get("description")),
        active_inputs=_id_list(option.get("activeInputs")),
        active_controls=_id_list(option.get("activeControls")),
        active_outputs=_id_list(option.get("activeOutputs")),
    )


def _visibility_selections(
    control_definitions: Sequence[Mapping[str, object]],
    port_ids: Sequence[str],
) -> tuple[tuple[str, frozenset[str]], ...]:
    """Return ``(selection key, visible port ids)`` for every option of every narrowing dropdown.

    The rule is the app's ``resolveActiveInputIds()``: only a control of type ``dropdown`` with
    a truthy ``affectsInputs`` counts, its selected value is its own value or — for the other
    narrowing dropdowns, which stay at their default — that default, the option is matched by
    strict value equality, and the revealed ids of all counting dropdowns are **unioned**. An
    empty union means "no restriction", so every declared port stays visible; that is why an
    option without ``activeInputs`` (or with an empty list) hides nothing.
    """

    dropdowns = [control for control in control_definitions if _narrows_ports(control)]
    if not dropdowns:
        return ()

    all_ports = frozenset(port_ids)
    selections: list[tuple[str, frozenset[str]]] = []
    for dropdown in dropdowns:
        control_id = _text_or_empty(dropdown.get("id"))
        for option in _object_list(dropdown.get("options")):
            revealed: list[str] = []
            for other in dropdowns:
                selected = option.get("value") if other is dropdown else _control_default(other)
                for port_id in _active_input_ids(other, selected):
                    if port_id not in revealed:
                        revealed.append(port_id)
            selections.append(
                (_selection_key(control_id, option.get("value")), frozenset(revealed) or all_ports)
            )
    return tuple(selections)


def _narrows_ports(control: Mapping[str, object]) -> bool:
    """Return whether *control* counts in ``resolveActiveInputIds()``: a dropdown with an id.

    ``multi-dropdown`` shares the dropdown model but is excluded by the app's exact type test,
    and a control without an ``id`` can never be selected, so neither narrows anything.
    """

    return (
        control.get("type") == DROPDOWN_TYPE
        and bool(control.get("affectsInputs"))
        and bool(_text_or_empty(control.get("id")))
    )


def _active_input_ids(control: Mapping[str, object], selected: object) -> tuple[str, ...]:
    """Return the ports the option matching *selected* reveals, or nothing when none matches."""

    for option in _object_list(control.get("options")):
        if _same_value(option.get("value"), selected):
            return _id_list(option.get("activeInputs"))
    return ()


def _selection_key(control_id: str, value: object) -> str:
    """Return the ``"<controlId>=<value>"`` key a selection is documented under.

    A string value is used verbatim; anything else is written the way JavaScript's
    ``JSON.stringify()`` writes it, so the Python and JavaScript sides agree byte for byte.
    """

    if isinstance(value, str):
        return f"{control_id}={value}"
    return f"{control_id}={json.dumps(value, sort_keys=True, separators=(',', ':'))}"


def _control_default(control: Mapping[str, object]) -> object:
    """Return the value a freshly created node holds for *control*.

    The app's control classes normalize the declared default on construction, and a node record
    stores the normalized value, so the documentation has to normalize it too:

    * ``dropdown`` / ``multi-dropdown`` resolve the default against the option values, unless
      the control declares ``dynamicOptions`` (its options are filled in later, so the app keeps
      the declared value);
    * ``number`` is coerced, clamped to ``min``/``max`` and snapped to ``step``;
    * ``text`` is coerced to a string, so a control without a default seeds ``""``;
    * every other type keeps the declared value as it stands.
    """

    declared = control.get("default", _MISSING)
    control_type = _text_or_empty(control.get("type"))

    if control_type in (DROPDOWN_TYPE, MULTI_DROPDOWN_TYPE):
        if control.get("dynamicOptions"):
            return None if declared is _MISSING else declared
        return _normalize_dropdown_value(declared, control)
    if control_type == NUMBER_TYPE:
        return _coerce_number(
            declared,
            _number_bound(control.get("min")),
            _number_bound(control.get("max")),
            _step_bound(control.get("step")),
        )
    if control_type == TEXT_TYPE:
        return "" if declared is _MISSING or declared is None else _js_string(declared)
    return None if declared is _MISSING else declared


def _normalize_dropdown_value(declared: object, control: Mapping[str, object]) -> object:
    """Resolve a dropdown default against its options, the way the dropdown class does.

    A list (a ``multi-dropdown`` selection) is kept as it stands; a value that is one of the
    option values is kept; anything else falls back to the first option's value, or ``null``
    when the control declares no options at all.
    """

    option_values = [option.get("value") for option in _object_list(control.get("options"))]
    if isinstance(declared, list):
        return list(declared)
    if declared is not _MISSING and any(
        _same_value(declared, option_value) for option_value in option_values
    ):
        return declared
    return option_values[0] if option_values else None


def _coerce_number(
    value: object,
    min_bound: float | int | None,
    max_bound: float | int | None,
    step: float | int | None,
) -> float | int:
    """Coerce, clamp and snap a numeric default exactly like ``NodeControlNumber.coerceValue()``.

    A value that is not a finite number falls back to the lower bound, or to ``0`` when the
    control declares none; the result is snapped to the declared step measured from the lower
    bound, then clamped again because snapping can leave the range.
    """

    numeric = _js_number(value)
    if numeric is None:
        return 0 if min_bound is None else _plain_number(float(min_bound))

    lowered = float(min_bound) if min_bound is not None else None
    raised = float(max_bound) if max_bound is not None else None

    clamped = numeric
    if lowered is not None:
        clamped = max(clamped, lowered)
    if raised is not None:
        clamped = min(clamped, raised)

    if step is not None:
        base = 0.0 if lowered is None else lowered
        clamped = base + _js_round((clamped - base) / float(step)) * float(step)
        if lowered is not None:
            clamped = max(clamped, lowered)
        if raised is not None:
            clamped = min(clamped, raised)

    return _plain_number(clamped)


def _js_number(value: object) -> float | None:
    """Return ``Number(value)`` as a float, or ``None`` when JavaScript would see a non-number.

    ``undefined`` and ``null`` are distinguished like JavaScript distinguishes them
    (``Number(undefined)`` is ``NaN``, ``Number(null)`` is ``0``), which is why the readers pass
    :data:`_MISSING` for an absent key instead of ``None``.
    """

    if value is _MISSING:
        return None
    if value is None:
        return 0.0
    if isinstance(value, bool):
        return 1.0 if value else 0.0
    if isinstance(value, int | float):
        numeric = float(value)
        return numeric if math.isfinite(numeric) else None
    if isinstance(value, str):
        return _parse_number_text(value)
    return None


def _parse_number_text(text: str) -> float | None:
    """Parse the numeric-string subset ``Number()`` accepts, or return ``None`` for ``NaN``."""

    trimmed = text.strip()
    if not trimmed:
        return 0.0
    if trimmed.lower() in {"infinity", "+infinity", "-infinity"}:
        return None
    try:
        return float(trimmed)
    except ValueError:
        pass
    try:
        return float(int(trimmed, 0))
    except ValueError:
        return None


def _js_string(value: object) -> str:
    """Return ``String(value)`` the way a text control coerces its default."""

    if value is None or value is _MISSING:
        return ""
    if isinstance(value, bool):
        return "true" if value else "false"
    return str(value)


def _js_round(value: float) -> float:
    """Return ``Math.round(value)``: the nearest integer, halves rounded towards +infinity."""

    return float(math.floor(value + 0.5))


def _plain_number(value: float) -> float | int:
    """Return *value* as an ``int`` when it is integral, so the artefact reads like JSON does."""

    if value.is_integer() and abs(value) < 2**53:
        return int(value)
    return value


def _number_bound(value: object) -> float | int | None:
    """Return a declared numeric bound, or ``None`` when it is absent or not a finite number.

    The app tests the declared bound with ``Number.isFinite()``, which does **not** coerce a
    string, so ``"3"`` is no bound at all.
    """

    if isinstance(value, bool) or not isinstance(value, int | float):
        return None
    numeric = float(value)
    if not math.isfinite(numeric):
        return None
    return _plain_number(numeric)


def _step_bound(value: object) -> float | int | None:
    """Return a declared step, or ``None`` when it is absent, not finite or not positive."""

    bound = _number_bound(value)
    if bound is None or bound <= 0:
        return None
    return bound


def _same_value(left: object, right: object) -> bool:
    """Return whether JavaScript's ``===`` holds between *left* and *right*.

    Python equates ``True`` with ``1`` and two equal lists, JavaScript does neither, so option
    matching compares by type first and treats containers as identical only when the two sides
    are the same object.
    """

    if isinstance(left, bool) or isinstance(right, bool):
        return left is right
    if isinstance(left, int | float) and isinstance(right, int | float):
        return left == right
    if isinstance(left, str) or isinstance(right, str):
        return isinstance(left, str) and isinstance(right, str) and left == right
    if left is None or right is None:
        return left is None and right is None
    return left is right


def _localized(value: object) -> dict[str, str]:
    """Return *value* as a ``{locale: text}`` map, dropping every blank entry.

    A string is the ``en`` text, exactly like the app's label normalization; a blank or absent
    value yields an empty map, the rule ``hasLocalizedText()`` applies, so a definition that
    describes nothing never turns into ``{"en": ""}``.
    """

    if isinstance(value, str):
        return {"en": value} if value.strip() else {}
    if not isinstance(value, Mapping):
        return {}
    localized: dict[str, str] = {}
    for locale, text in value.items():
        if isinstance(locale, str) and isinstance(text, str) and text.strip():
            localized[locale] = text
    return localized


def _id_list(value: object) -> tuple[str, ...]:
    """Return the identifier list *value* with blanks dropped and duplicates collapsed.

    This is the app's own normalization for a reveal list: only strings count, each is trimmed,
    an empty one is skipped, and a repeated id is added once.
    """

    if not isinstance(value, list):
        return ()
    ids: list[str] = []
    for entry in value:
        if not isinstance(entry, str):
            continue
        normalized = entry.strip()
        if normalized and normalized not in ids:
            ids.append(normalized)
    return tuple(ids)


def _string_list(value: object) -> tuple[str, ...]:
    """Return the string entries of *value* in declared order, the shape a type list has."""

    if not isinstance(value, list):
        return ()
    return tuple(entry for entry in value if isinstance(entry, str))


def _object_list(value: object) -> tuple[Mapping[str, object], ...]:
    """Return the JSON objects of a list, skipping anything that is not an object."""

    if not isinstance(value, list):
        return ()
    return tuple(entry for entry in value if isinstance(entry, Mapping))


def _output_types(output_definition: Mapping[str, object]) -> tuple[str, ...]:
    """Return the types an output can carry.

    A definition spells them either as a list in ``allowedTypes`` or as the single
    ``outputType`` its generator reads, and the app treats the two the same way.
    """

    declared = _string_list(output_definition.get("allowedTypes"))
    if declared:
        return declared
    single = _text_or_empty(output_definition.get("outputType"))
    return (single,) if single else ()


def _text_or_empty(value: object) -> str:
    """Return *value* as trimmed text, or an empty string when it is not a string.

    Trimming keeps a declared id comparable with the trimmed ids a reveal list carries.
    """

    return value.strip() if isinstance(value, str) else ""


def _connector_phase(value: object) -> str:
    """Return the connector phase, normalizing an absent or unknown one to ``both``."""

    return value if value in CONNECTOR_PHASES else DEFAULT_CONNECTOR_PHASE


def _execution_phase(value: object) -> str:
    """Return the type's execution phase, or :data:`DEFAULT_EXECUTION_PHASE` when absent."""

    return value if value in EXECUTION_PHASES else DEFAULT_EXECUTION_PHASE


def node_docs_payload(
    sources: PackageSources | Sequence[PackageSource],
) -> dict[str, object]:
    """Return the versioned JSON artefact the node-docs pipeline writes and compares.

    The payload is a pure function of the packages: the key order is fixed, packages follow the
    index and types follow the definition, and nothing run-dependent is recorded — no timestamp,
    no host path, no dependency version — so two runs over the same tree serialise to the same
    bytes and a drift check can compare them.
    """

    return _artefact(build_package_docs(sources))


def package_docs_payload(package: PackageDoc) -> dict[str, object]:
    """Return the same artefact, holding one package, as the per-package file carries.

    A run writes one file per package, so the envelope is identical and only the package list
    differs; a consumer reads both with one parser.
    """

    return _artefact((package,))


def _artefact(packages: Sequence[PackageDoc]) -> dict[str, object]:
    """Wrap *packages* in the versioned envelope both artefact forms share."""

    return {
        "schemaVersion": NODE_DOCS_SCHEMA_VERSION,
        "generator": dict(NODE_DOCS_GENERATOR),
        "packages": [_serialize_package(package) for package in packages],
    }


def _serialize_package(package: PackageDoc) -> dict[str, object]:
    """Return the artefact record of one package; a package without types keeps an empty list."""

    return {
        "id": package.id,
        "name": package.name,
        "version": package.version,
        "types": [_serialize_node_type(node_type) for node_type in package.types],
    }


def _serialize_node_type(node_type: NodeTypeDoc) -> dict[str, object]:
    """Return the artefact record of one node type."""

    return {
        "typeId": node_type.type_id,
        "localTypeId": node_type.local_id,
        "packageId": node_type.package_id,
        "title": dict(node_type.title),
        "category": node_type.category,
        "icon": node_type.icon,
        "executionPhase": node_type.execution_phase,
        "info": dict(node_type.info),
        "inputs": [_serialize_port(port) for port in node_type.inputs],
        "outputs": [_serialize_output(output) for output in node_type.outputs],
        "controls": [_serialize_control(control) for control in node_type.controls],
        "seededControlValues": dict(node_type.seeded_control_values),
        "seededInputValues": dict(node_type.seeded_input_values),
    }


def _serialize_port(port: PortDoc) -> dict[str, object]:
    """Return the artefact record of one input port."""

    return {
        "index": port.index,
        "id": port.id,
        "name": dict(port.name),
        "description": dict(port.description),
        "allowedTypes": list(port.allowed_types),
        "initialTypes": list(port.initial_types),
        "phase": port.phase,
        "defaultControl": port.default_control,
        "shownFor": list(port.shown_for),
        "always": port.always,
    }


def _serialize_output(output: OutputDoc) -> dict[str, object]:
    """Return the artefact record of one output port."""

    return {
        "index": output.index,
        "id": output.id,
        "name": dict(output.name),
        "description": dict(output.description),
        "allowedTypes": list(output.allowed_types),
        "initialTypes": list(output.initial_types),
        "phase": output.phase,
        "typeInputSources": list(output.type_input_sources),
    }


def _serialize_control(control: ControlDoc) -> dict[str, object]:
    """Return the artefact record of one control, input-row pickers included."""

    return {
        "id": control.id,
        "type": control.type,
        "origin": control.origin,
        "label": dict(control.label),
        "description": dict(control.description),
        "default": control.default,
        "min": control.min,
        "max": control.max,
        "step": control.step,
        "affectsInputs": control.affects_inputs,
        "affectsControls": control.affects_controls,
        "affectsOutputs": control.affects_outputs,
        "dynamic": control.dynamic,
        "dynamicSource": control.dynamic_source,
        "options": [_serialize_option(option) for option in control.options],
    }


def _serialize_option(option: OptionDoc) -> dict[str, object]:
    """Return the artefact record of one dropdown option."""

    return {
        "value": option.value,
        "label": dict(option.label),
        "description": dict(option.description),
        "activeInputs": list(option.active_inputs),
        "activeControls": list(option.active_controls),
        "activeOutputs": list(option.active_outputs),
    }
