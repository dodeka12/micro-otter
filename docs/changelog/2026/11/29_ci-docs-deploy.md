# Changes since version 1.44.2

## New Features

- **The documentation site publishes itself** — every merge to `main` builds the user docs and
  pushes them to the `gh-pages` branch, which GitHub Pages serves: the site root redirects to a
  `latest` copy that each merge overwrites, and **Run workflow** republishes on demand. The deploy
  is a separate `docs-deploy.yml` with the repository guard, `contents: write` for the deploy job
  only and one deploy at a time, so the validation workflow keeps its read-only shape.
- **A release freezes its own copy of the docs** — one command after the tag adds `/<version>/`
  beside `latest`, so someone on an older install can keep reading the pages it shipped with; the
  release procedure carries the step.
- **The site address is configured** — `site_url` in `mkdocs.yml` points at the published site, so
  canonical links and the theme's version selector resolve to the deployed copy.

## Refactor

- **Comments name only real paths** — two comments in the git-hook material referred to a path this
  repository does not contain; they now name `hooks/` alone. No behaviour change.
