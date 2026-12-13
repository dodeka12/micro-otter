"""``micro-otter nodes`` commands: ``docs`` generate and check.

Rendering and argument handling only: the model lives in
:mod:`micro_otter.tools.node_docs` and the page layout in
:mod:`micro_otter.tools.node_docs_pages`, so both stay reusable without Typer or Rich.

The command resolves packages the way the server serves them, through the merged package index of
built-in packages plus ``addons_dir``, so an installed add-on is documented by the same run and in
the same page set as a shipped one. Exit codes follow the convention of the other commands: ``0``
success, ``1`` drift or a package the run could not document, ``2`` a configuration or usage error.
"""

from __future__ import annotations

from pathlib import Path

import typer
from rich import box
from rich.console import Console
from rich.table import Table

from micro_otter.cli.toolchain import fail_config
from micro_otter.config import Config, ConfigError, load_config
from micro_otter.tools.node_docs import (
    MissingOptionDescription,
    NodeDocsError,
    PackageSource,
    PackageSources,
    build_package_docs,
    option_description_coverage,
    resolve_package_sources,
)
from micro_otter.tools.node_docs_pages import (
    DOC_FORMATS,
    build_pages,
    is_generated_file,
)

nodes_app = typer.Typer(
    add_completion=False,
    help="Generate and check the documentation of the node packages",
)

DEVICE_SUBDIR = Path("src") / "micro_otter" / "nodes" / "device"
"""Device root inside a workspace checkout, the folder packages are read from."""

GENERATED_SUBDIR = Path("docs") / "dev" / "nodes" / "generated"
"""Reference folder inside a workspace checkout, the default ``--out``."""

STATE_MISSING = "missing"
"""Drift state of a file the definitions produce and the folder does not hold."""

STATE_OUT_OF_DATE = "out of date"
"""Drift state of a file whose content the definitions changed."""

STATE_STALE = "no longer generated"
"""Drift state of a generated file no current package produces."""


def _load(config_path: Path | None) -> Config:
    """Resolve the configuration, printing a configuration error and exiting ``2``."""

    try:
        return load_config(config_path=config_path)
    except ConfigError as error:
        fail_config(error)
        raise AssertionError("fail_config always raises") from error


def _fail(error: str, code: int) -> None:
    """Print *error* and exit with *code*."""

    typer.echo(error, err=True)
    raise typer.Exit(code=code)


def _fail_drift(problems: list[tuple[str, str]]) -> None:
    """Print the drift table, then exit ``1`` with the command that fixes it."""

    table = Table(title="Node documentation drift", box=box.SIMPLE_HEAD, header_style="bold")
    table.add_column("File")
    table.add_column("State")
    for name, state in problems:
        table.add_row(name, state)
    Console().print(table)
    typer.echo("Run `uv run mo nodes docs` and commit the result.", err=True)
    raise typer.Exit(code=1)


def _fail_option_descriptions(missing: tuple[MissingOptionDescription, ...]) -> None:
    """Print the undescribed options, then exit ``1`` with the command that rechecks them.

    The gate lives here rather than in the renderer because a page can be written with a blank
    *Description* cell and still look finished: failing the run is what keeps the reference honest.
    """

    table = Table(title="Option descriptions missing", box=box.SIMPLE_HEAD, header_style="bold")
    table.add_column("Package")
    table.add_column("Type")
    table.add_column("Control")
    table.add_column("Value")
    for gap in missing:
        table.add_row(gap.package_id, gap.type_id, gap.control_id, str(gap.value))
    Console().print(table)
    typer.echo(
        "Every option of a dropdown that shows or hides ports needs `description` in its "
        "definition. Add the missing ones and run `uv run mo nodes docs`.",
        err=True,
    )
    raise typer.Exit(code=1)


def _read_text(path: Path) -> str:
    """Return the text of *path*, or an empty string when it cannot be read as UTF-8 text."""

    try:
        return path.read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError):
        return ""


def _select_packages(
    sources: PackageSources,
    package_ids: list[str] | None,
) -> tuple[PackageSource, ...]:
    """Return the packages *package_ids* names, or every package when it names none.

    An id that is neither built-in nor installed is a usage error, because a silent empty run
    would look like a package without node types.
    """

    if not package_ids:
        return sources.sources
    known = {source.id: source for source in sources.sources}
    unknown = [package_id for package_id in package_ids if package_id not in known]
    if unknown:
        _fail(
            f"unknown package id(s): {', '.join(unknown)}; "
            f"known ids: {', '.join(known) or 'none'}",
            2,
        )
    wanted = set(package_ids)
    return tuple(source for source in sources.sources if source.id in wanted)


