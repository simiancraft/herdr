# herdr

[![CI](https://github.com/simiancraft/herdr/actions/workflows/ci.yml/badge.svg)](https://github.com/simiancraft/herdr/actions/workflows/ci.yml)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/simiancraft/herdr/badge)](https://scorecard.dev/viewer/?uri=github.com/simiancraft/herdr)
[![TypeScript: strict](https://img.shields.io/badge/TypeScript-strict-3178c6.svg)](src/tsconfig.json)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Simiancraft's mods and layouts for the [Herdr](https://herdr.dev) desktop app, written in strict TypeScript. Herdr runs JavaScript, so the built files are committed too, ready to install.

## Pieces

| Piece | Kind | What it does |
|---|---|---|
| [`sheet-pane-address`](mods/sheet-pane-address/RECIPE.md) | mod | Shows each terminal's `hc` address in its pane header; click it to copy a line that tells another agent which terminal you mean. |

![The sheet-pane-address header, just clicked](mods/sheet-pane-address/preview.png)

## Layout

```
src/mods/<name>/      a mod's source: main.ts, mod.json, and its icons   (edit here)
src/lib/<module>/     code that several mods share (none yet)
mods/<name>/          the mod as people install it, with its recipe      (install from here)
layouts/<name>/       the same for a layout
types/                Herdr's own type declarations
```

`bun run build` compiles each mod into one file, with whatever it uses from `src/lib/` inside it, because Herdr does not let a mod import from outside its own folder. CI fails when a built file does not match its source.

## What a piece looks like

Each folder in `mods/` and `layouts/` is one piece, laid out like the Herdr home (`~/.config/herdr-app`) so its files copy straight in:

```
<piece>/
  RECIPE.md             the brief an agent can build the piece from
  preview.png           a screenshot of it
  mods/<name>/          main.js, mod.json, and the mod's other files (built; do not edit)
  layouts/<name>.json   for a layout
  themes/<name>.json    when it brings its own theme
  keys.json             the keys it expects, if any
```

## Installing a piece

Ask the agent in your Herdr window to add it, with the piece's folder on GitHub. Herdr's own guide tells it how: read the recipe, copy the folders in, never overwrite a name you already have, and check each mod.

From a clone, with [Bun](https://bun.sh):

```sh
bun install
bun run sync <piece>            # copy one piece into the Herdr home
bun run sync --dry-run          # see what would change first
bun run sync <piece> --check    # copy, then run `herdr-app check` on each mod
```

`sync` writes into `$HERDR_APP_HOME`, else `~/.config/herdr-app`. It refuses any name Herdr ships and anything already in the home that it did not put there, deletes nothing, and leaves a piece's `keys.json` for you to merge by hand.

A window loads its mods from the machine it runs on. To sync several at once, list them in `homes.local.json`, which git ignores; `--to <name>` picks one. The top of [`scripts/homes.ts`](scripts/homes.ts) shows the format.

## Working on a piece

Edit `src/mods/<name>/`, then `bun run sync <name> --check`, which builds, copies, and checks; Herdr reloads a mod as soon as its files change. `herdr-app shot` saves the window as a PNG. Before a commit, `bun run gate` runs Biome, `tsc`, the build check, knip, and the tests; `bun install` turns on a pre-commit hook that runs it for you.

## License

[MIT](LICENSE), except for mods modified from the ones Herdr ships, which keep Herdr's Apache License 2.0. [NOTICE.md](NOTICE.md) lists them.
