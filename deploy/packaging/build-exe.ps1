# Copyright (c) 2025 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only
# Build the Windows `micro-otter.exe` with PyInstaller.
#
# PyInstaller does not cross-compile, so this runs on a Windows host (or the CI
# `windows` job), not in the Linux devcontainer. It installs the wheel built by
# `deploy/packaging/build-wheel.sh` into the project environment first, so the
# PyInstaller spec's `collect_data_files("micro_otter")` embeds the same webapp,
# toolchain assets, and node-package sources the wheel ships. The PyInstaller step
# then runs with `uv run --no-sync`: a plain `uv run` re-syncs the project, puts the
# editable checkout back and would embed that instead.
$ErrorActionPreference = "Stop"

# Run one external build step and stop with its name when it fails: PowerShell
# only records a native command's exit code, it does not fail on it, so an
# unchecked step would let the next one report a confusing error instead.
function Invoke-BuildStep {
    param(
        [Parameter(Mandatory = $true)][string]$Name,
        [Parameter(Mandatory = $true)][scriptblock]$Action
    )
    & $Action
    if ($LASTEXITCODE -ne 0) {
        throw "$Name failed with exit code $LASTEXITCODE"
    }
}

# 1. Every required tool must exist; the failure names the missing one.
foreach ($tool in @("python", "uv", "node")) {
    if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
        throw "$tool is required but not on PATH"
    }
}

# 2. The wheel script is bash, so it must be Git Bash: `bash` also resolves to
#    the WSL launcher, which would look for the wheel script in a Linux tree.
$Bash = Get-Command bash -ErrorAction SilentlyContinue
if (-not $Bash) {
    throw "bash is required but not on PATH (install Git Bash)"
}
if ($Bash.Source -like "*\Windows\System32\bash.exe") {
    throw "bash resolves to the WSL launcher ($($Bash.Source)); install Git Bash and put it first on PATH"
}

# 3. Resolve the repository root from this script's own location and prove it:
#    the script sits at `<root>\deploy\packaging`, so the root is two levels up,
#    and a wrong depth has to fail here instead of building in an empty folder.
$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
if (-not (Test-Path (Join-Path $RepoRoot "pyproject.toml"))) {
    throw "resolved repository root '$RepoRoot' has no pyproject.toml; fix the relative path in this script"
}

Push-Location $RepoRoot
try {
    # 4. Install the build dependencies (PyInstaller), then build the wheel and
    #    install it so the exe embeds the same wheel the Docker images use.
    Invoke-BuildStep "uv sync --group dev" { uv sync --group dev }

    # The wheel script runs in Git Bash: hand it a repository-relative output
    # directory, so the shell never has to reinterpret an absolute `D:\...` path.
    $TempRelative = "_tmp"
    $Temp = Join-Path $RepoRoot $TempRelative
    New-Item -ItemType Directory -Force -Path $Temp | Out-Null
    Invoke-BuildStep "build-wheel.sh" { bash deploy/packaging/build-wheel.sh --out-dir $TempRelative }

    $Wheel = Get-ChildItem -Path $Temp -Filter "micro_otter-*.whl" | Select-Object -First 1
    if (-not $Wheel) {
        throw "build-wheel.sh produced no micro_otter-*.whl in $Temp"
    }
    Invoke-BuildStep "uv pip install --reinstall" { uv pip install --reinstall $Wheel.FullName }

    # 5. Build the onefile executable. `uv run` syncs the project before running,
    #    which reinstalls the editable checkout; that checkout has no built web app,
    #    because build-wheel.sh removes its temporary copy when the script exits. So
    #    `--no-sync` keeps the wheel installed by step 4 in place. The output and work
    #    directories are named absolutely, so the exe lands where step 6 looks for it
    #    whatever working directory PyInstaller resolves relative paths against.
    $Dist = Join-Path $RepoRoot "dist"
    $Work = Join-Path $RepoRoot "build"
    Invoke-BuildStep "pyinstaller" {
        uv run --no-sync pyinstaller --clean --noconfirm --distpath $Dist --workpath $Work `
            deploy/packaging/pyinstaller/micro-otter.spec
    }
}
finally {
    Pop-Location
}

# 6. Assert the exe exists and report it.
$Exe = Join-Path $RepoRoot "dist\micro-otter.exe"
if (-not (Test-Path $Exe)) {
    throw "pyinstaller produced no dist\micro-otter.exe"
}
Write-Host ("exe: {0} ({1} bytes)" -f $Exe, (Get-Item $Exe).Length)
