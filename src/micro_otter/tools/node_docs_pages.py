"""Render the node reference pages from the documentation model.

The model (:mod:`micro_otter.tools.node_docs`) states the facts; this module owns the layout, so
the pages committed under ``docs/dev/nodes/generated/`` and the pages a plain ``mo nodes docs
--out <dir>`` run writes are the same bytes. Nothing here imports Typer or Rich: the renderer is a
pure function of the model, and the command that writes the files is a separate module.

Three rules keep a page readable and stable:

* **One spelling helper.** Localized text is shown in English with the local id as the fallback,
  every cell carries text (an em dash rather than an empty cell), and a value that is not a string
  is printed as the JSON literal a document writes.
* **One table helper.** Every table comes from :func:`_table`, so a column cannot be added in one
  place and forgotten in another.
* **Nothing is invented.** A fact the model does not carry prints an em dash instead of a guess:
  the *Shown for* column applies to input ports, and an output row prints an em dash there.

The file names are the contract with the documentation tree: ``<package>.md`` and ``index.md`` are
the pages, and ``<package>.json`` is the artefact of the same package
(:func:`micro_otter.tools.node_docs.package_docs_payload`).
"""

from __future__ import annotations

import json
import re
from collections.abc import Mapping, Sequence
from pathlib import Path

from micro_otter.tools.node_docs import (
    CONTROL_ORIGIN_DECLARED,
    CONTROL_ORIGIN_INPUT_PREFIX,
    DROPDOWN_TYPE,
    NODE_DOCS_GENERATOR,
    NUMBER_TYPE,
    ControlDoc,
    NodeTypeDoc,
    OptionDoc,
    PackageDoc,
    PackageSource,
    PackageSources,
    PortDoc,
    build_package_docs,
    package_docs_payload,
)

GENERATED_NOTICE = (
    "<!-- Generated file. Do not edit: the reference is rebuilt from the node definitions by\n"
    "     `uv run mo nodes docs`, so change the definition and regenerate. -->"
)
"""First line block of every generated page: who owns it and how to rebuild it."""

GENERATED_MARKER = "<!-- Generated file."
"""Prefix a page carries; the presence of this comment marks a file the renderer owns."""

ARTEFACT_MARKER = str(NODE_DOCS_GENERATOR["name"])
"""Generator name an artefact records in its envelope, which marks it as renderer output."""

SCHEMA_VERSION_KEY = '"schemaVersion"'
"""Envelope key an artefact carries, checked together with :data:`ARTEFACT_MARKER`."""

INDEX_PAGE_NAME = "index.md"
"""File name of the index page that links every package page."""

PAGE_SUFFIX = ".md"
"""Suffix of a generated page."""

ARTEFACT_SUFFIX = ".json"
"""Suffix of a generated artefact file."""

FORMAT_MARKDOWN = "md"
"""``--format`` value that writes the Markdown pages."""

FORMAT_JSON = "json"
"""``--format`` value that writes the JSON artefacts and no page."""

FORMAT_BOTH = "both"
"""``--format`` value that writes the pages and the artefacts."""

DOC_FORMATS = (FORMAT_MARKDOWN, FORMAT_JSON, FORMAT_BOTH)
"""Every accepted ``--format`` value, in the order the help text lists them."""

DEFAULT_LANGUAGE = "en"
"""Language a page shows; a definition that declares another one falls back to its first text."""

PARAGRAPH_WIDTH = 96
"""Longest line a wrapped paragraph may produce."""

MAX_LISTED_OPTIONS = 8
"""Dropdown values a Controls row spells out before it is abbreviated."""

CHECKBOX_TYPE = "checkbox"
"""Control type whose values are the two booleans."""

JSON_INDENT = 4
"""Indentation of a fenced JSON block in a page, the width the pages have always used."""

ARTEFACT_INDENT = 2
"""Indentation of an artefact file, the same width the other JSON commands emit."""

EM_DASH = "\u2014"
"""Text of a cell whose value the definition does not declare."""

ALWAYS_VISIBLE = "always"
"""*Shown for* cell of a port that no option hides."""

NO_CONNECTORS = "This type has no connectors."
"""Sentence a type without any connector prints instead of an empty table."""

NO_CONTROLS = "This type has no controls."
"""Sentence a type without any control prints instead of an empty table."""

