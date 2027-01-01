<p align="center">
  <img src="docs/assets/simian-space-universe.webp" alt="Simian Space in Demo mode showing three agent planets, a helper moon waiting for input, recent exchanges, assignments, and workstations over a twinkling starfield" width="880" />
</p>

<p align="center">
  <sub><b>Simian Space</b> in Demo mode. Demo uses fictional telemetry (context meters, token rates, exchanges, and workstations) so you can explore without live terminals; Live mode shows what Herdr reports and leaves unavailable measurements unknown.</sub>
</p>

# herdr

[![CI](https://github.com/simiancraft/herdr/actions/workflows/ci.yml/badge.svg)](https://github.com/simiancraft/herdr/actions/workflows/ci.yml)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/simiancraft/herdr/badge)](https://scorecard.dev/viewer/?uri=github.com/simiancraft/herdr)
[![TypeScript: strict](https://img.shields.io/badge/TypeScript-strict-3178c6.svg)](src/tsconfig.json)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**Come back after twenty minutes away: see which coding agents are working across your machines, spot the helper waiting on you, and trace your GitHub project board without leaving [Herdr](https://herdr.dev).**

## Install Simian Space

**In Herdr:** ask the agent in your Herdr window to install `mods/simian-space` and `mods/sheet-pane-address` from `https://github.com/simiancraft/herdr`. Herdr's guide tells it how to read each `RECIPE.md`, copy the folders into `~/.config/herdr-app`, avoid overwriting existing names, and run `herdr-app check`.

**From a clone, with [Bun](https://bun.sh):**

```sh
bun install
bun run sync --check
```

Then open **Simian Space** from the command palette or switch to the three-column layout (Herdr's sidebar, Simian Space in the middle, and your active terminal tab on the right):

```sh
herdr-app do mod.open '{"name":"simian-space"}'
herdr-app do layout.switch '{"name":"simian-space"}'
```

`bun run sync` writes into `$HERDR_APP_HOME`, else `~/.config/herdr-app`. It refuses any name Herdr ships and any existing target it did not place there, deletes nothing by default, and leaves a piece's `keys.json` for you to merge by hand. Use `bun run sync --dry-run` to preview changes first, or `bun run sync <piece> --check` to install a single piece.

## Pieces and UI kit

| Piece | Kind | What it does |
|---|---|---|
| [`simian-space`](mods/simian-space/RECIPE.md) | mod + layout | Maps connected machines as galaxies, spaces as systems, agents as planets, and helpers as moons; adds a GitHub Projects v2 workflow view (reads only, except when you press the button in Settings that creates a board), fleet lists, and a three-column layout beside your terminals. |
| [`simian-herdr-ui`](docs/simian-herdr-ui.md) | shared UI kit | Strict-TypeScript headless component kit for Herdr mods, with pure behaviors, a GPUI-kit adapter, tokens, motion, and typed skins. |
| [`sheet-pane-address`](mods/sheet-pane-address/RECIPE.md) | mod | Shows each terminal's `hc` address at the right edge of its pane header; click it to copy a one-line reference for another agent. Used in the `simian-space` layout's pane headers and works standalone. |

### Simian Space

Six views in one overlay or docked workspace column ([recipe](mods/simian-space/RECIPE.md), [design record](docs/simian-space.md)):

- **Universe:** one map to drag and zoom, with machines as galaxies, spaces as systems, agents as planets, and helpers as moons. With **Read session records** on, lines connect agents that exchanged messages. A persistent **Needs you** list leads to **Terminal**, **Focus**, and **Pin**.
- **Tree:** follow each machine’s branches from left to right through systems, agents, and helpers.
- **Factories:** a band that shows which factories move and which stand still, with merged pull requests and closed issues per day. Below it, every registered GitHub Projects v2 board opens as a workflow with phases, stations, and issues to read in place. Simian Space only reads GitHub through `gh api graphql` on your chosen machine, except when you press the button in **Settings** that creates a board via the burndown skill's own scripts.
- **Agents:** planets in a row above a list with status, current task, finished turns, and waiting time. With **Read session records** on, also context used and tokens per minute.
- **Events:** each agent's latest reported state and when it began.
- **Settings:** the register of factories, backgrounds, a live gallery of `simian-herdr-ui`, session records (off by default), a guide, and About.

### `simian-herdr-ui`

A headless-first component kit under [`src/lib/simian-herdr-ui/`](src/lib/simian-herdr-ui/) built for Herdr's GPUI-kit runtime, with no mod-specific domain logic inside ([guide and catalogue](docs/simian-herdr-ui.md)):

- **81 components and 248 scenes** across basics, text entry, layers and collections, and canvas and charts, rendered live in Simian Space under **Settings, Components**.
- **Layered separation:** pure TypeScript `behaviors/` (tested without host imports), `definePrimitive` component registration, a GPUI-kit `adapter/`, design `tokens`, native transitions that honor reduced motion, and a typed `skins/` contract (shipping both a neutral headless fallback and the `simian-space` skin).
- **Zero cross-mod runtime imports:** `bun run build` bundles only the parts of `src/lib/` a mod imports into that mod's own files.

### `sheet-pane-address`

Herdr's shipped `sheet-pane` header with the terminal's `hc` address pinned to the right edge ([recipe](mods/sheet-pane-address/RECIPE.md)). Click the address to copy `hc terminal <address> ("<title>")` to your clipboard without focusing the pane or shifting the hover buttons underneath the pointer.

![The sheet-pane-address header, just clicked](mods/sheet-pane-address/preview.png)

## Repository layout

This repository holds Simiancraft's mods, layouts, and shared UI kit for Herdr, written in strict TypeScript. Because Herdr runs JavaScript and does not allow a mod to import from outside its own folder, `bun run build` compiles each mod into one file with whatever it uses from `src/lib/` bundled inside (a part the mod loads by `import()` becomes a second such file), and the built files are committed beside the source ready to install. CI fails when a committed build differs from `src/`.

```text
src/mods/<name>/              mod source: main.ts, mod.json, icons, and assets   (edit here)
src/lib/simian-herdr-ui/      shared headless UI kit: behaviors, adapter, and skins  (edit here)
mods/<name>/                  installable piece: RECIPE.md, preview, built mod   (install from here)
docs/                         design records and documentation assets
tests/                        unit, behavior, pattern, and structure tests
types/                        Herdr's type declarations (herdr.d.ts, gpui-kit.d.ts)
```

### What a piece looks like

Each folder in `mods/` is laid out like the Herdr home (`~/.config/herdr-app`) so its files copy straight in:

```text
<piece>/
  RECIPE.md             what it shows, how it behaves, and what programs or network it touches
  preview.png           a Demo screenshot with nothing private in the frame
  mods/<name>/          main.js, mod.json, any other .js, and copied assets (built; do not edit)
  layouts/<name>.json   optional layout that mounts the mod
  themes/<name>.json    optional theme
  keys.json             optional keybindings to merge by hand
```

## Syncing multiple machines and developing

A Herdr window loads its mods from the machine it runs on. To sync several machines at once, list them in `homes.local.json` (gitignored) and pass `--to <name>` to target one; the top of [`scripts/homes.ts`](scripts/homes.ts) documents the format.

To work on a mod or the UI kit:

1. Edit files under `src/`, never the built output under `mods/<name>/mods/<name>/`.
2. Run `bun run sync <piece> --check` to build, copy changed files into your Herdr home (Herdr reloads mods on file change), and run `herdr-app check`.
3. Run `bun run gate` before committing. It runs `biome ci`, the private-data check, `tsc`, the committed-build check, `knip`, `bun test`, and test-order verification; `bun install` enables a pre-commit hook that runs it for you.

## License

[MIT](LICENSE), except for pieces modified from Herdr's shipped mods and type declarations (Apache License 2.0) and rendered Earth Orbiter title SVGs in Simian Space. See [NOTICE.md](NOTICE.md) for the complete list of attributions and licenses.
