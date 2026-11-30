"""Orchestration of ``mo webapp build``: the hosted bundle and its manifest.

Everything here is stdlib plus the sibling :mod:`webapp_*` modules, so a test can drive the command
with an injected runner and no npm, Node.js or network. The guards run in a fixed order and each
carries a stable ``webapp-build-*`` code:

==============================  ======================================
Guard                           Code
==============================  ======================================
no ``package.json``/vite cfg    ``webapp-build-source-missing``
no ``npm`` on ``PATH``          ``webapp-build-tool-missing``
no ``node_modules``             ``webapp-build-dependencies-missing``
out dir is ``_dist/webapp``     ``webapp-build-out-dir-unsafe``
``--no-build`` missing a file   ``webapp-build-output-missing``
build lacks ``privacy.html``    ``webapp-build-failed``
npm exits non-zero              ``webapp-build-failed``
==============================  ======================================

The build sets ``MICRO_OTTER_HOSTED=1`` and ``MICRO_OTTER_WEBAPP_OUT`` for the `vite build` that
``npm run build`` runs; both names are the contract with :file:`vite.config.js` and live here as
constants so neither side can drift.
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

from micro_otter.tools import webapp_manifest
from micro_otter.tools.webapp_errors import WebappError

WEBAPP_HOSTED_ENV = "MICRO_OTTER_HOSTED"
"""Environment variable `vite.config.js` reads to switch the bundle into hosted mode."""

WEBAPP_OUT_ENV = "MICRO_OTTER_WEBAPP_OUT"
"""Environment variable `vite.config.js` reads for `build.outDir`."""

WHEEL_PAYLOAD_DIR = Path("_dist") / "webapp"
"""The wheel payload inside a checkout; a hosted build must never write here."""

NPM_BUILD_COMMAND: tuple[str, ...] = ("npm", "run", "build")
"""The build command; an argv, never a shell string."""


@dataclass(frozen=True)
class WebappBuildResult:
    """What one ``mo webapp build`` produced."""

    out_dir: Path
    """Absolute output directory holding the bundle and the manifest."""

    manifest_path: Path
    """Absolute path of the written ``webapp-build.json``."""

    app_version: str
    """Version read from ``html/version.json`` in the built bundle."""

    file_count: int
    """Number of files the manifest lists (the manifest itself excluded)."""

    npm_output: str
    """Captured stdout and stderr of ``npm run build``; empty for ``--no-build``."""


def _fail(code: str, message: str, hint: str) -> WebappError:
    """Return a build failure carrying *code*, *message* and *hint*."""

    return WebappError(code, message, hint=hint)


def _require_source(workspace: Path) -> None:
    """Require a Micro-Otter source checkout at *workspace*."""

    for name in ("package.json", "vite.config.js"):
        if not (workspace / name).is_file():
            raise _fail(
                "webapp-build-source-missing",
                f"{workspace} does not look like a Micro-Otter checkout ({name} is missing)",
                "run this from a Micro-Otter source checkout",
            )


def _require_available_npm() -> None:
    """Require the system ``npm`` the build shells out to."""

    if shutil.which("npm") is None:
        raise _fail(
            "webapp-build-tool-missing",
            "npm was not found on PATH",
            "install Node.js (npm) to build the web app",
        )


def _require_dependencies(workspace: Path) -> None:
    """Require the installed Node.js dependencies of *workspace*."""

    if not (workspace / "node_modules").is_dir():
        raise _fail(
            "webapp-build-dependencies-missing",
            f"{workspace / 'node_modules'} does not exist",
            "run `npm ci` in the checkout first",
        )


def _require_safe_out_dir(workspace: Path, out_dir: Path) -> None:
    """Refuse ``_dist/webapp`` and anything inside it — the wheel payload."""

    wheel_payload = (workspace / WHEEL_PAYLOAD_DIR).resolve()
    if out_dir == wheel_payload or out_dir.is_relative_to(wheel_payload):
        raise _fail(
            "webapp-build-out-dir-unsafe",
            f"{out_dir} is the wheel payload directory ({WHEEL_PAYLOAD_DIR.as_posix()})",
            "`_dist/webapp` is the install artifact; pick another directory",
        )


def _require_bundle(out_dir: Path, *, after_build: bool) -> None:
    """Require ``index.html`` and the copied ``privacy.html`` in *out_dir*.

    Args:
        out_dir: The candidate bundle directory.
        after_build: ``True`` when ``npm run build`` just ran, so a missing file means the build is
            broken rather than a prerequisite being absent; the caller maps the code accordingly.
    """

    missing = [
        name for name in ("index.html", "privacy.html") if not (out_dir / name).is_file()
    ]
    if not missing:
        return
    names = " or ".join(missing)
    if after_build:
        raise _fail(
            "webapp-build-failed",
            f"{out_dir} holds no {names} after `npm run build`",
            "check the `privacy.html` target in vite.config.js, then re-run",
        )
    raise _fail(
        "webapp-build-output-missing",
        f"{out_dir} holds no {names}",
        "run the build first or drop `--no-build`",
    )


def _read_app_version(out_dir: Path) -> str:
    """Return ``version`` from ``html/version.json`` in the built bundle.

    The file is what the host serves and what ``js/core/app-meta.ts`` reads, so the manifest reports
    the same version a visitor sees. ``tools/project-version.mjs`` is not importable from the
    packaged wheel and stays a Vite-time concern.
    """

    path = out_dir / "html" / "version.json"
    try:
        document = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError as error:
        raise _fail(
            "webapp-build-failed",
            f"{path} is missing after the build",
            "check that the build wrote html/version.json, then re-run",
        ) from error
    except (OSError, UnicodeDecodeError, json.JSONDecodeError) as error:
        raise _fail(
            "webapp-build-failed",
            f"{path} cannot be read as JSON: {error}",
            "check that the build wrote html/version.json, then re-run",
        ) from error

    version = document.get("version") if isinstance(document, dict) else None
    if not isinstance(version, str) or not version.strip():
        raise _fail(
            "webapp-build-failed",
            f"{path} does not state a version",
            "check that the build wrote html/version.json, then re-run",
        )
    return version.strip()


def _build_env(out_dir: Path) -> dict[str, str]:
    """Return the environment for ``npm run build``: the process environment plus the seam."""

    env = dict(os.environ)
    env[WEBAPP_HOSTED_ENV] = "1"
    env[WEBAPP_OUT_ENV] = str(out_dir)
    return env


def _combine_output(completed: subprocess.CompletedProcess[str]) -> str:
    """Return the captured stdout and stderr of *completed* as one trimmed block."""

    parts = [
        part.strip()
        for part in (completed.stdout, completed.stderr)
        if isinstance(part, str) and part.strip()
    ]
    return "\n".join(parts)


def run_webapp_build(
    *,
    workspace: Path,
    out_dir: Path,
    skip_build: bool = False,
    run: Callable[..., subprocess.CompletedProcess[str]] = subprocess.run,
) -> WebappBuildResult:
    """Build the hosted bundle into *out_dir* and describe it in ``webapp-build.json``.

    Args:
        workspace: Micro-Otter source checkout holding ``package.json`` and ``vite.config.js``.
        out_dir: Publication directory; relative paths are resolved against the process directory.
        skip_build: Reuse an existing ``out_dir`` and only re-write the manifest.
        run: ``subprocess.run``-compatible callable, injected by tests.

    Returns:
        A :class:`WebappBuildResult` describing the finished tree.

    Raises:
        WebappError: Any ``webapp-build-*`` failure from the guard table.
    """

    workspace = workspace.resolve()
    target = out_dir.resolve()

    _require_source(workspace)
    if not skip_build:
        _require_available_npm()
        _require_dependencies(workspace)
    _require_safe_out_dir(workspace, target)

    npm_output = ""
    if not skip_build:
        completed = run(
            list(NPM_BUILD_COMMAND),
            cwd=workspace,
            env=_build_env(target),
            capture_output=True,
            text=True,
            check=False,
        )
        npm_output = _combine_output(completed)
        if completed.returncode != 0:
            raise _fail(
                "webapp-build-failed",
                f"npm run build exited with code {completed.returncode}",
                "fix the reported error and re-run `mo webapp build`",
            )
        _require_bundle(target, after_build=True)
    else:
        _require_bundle(target, after_build=False)

    app_version = _read_app_version(target)

    files = webapp_manifest.collect_files(target)
    document = webapp_manifest.payload(app_version, hosted=True, files=files)
    webapp_manifest.validate_manifest(document, code="webapp-build-manifest-invalid")
    manifest_path = webapp_manifest.write_manifest(target, document)

    return WebappBuildResult(
        out_dir=target,
        manifest_path=manifest_path,
        app_version=app_version,
        file_count=len(files),
        npm_output=npm_output,
    )


__all__ = [
    "NPM_BUILD_COMMAND",
    "WEBAPP_HOSTED_ENV",
    "WEBAPP_OUT_ENV",
    "WHEEL_PAYLOAD_DIR",
    "WebappBuildResult",
    "run_webapp_build",
]
