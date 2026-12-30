# Contributing

This repository is curated, not crowdsourced. Its pieces are the ones we use every day, and someone else's window is not ours to vouch for.

## What's welcome

- **Bug reports**: open an issue describing what you saw, what you expected, your Herdr version (`herdr-app --version`), and a screenshot (`herdr-app shot`) when the problem is visible.
- **Suggested clarifications**: if a `RECIPE.md` is unclear or does not match what the piece does, open an issue with the specific quote.

## What's generally not accepted

- **Pull requests for new pieces.** Publish your own: the Herdr gallery lists any public repository with the `herdr-mod` or `herdr-layout` topic.
- **Mechanical edits** (whitespace, lint sweeps, mass-renaming) without a prior issue.

## What works

1. Open an issue first. Name the piece and quote the line.
2. Wait for a reply confirming whether a pull request is wanted.
3. Only then send it.

## Checks

`bun run gate` is what every change passes before it merges, locally and in CI: `biome ci` (formatting, lint, and import order, with warnings failing), then `tsc`, then a check that the committed builds match `src/`, then `knip`, then `bun test`. `bun install` turns on a pre-commit hook that runs it. A change to a mod also passes `herdr-app check` on the installed copy (`bun run sync --check`). A Biome rule is turned off only with a one-line reason beside it.

## Reporting a security issue

See [`SECURITY.md`](SECURITY.md). Please report security issues privately rather than opening a public issue.

## Code of Conduct

Participation in issues, discussions, and pull requests is governed by the [Code of Conduct](CODE_OF_CONDUCT.md).
