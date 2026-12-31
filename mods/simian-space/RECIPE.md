# Simian Space

Find the agent that needs a hand without losing your place in a conversation. Open **Simian Space** in the command palette for a temporary map, or choose the Simian Space layout to keep Herdr’s sidebar and active tab beside it.

![Demo system with three agents and a selected helper waiting for a decision](preview.png)

## What you see

- **Universe** is one map you can drag and zoom, over a twinkling starfield. Each machine is a galaxy, each system a group inside it, each agent a planet, and each helper a moon with its own status. Marks show who needs you at every zoom. **Map** and **Cards** switch between the map and the older card view. **Fit** shows everything again.
- **Tree** shows machines, systems, agents, and helpers from left to right. Use the arrow to fold a system, click its name to open it, or double-click an agent to open the system with that agent selected. A selection carries over: **Tree** in the map popover and **Universe** in Tree lead from one to the other.
- The lower-right **minimap** keeps the same geography in Universe, Tree, and the detail views. Its ring marks your place. The frame shows the visible area on the map and the level of detail elsewhere. Use either icon to fit that view. Choose a spot to zoom in from fit, then choose another to pan. For crowded moons, open the name below the map or Tab to the minimap and use Left, Right, and Enter.
- In **Cards**, open a machine to see its systems and a system to see its agents. Selecting a moon adds a cyan rim outside its status ring. **×** marks a failure. Larger error orbits are dashed. A separate **!** count includes requests below a failed moon. Hover over the moon or read its chip for the number waiting. Other child processes appear in the inspector.
- A helper appears in its parent agent’s system. If it has a different space, the inspector shows **Own space**.
- Each machine counts the agents and helpers it runs. Those mapped to a system on another machine appear under **Hosted here, shown elsewhere**. Their requests for attention appear with that system and its machine.
- **Needs you** counts blocked planets and moons. Choose **Attention** to dim other activity. If two requests sound alike, check for a folder name under the message. Hover the name to read the full path.
- **Agents** pairs a scrolling identity carousel of root planet cards (when the canvas has room) with a full list of planets and moons below. Each carousel card shows the agent’s model-family planet, provider or family mark, status, and orbiting helper moons, with **←** and **→** step buttons and a position counter. **Flow** shows finished turns and the time spent waiting for a person, for 30 minutes, 24 hours, or 14 days, and the list can be sorted by either. Until there are values to compare, it stays in **Priority** and says so. A sort also brings its first agent into the row of cards. **Events** shows each agent’s latest reported state and when it began. In compact Events rows, look beside the state for the short terminal ID. Check the machine on the next line if two IDs match. Hover an event for the full title. The map stays current during inspection.
- **Factories** starts with an activity band. For every registered factory it shows whether it is **Moving** or quiet, since when, and what that is based on: **Line** (a card changed its station) or **Repository** (a merged pull request or a closed issue). Moving means within the last 24 hours. The bars count merged pull requests and closed issues per day for 14 days. Below it, each factory has a card with its open cards by phase. Choose a factory in the band or among the cards to open its workflow; the band stays above it. Select a station to see its cards, or choose **Exits** on a phase to trace possible routes. **Decisions** includes Needs decision and Needs human. Panel review is work in both Live and Demo. On narrow maps, the last branch names Panel when it has cards. Parked cards and blocked terminals have separate counts.
- **Settings** has six sections. **Factories** registers boards and their repositories. **Backgrounds** sets the sky for each place. **Components** lets you search 80 kit components and three Space entries, try examples, and switch between Regular and Compact. **Data** controls session record access and shows coverage. **Guide** shows setup choices, live examples, and shortcuts to answers. **About** lists the author and project links.
  In **Components**, choose **Space** to compare planet sizes, cloud cover by context usage, moons, or agent identities. Expand **Planet** for the load test. **Drawing times** toggles a performance overlay across screens. Motion off keeps the examples still.
  In **Guide**, start with the factory register, session records, and backgrounds. Choose a question to open the relevant view. The Universe map shows message lines for the last hour. **Turns** compares recorded finished turns. **Agents · 24 h** shows recorded turns and waits for listed agents over the last day, including any gaps in coverage. It cannot isolate a particular absence. Turn on **Read session records** in Live for messages, token rates, context, and help filling gaps after time away.

