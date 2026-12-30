# herdr

[![CI](https://github.com/simiancraft/herdr/actions/workflows/ci.yml/badge.svg)](https://github.com/simiancraft/herdr/actions/workflows/ci.yml)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/simiancraft/herdr/badge)](https://scorecard.dev/viewer/?uri=github.com/simiancraft/herdr)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Simiancraft's mods and layouts for the [Herdr](https://herdr.dev) desktop app.

## Pieces

| Piece | Kind | What it does |
|---|---|---|
| [`sheet-pane-address`](mods/sheet-pane-address/RECIPE.md) | mod | Shows each terminal's `hc` address in its pane header; click it to copy a line that tells another agent which terminal you mean. |

![The sheet-pane-address header, just clicked](mods/sheet-pane-address/preview.png)

## What a piece looks like

Each folder in `mods/` and `layouts/` is one piece, laid out like the Herdr home (`~/.config/herdr-app`) so its files copy straight in:

```
<piece>/
  RECIPE.md             the brief an agent can build the piece from
  preview.png           a screenshot of it
  mods/<name>/          main.js, mod.json, and the mod's other files
  layouts/<name>.json   for a layout
  themes/<name>.json    when it brings its own theme
  keys.json             the keys it expects, if any
  tests/                tests for its plain functions, if any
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

## Working on a piece

Edit the piece here, then `bun run sync <piece> --check`; Herdr reloads a mod as soon as its files change. `herdr-app shot` saves the window as a PNG. Before a commit, `bun run gate` runs Biome, `tsc`, and the tests; `bun install` turns on a pre-commit hook that runs it for you.

## License

[MIT](LICENSE), except for mods modified from the ones Herdr ships, which keep Herdr's Apache License 2.0. [NOTICE.md](NOTICE.md) lists them.
