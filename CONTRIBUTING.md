# Contributing

This repository is curated, not crowdsourced. Its pieces are the ones we use every day, and someone else's window is not ours to vouch for.

## What's welcome

- **Bug reports**: open an issue describing what you saw, what you expected, your Herdr version (`herdr-app --version`), and a screenshot (`herdr-app shot`) when the problem is visible. Check screenshots and logs for private names, folders, or sessions before attaching them.
- **Suggested clarifications**: if a `RECIPE.md` or `docs/` page is unclear or does not match what the code does, open an issue with the specific quote.

## What's generally not accepted

- **Pull requests for new pieces.** Publish your own: the Herdr gallery lists any public repository with the `herdr-mod` or `herdr-layout` topic.
- **Mechanical edits** (whitespace, lint sweeps, mass-renaming) without a prior issue.

## What works

1. Open an issue first. Name the piece and quote the line.
2. Wait for a reply confirming whether a pull request is wanted.
3. Only then send it.

## Checks and commits

`bun run gate` is what every change passes before it merges, locally and in CI: `biome ci` (formatting, lint, and import order, with warnings failing), `bun run private` (public-repo privacy scan), `tsc`, checks that the committed builds and `docs/simian-herdr-ui.md` match `src/`, `knip`, `bun test`, and `bun scripts/test-order.ts`. `bun install` turns on a pre-commit hook that runs it. A change to a mod also passes `herdr-app check` on the installed copy (`bun run sync --check`). A Biome rule is turned off only with a one-line reason beside it.

Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/) with an imperative subject (for example, `fix(simian-space): keep the line chart inside its card`) and a short factual body. Never commit machine names, addresses, accounts, tokens, client names, or personal paths.

## Reporting a security issue

See [`SECURITY.md`](SECURITY.md). Please report security issues privately rather than opening a public issue.

## Code of Conduct

Participation in issues, discussions, and pull requests is governed by the [Code of Conduct](CODE_OF_CONDUCT.md).