**Unavailable** means Herdr couldn’t load a machine’s layout. Agents on that machine show their last known state and stay out of the live **Working** total. Their requests still count toward **Needs you** and read **Unavailable · Last known**. For a mixed count, hover over the request count on a machine or system, or in either inspector, to see how many requests come from unavailable hosts.

A factory's workflow is built for boards whose statuses match the lanes in the [burndown blueprint](https://github.com/simiancraft/simiancraft-skills/tree/HEAD/skills/burn-down-github-issues). Each unmatched status appears as a **board-only station**. Simian Space skips discrepancy checks there because it cannot infer what that status means.

Hover a card symbol or a station queue row for the card reference and full title. The symbol’s tooltip also explains any workflow flag. Rose means the card needs a decision or is in a dead-letter queue. Lilac means its tracker state conflicts with its station. These colors describe the workflow and do not indicate GitHub priority.

![Demo factory with 100 cards, branching routes, five decisions, and two unclassified cards](factory.png)

## How it behaves

Click a planet or moon to inspect it. Choose **Zoom** for a closer view. In a system, select a working directory to inspect its agent. A leading ellipsis means the path was shortened to fit. Hover for the full path. If the tooltip runs off the edge, widen the window.

A planet may change appearance the first time it turns while its surface loads. When work pauses, the planet stops at its last longitude. The window remembers up to 64 agents. A new model, a change in cloud cover, or a much larger view can bring back the initial illustration.

A planet shows its model when known. Check the inspector if the model is missing. **No task reported** means the agent hasn’t supplied task text. A waiting agent with nothing to display reads **No message reported**.

In Demo, exchanges and workstations open in place. An assignment takes you to its card in Factories. Use **Back** to return to the system.

In **Agents**, pinned rows come first. Within each group, requests and errors lead, followed by **Working**, then unseen results, newest first. Results with no reported read status appear alongside unseen results but don’t count toward **unseen** in the header. Hover over the count for the rule. Once you’ve seen a result, it stays labeled **Finished** and sorts with **Idle**. Selecting a row moves the identity carousel to that agent’s planet card, and stepping the carousel moves the list to that agent’s row; clipped neighbor cards stay out of focus and hit testing.

Each recognized model family or program gets a consistent planet world and original mark in the Agents carousel. The provider sets the color palette and landforms, and the model sets the terrain seed; identity traits never change with status. Explicit model names take precedence over program names, and an unrecognized agent gets a neutral generic world rather than a guessed provider.

When the map has focus outside a text field, **1 to 6** switch views (Universe, Tree, Factories, Agents, Events, and Settings), **M** toggles between **Motion** and **Static** (the same switch sits in the bottom-right footer and in **Settings**, **Backgrounds**, and is kept between sessions), and `[` and `]` step between peers. Switching to **Static** pauses the twinkling starfield, turning planets, Agents carousel sliding, and UI transitions across the kit. The scan controls stay in place as the breadcrumb changes. The empty space beside **Needs you** is reserved for **Decisions** when a board loads. Some controls still require a pointer.

Use **Back** or **Backspace** outside a text field. In **Agents** and **Events**, the first Back closes the row inspector and keeps your place. Press it again to return to the previous view. After inspecting a request, Back returns to **Needs you** near the request you opened. If you opened a card from a station, Back returns to its row.

Open the **Unclassified** count above the diagram or the tray below it to find cards without a matching station. Recognized stations use blueprint names. Other statuses keep their board names. Look for ⑂ beside a card’s kind to identify a parent. Selecting a card keeps its flag color visible. The card shows its current placement, without a move history.

On a narrow map, **Delivery** shows active cards first and lists completed cards separately as **Done**. Choose **Family** on a card to see gold badges on the branches containing the family’s parent or children. **0 family matches** means none of the cards shown belong to that family. You can still open them.

Read the oldest known placement beside the station’s card count or hover over the station. Hover over the inspector subtitle for the board name. **Recovery** holds dead letters. Choose **Exits** on Review to see possible returns to Work as dashed cyan arrows. In a station, **Legal exits** lists possible next steps and marks returns to Work as **Rework**. Hover over a condition for the full wording and the exact blueprint expression. Select a linked destination to inspect that station. When only some exits fit, use **Prev** and **Next** to page through them or roll the wheel over an exit to move one row. The card queue scrolls separately. Opening exits keeps your place in the diagram. Switching branches starts at the top. In a short window, scroll the summary to reach the exits.

