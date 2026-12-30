# Working in this repository

Mods and layouts for the Herdr desktop app, one folder per piece, in `mods/`
and `layouts/`. The repository is public:
never commit machine names, addresses, accounts, tokens, or personal paths, and ask before
pushing, since a push publishes.

## Before writing mod code

Read Herdr's own guide in the Herdr home (`$HERDR_APP_HOME`, else `~/.config/herdr-app`):
`AGENTS.md`, sections "Mods", "A mod", "UI", and "The `herdr` module", with `herdr.d.ts` and
`gpui-kit.d.ts` beside it. Herdr rewrites those files on every start to match the installed
version; they are the reference, not this file. Never edit them, and never edit a mod Herdr
ships in place.

## A piece

- A folder in `mods/` or `layouts/`, itself laid out like the Herdr home: `mods/<name>/`, plus `layouts/<name>.json`
  for a layout, `themes/` for its own themes, and `keys.json` for the keys it expects.
- A mod's name is its folder's name, and it must not be one Herdr ships (`installed.json` in the
  home lists them; `bun run sync` refuses them). To start from a shipped mod, clone it in the
  app (`herdr-app do mod.clone '{"name": "<shipped>", "as": "<new>"}'`) and move the clone's
  files into a piece.
- `RECIPE.md` follows the order in Herdr's guide ("Layouts and mods other people made"): the
  name, one paragraph, and the preview; What you see; How it behaves; Built from; Watch out;
  Done when. Say plainly whether the piece runs programs (`exec`, `hc`), reads files outside
  its own folder, or reaches the network.
- `preview.png` is a screenshot of the piece in use (`herdr-app shot`), taken with nothing private
  in the window: no real space names, folders, sessions, or machine names.
- A mod modified from a shipped one keeps Herdr's Apache License 2.0: put the license in the mod's
  folder, say at the top of each modified file what changed, and list it in `NOTICE.md`.

## The loop

1. Edit the piece in this repository, not in the Herdr home; `sync` never copies back.
2. `bun run sync <piece> --check`: copies the changed files into the home, where Herdr reloads
   them, then runs `herdr-app check` on each mod. A mod is not done until it passes and has
   been tried in the app.
   `check` does not click or hover, so do both by hand on anything that takes a click.
3. `herdr-app shot` to see the window; `herdr-app status` for load errors.
4. `bun run gate` before committing (Biome, `tsc`, `bun test`); the pre-commit hook runs it.

## Conventions

- Biome is the linter and formatter. A rule is turned off only with a one-line reason beside it.
- Commits: Conventional Commits with an imperative subject (`feat(sheet-pane-address): show the
  terminal's address`), a short factual body, and human authorship only, with no co-author
  trailers.
- Prose uses no em dashes, and lists of three or more take the serial comma.
