"""Guard for the two-index rehearsal command in the app release page.

The rehearsal is the only check that runs before a version reaches PyPI, and it has to install the
package from TestPyPI while every dependency may come from PyPI. That combination resolves only with
the ``unsafe-best-match`` index strategy: TestPyPI carries old rows under several dependency names,
and uv's default strategy reads a package name from the first index that has it, so the package's
version floors become unsatisfiable. Swapping the two indexes does not fail the step either — it
resolves the package from PyPI and thereby rehearses the wrong page. Both mistakes were in the
published text once, so they are pinned here.

The commands live on ``docs/workflow/release/app.md``, the short page a maintainer follows; the
reasoning behind the flags is in ``docs/workflow/release/details.md`` (Index upload detail).
"""

from __future__ import annotations

from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
RELEASE_DOC = REPO_ROOT / "docs" / "workflow" / "release" / "app.md"

# A named index is searched before the default one, so TestPyPI has to be the named index.
TESTPYPI_INDEX = "--index https://test.pypi.org/simple"
PYPI_DEFAULT_INDEX = "--default-index https://pypi.org/simple"

# The one strategy that reads every named index instead of stopping at the first name it finds.
TWO_INDEX_STRATEGY = "--index-strategy unsafe-best-match"


def _text() -> str:
    """Returns the release procedure with shell line continuations joined into one line."""
    return RELEASE_DOC.read_text(encoding="utf-8").replace("\\\n", " ")


def _rehearsal_command() -> str:
    """Returns the single `uvx` command line of the procedure."""
    commands = [line.strip() for line in _text().splitlines() if line.strip().startswith("uvx ")]
    assert len(commands) == 1, f"the procedure should carry one rehearsal command, got {commands}"
    return commands[0]


def test_the_package_is_taken_from_testpypi_and_the_dependencies_from_pypi() -> None:
    command = _rehearsal_command()
    assert TESTPYPI_INDEX in command, "TestPyPI has to be the named index, which uv searches first"
    assert PYPI_DEFAULT_INDEX in command, "PyPI has to be the default index, which uv searches last"
    assert "--extra-index-url" not in command, "the pip spellings give the wrong precedence in uv"
    assert "--index-url" not in command, "the pip spellings give the wrong precedence in uv"


def test_the_rehearsal_compares_the_indexes_instead_of_trusting_the_first_one() -> None:
    command = _rehearsal_command()
    assert TWO_INDEX_STRATEGY in command, (
        "with uv's default strategy a dependency whose name TestPyPI also lists is taken from "
        "TestPyPI, and its stale version leaves the package's floors unsatisfiable"
    )
    assert (
        "--index-strategy first-index" not in command
    ), "an explicit first-index would restore the stale rows the flag exists to skip"


def test_the_rehearsal_sits_between_the_testpypi_and_the_pypi_upload() -> None:
    text = _text()
    testpypi_run = text.index("gh workflow run pypi-publish.yml -f target=testpypi")
    rehearsal = text.index(_rehearsal_command())
    pypi_run = text.index("gh workflow run pypi-publish.yml -f target=pypi")
    assert (
        testpypi_run < rehearsal < pypi_run
    ), "an accepted version is permanent, so the check has to happen before PyPI takes one"