Selecting a planet or moon on the **Universe** map shows **Terminal** and **Focus** side by side, then two icons: center the map here, and show in Tree. **System** cards carry the same pair.

**Terminal** opens the agent’s terminal in a window you can type in, and leaves the answer to you. **Focus** shows that terminal in the terminal area, when the agent has a pane. With Simian Space in a layout block beside the terminals, the map, selection, and popover stay while you step from planet to planet; in a split pane, switching to the agent’s tab leaves the map behind in its own tab. **Pin** changes its pinned state. When Herdr doesn’t report the pin state, **Pin** is disabled and **Focus** may still be available. These three terminal actions are disabled while inspecting an event and in **Demo**. **Terminal** is also disabled for an agent on an unreachable machine.

Each terminal gets one window, so several can be open at once. Drag a window by its bar; **Terminal** again brings it forward where it is. A new window sits 28 px right of and below the one before. It is sized to keep the terminal’s columns and rows, at least 80 × 24 and at most 90% of the Herdr window; a program in a terminal that doesn’t fit is rewrapped. When Simian Space itself is open as a dialog, it closes so the terminal isn’t hidden behind it.

Before acting, Simian Space checks whether Herdr still lists the terminal as running. If the check fails, no command runs. Your selection stays open. Choose **Dismiss** to clear the notice.

- **“This terminal is no longer running.”** Herdr lists the terminal as finished.
- **“Terminal state unrecognized. Nothing ran.”** Herdr lists the terminal but supplies no state or a state this version doesn’t recognize.
- **“Herdr no longer lists this terminal.”** The address appears in neither the terminal list nor the agent list. The terminal may still be running.

If Herdr refuses a command after this check, look for Herdr’s own notification, even if the temporary map has closed.

Selecting a Live issue opens it in the inspector. **Open on GitHub** opens its page in the browser. Demo links are disabled.

Use the sidebar to switch spaces or agents while the map stays open beside it in the middle. Choose **Focus** in the map to bring an agent’s pane into the active tab view on the right. Hover over a pane header to split right, split down, zoom, or close the pane. Zoom again to restore the split. **Files** and **Changes** open in a full-height column on the far right (368 px, 280 to 900 px).

The map and active tab share the remaining width equally until the map reaches 640 logical pixels. Drag the divider to adjust the split. Below 1,214 logical pixels across, choose **Fold sidebar** at the top of the sidebar or open the temporary map from the command palette. At 960 px and above, the inspector sits beside the map. In narrower views it covers the right side. Close it to bring back the peer controls.

```sh
herdr-app do mod.open '{"name":"simian-space"}'
```

For the three-column layout, use the layout picker or run

```sh
herdr-app do layout.switch '{"name":"simian-space"}'
```

### Connect a board

1. In Live, open **Settings**, then **Factories**, or choose **Factory** (the plus) on the overview.
2. Select a machine signed in to GitHub CLI with access to your boards. **Find boards** lists open projects owned by that login and its organizations. Boards whose names end in `_burndown_<login>` start selected. Review the selection and choose **Add** to register them.
3. You can also paste an HTTPS GitHub Projects v2 address and choose **Add board**. A project view address works too. The mod reads the whole board, including cards hidden by view filters.
4. Choose **Check now** to read a board, **Rename** to change its local name, or select another machine and use it for that board. **Pause** hides the factory and stops reads until you resume it. **Remove** changes the local list only. **Undo removal** restores the most recent removal during this visit.

A saved board becomes the first registered factory. Each Herdr home stores its own list in `data/simian-space/factories.json`, including the reading machine and pause state.