_ANCHOR_DROP = re.compile(r"[^0-9A-Za-z_\- ]+")
"""Characters the heading anchor drops, the rule the documentation link checker applies."""

_ANCHOR_SPACE = re.compile(r"\s+")
"""Whitespace the heading anchor turns into a hyphen."""


def _english(text: Mapping[str, str], fallback: str = "") -> str:
    """Return the text a page shows for a localized map.

    English wins; a definition that declares only another language is used as it stands, and
    *fallback* covers a map the reader found empty. The model already dropped blank entries, so a
    non-blank entry is the only one this ever returns.
    """

    if not text:
        return fallback
    preferred = text.get(DEFAULT_LANGUAGE)
    if isinstance(preferred, str) and preferred.strip():
        return preferred.strip()
    for entry in text.values():
        if isinstance(entry, str) and entry.strip():
            return entry.strip()
    return fallback


def _literal(value: object) -> str:
    """Return *value* as a page spells it: a string verbatim, anything else as its JSON literal.

    A definition's values are not all strings — a dropdown may offer ``2`` or ``true`` — and a
    document writes those as JSON, so the page prints them the same way.
    """

    if isinstance(value, str):
        return value
    if value is None:
        return ""
    return json.dumps(value, ensure_ascii=False, default=str)


def _code(value: object) -> str:
    """Return *value* as a backticked table cell, or an em dash when it is absent or blank."""

    text = _literal(value).strip()
    if not text:
        return EM_DASH
    return f"`{text.replace('|', chr(92) + '|')}`"


def _code_list(values: Sequence[object]) -> str:
    """Return *values* as comma-separated code spans, or an em dash when the list is empty."""

    items = [_literal(value).strip() for value in values]
    present = [item for item in items if item]
    return ", ".join(_code(item) for item in present) if present else EM_DASH


def _description(text: Mapping[str, str]) -> str:
    """Return a description cell: the English text, or an em dash when none is declared."""

    return _english(text, EM_DASH)


def _table(headers: Sequence[str], rows: Sequence[Sequence[str]]) -> str:
    """Render one Markdown table, without a trailing newline."""

    lines = [
        f"| {' | '.join(headers)} |",
        f"| {' | '.join('---' for _ in headers)} |",
    ]
    lines.extend(f"| {' | '.join(row)} |" for row in rows)
    return "\n".join(lines)


def _json_block(value: object) -> str:
    """Render a fenced JSON block, without a trailing newline."""

    body = json.dumps(value, indent=JSON_INDENT, ensure_ascii=False)
    return f"```json\n{body}\n```"


def _wrap_paragraph(text: str, width: int = PARAGRAPH_WIDTH) -> str:
    """Break *text* into lines of at most *width* characters.

    A definition's info text is a single sentence; keeping it inside the width the rest of the
    prose uses keeps a diff readable when one word changes.
    """

    lines: list[str] = []
    current = ""
    for word in text.split():
        if not current:
            current = word
        elif len(current) + 1 + len(word) <= width:
            current = f"{current} {word}"
        else:
            lines.append(current)
            current = word
    if current:
        lines.append(current)
    return "\n".join(lines)


def anchor_for(type_id: str) -> str:
    """Return the anchor a package page gives the heading of *type_id*.

    The heading text is the backticked type id, so GitHub and the documentation link checker
    lower-case it, drop every character that is not a word character, a hyphen or a space, and
    turn each space into a hyphen: ``webview.radar-display`` becomes ``webviewradar-display``.
    """

    lowered = _ANCHOR_DROP.sub("", type_id.lower()).strip()
    return _ANCHOR_SPACE.sub("-", lowered)


def _shown_for(port: PortDoc) -> str:
    """Return the *Shown for* cell of an input port: its selections, or ``always``."""

    if port.always:
        return ALWAYS_VISIBLE
    if not port.shown_for:
        return EM_DASH
    return ", ".join(_code(key) for key in port.shown_for)


def _origin_cell(control: ControlDoc) -> str:
    """Return the *Origin* cell of a control: ``control`` or the input row that declares it."""

    if control.origin == CONTROL_ORIGIN_DECLARED:
        return _code(CONTROL_ORIGIN_DECLARED)
    port_id = control.origin[len(CONTROL_ORIGIN_INPUT_PREFIX) :]
    return f"input {_code(port_id)}"


