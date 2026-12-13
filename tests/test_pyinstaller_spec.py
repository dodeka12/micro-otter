"""Text contract for the PyInstaller Windows distribution.

These assertions pin the *shape* of the Windows exe build without running
PyInstaller (which would need a Windows host): the entry module, the spec, the
PowerShell build script, and the declared build dependency must not drift. The
live ``micro-otter.exe`` build and smoke run on a Windows host (iteration 34
phase 6) and in the CI ``windows`` job.
"""

from __future__ import annotations

import re
import tomllib
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
PYINSTALLER_DIR = REPO_ROOT / "deploy" / "packaging" / "pyinstaller"
ENTRY = PYINSTALLER_DIR / "micro-otter-entry.py"
SPEC = PYINSTALLER_DIR / "micro-otter.spec"
BUILD_PS1 = REPO_ROOT / "deploy" / "packaging" / "build-exe.ps1"
PYPROJECT = REPO_ROOT / "pyproject.toml"


def _read(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def test_entry_module_calls_the_cli_main() -> None:
    text = _read(ENTRY)
    assert "from micro_otter.cli import main" in text
    assert "main()" in text


def test_spec_is_onefile_and_named_micro_otter() -> None:
    text = _read(SPEC)
    assert 'name="micro-otter"' in text, "the exe must be named micro-otter"
    assert "collect_data_files" in text, "the spec must collect the package data trees"
    assert "dist/webapp" in text, "the spec must guard the built web app"
    assert "toolchain/assets" in text, "the spec must guard the toolchain assets"
    # Onefile: the EXE embeds a.binaries and a.datas directly (no COLLECT).
    assert "COLLECT(" not in text, "the spec must be onefile (no COLLECT step)"


def test_spec_names_the_entry_script_from_its_own_directory() -> None:
    """PyInstaller 6 resolves spec paths against the spec's folder, not the caller's cwd."""
    text = _read(SPEC)
    assert "SPECPATH" in text, (
        "the spec must resolve its sibling files from SPECPATH: PyInstaller 6 reads a "
        "relative path against the spec's own folder, which duplicates the prefix"
    )
    assert (
        "deploy/packaging/pyinstaller/micro-otter-entry.py" not in text
    ), "the entry script must not be named by a repository-relative path inside the spec"
    assert 'pathex=["."]' not in text, (
        '`pathex=["."]` means the spec\'s own folder under PyInstaller 6, not the '
        "repository root where the build runs"
    )


def test_build_script_builds_the_wheel_then_pyinstaller() -> None:
    text = _read(BUILD_PS1)
    assert "build-wheel.sh" in text, "the exe must embed the same wheel the images use"
    assert "uv pip install --reinstall" in text, "the wheel must be installed before pyinstaller"
    assert "pyinstaller" in text
    assert "micro-otter.spec" in text
    assert "micro-otter.exe" in text
    assert "--distpath" in text and "--workpath" in text, (
        "pyinstaller must be told where to write, because its default depends on the "
        "working directory it resolves relative paths against"
    )


def test_build_script_keeps_the_wheel_installed_for_pyinstaller() -> None:
    """`uv run` re-syncs the project, which would put the editable checkout back."""
    match = re.search(r"uv run ([^\r\n]*?)\bpyinstaller\b", _read(BUILD_PS1))
    assert match, "build-exe.ps1 must run pyinstaller through uv"
    assert "--no-sync" in match.group(1), (
        "pyinstaller must run as `uv run --no-sync`: a sync reinstalls the editable "
        "checkout, whose temporary web app copy build-wheel.sh has already removed"
    )


def test_build_script_climbs_the_right_number_of_levels_to_the_root() -> None:
    """The root is derived from the script's own folder, so the depth must match it."""
    text = _read(BUILD_PS1)
    # `deploy/packaging/build-exe.ps1` sits two directories below the root.
    depth = len(BUILD_PS1.relative_to(REPO_ROOT).parts) - 1
    match = re.search(r'Join-Path \$PSScriptRoot "([.\\/]+)"', text)
    assert match, "build-exe.ps1 must resolve the repository root from $PSScriptRoot"
    segments = [part for part in re.split(r"[\\/]", match.group(1)) if part]
    assert segments == [".."] * depth, (
        "build-exe.ps1 must climb "
        f"{depth} level(s) from {BUILD_PS1.parent.relative_to(REPO_ROOT)} to the repository root, "
        f"not {len(segments)}"
    )


def test_build_script_proves_the_resolved_root() -> None:
    """A wrong root must fail at the guard, not in an empty working directory."""
    text = _read(BUILD_PS1)
    assert re.search(
        r'Test-Path \(Join-Path \$RepoRoot "pyproject\.toml"\)', text
    ), "the script must prove the resolved root holds pyproject.toml"


def test_build_script_stops_on_a_failed_step() -> None:
    """PowerShell does not fail on a native exit code, so the script has to."""
    text = _read(BUILD_PS1)
    assert re.search(
        r"\$LASTEXITCODE -ne 0", text
    ), "a failed external step must stop the build instead of letting the next one report it"


def test_build_script_hands_the_shell_a_relative_output_directory() -> None:
    """Git Bash must not be asked to reinterpret an absolute `D:\\...` path."""
    match = re.search(r"build-wheel\.sh --out-dir (\S+)", _read(BUILD_PS1))
    assert match, "build-exe.ps1 must pass --out-dir to build-wheel.sh"
    assert match.group(1) == "$TempRelative", (
        "the wheel output directory must reach Git Bash as a repository-relative path, "
        f"not {match.group(1)}"
    )


def test_pyinstaller_is_a_dev_dependency() -> None:
    with PYPROJECT.open("rb") as fh:
        dev = list(tomllib.load(fh)["dependency-groups"]["dev"])
    assert any(
        entry.startswith("pyinstaller") for entry in dev
    ), "pyinstaller must be a declared dev dependency so the exe build resolves in CI and WSL"