**What it runs.** In Live, Simian Space runs `gh api graphql` through Herdr on each factory’s machine, with that machine’s GitHub sign-in, and so contacts GitHub over the network. **It only reads GitHub, except when you press the button in Settings that creates a board.** Creating a board runs a read-only dry run first (`board.ts --dry-run`), shows what will happen in a confirmation dialog, and only after you press **Create board** runs the skill’s own `board.ts` and `lanes.ts` (never running `lanes.ts` on a board that already has cards) inside the chosen checkout on the chosen machine. Selecting a Live issue requests its title, state, description, up to 30 labels, three recent comments, and three linked pull requests with up to eight checks each. This extra response stays in the current inspector’s memory and is discarded when you leave it. In Settings, discovery reads the login, organization memberships, project names, linked repositories, and which repositories hold `burn-down-github-issues.config.ts` on the default branch. Adding a pasted board address and checking a board read the project directly. While the **Factories** overview or a board is open, it reads one board at a time, normally every five minutes, with retries after 20 seconds and one minute, and searches the repositories of a board’s cards for merged pull requests and closed issues, each factory at most every 15 minutes. **Universe** shows how many factories are registered and moving from the saved list and readings, without asking GitHub. A read that fails or is incomplete is shown as **Not read**, never as zero. Demo starts no requests.

**Settings**, **Backgrounds** sets the sky of each screen: Cinder, Cygnus, or Plain. Machines, systems, and factories have their own sky unless you choose **Match screen**.

The lower-right info button opens **Settings**, **About**, with links to Simiancraft (`https://simiancraft.com`), GitHub (`https://github.com/simiancraft/herdr`), X (`https://x.com/5imian`), and Ko-fi (`https://ko-fi.com/the_simian0604`). Those links open their web addresses in your default browser only when you click or activate them; they never make background network requests.

**What it stores.** Everything stays under `data/simian-space/` in the Herdr app home: settings (`board-config.json`, `factories.json`, `repositories.json`, `agent-usage.json`, `backgrounds.json`), each factory’s color and picture (`looks.json`, with its skies and copies of your own pictures in `looks/`), the last complete reading of each board (`factory-cache*.json`, `summary-factory-cache*.json`), generated planet and sky images (`bodies/`, `live/`, `planets/`, `skies/`), and a local record (`history/`). The record has one file per day, at most 256 KB, deleted after 14 days (if an existing daily file cannot be parsed, it is set aside once as `<date>.unreadable.json` under the same 14-day retention before starting fresh). It holds when agents changed state, how many cards each phase of a factory held, and optional inter-agent message times and terminal addresses (`talks`) plus 24-hour finished-turn and question timestamps read afterwards when session reading is enabled: terminal addresses, software identifiers, times, durations, states, and counts, but no titles, names, message lengths, or text. A damaged `backgrounds.json` is kept once as `backgrounds.unreadable.json` before your next change replaces it. A damaged `looks.json` is kept the same way as `looks.unreadable.json`. **Own picture** reads only the file you choose (PNG, JPEG, WebP, or SVG, up to 8 MiB and 4096 px) and copies it; the copy is deleted once no factory uses it. Treat the folder as private. The board files contain project URLs, machine names, card titles, issue relationships, and links.

**Read session records** is off by default. Enable it in **Settings** → **Data**. The choice is saved in `data/simian-space/agent-usage.json` (if saving fails, the chosen setting remains in force for that window until closed or retried). When the switch is off, Live shows **Off** for these readings. Select the notice above the **Agents** list or **Off** in an agent’s details to open the switch. Switched on, Simian Space runs one small `sh` script per connected machine, except Windows, at most every 30 seconds while visible. The script reads only the session records of running Claude Code and Codex agents, outside Simian Space’s own folder: backwards in 256 KB blocks until the five-minute window is covered (at most 8 MB per record and 64 MB per machine, marking rates **at least** when a record exceeds that cap), and for Codex also the first line, up to 64 KB, to tell an agent’s own record from those of its helpers. In that same single pass it extracts context tokens, per-answer written (output) plus new and cached read (input) token counts, timestamps, and validated `<hc from="...">` sender addresses and arrival times (counting unrecognized senders only as unknown, showing message lines over the last 60 minutes, 24-hour message counts by sender in the agent’s inspector, and **Text is not read** on inspected messages). Under the same switch, when the window becomes visible after more than 15 minutes away (and at most once every 15 minutes, never during regular 30-second polling), a companion `sh` pass reads up to 8 MB from the end of up to 40 own Claude Code and Codex session records modified in the last 24 hours per machine (up to 200 MB total, 5-second deadline), including ended sessions, to recover finished-turn times, durations, question timestamps, message sender addresses and times, and the timestamp from which each record was read (treating any unread earlier prefix as a gap, never zero, and showing **since HH:MM** when 24-hour message history is partial) into `history/` apart from live observations without double-counting observed turns. Both scripts print only numbers, validated terminal addresses, opaque per-pass counters, and times. Conversation text and message lengths never reach the mod, a file, or a log. **Terminal age** comes from Herdr’s `created_ms`; it is the age of the terminal, not of the conversation.

