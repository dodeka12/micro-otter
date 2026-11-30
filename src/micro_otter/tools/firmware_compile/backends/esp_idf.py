"""ESP-IDF/MicroPython build backend.

This adapter owns every MicroPython-specific behaviour of the compile pipeline:
the ``make`` command, the staging destination, the optional ``.mpy`` precompile,
and the ``build-*/firmware.bin`` artifact discovery. The shared orchestration
layer only resolves the backend-typed target and the content inventory and then
delegates here.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
from collections.abc import Callable, Mapping
from pathlib import Path
from typing import Any

from micro_otter.config import ConfigError, get_config
from micro_otter.toolchain import ToolchainAssetsNotFound

from ..board_target import BoardTarget
from ..build_artifact import discover_firmware_artifact, verify_frozen_module_names
from ..build_orchestration import (
    BuildCancelled,
    BuildOrchestrationPlan,
    BuildOrchestrationResult,
    BuildTimeout,
    StageCallback,
    _notify_stage,
)
from ..build_precompile import PrecompileResult, run_optional_mpy_precompile
from ..build_preflight import run_build_preflight
from ..build_profile import BuildProfile
from ..build_toolchain import build_micropython_command, prepend_clean_target
from ..process_stream import discard_log, run_streamed_process
from ..staging_runner import run_staging
from .base import (
    BackendStatus,
    BuildEvent,
    BuildRequest,
    BuildResult,
    PlatformComponent,
    PlatformProvenance,
    StreamCallback,
)

BACKEND_ID = "esp-idf"

SUPPORTED_TARGETS: tuple[str, ...] = ("esp32", "esp32s2", "esp32s3")

_COMPONENT_COVERS: dict[str, str] = {
    "micropython": "The MicroPython runtime and the modules frozen into the image.",
    "esp-idf": "The ESP-IDF platform, including components that ship no separate licence file.",
    "freertos": "FreeRTOS-Kernel, the scheduler and task primitives linked into the image.",
    "lwip": "lwIP, the network stack linked into the image.",
    "mbedtls": "mbedTLS, the TLS and cryptography library linked into the image.",
    "wpa_supplicant": "wpa_supplicant, the Wi-Fi authentication component linked into the image.",
    "bt": "The Bluetooth controller and NimBLE host linked into the image.",
    "nimble": "The NimBLE Bluetooth host linked into the image.",
    "uzlib": "uzlib, the DEFLATE implementation linked by MicroPython.",
    "littlefs": "LittleFS, the filesystem implementation linked into the image.",
}
"""One neutral sentence per component family, keyed by component name."""

_FAMILY_FALLBACK_COMPONENTS: dict[str, tuple[str, ...]] = {
    "esp32": ("esp-idf", "esp32", "freertos", "lwip", "mbedtls", "wpa_supplicant"),
    "esp32s2": ("esp-idf", "esp32s2", "freertos", "lwip", "mbedtls", "wpa_supplicant"),
    "esp32s3": ("esp-idf", "esp32s3", "freertos", "lwip", "mbedtls", "wpa_supplicant"),
}
"""Grounded fallback list per chip family when no build description exists."""

_MODIFICATION_NOTES: dict[str, str] = {
    "micropython": (
        "Micro-Otter freezes its runtime files and node-package modules into the build; "
        "upstream MicroPython sources are otherwise unchanged."
    ),
    "esp-idf": (
        "Micro-Otter builds through the MicroPython esp32 port; ESP-IDF sources and "
        "precompiled libraries are unchanged."
    ),
}
"""Changes Micro-Otter makes, keyed by the component they apply to."""



def _is_port_directory(candidate: Path) -> bool:
    """Return True when *candidate* is a real MicroPython port directory.

    MicroPython port directories always ship a ``Makefile``; requiring it keeps
    stray staging artifacts (for example ``ports/<board>/modules``) from being
    mistaken for a port when a board name collides with a directory name.
    """

    return candidate.is_dir() and (candidate / "Makefile").is_file()


def _resolve_idf_py() -> str | None:
    """Return the resolved ``idf.py`` command, preferring the repository launcher.

    The repository-owned launcher wins over a ``PATH`` lookup so a checkout works
    without a container shim; ``shutil.which`` stays as the fallback for
    toolchains installed by other means. ``None`` means no launcher is available
    at all.
    """

    try:
        launcher = get_config().idf_py
    except (ConfigError, ToolchainAssetsNotFound):
        launcher = None
    if launcher is not None and launcher.is_file():
        return str(launcher)
    return shutil.which("idf.py")


def _detect_idf_version() -> str | None:
    """Return the ESP-IDF version from its public version header when readable.

    ESP-IDF 5.x ships no ``version.txt``; the authoritative local answer is
    ``components/esp_common/include/esp_idf_version.h``, whose three integer
    defines are parsed here. Reading the pinned checkout avoids spawning
    ``idf.py --version`` (and the Python environment it would initialise) from a
    status probe.
    """

    try:
        idf_path = get_config().idf_path
    except ConfigError:
        return None
    header = idf_path / "components" / "esp_common" / "include" / "esp_idf_version.h"
    try:
        text = header.read_text(encoding="utf-8")
    except OSError:
        return None

    parts: dict[str, int] = {}
    for name in ("MAJOR", "MINOR", "PATCH"):
        match = re.search(
            rf"#\s*define\s+ESP_IDF_VERSION_{name}\s+"
            r"(0[xX][0-9A-Fa-f]+|\d+)",
            text,
        )
        if match is None:
            return None
        try:
            parts[name] = int(match.group(1), 0)
        except ValueError:
            return None
    return f"{parts['MAJOR']}.{parts['MINOR']}.{parts['PATCH']}"


def _emit(callback: StreamCallback | None, event: BuildEvent) -> None:
    """Deliver *event* to *callback* when one is configured."""

    if callback is None:
        return
    callback(event)


def _make_stage_sink(on_event: StreamCallback) -> Callable[[str, Mapping[str, Any]], None]:
    """Return an orchestration stage callback that emits ``stage`` events."""

    def stage_sink(stage: str, payload: Mapping[str, Any]) -> None:
        """Forward one orchestration stage boundary as a build event."""

        _emit(on_event, BuildEvent(kind="stage", message=stage, payload=payload))

    return stage_sink


def _require_idf_launcher() -> None:
    """Raise ``OSError`` when no ``idf.py`` launcher can be resolved."""

    if _resolve_idf_py() is None:
        raise OSError(
            "Required ESP-IDF tool not found: idf.py. Source your ESP-IDF environment "
            "(for example: '. $IDF_PATH/export.sh') before running esp32 firmware compile. "
            "hint: micro-otter toolchain install"
        )


def _build_command_env(target: str) -> dict[str, str] | None:
    """Return environment overrides needed for deterministic target builds.

    Only esp32 builds get an override, and only when the caller's environment
    does not already carry ``IDF_PATH`` from an activated ESP-IDF shell.
    """

    if target.lower() != "esp32":
        return None
    if os.environ.get("IDF_PATH"):
        return None
    try:
        return get_config().toolchain_env()
    except (ConfigError, ToolchainAssetsNotFound):
        return None


def _discover_artifact(request: BuildRequest) -> Path | None:
    """Return the produced ``firmware.bin`` for *request*, or ``None`` when absent."""

    port = request.target.build_params.get("port", request.target.name)
    record = discover_firmware_artifact(
        micropython_root=request.micropython_root,
        target=port,
        board=request.target.name,
        require_exists=False,
    )
    return record.path if record is not None else None


def _run_esp_idf_pipeline(
    request: BuildRequest,
    stage_callback: StageCallback | None,
) -> BuildOrchestrationResult:
    """Run the esp-idf pipeline: preflight → staging → precompile → make.

    This is the backend-owned body that the shared orchestration used to hold:
    it derives the ``make`` command from the backend-typed target, stages the
    content, optionally precompiles it, and executes the toolchain.
    """

    target = request.target
    profile = BuildProfile(
        runtime_id=request.contents.runtime_id,
        board=target.name,
        packaging_mode=request.packaging_mode,
        optimization_level=request.optimization_level,
    )
    port = target.build_params.get("port", target.name)
    micropython_root = request.micropython_root

    if port.lower() == "esp32":
        _require_idf_launcher()

    command = build_micropython_command(profile=profile, micropython_root=micropython_root)
    if request.clean_build:
        command = prepend_clean_target(command)

    plan = BuildOrchestrationPlan(profile=profile, command=command)

    def _precompile_hook(
        modules_path: Path,
        source_excludes: tuple[str, ...],
        staged_paths: tuple[str, ...],
    ) -> PrecompileResult:
        """Run the optional mpy precompile step inside staging."""

        _notify_stage(
            stage_callback,
            "precompile",
            {"packaging_mode": profile.packaging_mode.value, "dry_run": request.dry_run},
        )
        return run_optional_mpy_precompile(
            profile=profile,
            micropython_root=micropython_root,
            modules_path=modules_path,
            dry_run=request.dry_run,
            source_excludes=source_excludes,
            staged_paths=staged_paths,
        )

    _notify_stage(stage_callback, "preflight", {"target": port, "board": target.name})
    preflight = run_build_preflight(
        profile=profile,
        micropython_root=micropython_root,
        port=port,
    )

    _notify_stage(
        stage_callback,
        "staging",
        {"runtime_id": request.contents.runtime_id, "dry_run": request.dry_run},
    )
    staging_report = run_staging(
        workspace_root=request.workspace_root,
        runtime_id=request.contents.runtime_id,
        target=port,
        board=target.name,
        micropython_root=micropython_root,
        modules_path=request.modules_path,
        device_root=request.device_root,
        embedded_inventory_output=request.embedded_inventory_output,
        dry_run=request.dry_run,
        constituent_versions=request.constituent_versions,
        package_ids=request.package_ids,
        package_variants=request.package_variants,
        mpy_precompile_hook=_precompile_hook,
        addons_root=request.addons_root,
    )

    precompile = staging_report.precompile or PrecompileResult(
        files_compiled=0,
        sources_removed=0,
        compiler_path=None,
    )

    build_exit_code: int | None = None
    if request.dry_run or staging_report.conflicts:
        _notify_stage(
            stage_callback,
            "build-skip",
            {"reason": "dry-run" if request.dry_run else "staging-conflicts"},
        )
    else:
        _notify_stage(
            stage_callback,
            "build-start",
            {"argv": list(plan.command.argv), "cwd": str(plan.command.cwd)},
        )
        command_env = _build_command_env(port)
        build_exit_code = run_streamed_process(
            argv=list(plan.command.argv),
            cwd=plan.command.cwd,
            env=command_env,
            log_callback=request.log_callback or discard_log,
            cancel_event=request.cancel_event,
            timeout_seconds=request.timeout_seconds,
            cancelled_error=BuildCancelled,
            timeout_error=BuildTimeout,
        )
        _notify_stage(stage_callback, "build-finish", {"exit_code": build_exit_code})

    artifact_path: Path | None = None
    if build_exit_code == 0 and not request.dry_run and not staging_report.conflicts:
        artifact = _discover_artifact(request)
        if artifact is not None:
            verify_frozen_module_names(artifact.parent / "frozen_content.c")
            artifact_path = artifact

    return BuildOrchestrationResult(
        plan=plan,
        preflight=preflight,
        staging_report=staging_report,
        precompile=precompile,
        build_exit_code=build_exit_code,
        artifact_path=artifact_path,
    )



def _idf_root() -> Path | None:
    """Return the configured ESP-IDF tree, or ``None`` when it is absent.

    ``get_config().idf_path`` is the only source of the toolchain path; no direct
    ``$IDF_PATH`` read is allowed here.
    """

    try:
        root = get_config().idf_path
    except ConfigError:
        return None
    return root if root.is_dir() else None


def _read_license(path: Path, root: Path) -> tuple[str | None, str | None, str | None]:
    """Return ``(text, sha256, relative path)`` for a licence file, tolerating failure."""

    try:
        text = path.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return None, None, None
    digest = hashlib.sha256(text.encode("utf-8")).hexdigest()
    try:
        relative = path.relative_to(root).as_posix()
    except ValueError:
        relative = path.name
    return text, digest, relative


def _license_files(component_dir: Path) -> tuple[Path, ...]:
    """Return licence files under *component_dir*, walking at most three levels."""

    if not component_dir.is_dir():
        return ()
    found: list[Path] = []
    for directory, child_dirs, filenames in os.walk(component_dir):
        depth = len(Path(directory).relative_to(component_dir).parts)
        if depth >= 3:
            child_dirs[:] = []
        for filename in filenames:
            if filename.startswith(("LICENSE", "COPYING", "NOTICE")):
                found.append(Path(directory) / filename)
    return tuple(sorted(found))


def _copyright(text: str | None) -> str | None:
    """Return the leading attribution lines of *text* up to the first blank line."""

    if not text:
        return None
    leading: list[str] = []
    for line in text.splitlines():
        if not line.strip():
            break
        leading.append(line.strip())
    copyright_line = "\n".join(leading).strip()
    return copyright_line or None


def _covers(name: str) -> str:
    """Return the neutral coverage sentence for *name*."""

    return _COMPONENT_COVERS.get(name.lower(), f"The {name} component of the platform image.")


def _component(
    *,
    name: str,
    version: str | None,
    text: str | None,
    digest: str | None,
    license_file: str | None,
    covers: str,
    no_own_file: bool = False,
) -> PlatformComponent:
    """Return one component record with the facts read from the toolchain."""

    coverage = covers
    if no_own_file:
        coverage = (
            f"{coverage} This component ships no licence file of its own; the platform "
            "root licence is quoted instead."
        )
    return PlatformComponent(
        name=name,
        version=version,
        covers=coverage,
        copyright=_copyright(text),
        license_file=license_file,
        license_text=text,
        license_sha256=digest,
        modification_note=_MODIFICATION_NOTES.get(name.lower()),
    )

def _root_license(root: Path, warnings: list[str]) -> tuple[str | None, str | None, str | None]:
    """Return the platform root licence, or record why it could not be read."""

    root_license = root / "LICENSE"
    text, digest, relative = _read_license(root_license, root)
    if text is None:
        warnings.append(f"platform root licence {root_license} could not be read")
    return text, digest, relative


def _component_from_directory(
    *,
    name: str,
    version: str | None,
    root: Path,
    warnings: list[str],
) -> PlatformComponent:
    """Return one component from the licence files under its own directory."""

    component_dir = root / "components" / name
    files = () if name == "esp-idf" else _license_files(component_dir)
    if files:
        texts: list[str] = []
        relatives: list[str] = []
        for path in files:
            text, _digest, relative = _read_license(path, root)
            if text is None:
                warnings.append(f"licence file {path} could not be read")
                continue
            texts.append(text.rstrip())
            if relative is not None:
                relatives.append(relative)
        if texts:
            combined = "\n\n".join(texts)
            digest = hashlib.sha256(combined.encode("utf-8")).hexdigest()
            return _component(
                name=name,
                version=version,
                text=combined,
                digest=digest,
                license_file=", ".join(relatives),
                covers=_covers(name),
            )

    if name != "esp-idf":
        warnings.append(f"component {name} has no licence file of its own")
    text, digest, relative = _root_license(root, warnings)
    return _component(
        name=name,
        version=version,
        text=text,
        digest=digest,
        license_file=relative,
        covers=_covers(name),
        no_own_file=True,
    )


def _micropython_component(
    request: BuildRequest, warnings: list[str]
) -> PlatformComponent | None:
    """Return the MicroPython component from its own licence file, when readable."""

    root = request.micropython_root
    license_path = root / "LICENSE"
    text, digest, relative = _read_license(license_path, root)
    if text is None:
        warnings.append(f"MicroPython licence {license_path} could not be read")
        return None
    versions = request.constituent_versions
    version = versions.micropython_version if versions is not None else None
    return _component(
        name="micropython",
        version=version,
        text=text,
        digest=digest,
        license_file=relative,
        covers=_covers("micropython"),
    )

def _build_components(request: BuildRequest, warnings: list[str]) -> tuple[str, ...] | None:
    """Return the linked component names from the build's project description.

    ``project_description.json`` is the build system's own account of what the
    image linked, which is the only answer that is not a guess. A missing
    description is not an error: the caller uses the grounded family fallback.
    """

    try:
        artifact = _discover_artifact(request)
    except Exception as error:  # noqa: BLE001 - metadata must not fail a build
        warnings.append(f"build artifact could not be located for provenance: {error}")
        return None
    if artifact is None:
        warnings.append("no successful build directory was found for provenance")
        return None
    description = artifact.parent / "project_description.json"
    try:
        payload = json.loads(description.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as error:
        warnings.append(f"build description {description} could not be read: {error}")
        return None
    raw = payload.get("build_components") if isinstance(payload, dict) else None
    if not isinstance(raw, list):
        warnings.append(f"build description {description} has no build_components list")
        return None
    return tuple(item for item in raw if isinstance(item, str) and item)


def _family_fallback(request: BuildRequest, warnings: list[str]) -> tuple[str, ...]:
    """Return a grounded per-family component list when no description exists."""

    candidates = (
        getattr(request.target, "chip", None),
        request.target.build_params.get("port"),
        request.target.name.lower(),
    )
    for candidate in candidates:
        if isinstance(candidate, str):
            family = _FAMILY_FALLBACK_COMPONENTS.get(candidate.lower())
            if family is not None:
                return family
    warnings.append(
        "no build description or known chip family was available; only the platform "
        "root components are recorded"
    )
    return ("esp-idf",)


def _esp_idf_provenance(request: BuildRequest) -> PlatformProvenance:
    """Build the ESP-IDF provenance without raising or spawning a process."""

    warnings: list[str] = []
    root = _idf_root()
    platform_version = _detect_idf_version()
    components: list[PlatformComponent] = []

    micropython = _micropython_component(request, warnings)
    if micropython is not None:
        components.append(micropython)

    if root is None:
        warnings.append("ESP-IDF toolchain tree is not available; no platform components recorded")
        return PlatformProvenance(
            backend_id=BACKEND_ID,
            platform_name="ESP-IDF",
            platform_version=platform_version,
            components=tuple(components),
            warnings=tuple(dict.fromkeys(warnings)),
        )

    names = _build_components(request, warnings)
    if names is None:
        names = _family_fallback(request, warnings)

    version_by_name = {"esp-idf": platform_version}
    if request.constituent_versions is not None:
        version_by_name["micropython"] = request.constituent_versions.micropython_version

    for name in ("esp-idf", *names):
        if any(component.name == name for component in components):
            continue
        components.append(
            _component_from_directory(
                name=name,
                version=version_by_name.get(name),
                root=root,
                warnings=warnings,
            )
        )

    return PlatformProvenance(
        backend_id=BACKEND_ID,
        platform_name="ESP-IDF",
        platform_version=platform_version,
        components=tuple(components),
        warnings=tuple(dict.fromkeys(warnings)),
    )


class EspIdfBackend:
    """Build backend adapter over the MicroPython/ESP-IDF make pipeline."""

    id = BACKEND_ID

    def status(self) -> BackendStatus:
        """Return an availability snapshot from the resolved ``idf.py``."""

        idf_py = _resolve_idf_py()
        if idf_py is None:
            return BackendStatus(
                backend_id=self.id,
                available=False,
                detail=(
                    "idf.py not found; run 'micro-otter toolchain install' or source the "
                    "ESP-IDF environment (for example: '. $IDF_PATH/export.sh')"
                ),
                missing_requirements=("idf.py",),
            )
        return BackendStatus(
            backend_id=self.id,
            available=True,
            version=_detect_idf_version(),
            detail=idf_py,
        )

    def supported_targets(self) -> tuple[str, ...]:
        """Return the ESP32 compile targets the MicroPython port supports."""

        return SUPPORTED_TARGETS

    def embedding(self) -> str:
        """Return ``mpy-freeze``: esp-idf freezes package sources into the image."""

        return "mpy-freeze"

    def resolve_name(self, name: str, *, micropython_root: Path) -> BoardTarget | None:
        """Return a target for an off-catalog MicroPython board name, or ``None``.

        Reproduces the MicroPython port probe: a name that names a port directory
        (exactly, or lower-cased) becomes the port; otherwise the segment before
        the first ``_`` is tried as the port with ``BOARD=<name>``.
        """

        ports_root = (micropython_root / "ports").resolve()
        direct = ports_root / name
        lower = ports_root / name.lower()
        if _is_port_directory(direct):
            port = name
        elif _is_port_directory(lower):
            port = name.lower()
        else:
            hint = name.split("_", 1)[0].lower()
            if (ports_root / hint).is_dir():
                port = hint
            else:
                return None
        return BoardTarget.from_board_name(name, port=port)

    def build(
        self,
        request: BuildRequest,
        on_event: StreamCallback | None = None,
    ) -> BuildResult:
        """Run the MicroPython/ESP-IDF pipeline for *request*.

        Orchestration exceptions (missing ``idf.py``, unknown MicroPython
        targets, staging conflicts, subprocess failures) propagate unchanged so
        CLI exit-code mapping keeps working; the adapter only adds an ``error``
        event before re-raising.
        """

        stage_callback = None if on_event is None else _make_stage_sink(on_event)
        try:
            orchestration = _run_esp_idf_pipeline(request, stage_callback)
        except Exception as error:
            _emit(
                on_event,
                BuildEvent(
                    kind="error",
                    message=str(error) or type(error).__name__,
                    payload={"exception": type(error).__name__},
                ),
            )
            raise

        return BuildResult(
            exit_code=orchestration.build_exit_code or 0,
            backend_id=self.id,
            artifact_path=orchestration.artifact_path,
            orchestration=orchestration,
        )

    def provenance(self, request: BuildRequest) -> PlatformProvenance:
        """Return the ESP-IDF licence facts for the built image.

        The version comes from the toolchain's version header, the component list
        from ``project_description.json``, and each component's licence from the
        file that ships beside its code. Every gap is a warning; this method
        raises in none of those cases and never spawns a process.
        """

        return _esp_idf_provenance(request)


