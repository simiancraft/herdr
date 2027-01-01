# Working in this repository

Mods and layouts for the Herdr desktop app, one folder per piece, in `mods/`
and `layouts/`. The repository is public:
never commit machine names, addresses, accounts, tokens, client names, or personal paths, and ask
before pushing, since a push publishes. `scripts/private.ts` refuses those it can recognize, in
files and commit messages; list any other name in `private.local.txt`, which git ignores. It does
not read images, and it sees a pull request's text only if you run it:
`bun run private --file <path>`. Never pass `--no-verify`.

## Before writing mod code

Read Herdr's own guide in the Herdr home (`$HERDR_APP_HOME`, else `~/.config/herdr-app`):
`AGENTS.md`, sections "Mods", "A mod", "UI", and "The `herdr` module", with `herdr.d.ts` and
`gpui-kit.d.ts` beside it. Herdr rewrites those files on every start to match the installed
version; they are the reference, not this file. Never edit them, and never edit a mod Herdr
ships in place.

Nothing that runs in a render or for a picture may hold itself: no local function that calls itself
(declare it at the top level), no class inside a function, no two functions that call each other,
and no object whose own function names it. The same holds for records: where a parent holds its
children, a child keeps only the key of its parent. Herdr's script engine frees such a thing only in
a clean-up that stops everything, and one in the middle of a render can pass Herdr's limit of 50 ms;
the view then shows an error instead. Herdr's own `PathBuilder` is such a thing: draw every path with
`PathTrace` (`src/lib/simian-herdr-ui/adapter/path-trace.ts`), which lets go of it.
A render makes no part of the library anew either (`create` leaves the same kind of work behind): a
screen with a host makes it once, through `host.use`, and keeps it.

## Where things go

- `src/mods/<name>/`: a mod's source. `main.ts` is its view and `link.ts` its link handler, if it has
  one; Herdr loads those two by name. `mod.json`, icons, and a license sit beside them and are
  copied as they are.
- `src/lib/<module>/`: code that a second mod needs. Move it there then, not before. Each mod gets
  its own compiled copy, so a change there changes the build of every mod that uses it.
- `mods/<name>/mods/<name>/`: built by `bun run build` and committed. Never edit it.
- `tests/`: mirrors `src/`. `types/`: Herdr's declarations, refreshed by `bun run types`.

Mods are TypeScript only, and strict: no `any`, no `!`, and no promise left unhandled. Herdr's own
declarations are loose in places (`props()` is `any`; `terminals()` and `settings()` have untyped
fields; a mod pane lacks fields `PaneInfo` promises). Take such a value as `unknown` and check it.

## A piece

- A folder in `mods/` or `layouts/`, itself laid out like the Herdr home: `mods/<name>/`, plus `layouts/<name>.json`
  for a layout, `themes/` for its own themes, and `keys.json` for the keys it expects.
- A mod's name is its folder's name, and it must not be one Herdr ships (`installed.json` in the
  home lists them; `bun run sync` refuses them). To start from a shipped mod, clone it in the
  app (`herdr-app do mod.clone '{"name": "<shipped>", "as": "<new>"}'`) and move the clone's
  files into `src/mods/<new>/`, as TypeScript.
- `RECIPE.md` follows the order in Herdr's guide ("Layouts and mods other people made"): the
  name, one paragraph, and the preview; What you see; How it behaves; Built from; Watch out;
  Done when. Say plainly whether the piece runs programs (`exec`, `hc`), reads files outside
  its own folder, or reaches the network.
- `preview.png` is a screenshot of the piece in use (`herdr-app shot`), taken with nothing private
  in the window: no real space names, folders, sessions, or machine names.
- A mod modified from a shipped one keeps Herdr's Apache License 2.0: put the license in the mod's
  folder, say at the top of each modified file what changed, and list it in `NOTICE.md`.

## The loop

1. Edit `src/`, never the built files and never the Herdr home; `sync` never copies back.
2. `bun run sync <piece> --check`: builds, copies the changed files into the home, where Herdr reloads
   them, then runs `herdr-app check` on each mod. A mod is not done until it passes and has
   been tried in the app.
   `check` does not click or hover, so do both by hand on anything that takes a click.
   With a `homes.local.json`, this reaches every window listed there, on other machines too;
   `--to <name>` picks one. Never commit that file or copy its names into another.
3. `herdr-app shot` to see the window; `herdr-app status` for load errors.
4. `bun run gate` before committing (Biome, `tsc`, the build check, knip, `bun test`); the
   pre-commit hook runs it. Commit the build together with its source.

## Conventions

- Biome is the linter and formatter. A rule is turned off only with a one-line reason beside it.
- Commits: Conventional Commits with an imperative subject (`feat(sheet-pane-address): show the
  terminal's address`), a short factual body, and human authorship only, with no co-author
  trailers.
- Prose uses no em dashes, and lists of three or more take the serial comma.
