"""Contract test that every job output a workflow reads comes from a job it waits for.

GitHub populates `needs.<job_id>` only for the jobs named in that job's own `needs` list. A job that
reads `needs.prepare.outputs.tag` without listing `prepare` gets an empty string rather than an
error, which is how Release draft looked for `dist/micro_otter--py3-none-any.whl` after both builds
had already passed and reported it as a missing wheel.
"""

from __future__ import annotations

import re
from pathlib import Path

import yaml

REPO_ROOT = Path(__file__).resolve().parents[1]
WORKFLOW_DIR = REPO_ROOT / ".github" / "workflows"

# `needs.<job_id>` in an expression: the dependency is on the job, so the captured id
# holds whether the reference continues into `.outputs` or `.result`.
NEEDS_REFERENCE = re.compile(r"\bneeds\.([A-Za-z_][A-Za-z0-9_-]*)\b")


def _job_text(job: dict) -> str:
    """Serialises one job so its own references can be read back.

    Dumps without line wrapping, so a long expression cannot be split between the `needs.` and the
    job id it names.
    """
    return yaml.safe_dump(job, width=1_000_000)


def _declared_needs(job: dict) -> set[str]:
    """Returns the job ids one job waits for, in either the scalar or the list form."""
    needs = job.get("needs", [])
    if isinstance(needs, str):
        return {needs}
    return set(needs)


def test_every_needs_reference_names_a_job_the_reading_job_waits_for() -> None:
    offenders: list[str] = []
    for path in sorted(WORKFLOW_DIR.glob("*.yml")):
        workflow = yaml.load(path.read_text(encoding="utf-8"), Loader=yaml.BaseLoader)
        for job_id, job in (workflow.get("jobs") or {}).items():
            declared = _declared_needs(job)
            for referenced in sorted(set(NEEDS_REFERENCE.findall(_job_text(job)))):
                if referenced not in declared:
                    offenders.append(
                        f"{path.name}: job {job_id!r} reads needs.{referenced} but does not "
                        f"list {referenced!r} in its needs ({sorted(declared)})"
                    )
    assert not offenders, (
        "GitHub fills needs.<job> only for listed dependencies, so an unlisted one reads as an "
        "empty string:\n" + "\n".join(offenders)
    )
