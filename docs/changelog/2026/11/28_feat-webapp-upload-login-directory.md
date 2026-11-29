# Changes since version 1.44.2

## New Features

- **Upload into the directory the SFTP login opens in** — `mo webapp upload` accepts
  `.` and `/` for `--remote-path`, so a bundle can be published into a jailed site
  folder without naming its absolute path.
- **Upload diagnostics** — `mo webapp upload --debug` (or `MICRO_OTTER_UPLOAD_DEBUG=1`)
  prints the exact `sftp` command, the batch it reads and the client's whole `-v`
  output on stderr, with the password redacted, so a login that works in a terminal
  can be compared with the one the tool performs; a refused connection now names its
  cause — refused host key, refused password, or no key offered at all — instead of
  listing generic connection advice.

- **Commits are linted before they land** — the commit hook runs `ruff check` over
  the host Python roots whenever a staged file is Python, and ESLint over the staged
  JavaScript/TypeScript files only, mirroring the push gate's scopes at a fraction of
  its cost; a commit that stages no code stays as fast as before.

## Bug Fixes

- **Password logins never reached the host** — `sftp -b` turns on batch mode itself, and a client in
  batch mode offers no interactive method at all, so an upload with `MICRO_OTTER_UPLOAD_PASSWORD`
  failed at `Permission denied (publickey,password)` without trying the password once; the override
  now precedes `-b`, where the client keeps it.
- **`--verify` and `--prune` saw an empty host** — the listing parser expected a numeric link count
  and bare file names, but the OpenSSH client prints `?` there and echoes every entry as the path it
  was asked about, so verification reported every file missing and pruning never found a candidate.
  Both forms are read now.

- **`--prune` at a session root** — the stale-file check compared remote paths
  against `//…` and matched nothing while the batch tried to `-mkdir /`; pruning now
  works at the root, removes only stale files inside the directories the build
  publishes into, and leaves `robots.txt`, `.htaccess` and `.well-known/…` alone.
- **A failed password upload reported success** — the client was started two ways at
  once, with `setsid` in front and a new session of its own, so `setsid` found itself
  already a session leader, forked, and exited `0` immediately while the transfer ran
  on unobserved. The exit status now comes from the client itself, so a refused or
  interrupted upload fails the command.