def describe_control_values(control: ControlDoc) -> str:
    """Return the values a control accepts, for the Controls table.

    A hand-written document has to name a dropdown option exactly, so the values are listed rather
    than just the control type; a long list is abbreviated to keep the table readable. A dropdown
    that resolves its options at run time has no value to list, so the cell names its source
    instead — the same fact the *Options* section spells out below.
    """

    if control.type == DROPDOWN_TYPE:
        if control.dynamic:
            return _dynamic_options_cell(control)
        values = [_literal(option.value).strip() for option in control.options]
        present = [value for value in values if value]
        if not present:
            return EM_DASH
        listed = present[:MAX_LISTED_OPTIONS]
        rendered = ", ".join(_code(value) for value in listed)
        hidden = len(present) - len(listed)
        return f"{rendered} … (+{hidden})" if hidden > 0 else rendered

    if control.type == NUMBER_TYPE:
        parts: list[str] = []
        if control.min is not None and control.max is not None:
            parts.append(f"{_code(control.min)} … {_code(control.max)}")
        elif control.min is not None:
            parts.append(f"≥ {_code(control.min)}")
        elif control.max is not None:
            parts.append(f"≤ {_code(control.max)}")
        if control.step is not None:
            parts.append(f"step {_code(control.step)}")
        return ", ".join(parts) if parts else "any number"

    if control.type == CHECKBOX_TYPE:
        return f"{_code(True)}, {_code(False)}"

    return EM_DASH


def _dynamic_options_cell(control: ControlDoc) -> str:
    """Return the *Values* cell of a dropdown whose options are resolved at run time."""

    if control.dynamic_source:
        return f"resolved at run time from {_code(control.dynamic_source)}"
    return "resolved at run time"


def _headline(node_type: NodeTypeDoc) -> str:
    """Return the one-line summary under a type heading: title, category, execution phase."""

    title = _english(node_type.title, node_type.local_id)
    category = node_type.category or "uncategorised"
    return (
        f"**{title}** · category {_code(category)} · "
        f"execution phase {_code(node_type.execution_phase)}"
    )


def _connector_table(node_type: NodeTypeDoc) -> str:
    """Return the connector table of one type.

    The index column is what a document stores in a connection: a connection names its two ends by
    node id and picks the port by position, so the index is the position in the declared list and
    not the connector id.
    """

    headers = [
        "Index",
        "Id",
        "Direction",
        "Name",
        "Types",
        "Initial types",
        "Phase",
        "Description",
        "Shown for",
    ]
    rows: list[list[str]] = []
    for port in node_type.inputs:
        rows.append(
            [
                str(port.index),
                _code(port.id),
                "in",
                _english(port.name, EM_DASH),
                _code_list(port.allowed_types),
                _code_list(port.initial_types),
                _code(port.phase),
                _description(port.description),
                _shown_for(port),
            ]
        )
    for output in node_type.outputs:
        rows.append(
            [
                str(output.index),
                _code(output.id),
                "out",
                _english(output.name, EM_DASH),
                _code_list(output.allowed_types),
                _code_list(output.initial_types),
                _code(output.phase),
                _description(output.description),
                EM_DASH,
            ]
        )
    return _table(headers, rows) if rows else NO_CONNECTORS


def _connector_notes(node_type: NodeTypeDoc) -> list[str]:
    """Return the cautionary blocks that follow the connector table, when a type needs one."""

    notes: list[str] = []
    narrowing = [
        control
        for control in node_type.controls
        if control.affects_inputs or control.affects_outputs
    ]
    if narrowing:
        names = ", ".join(_code(control.id) for control in narrowing)
        notes.append(
            f"The connector set depends on {names}: an option of that control reveals or hides\n"
            "connectors, so the indices above describe the declaration and not every option. The\n"
            "*Shown for* column names the selections that show an input port, and `always` "
            "means no\n"
            "option hides it."
        )
    output_affecting = [control for control in narrowing if control.affects_outputs]
    if output_affecting:
        names = ", ".join(_code(control.id) for control in output_affecting)
        notes.append(
            f"An output row prints an em dash in *Shown for*, because {names} narrows the output\n"
            "list: the option table of that control below states which outputs each option keeps."
        )
    if any(output.type_input_sources for output in node_type.outputs):
        notes.append(
            "Some port types follow the type that arrives at another port, so the types above are\n"
            "the declaration and not the only ones a connection can carry. The *Types* cell "
            "states\n"
            "what the declaration accepts."
        )
    return notes


