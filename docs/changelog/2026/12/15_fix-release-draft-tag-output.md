# Changes since version 1.53.0

## Bug Fixes

- **Release draft reads the tag it releases** — the job that opens the draft read the resolved tag
  from the job that resolves it but did not list that job as a dependency, and GitHub fills
  `needs.<job>` only for the jobs a job names there. The tag therefore arrived empty, the asset
  check looked for `dist/micro_otter--py3-none-any.whl` and the run stopped after both builds had
  already passed, with a correctly built wheel and exe sitting in the workspace. The draft now waits
  for that job, an empty tag is refused with a message that names the missing dependency instead of
  a missing file, and a contract test checks every workflow's `needs` references against the
  dependencies each job declares.