def _stale_files(target: Path, produced: dict[str, str]) -> list[Path]:
    """Return the generated files in *target* that this run does not produce.

    Only files the renderer wrote count: a page carries its generated-file comment and an
    artefact carries the generator name in its envelope, so a hand-written file in the same folder
    is never removed.
    """

    if not target.is_dir():
        return []
    stale: list[Path] = []
    for path in sorted(target.iterdir()):
        if not path.is_file() or path.name in produced:
            continue
        if is_generated_file(path.name, _read_text(path)):
            stale.append(path)
    return stale


def _report_warnings(sources: PackageSources) -> None:
    """Print one line per package the run skipped."""

    for warning in sources.warnings:
        typer.echo(f"warning: {warning.message}", err=True)


def _check(target: Path, files: dict[str, str]) -> None:
    """Compare *files* with the folder, list every difference, and exit ``0`` or ``1``."""

    problems: list[tuple[str, str]] = []
    for name, content in files.items():
        path = target / name
        if not path.is_file():
            problems.append((name, STATE_MISSING))
        elif _read_text(path) != content:
            problems.append((name, STATE_OUT_OF_DATE))
    problems.extend((path.name, STATE_STALE) for path in _stale_files(target, files))

    if problems:
        _fail_drift(problems)
    typer.echo(f"Node documentation is up to date ({len(files)} file(s)).")
    raise typer.Exit(code=0)


def _write(target: Path, files: dict[str, str]) -> None:
    """Write the changed files, remove the stale ones, and report the counts."""

    target.mkdir(parents=True, exist_ok=True)
    written: list[str] = []
    unchanged: list[str] = []
    for name, content in files.items():
        path = target / name
        if path.is_file() and _read_text(path) == content:
            unchanged.append(name)
            continue
        path.write_text(content, encoding="utf-8")
        written.append(name)

    removed: list[str] = []
    for path in _stale_files(target, files):
        path.unlink()
        removed.append(path.name)

    summary = (
        f"Node documentation written to {target}: {len(written)} changed, "
        f"{len(unchanged)} unchanged"
    )
    if removed:
        summary += f", {len(removed)} removed"
    typer.echo(f"{summary}.")
    raise typer.Exit(code=0)


@nodes_app.command("docs")
def docs_command(
    check: bool = typer.Option(
        False,
        "--check",
        help="Report drifted files instead of writing them",
    ),
    package_ids: list[str] | None = typer.Option(
        None,
        "--package",
        help="Package id to document; repeat the option to document several",
    ),
    output_format: str = typer.Option(
        "both",
        "--format",
        help="What to write: md, json, or both",
    ),
    out: Path | None = typer.Option(
        None,
        "--out",
        help="Folder to write into (default: docs/dev/nodes/generated)",
    ),
    addons_dir: Path | None = typer.Option(
        None,
        "--addons-dir",
        help="Add-on folder to read instead of the configured one",
    ),
    no_addons: bool = typer.Option(
        False,
        "--no-addons",
        help="Document the built-in packages only",
    ),
    strict: bool = typer.Option(
        False,
        "--strict",
        help="Fail on a package that cannot be documented instead of skipping it",
    ),
    config_path: Path | None = typer.Option(
        None,
        "--config",
        help="micro-otter.toml to read instead of discovering one",
    ),
) -> None:
    """Generate the node reference pages and the JSON artefacts beside them, or check them.

    The run reads every package the server serves — built-in packages first, then the add-ons
    installed in the add-ons folder — and writes one Markdown page per package plus the index page
    and one artefact file per package. ``--check`` renders the same files, compares them with the
    folder, writes nothing, and exits 1 when a file would change.

    A run fails before rendering when a dropdown that shows or hides ports holds an option without
    a description: the *Description* column of its options table is the only place a reader learns
    what choosing it does, so an undescribed option is a missing page, not a cosmetic gap.

    Nothing is written inside a package folder, so an add-on author can point ``--out`` at their
    own documentation folder without touching a manifest or an asset list.
    """

    if output_format.strip().lower() not in DOC_FORMATS:
        _fail(f"unknown format '{output_format}'; use {', '.join(DOC_FORMATS)}", 2)

    config = _load(config_path)
    device_root = (config.workspace_root / DEVICE_SUBDIR).resolve()
    if no_addons:
        addons_root: Path | None = None
    elif addons_dir is not None:
        addons_root = addons_dir.resolve()
    else:
        addons_root = config.addons_dir

    try:
        sources = resolve_package_sources(device_root, addons_root, strict=strict)
    except NodeDocsError as error:
        _fail(f"node-docs: {error}", 1)
        return
    _report_warnings(sources)

    selected = _select_packages(sources, package_ids)
    coverage = option_description_coverage(build_package_docs(selected))
    if not coverage.complete:
        _fail_option_descriptions(coverage.missing)

    try:
        files = build_pages(selected, definitions_base=device_root, formats=(output_format,))
    except (OSError, ValueError) as error:
        _fail(f"node-docs: {error}", 1)
        return

    target = (out or (config.workspace_root / GENERATED_SUBDIR)).resolve()
    if check:
        _check(target, files)
    _write(target, files)


__all__ = ["nodes_app"]