def _shown_ports(option: OptionDoc, port_indices: Mapping[str, int]) -> str:
    """Return the *Shows ports* cell: the input ports an option leaves visible, with indices."""

    if not option.active_inputs:
        return EM_DASH
    cells: list[str] = []
    for port_id in option.active_inputs:
        index = port_indices.get(port_id)
        cells.append(f"`{index} {port_id}`" if index is not None else _code(port_id))
    return ", ".join(cells)


def _option_heading(control: ControlDoc) -> str:
    """Return the heading of a control's *Options* block, naming the input row when it has one."""

    heading = f"#### {_code(control.id)}"
    if control.origin != CONTROL_ORIGIN_DECLARED:
        port_id = control.origin[len(CONTROL_ORIGIN_INPUT_PREFIX) :]
        heading += f" (input row {_code(port_id)})"
    return heading


def _option_table(control: ControlDoc, port_indices: Mapping[str, int]) -> str:
    """Return the heading and option table of one affecting control."""

    headers = ["Value", "Label", "Description", "Shows ports", "Shows controls"]
    if control.affects_outputs:
        headers.append("Shows outputs")

    rows: list[list[str]] = []
    for option in control.options:
        row = [
            _code(option.value),
            _english(option.label, EM_DASH),
            _description(option.description),
            _shown_ports(option, port_indices),
            _code_list(option.active_controls),
        ]
        if control.affects_outputs:
            row.append(_code_list(option.active_outputs))
        rows.append(row)

    return f"{_option_heading(control)}\n\n{_table(headers, rows)}"


def _dynamic_option_block(control: ControlDoc) -> str:
    """Return the block that replaces the option table of a run-time-resolved dropdown.

    A ``dynamicOptions`` control declares no option, so there is nothing to describe inline: the
    page says where the list comes from instead of printing an empty table. That is also why the
    option-description gate reports such a control as not authorable rather than as missing.
    """

    if control.dynamic_source:
        sentence = (
            f"The option list of {_code(control.id)} is resolved at run time from "
            f"{_code(control.dynamic_source)}: the definition declares no option to print here, "
            "and a document writes one of the values that source offers."
        )
    else:
        sentence = (
            f"The option list of {_code(control.id)} is resolved at run time: the definition "
            "declares no option to print here."
        )
    return f"{_option_heading(control)}\n\n{sentence}"


def _option_blocks(node_type: NodeTypeDoc) -> list[str]:
    """Return the *Options* section blocks, empty when no control changes what shows."""

    affecting = [
        control
        for control in node_type.controls
        if (control.options or control.dynamic)
        and (control.affects_inputs or control.affects_controls or control.affects_outputs)
    ]
    if not affecting:
        return []

    port_indices = {port.id: port.index for port in node_type.inputs}
    blocks = [
        "An option of the controls below changes which ports or controls show. *Shows ports*\n"
        "names the input ports an option leaves visible, together with their declaration index."
    ]
    blocks.extend(
        _dynamic_option_block(control) if control.dynamic else _option_table(control, port_indices)
        for control in affecting
    )
    return blocks


def _control_blocks(node_type: NodeTypeDoc) -> list[str]:
    """Return the *Controls* section blocks: the table and, when needed, its origin note."""

    if not node_type.controls:
        return [NO_CONTROLS]

    rows = [
        [
            _code(control.id),
            _code(control.type),
            describe_control_values(control),
            _description(control.description),
            _origin_cell(control),
        ]
        for control in node_type.controls
    ]
    blocks = [_table(["Id", "Type", "Values", "Description", "Origin"], rows)]
    if any(control.origin != CONTROL_ORIGIN_DECLARED for control in node_type.controls):
        blocks.append(
            "An `input` origin marks a control that belongs to an input row: it is edited in that\n"
            "row, and its value is stored with the input, so a document carries it in\n"
            "`inputDefaults` rather than in `controlValues` or in the block below."
        )
    return blocks


