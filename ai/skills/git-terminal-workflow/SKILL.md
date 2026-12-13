---
name: git-terminal-workflow
description: 'Git workflow rules for this repository: run git commands only in the terminal, wait for user interaction on the first signed commit of the day, and never branch, push or merge without the user''s instruction.'
license: GPL-3.0-only
---

Use this skill when performing any git workflow in this repository (status checks, staging, commits,
branching, pushes, rebases, and PR-related git actions). Branching, pushing and merging additionally
require the user's instruction — see *Never on your own*.

## Mandatory rules

- Use git **only** in the terminal.
- Do not use non-terminal shortcuts for git actions.
- Assume commits are signed and may require interactive user input.
- **Never** commit with `--no-gpg-sign` (or otherwise disable signing), even if signing fails.

## First commit of the day (PGP passphrase)

- On the first commit of a day, pause and wait for the user to enter the PGP passphrase when prompted.
- Do not cancel or retry immediately while waiting for passphrase entry.
- After the prompt is satisfied, continue the normal workflow.

## Non-interactive signing failure (do not bypass)

When the agent runs `git commit` in this devcontainer without an interactive TTY, gpg can fail with `gpg failed to sign the data` and a `pinentry ... not a tty` error. This is expected when the PGP passphrase cannot be entered programmatically.

- Do **not** retry with `--no-gpg-sign` or any other signing bypass.
- Instead, stage the intended files with `git add`, then hand the user the exact command to run themselves in an interactive terminal:

    ```bash
    git commit -S -m "<message>"
    ```

- To re-sign an already-created (unsigned) commit, hand the user:

    ```bash
    git commit --amend -S --no-edit
    ```

- Wait for the user to run the command and confirm success before continuing.

## Never on your own

These need the user's instruction in the same turn, because anyone who already pulled cannot get the
old history back:

- Creating, switching, renaming or deleting a branch.
- `git push` of any kind, including `--force` and `--force-with-lease`, and any push whose destination
  is `main`.
- `git merge`, a rebase or `reset --hard` of a shared branch, and tags.
- Opening, editing, merging or closing a pull request.

Committing is the default job; pushing is not. During a plan implementation, commit to the branch that is
already checked out and report what is ready to push — the push itself is the user's step (the
`implement-plan` skill owns that boundary). Branch creation, push and pull request each belong to the
`pull-request-workflow` skill once the user asks for them. When in doubt, ask and propose the exact
command: handing a command over is cheap, rewriting a shared branch is not.

## Workflow checklist

1. Run `git status --short --branch` before making changes.
2. Stage only intended files with `git add`.
3. Commit with a concise message.
4. Wait for user passphrase entry when prompted (especially first commit of day).
5. Stop at the commit, verify clean status, and report what is ready to push. Do not push unless the
   user asked for it in this turn.

## Safety notes

- If a commit appears stalled, check whether it is awaiting passphrase input before treating it as failure.
- Keep git operations explicit and sequential to avoid hidden state.
- A branch that tracks `main` as its upstream is a warning sign, not a convenience: a later push can land
  on `main`. Report it instead of pushing.
