# herdr

Simiancraft's mods and layouts for the [Herdr](https://herdr.dev) desktop app.

## Pieces

None yet.

## What a piece looks like

Each top-level folder is one piece, laid out like the Herdr home (`~/.config/herdr-app`) so its files copy straight in:

```
<piece>/
  RECIPE.md             the brief an agent can build the piece from
  preview.png           a screenshot of it
  mods/<name>/          main.js, mod.json, and the mod's other files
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

## Working on a piece

Edit the piece here, then `bun run sync <piece> --check`; Herdr reloads a mod as soon as its files change. `herdr-app shot` saves the window as a PNG. Before a commit, `bun run gate` runs Biome, `tsc`, and the tests; `bun install` turns on a pre-commit hook that runs it for you.

## License

[MIT](LICENSE)