def render_node_type_section(node_type: NodeTypeDoc) -> str:
    """Render the section of one node type, starting with its heading."""

    blocks = [f"## {_code(node_type.type_id)}", _headline(node_type)]
    info = _english(node_type.info)
    if info:
        blocks.append(_wrap_paragraph(info))
    blocks.append("### Connectors")
    blocks.append(_connector_table(node_type))
    blocks.extend(_connector_notes(node_type))

    options = _option_blocks(node_type)
    if options:
        blocks.append("### Options")
        blocks.extend(options)

    blocks.append("### Controls")
    blocks.extend(_control_blocks(node_type))
    blocks.append("### Default control values")
    blocks.append(_json_block(dict(node_type.seeded_control_values)))
    blocks.append("### Default input values")
    if node_type.seeded_input_values:
        blocks.append(_json_block(dict(node_type.seeded_input_values)))
        blocks.append(
            "An unwired input contributes the value above; a node overrides it with an\n"
            "`inputDefaults` entry of the same name. An input this block does not name declares\n"
            "no default, so an unwired port reaches the node empty and the node's own code\n"
            "decides what that means."
        )
    else:
        blocks.append(
            "No input declares a default, so every unwired port reaches the node empty."
        )
    return "\n\n".join(blocks)


def _package_header(package: PackageDoc, definitions_label: str) -> str:
    """Return the header block of a package page: title, intro, field table and closing note."""

    return "\n\n".join(
        [
            GENERATED_NOTICE,
            f"# {_code(package.id)} nodes",
            (
                f"Every node type of {package.name} ({_code(package.id)}), in the order the "
                "definitions\ndeclare them. A document names a type by its fully qualified id, so "
                "a section heading below\nis the exact `type` value to write."
            ),
            _table(
                ["Field", "Value"],
                [
                    ["Package", _code(package.id)],
                    ["Name", package.name or EM_DASH],
                    ["Version", _code(package.version)],
                    ["Definitions", _code(definitions_label) if definitions_label else EM_DASH],
                    ["Node types", str(len(package.types))],
                ],
            ),
            (
                "Control values are the defaults a new node starts with; a control the type does "
                "not declare\ncannot appear in a document. See [the graph JSON "
                "format](../graph-json-format.md) for the\ndocument that holds a node and its "
                "values."
            ),
            (
                "**Default input values** is the second seeded map: an input row's own default, "
                "which an\nunwired port contributes. It is written into `inputDefaults`, the "
                "counterpart of\n`controlValues`."
            ),
            (
                "A connector's *Phase* cell and the execution phase in a type's heading follow one "
                "rule: an\n`init` port carries initialization-phase data, a `loop` port loop-phase "
                "data, and `both`\neither, so a wire may not cross from `init` to `loop`. The "
                "heading names the type's own\nphase — `init` for a node that runs during "
                "initialization, `run` for the default, one in the\nmain loop. [The graph JSON "
                "format](../graph-json-format.md#phases) states that rule, and why a\ncontrol "
                "value decides which ports a document may wire."
            ),
        ]
    )


def render_package_page(package: PackageDoc, definitions_label: str = "") -> str:
    """Render the reference page of one node package, ending with a newline."""

    blocks = [_package_header(package, definitions_label)]
    blocks.extend(render_node_type_section(node_type) for node_type in package.types)
    return "\n\n".join(block.strip("\n") for block in blocks) + "\n"


def render_index_page(packages: Sequence[PackageDoc]) -> str:
    """Render the index page that links every package page, ending with a newline."""

    package_rows = [
        [
            f"[{_code(package.id)}]({package.id}{PAGE_SUFFIX})",
            package.name or EM_DASH,
            _code(package.version),
            str(len(package.types)),
        ]
        for package in packages
    ]
    type_rows = [
        [
            f"[{_code(node_type.type_id)}]"
            f"({package.id}{PAGE_SUFFIX}#{anchor_for(node_type.type_id)})",
            _english(node_type.title, EM_DASH),
            _code(node_type.category or "uncategorised"),
            f"{len(node_type.inputs)} / {len(node_type.outputs)}",
        ]
        for package in packages
        for node_type in package.types
    ]

    blocks = [
        GENERATED_NOTICE,
        "# Node reference",
        (
            "One page per node package, generated from that package\u2019s definitions. The "
            "package page holds\nthe connectors, the controls and the default control values of "
            "every type it declares."
        ),
        (
            "A document stores every node as a small record: `type` is one of the ids below, and\n"
            "`controlValues` maps a control id to a value. [The graph JSON\n"
            "format](../graph-json-format.md) describes that document and the connector indices "
            "the\ntables below count."
        ),
        "## Packages",
        _table(["Package", "Name", "Version", "Node types"], package_rows),
        "## All node types",
        (
            "The table lists every shipped node type with its category and its connector counts\n"
            "(inputs / outputs), and links the section that documents it."
        ),
        _table(["Type", "Title", "Category", "Connectors"], type_rows),
    ]
    return "\n\n".join(blocks) + "\n"


