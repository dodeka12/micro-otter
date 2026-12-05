# Changes since version 1.44.2

## New Features

- **A merge tags, a click releases.** Merging a pull request into `main` now mints the next version
  tag and stops there. Building the wheel from that tag, verifying it and opening the GitHub release
  as a **draft** with the wheel attached is a separate workflow, started with **Run workflow** and
  pointed at a tag or at the newest one. A version number is permanent, so it stays automatic;
  anything a user can download stays deliberate. The Windows exe and the publish button stay manual.
- **The version comes from the merge, not from a file.** The pull request title, its body and its
  commit messages are all read for conventional-commit types, and the highest level wins. A merge
  into the public tree is titled `chore(publish): …` and lists its commits as body bullets, so a
  feature shipped this way now counts as a minor release instead of a patch.
- **Two markers override it.** `#major`, `#minor` or `#patch` written anywhere in the pull request
  description forces the level, and `#none` tags nothing for a merge that only touches the
  repository itself.

## Bug Fixes

- **A release cannot be tagged from a tree without tags.** The tagging job refuses to run when the
  checkout has no `v*` tag, instead of falling back to the action's `0.0.0` baseline and minting
  `v0.0.1`; both release workflows are guarded to the public repository, so a merge in a fork or a
  development tree releases nothing.
- **The wheel is built from the tag, not from `main`.** A wheel built after an untagged commit
  carries a `-dev` version, so the release workflow checks out the tag it was asked to release and
  refuses a filename that does not match it. It also refuses a tag that does not exist, which keeps
  a manual run from inventing a version number.