An optional `data/simian-space/agent-worlds.json` is read as a local supplement to the public identity catalogue. Simian Space never enumerates installed models or reads tool configuration.

If the first read fails, use **Try now** or **Settings**, **Factories**. If a later refresh fails, the previous complete board stays visible with a warning and its age. Check the selected machine’s GitHub access before retrying.

## Built from

The TypeScript source lives in `src/mods/simian-space/` and imports shared UI components from `src/lib/simian-herdr-ui/`, which `bun run build` bundles into `main.js`. Herdr supplies machines, spaces, panes, agents, and terminals. The map uses original, procedurally rendered twinkling sky, galaxy, star, planet, cloud, and ring artwork with custom vector icons and rendered Earth Orbiter title SVGs (see `NOTICE.md`). In Universe, bundled planet surfaces and rings help tell agents apart without encoding model family, cost, or load; in the Agents carousel, generated planet worlds and marks identify recognized providers and model families.

The layout’s pane headers use `sheet-pane-address`, another piece in this repository, which shows each terminal’s address and copies it on a click (running `hc server status` and `hc machine ls` when clicked). Copy that mod into your Herdr home as well, or set the header’s `mod` back to `sheet-pane` in your copy of the layout.

## Watch out

- **Demo** uses fictional data throughout. The preview shows a Demo system with only the information available in Live. Only Demo offers Communication, Consumption, Context, and Ownership scans. Herdr does not supply message history or account ownership, and live context usage and output token rates stay **Off** until **Read session records** is switched on in **Settings** → **Data** (Windows hosts, Codex started through its shared background service without an open rollout file in its own process, and unmatched agents stay **Not reported**; records without a named context window show absolute token counts without a guessed percentage). Live mode leaves unavailable measurements unknown. A terminal title can identify an agent even when the agent has supplied no activity message.
- Herdr can show a helper as a moon only when it has its own reported terminal and a known parent. Helpers running entirely inside another program are invisible to the map.
- If Herdr sends a status this version doesn’t recognize, the agent stays on the map as **Unknown**.
- **(launch)** means Simian Space read the model name from the launch command. **(process)** means it came from the running process’s command line. Herdr doesn’t report the model directly.
- For each card, Simian Space reads the first 10 blockers, the first 15 labels, and the first 3 linked pull requests. **Blocked by** lists up to 10 blockers and shows the exact total GitHub reports.
- If a board snapshot exceeds 1 MiB, Simian Space shows a notice and skips caching that snapshot. It then reads the board again from GitHub the next time you open **Factories**.
- Live refreshes still work if the cache fails to save. Remove `data/simian-space/factory-cache.json` from your Herdr home only if the notice names that file. That means Simian Space couldn’t read or replace it.
- **Events** in Live keeps one current state per reporting agent. Only Demo has a scripted timeline with exchanges and gaps. **Flow** knows only what was recorded while Simian Space was open; other times stay gaps.
- Live screens can include private names, directories, tasks, and terminal output. Use Demo for public screenshots. Before sharing any screenshot, check the whole frame, even in Demo. Herdr notices and other panes can appear over the mod and reveal real session names.

## Done when

Open a known system and compare its addresses, statuses, and elapsed times with Herdr. Start a helper, have it report a blocked state, and check that it appears as a moon and raises the attention count by one. Select the moon, open its **Terminal**, and close it. When the helper exits, its moon and alert should clear. Resize the split and check that the inspector actions remain reachable.

Open **Agents** and check that selecting a row moves the identity carousel to that agent’s card, and toggle **Motion** / **Static** (or press **M**) to confirm the twinkling sky, carousel sliding, and turning planets pause and resume cleanly. Open **Settings** and its sections to confirm each renders without errors.

For a connected board, compare the total with GitHub. Count each placed card once and add **Unclassified**. Open a populated station, select a card, and use **Back** to return to its row. Refresh with the inspector open and check that the same selection remains visible.