def render_package_artefact(package: PackageDoc) -> str:
    """Render the machine-readable artefact of one package, ending with a newline."""

    payload = package_docs_payload(package)
    return json.dumps(payload, indent=ARTEFACT_INDENT, ensure_ascii=False) + "\n"


def requested_formats(formats: Sequence[str]) -> frozenset[str]:
    """Return the concrete formats a ``--format`` value stands for, refusing an unknown one.

    Raises:
        ValueError: *formats* names something other than ``md``, ``json`` or ``both``.
    """

    requested: set[str] = set()
    for value in formats:
        name = value.strip().lower()
        if name == FORMAT_BOTH:
            requested.update((FORMAT_MARKDOWN, FORMAT_JSON))
        elif name in (FORMAT_MARKDOWN, FORMAT_JSON):
            requested.add(name)
        else:
            raise ValueError(f"unknown node documentation format {value!r}")
    return frozenset(requested)


def _definitions_label(source: PackageSource, base: Path | None) -> str:
    """Return the definitions path as a page prints it.

    A built-in package shows its path inside the device root
    (``node_pkgs/vars/node_definitions.json``). An add-on lives outside it, so the label falls back
    to the file's place inside its own package, which stays readable and portable.
    """

    definitions_path = source.definitions_path
    if base is not None:
        try:
            return definitions_path.resolve().relative_to(Path(base).resolve()).as_posix()
        except ValueError:
            pass
    package_dir = source.manifest_path.parent
    try:
        relative = definitions_path.resolve().relative_to(package_dir.resolve())
    except ValueError:
        return definitions_path.name
    return f"{source.id}/{relative.as_posix()}"


def build_pages(
    sources: PackageSources | Sequence[PackageSource],
    *,
    definitions_base: Path | None = None,
    formats: Sequence[str] = (FORMAT_MARKDOWN, FORMAT_JSON),
) -> dict[str, str]:
    """Render every requested file, keyed by the file name inside the output folder.

    *sources* is the resolved package set; *definitions_base* is the folder the pages name
    definitions files against (the device root); *formats* holds ``md``, ``json`` or ``both``. A
    Markdown run always produces the index page, so a page set is never orphaned.

    Raises:
        ValueError: *formats* names something other than ``md``, ``json`` or ``both``.
    """

    requested = requested_formats(formats)
    source_list = list(sources)
    packages = build_package_docs(source_list)

    files: dict[str, str] = {}
    for source, package in zip(source_list, packages, strict=True):
        if FORMAT_MARKDOWN in requested:
            label = _definitions_label(source, definitions_base)
            files[f"{package.id}{PAGE_SUFFIX}"] = render_package_page(package, label)
        if FORMAT_JSON in requested:
            files[f"{package.id}{ARTEFACT_SUFFIX}"] = render_package_artefact(package)
    if FORMAT_MARKDOWN in requested:
        files[INDEX_PAGE_NAME] = render_index_page(packages)
    return files


def is_generated_file(name: str, content: str) -> bool:
    """Whether *content* is a file this renderer writes.

    A run only replaces or removes files it recognises as its own output: a page carries the
    generated-file comment, and an artefact carries the generator name and the schema version of
    its envelope. A hand-written file in the same folder is left alone.
    """

    if name.endswith(PAGE_SUFFIX):
        return content.lstrip().startswith(GENERATED_MARKER)
    if name.endswith(ARTEFACT_SUFFIX):
        return ARTEFACT_MARKER in content and SCHEMA_VERSION_KEY in content
    return False
