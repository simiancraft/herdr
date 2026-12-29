# Security Policy

## Reporting a vulnerability

If you find a security issue in any piece in this repository, **please report it privately** rather than opening a public issue.

Preferred channel: open a [private security advisory](https://github.com/simiancraft/herdr/security/advisories/new) on this repository. GitHub will notify the maintainer and route the conversation through the advisory.

Alternative: email `info@simiancraft.com` with the subject `[security] simiancraft/herdr`.

Please include:
- The piece affected (its folder name).
- A minimal reproduction or threat model.
- The behavior you observed and what you expected.

You can expect an acknowledgement within 5 business days. We do not currently offer a bug bounty.

## Scope

This repository ships mods and layouts that run inside the Herdr desktop app on the machine that installs them. The relevant risk surfaces are:

- **Programs a mod runs** (`exec`, `hc`): what it runs, with what arguments, and on which machine.
- **Files a mod reads or writes** outside its own folder.
- **Network access**: what a mod reaches, and what it sends.
- **Supply-chain integrity**: commits to `main` reach everyone who copies a piece.

Each piece's `RECIPE.md` says which of these it does.

Out of scope:
- Issues in Herdr itself; report those to its maintainers.
- Issues in third-party programs a piece calls.

## Supported versions

This repository ships from `main`. We do not maintain back-port branches.
