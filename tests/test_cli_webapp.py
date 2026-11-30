"""Tests for ``micro-otter webapp build``.

The command is a thin surface, so the tests pin its option list and its rendering; the build itself
is replaced by a stub, and ``tests/test_webapp_build.py`` covers the real orchestration.
"""

from __future__ import annotations

import inspect
import json
from pathlib import Path

import pytest
from tests.helpers.ansi import strip_ansi
from typer.testing import CliRunner

from micro_otter.cli import app
from micro_otter.cli import webapp as webapp_cli
from micro_otter.tools.webapp_build import WebappBuildResult
from micro_otter.tools.webapp_errors import WebappError

runner = CliRunner()


def _invoke(*args: str) -> tuple[int, str, str]:
    """Run the CLI with *args* and return ``(exit_code, stdout, stderr)`` without ANSI styling."""

    result = runner.invoke(app, ["webapp", *args])
    return result.exit_code, strip_ansi(result.stdout), strip_ansi(result.stderr)


def _result(tmp_path: Path, *, npm_output: str = "") -> WebappBuildResult:
    """Return a build result that looks like a real one without running npm."""

    out_dir = tmp_path / "out"
    return WebappBuildResult(
        out_dir=out_dir,
        manifest_path=out_dir / "webapp-build.json",
        app_version="1.43.0",
        file_count=7,
        npm_output=npm_output,
    )


class StubBuild:
    """Stand in for ``run_webapp_build``: record the call and return a fixed result."""

    def __init__(self, result: WebappBuildResult, *, error: WebappError | None = None) -> None:
        self.result = result
        self.error = error
        self.calls: list[dict[str, object]] = []

    def __call__(self, **kwargs: object) -> WebappBuildResult:
        self.calls.append(kwargs)
        if self.error is not None:
            raise self.error
        return self.result


def test_build_help_lists_every_option() -> None:
    exit_code, stdout, _stderr = _invoke("build", "--help")

    assert exit_code == 0
    for option in (
        "--out",
        "--no-build",
        "--json-output",
        "--config",
    ):
        assert option in stdout
    assert "_dist/webapp-hosted" in stdout


@pytest.mark.parametrize(
    "option", ["--docs-url", "--public-url", "--firmware-index"]
)
def test_removed_options_are_unknown(option: str) -> None:
    exit_code, stdout, stderr = _invoke("build", "--out", "/tmp/out", option, "x")

    assert exit_code == 2
    assert "No such option" in stdout + stderr
    assert option in stdout + stderr


def test_the_build_command_has_no_destination_options() -> None:
    parameters = inspect.signature(webapp_cli.build_command).parameters

    assert set(parameters) == {"out", "no_build", "json_output", "config_path"}


def test_happy_path_prints_the_summary_table(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    stub = StubBuild(_result(tmp_path, npm_output="vite building... done"))
    monkeypatch.setattr(webapp_cli, "run_webapp_build", stub)

    exit_code, stdout, stderr = _invoke("build", "--out", str(tmp_path / "out"))

    assert exit_code == 0, stderr
    assert "vite building... done" in stdout
    for row in ("Out dir", "App version", "Files", "Manifest"):
        assert row in stdout
    assert "Firmware page" not in stdout
    assert "1.43.0" in stdout
    assert stub.calls[0]["skip_build"] is False


def test_no_build_flag_reaches_the_orchestration(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    stub = StubBuild(_result(tmp_path))
    monkeypatch.setattr(webapp_cli, "run_webapp_build", stub)

    exit_code, _stdout, _stderr = _invoke("build", "--out", str(tmp_path / "out"), "--no-build")

    assert exit_code == 0
    assert stub.calls[0]["skip_build"] is True


def test_json_output_uses_camel_case_keys(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    stub = StubBuild(_result(tmp_path))
    monkeypatch.setattr(webapp_cli, "run_webapp_build", stub)

    exit_code, stdout, stderr = _invoke(
        "build", "--out", str(tmp_path / "out"), "--json-output"
    )

    assert exit_code == 0, stderr
    payload = json.loads(stdout)
    assert set(payload) == {
        "outDir",
        "appVersion",
        "fileCount",
        "manifestPath",
    }
    assert payload["appVersion"] == "1.43.0"
    assert payload["fileCount"] == 7


def test_a_build_failure_prints_its_code_and_hint(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    error = WebappError(
        "webapp-build-out-dir-unsafe", "out is the wheel payload", hint="pick another directory"
    )
    monkeypatch.setattr(webapp_cli, "run_webapp_build", StubBuild(_result(tmp_path), error=error))

    exit_code, _stdout, stderr = _invoke("build", "--out", str(tmp_path / "out"))

    assert exit_code == 1
    assert "webapp-build-out-dir-unsafe: out is the wheel payload" in stderr
    assert "hint: pick another directory" in stderr


def test_a_missing_config_file_exits_two() -> None:
    exit_code, _stdout, stderr = _invoke("build", "--config", "/nonexistent.toml")

    assert exit_code == 2
    assert "configuration error" in stderr
