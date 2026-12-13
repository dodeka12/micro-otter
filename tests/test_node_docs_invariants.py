"""Structural guards for the node documentation pipeline.

The Python command is the only producer of node documentation. These tests read the tree and assert
that the retired JavaScript renderer stays retired, that the npm scripts delegate to the command
rather than carrying a layout of their own, and that the definitions reader the oracle needs
survived the retirement.
"""

from __future__ import annotations

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
"""Repository root, the base every scanned folder hangs from."""

RETIRED_RENDERER = "generate-node-reference.mjs"
"""File name of the JavaScript renderer this pipeline replaced."""

SCANNED_SUFFIXES = (".mjs", ".js", ".ts", ".json")
"""File kinds that could still import or re-declare the retired renderer."""


def _read(path: Path) -> str:
    """Return the text of *path*."""

    return path.read_text(encoding="utf-8")


def _package_scripts() -> dict[str, str]:
    """Return the ``scripts`` table of ``package.json``."""

    payload = json.loads(_read(ROOT / "package.json"))
    return payload["scripts"]


def test_the_retired_renderer_is_gone() -> None:
    """The file the npm script used to run no longer exists, nor does its test."""

    assert not (ROOT / "tools" / RETIRED_RENDERER).exists()
    assert not (ROOT / "tests" / "tools" / RETIRED_RENDERER.replace(".mjs", ".test.js")).exists()


def test_nothing_references_the_retired_renderer() -> None:
    """No source, tool or data file names the retired renderer any more."""

    offenders: list[str] = []
    for folder in ("src", "tools"):
        for path in sorted((ROOT / folder).rglob("*")):
            if path.suffix not in SCANNED_SUFFIXES or not path.is_file():
                continue
            if RETIRED_RENDERER in _read(path):
                offenders.append(str(path.relative_to(ROOT)))

    assert offenders == [], "nothing may reference the retired renderer: " + ", ".join(offenders)


def test_the_npm_scripts_delegate_to_the_command() -> None:
    """Both scripts run the Python command, so the doc build needs no JavaScript renderer."""

    scripts = _package_scripts()

    assert scripts["generate:node-reference"].startswith("uv run mo nodes docs")
    assert scripts["check:node-reference"].startswith("uv run mo nodes docs --check")
    assert "--no-addons" in scripts["generate:node-reference"], (
        "the repository folder documents the shipped packages only, so an add-on installed on the "
        "machine running the gate cannot turn it red"
    )
    assert "--no-addons" in scripts["check:node-reference"]


def test_the_drift_gate_runs_in_the_local_gate() -> None:
    """``check:ci-local:web`` still calls the drift gate by name."""

    assert "npm run check:node-reference" in _package_scripts()["check:ci-local:web"]


def test_the_definitions_reader_survived_the_retirement() -> None:
    """The oracle still reads definitions through the shared JavaScript reader."""

    reader = ROOT / "tools" / "node-package-definitions.mjs"

    assert reader.is_file()
    assert re.search(r"export (async )?function", _read(reader)), "it still exports its readers"
