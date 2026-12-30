# Spaces Plus

Find the agent that needs a hand without losing your place in a conversation. Open **Spaces Plus** in the command palette for a temporary map, or choose the Spaces Plus layout to keep your focused terminal beside it.

![Demo system with three agents and a selected helper waiting for a decision](preview.png)

## What you see

- **Universe** shows each machine as a galaxy. Open a machine to see its systems. Open a system to see its agents. Each planet represents an agent. Each moon represents a helper with its own status. Other child processes appear in the inspector.
- **Needs you** counts blocked planets and moons. Choose **Attention** to dim other activity, then select a waiting agent to read its request.
- **Agents** lists the same planets and moons. **Events** lets you inspect reported state changes. The map stays current while you inspect an event.
- **Factories** in Demo groups cards by station. Live board controls are still in development. Board decisions have their own count, separate from blocked terminals.

## How it behaves

Click a planet or moon to inspect it. Choose **Zoom** for a closer view. Use **Back** to return. In a system, select a working directory to inspect its agent. Hover a shortened path to read it in full.

**Peek** shows the terminal. **Assist** opens it for interaction and leaves the answer to you. **Focus** takes you to its pane when available. **Pin** changes its pinned state. Live actions are disabled while inspecting an event and in **Demo**.

The optional layout starts the conversation at 812 logical pixels. The map takes the remaining width. Drag the divider to adjust the split. In narrow views the inspector opens over the map. Switch layouts at any time to return to your usual workspace.

```sh
herdr-app do mod.open '{"name":"spaces-plus"}'
```

For the side-by-side layout, use the layout picker or run

```sh
herdr-app do layout.switch '{"name":"spaces-plus"}'
```

## Built from

The TypeScript source lives in `src/mods/spaces-plus/`. Herdr supplies machines, spaces, panes, agents, and terminals. The map uses original, procedurally rendered sky, galaxy, star, planet, cloud, and ring images with custom vector icons. Planet surfaces and rings help identify agents. They carry no information about model family, cost, or load.

The map reads Herdr’s stores and uses built-in terminal actions. The map and Demo make no external requests. The repository also includes a GitHub reader for the upcoming live Factory view. When connected, it runs `gh api graphql` through Herdr’s `exec` on the chosen machine. It uses that machine’s GitHub CLI sign-in and reaches GitHub over the network to read the project. The demo does not open external links.

The GitHub reader stores board settings and the last complete snapshot outside the mod folder, under `data/spaces-plus/` in the Herdr app home. Treat `board-config.json` and `factory-cache.json` as private. The cache can contain project names, card titles, and links.

## Watch out

- **Demo** uses fictional data throughout. The preview uses a limited fixture. Only the demo offers Communication, Consumption, Context, and Ownership scans. Herdr does not currently supply message history, token rates, context usage, or account ownership. Live mode leaves unavailable measurements unknown. A terminal title can identify an agent even when the agent has supplied no activity message.
- Herdr can show a helper as a moon only when it has its own reported terminal and a known parent. Helpers running entirely inside another program are invisible to the map.
- Event inspection is limited to the observations available to the map. It cannot reconstruct earlier terminal output.
- Live screens can include private names, directories, tasks, and terminal output. Use Demo for public screenshots.

## Done when

Open a known system and compare its addresses, statuses, and elapsed times with Herdr. Start a helper, have it report a blocked state, and check that it appears as a moon and raises the attention count by one. Select the moon, open Assist, and return to the map. When the helper exits, its moon and alert should clear. Resize the split and check that the inspector actions remain reachable.
