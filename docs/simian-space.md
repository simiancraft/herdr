# Simian Space
## A visual design for running agents and software factories in Herdr

Design record · Live and Demo

**Come back after twenty minutes away. Where is work moving, and who needs you?** The first screen should answer both questions at a glance. One selection should put the request within reach.

Start with two primary views of the same work. **Universe** shows agents and their relationships. **Factories** follows cards through a production process. **Tree** stacks machines vertically. Follow each branch to the right to see its systems, agents, and helpers. Fold a system with its arrow to see a row of planets and their status signs. Select an agent for details, or double-click it to open its own screen. Back restores the Tree view. **Agents** and **Events** provide flat lists across the fleet. **Settings** holds what is not daily work: the register of factories, backgrounds, the component kit, session records, the guide, and About. Demo links assignments to agents. A live board can stand on its own, even when no agent is running.

All workspace and issue examples are fictional. The factory view uses the public [Simiancraft burndown skill](https://github.com/simiancraft/simiancraft-skills/tree/HEAD/skills/burn-down-github-issues).

### Two walkthroughs for review

1. **Help a moon.** Start with all machines visible. A subordinate in a shared workspace needs a decision. Find the exact terminal, see what led to the request, assist it, and resume watching the system. The parent is still working.
2. **Explain a queue.** Open a factory. Find the children of a selected epic, inspect what is ready, and open one issue on GitHub. Decide whether the evidence warrants adding workers. Repeat with no agents running.

## 1 · What belongs where

### On-screen glossary

Use the same noun in the map, inspector, filters, empty states, and actions. The Universe view starts at **All**. A typical path reads **All / Machine / System / Planet**. Use actual names after All. The **Agents** view and totals include both planets and moons. The inspector names the selected planet or moon. Use **Selection** when its role is unknown.

| Label | Meaning | What persists |
| --- | --- | --- |
| Universe | All connected machines | Last known positions when a machine drops out |
| Machine | One host, drawn as a galaxy | Machine identity and connection state |
| System | A Herdr space on one machine | Its name and arrangement as agents change state |
| Planet | One agent session | Identity through changes of task, model, and role |
| Moon | A helper drawn in its root agent’s system | Its own state, terminal address, and ability to request help |
| Shuttle | A message with a sender and destination | An inspectable event when history is available |
| Factory | One GitHub project running a workflow | Its board and blueprint across runs |
| Phase | A collapsible group of stations | Its member stations and combined count |
| Station | One workflow state | A stable place on the diagram, even when empty |
| Card | One project item, including an issue, draft, or pull request | Its identity across retries, worktrees, and handoffs |
| Workstation | A checkout or worktree used for an assignment | Machine, repository, path, branch, and revision |

Keep GitHub card titles. Match cards to the exact board status, then display the blueprint name for a recognized station. A board-only station keeps its GitHub name. **Station** gives the card’s recorded location. **Placed** dates its entry there. Use **Needs you** for an agent requesting input and **Inspecting event** for a single observation.

| Label | Use it when |
| --- | --- |
| Unknown | A value or role cannot be determined. Keep an agent with an unrecognized status visible as Unknown. |
| Unavailable | A blueprint lane has no matching board status. |
| Empty | A complete read confirms zero cards in a station that exists on the board. |
| Not reported | The source supplied no value, such as a state time or repository. Group missing measurements on one line. |

**Refreshed** dates the last complete read. **Board updated** dates a change on GitHub. Never round an age up. At 90 minutes a short badge reads **1h**. A leading **~** marks an estimate from the terminal.

**Keep three relationships distinct.** An agent belongs somewhere, reports to someone when it has a parent, and may work on an issue. An issue can have children of its own. Creating ten child issues creates zero moons until subordinate agents actually exist. A child process without agent status gets a row in the inspector. A terminal running a build doesn’t automatically become a planet.

**Count by host. Draw by system.** Count each agent once on the machine running its terminal. Draw and count each moon in its root planet’s system, even through several generations of helpers. A different space on the helper appears as **Own space** in its inspector. Leave that space’s counts unchanged.

A planet can inherit a system from a parent terminal with no agent status. When the host and the system’s machine differ, include the agent or helper in the host’s **mapped elsewhere** count and list it under **Hosted here, shown elsewhere**. Show **Host machine** and **Placed system** in the inspector. **Open planet** leads to the system on the map.

Keep the tab and pane for navigation within a system. A layout stack only arranges the interface. Changing that layout must leave system membership unchanged.

## 2 · A common frame

```text
┌────────────────────┐            VIEW  ·  SCAN                  [Needs you  1]
│ Navigation icons   │
│ Global totals      │       The visualization continues underneath the rails.
├────────────────────┤                                      ┌─────────────────┐
│ Scope and summary  │                                      │ Selection       │
├────────────────────┤               Main canvas            │ Evidence        │
│ Contextual cards   │                                      │ Related objects │
└────────────────────┘                                      ├─────────────────┤
                                                            │ Local actions   │
                                                            └─────────────────┘
       [Live]  ────────────•───────│─────────•──────────────────  [Now]
```

- **Upper left.** Icon tabs with text tooltips and a cyan active icon. Keep global totals in place. Below them, stack independent cards appropriate to the view. The cards scroll when the window is too low for them; the map shows below the last one. Below 900 px the rail folds to its icons on every screen.
- **Lower left.** The small map is the last item of the rail, in the same corner and size on every screen. A press on a place goes there, a drag moves the part in view, the wheel zooms, and the arrow keys step through the places. Under it stands the place you are at; on a screen without a place, **Last:** and the one viewed last. A press on that name opens the list of places. A triangle marks who needs you, a cross who failed, and a dot who answers the chosen question; under **Attention** all others step back. A machine that is away is paler. The line that explains what the keyboard is on stands beside the rail and never moves the small map. The folded rail shows at most one triangle and one cross for each machine, and its name says how many there are. There the small map opens a larger one; **Esc**, a choice, or a press elsewhere closes it, and that press does nothing else.
- **Lower right.** On the map the panel of what is chosen stands there, at the same place and width for a galaxy, a system, a planet, and a moon. Where it would cover the chosen thing or its name, the map steps aside once, by the shortest way; a map that is moved by hand afterwards stays. While the panel is open, names, the line about messages, and **Fit** keep clear of it.
- **Top center.** A small view title and scan selector. A breadcrumb names the selected machine, system, and agent as space permits.
- **Upper right.** A persistent count of distinct agents needing help. Opening it lists the actual requests, oldest first; on **Agents** it goes from one such agent to the next instead. A separate count covers factory decisions so a ticket never silently becomes an agent alert.
- **Inspector.** A single click selects and opens the inspector. Choose **Zoom** or double-click to change scale; an agent’s own screen says there what the inspector says elsewhere, so the inspector stays closed on it. On the map, a chosen sun shows **Solar system** beside it and at the top of its card; a double click or **Enter** does the same. **Back** restores the previous view, selection, and filters; on the map, also the place and zoom. Outside text fields, **Backspace** does the same. On narrow windows, the inspector covers the right side of the map. A message on the map opens there too; **Esc**, its close button, or a press on the empty sky, in the Tree as well, closes it, and its two agents lose their rings.
- **Bottom.** Time controls stay in one place, followed by a quiet **About Simian Space** info button at the lower right. It opens the About section of Settings with the Simiancraft byline and external links (`simiancraft.com`, GitHub, X, and Ko-fi) that open web addresses in the person's browser only when clicked or activated. **Back** returns to the previous view with selection, scroll, and camera. When the selected task needs a dock, use separate columns of small cards above the timeline.

### Returning to a list

In **Agents** and **Events**, Back closes the inspector opened from a row before leaving the tab. Keep the row in view. From an inspected request, return to **Needs you** and reopen the expanded list if necessary. Another Back closes the list.

Remember the first visible request by terminal address. If it clears, use the next surviving request in the old order, then the nearest earlier one. New arrivals should not displace the operator. Restore by row, keeping the inspected request visible when possible. Unequal row heights can shift the landing point.

### Beside the terminal

The optional layout keeps Herdr’s main sidebar on the left, the map beside it in the middle, and the active tab on the right. Use the sidebar’s Spaces and Agents lists to navigate without leaving the map. Choose **Fold sidebar** at the top to keep a narrow navigation rail.

Keep Herdr’s 46 px tab strip above the active tab and its 32 px header on each pane. Hover over a header to reveal split right, split down, zoom, and close. **Focus** opens the agent’s tab and focuses its pane. Keep the other panes visible unless the operator zooms in. **Files** and **Changes** share a hidden full-height column on the far right (368 px, resizable from 280 to 900 px).

Start the sidebar at 268 logical pixels. Split the remaining width equally between the map and terminal until the map reaches its 640 px minimum. Below that point the terminal narrows to as little as 300 px. With two 3 px gaps, the three visible columns need at least 1,214 px across with the sidebar expanded. Fold the sidebar for more room or drag the divider to adjust the split. Font and zoom determine the terminal’s column count.

At 640 logical pixels of map width, preserve Back, the current view, the scan control, both alert counts, and the mode switch. Shorten the breadcrumb first. Open the inspector over the right side without squeezing the remaining planets into a sliver. Keep the subject, close control, and action footer visible while the evidence scrolls.

### Visual grammar

Information sits over a scene: the sky stays in sight while one reads. Use original artwork and recognizable desktop interactions.

| Where | Keep |
| --- | --- |
| A card in a system or in the tree | A centered name, aligned icon metrics, object, and status form one column. Selection reveals the outline of the whole column. |
| The page of a planet | A dense reading card can cover the lower rail. The enlarged subject continues behind the inspector. |
| Pages with several lists | Independent columns with aligned outer edges. External headings, square cards, and local action footers. |
| A long row of cards | A horizontal collection above a detailed selection, with previous, next, position, and pin controls. |
| A question | A focused decision has a title, evidence, and a stable footer of explicit actions. |
| A question put to the map | Keep spatial landmarks fixed while changing which information gets emphasis. |

Use square corners and hairline rules. Reserve circles for controls, progress, and relationships. Let the scene show through quiet areas. Increase opacity behind dense text and terminal output. Use warm light text on dark surfaces, cyan for selection, and small semantic accents. The map uses a dark palette with status accents from Herdr’s theme. Start at 14 px for reading text, 12 px for compact values, and 20 px for section headings at normal zoom.

Use the status label to distinguish an error from a request. Switch motion off for a static view. At a fixed width, shorten the breadcrumb before moving the scan controls. Keep the Decisions slot empty until a board has been read, and let it take no clicks until then. Its tooltip says how many boards have been read.

With the map focused outside a text field, use **1 to 6** for Universe, Tree, Factories, Agents, Events, and Settings, **M** for motion, and `[` and `]` to step between peers. They also work after a press on a button, a chart, or a mark of a page. Use the pointer to select cards and controls. Tab does not yet traverse the whole map.

### Color and shape

Cyan identifies the selection. On moons, the cyan rim sits outside the status border. A blocked moon keeps its disc with the triangle. A failed moon keeps its disc with the cross even if one of its helpers needs input. Its tooltip gives both facts, for example **Failed · 1 helper needs you**. The planet’s count with the triangle still includes that request. A selected card keeps its flag color inside the cyan border, including in the Unclassified tray. Gold marks family membership.

In the Factory, the drawing of a glyph identifies the card kind. Its color can also flag a condition derived from the board. A discrepancy takes precedence over the station role. Otherwise a decision station marks its cards as needing a decision, and a dead-letter queue marks its cards as dead letters. Hover the glyph to read the reason. These marks do not indicate GitHub priority or change where a card is counted.

| Token | Signal | Visual cue |
| --- | --- | --- |
| `selection` | Current selection | Cyan outline |
| `attention` | A planet or moon needs input | Theme blocked color, warning triangle, and Needs you |
| `decision` | Board decision | Apricot factory icon and matching counts in the rail and header |
| `cardFlag` | Card needs a decision or is in a dead-letter queue | Rose glyph with the reason in its tooltip |
| `discrepancy` | Tracker state conflicts with board placement | Lilac glyph, the info sign beside the station count, and an explanation in the inspector |
| `paused` | Confirmed workflow pause | Gray pause bars |
| `eventInspection` | Reading an event | Periwinkle clock and timestamp |
| `family` | Related cards | Gold bracket |
| `link` | Navigable text | Pale blue text with a destination |
| `kindRefactor` | Refactor card | Mint hollow ring |

## 3 · Universe, Machine, and System

### Universe and Machine | Find the exception

At the widest scale, each machine has a name, connection indicator, working count, and attention count. Inside a galaxy, systems have stable positions. Summarize each with its name, active agents, subordinate count, and recent activity. Keep quiet systems visible. Select a machine to inspect its systems. Zoom into a system to see individual agents.

Show **Unavailable** when Herdr cannot supply a machine’s layout. Mark the status of each agent it hosts **Last known**. Exclude those agents from live **Working** counts in the rail and the system, even when the system’s own machine is connected. The rail tooltip reads “Agents reporting Working, excluding unavailable machines”. In an unavailable machine’s inspector, mark **Working agents** as **Last known**, even at zero. For an empty system on that machine, show **no agents reported**. Keep any last-seen time on the **Connection** row alone. On other machines, an empty system reads **no agents**.

**Needs you** includes every machine. Keep request counts visible while loading or when the connection is unknown. Mark each request from an unavailable host **Unavailable · Last known**. Request badges and the **Needs you** rows in the machine and system inspectors read **Last known** only when they count at least one request and every request comes from an unavailable host. For a mixed count, hover over the request count on a machine, system, miniature system row, or either inspector to see the split, for example “1 of 2 requests from unavailable hosts”.

**One sign for one meaning.** Each state has the same icon on every screen: a triangle for **Needs you**, a cross in an octagon for a failure, a play mark for **Working**, a check for **Finished**, and a pause mark for **Idle**. A state nobody knows has no sign, only the word. On the map and on a planet or moon, a filled disc means there is something for you: a request, a failure, or a result you have not seen. A line runs by itself. A result whose read state Herdr does not report stays a line. Where a picture is too small for a sign, a dot keeps the color and the name carries the icon. An agent with a request reads **Needs you**; **Waiting** names a measure of time, or our own wait for a file or a board.

Raise **Needs you** once per blocked planet or moon globally, in its placed system, and on that system’s machine. A blocked moon leaves its parent’s own status intact. If the moon runs on a different machine, its host lists the request without adding it to the host’s attention count.

### System | Read a team

In Demo, three planets share a system. Live cards lead with the agent’s title, with software and address beneath.

```text
    Machine  /  System                                     Activity ▾

        Architect                Designer                   Reviewer
        [metrics]               [metrics]                 [metrics]

           ◉  · · · · · · ▷         ◉                        ◉

       [current task]           [current task]            [current task]
          [state]                  [state]                   [state]

    [Recent exchanges]              [Assignments]            [Workstations]
```

Keep each planet in place when its state changes. In Live, select a working directory to inspect its agent. Give Herdr the full path. If the rendered text exceeds the row width, show one leading ellipsis and keep the ending. In **Needs you** and the agent inspector, apply the same rule to the final folder name below a request. Omit that line when no directory is reported. Use the full path for the tooltip in both cases. A very long tooltip can run past the window edge. In Demo, inspect an exchange or workstation without leaving the system. An assignment opens its card in Factories. Back returns to the system.

| Signal | Encoding | Guard against misreading |
| --- | --- | --- |
| Identity | Stable surface pattern and rings | Read software and model from the labels. Surface art identifies the agent. |
| Model size | Parameter label in Demo | Use the unknown size band when the label reads **undisclosed**. |
| Recent intensity | Labeled rate in Demo | Compare like units over the same interval. |
| Context | Segmented meter and used / capacity in Demo | Leave missing measurements unfilled. |
| Subordinates | Moons, then a grouped count when crowded | Open Needs you for the complete request list. |
| Needs help | Warning badge and waiting time | A long-running task alone never earns this marker |
| Error / unseen completion | Red disc with a cross, and a dashed orbit at 80 px or larger / blue disc with a check | A result that was seen has no disc and can still read Finished. |

**Hot, full, and stuck are independent.** Test a busy small local model, a quiet frontier model with nearly full context, and an idle-looking agent explicitly waiting for input. All three should be distinguishable with animation disabled. A long wait alone cannot establish a stall.

#### The last 24 hours of a system

A band above the planets draws one line per planet, with tabs for **Working** (minutes per hour), **Turns**, **Waiting**, **Context**, and **Tokens** (read and written per hour, the agent's helpers included; the lines under the chart name both parts where there is room, and the tooltip of a name always does, with the part of the helpers). An hour of which only the written tokens were recorded has no value, and the lines say so; where some of its answers do not say what they read, its sum is a lower bound (**≥**). Color and mark match the planet's name on its card. Unobserved time is a hatched gap, never zero, and a partly observed hour carries **≥**. Point at the chart, or use the arrow keys, to rank every planet at that hour in the lines under it. With more than eight lines, four stand out: those with the highest newest value in the shown tab, then the most over the day. They stay the same until you change the tab or leave the screen; the others are quiet. Point at a line, or at its name under the chart, to make it strong. A press on either selects that planet, keeps its line strong, and brings its card into view. The open band has one height for all tabs, set by the window and the number of planets. The chevron folds the band; a window below about 760 px folds it by itself. **Context** is in percent, or in tokens for all planets when one of them does not say how many fit. **Context** and **Tokens** need **Read session records**.

The planets stand in one row that scrolls sideways. The order is set when the system is opened, waiting and failed ones first, and again on each return to the screen. A return shows the card of the planet you came from or have selected, otherwise the start of the row. In between every planet keeps its place, and a new one goes to the end. The planets outside the view are named above the row, at each side waiting and failed ones first. Each card adds hours worked and turns of the last 24 hours, the start time, and the repository and branch when known. Previous and next in the header step through the systems of one machine. **Esc** closes the open list of places and leaves the page as it is.

### Scans | Ask a different question in the same place

Live starts with **Activity**. **Attention** dims other work. A system in Live also has **Consumption** and **Context**; Demo adds Communication and Ownership. The map has **Attention**, **Consumption**, and **Context**. These three are questions, and the legend names what stands out (**Five who need you first**, **Five largest users**, **Five fullest contexts**), says what the numbers mean, and counts who is not known. Consumption is tokens read and written per minute, as on the agent's card; the chart counts the same per hour. Attention on the map names how long somebody has waited for a person, or how long ago one failed: who waits comes before who failed, and the longest first. Where nobody does, the legend says **Nobody needs you**. The first five stay strong; all others step back, the unknown ones too. On the map the five carry their number beside the name, and a thin line leads from a name to its planet where it does not stand right beside it. In a window below 960 px the number stands without **/min**; the legend names the unit, and the tooltip has both. In a small window, beside the card of a chosen place, some of the five may have no room for their name and number; their planets stay strong. The lines of the messages step back as well, and the names of the others go, except for a chosen, a waiting, and a failed planet, and zoomed out the five have larger dots, in the small map as well. In a system those who step back stay readable, a chosen planet never steps back, every known number stands beside its planet, and **Terminal**, **Focus**, and **Zoom** keep their strength. One of the five gives its place away only to another that is clearly ahead (a tenth more tokens, or 2 points of context). There the chart above turns to the same question, **Context** or **Tokens**; another chart can be chosen under it, and when the scan goes, here or on the map, the chart last chosen by hand comes back. Numbers that are missing for a moment change neither. The same chip again takes a scan off; on the map **Esc** does so too, after it has closed what lies on top (the legend and the panel of a narrow window, the open list of places) and before it clears the choice. Where no agent there has a number yet, or **Read session records** is off, their chips stand there disabled, and the tooltip says what is missing. The one chip of a narrow window then still takes off a scan that was chosen before. Keep the camera still when switching scans. A scan is shown only where it changes the drawing: a system has all of its mode, the cards of all machines and of one machine have Activity and Attention, the map has Activity, Attention, Consumption, and Context, and a planet's own screen has none. Where the chosen scan is not shown, Activity is drawn and marked; the choice comes back where it is.

## 4 · Planet and Moon | Inspect and assist

Zooming in gives a planet or moon a screen of its own, one scroll area that opens at the top. The planet takes the largest size the canvas allows, with its moons on their rings. Beside it, or under it where that leaves the planet more room, stand its name, software and model, state, task or request, context, tokens, **Terminal**, **Focus**, and **Pin**, then its moons in a list, those that need a person first. An agent that waits shows its whole request there. Click a moon once or press **Enter** on it to see its facts. A blue ring marks the selected moon. The planet, its other moons, and the planet’s charts stay in place. Choose another moon to compare it, or click the planet’s name or empty sky to restore the planet’s facts. Double-click a moon or choose **Zoom** to open its own screen. **Back** returns to the planet. Previous and next in the header, or the bracket keys, step through the planets of the system, or through sister moons, from the last to the first.

Every part keeps its height and place from the first drawing on, whatever is known of the agent. A turning planet this large has a sharper picture than elsewhere. It takes longer to prepare, so the smaller one shows until it is there. When **Needs you** opens its list, the screen makes room for it.

When the agent ends while its screen is open, its name stays there with the way back to its system (or to its machine, when the system went with it, or to the universe, when both did). It says that the agent has ended only while its machine answers; otherwise that the machine is away or connecting, or that the agent is not listed now. Its record stays readable as far as it was read, and previous and next go on from its place.

Under the first screen, **Context over time** shows the context used over the session, each reset as a drop, with how often it resets. A record is read every five minutes: the line ends where it was last read, and the dot at **Now** is the same live value as beside the planet. An answer that does not say what it read adds no point, and beside the planet the last known value stays. A pause of more than half an hour between two values has no line; it is hatched and says “No reading”. Two resets make a rate; before that it says so. Point at the chart to read a time under it. Of a session longer than 12 hours the chart shows 12 hours, and a strip above it the whole session: press or drag on the strip to move the hours shown, or press it and use the arrow keys, **Page Up**, **Page Down**, **Home**, and **End**. **Now** brings back the last 12 hours, which follow the time. The rate of resets always counts the whole record, and says so when the session is older than that. An agent that has rested for 12 hours or more opens at the last 12 hours in which it did something, and the line under the chart says so. Without a record it says why: the switch is off, the software does not report it, or it is being read. Before the oldest of the 1,000 resets kept it says that older context is not kept. A record last read more than ten minutes ago, or whose agent has ended, says **Known until** with the time, and **Until** stands at the end of the axis instead of **Now**. A place pointed at reads the kept value closest to it, with the time of that value. The rate is compared with that of the others, the other planets of its system or its sister moons, always with how many there are: “about 10 times as often as 2 others”, or “2 others about twice as often” when it is reset less often. Less than a quarter more or less is “about as often”. The tooltip has the median. With fewer than two others nothing is compared, and the line says so. An agent with fewer than two resets has no rate and counts as reset less often than those with one.

**Tokens per hour** shows the tokens **Written**, those **Read new**, or the **Cached** ones read again in each whole hour (**Read** elsewhere is both together): this agent strong, and thin, by name, the up to ten others with the most tokens in the hours shown. Helpers count with their agent, and their part is told. An hour without work is zero; one outside an agent's record has no value. The hour that is not over is told in words and not drawn. **≥** stands before a number that may be too low because a part of the record is missing.

**What came of it** places the pull requests of the session and the issues they closed under the same hours, with two plain numbers: tokens written and pull requests merged. The line beside the heading has the whole session; the counts under it are those of the hours shown. Each outcome has a row: merged, not merged at the last reading, and not known if merged; a last row holds the closed issues. A row without a mark in these hours is left out, except **Merged**. A mark stands in the hour of the merge, otherwise in the hour the record first names the pull request, and has a count when there are several. It is never moved to find room. Those in other repositories are only counted.

The three charts show the same hours, and an hour pointed at in one is read in all three, each with its value under it. The strip and **Now** move them together. While **Read session records** is off, one sentence and the way to the switch stand in place of all three.

**Tab** goes through the whole screen as it is read: **Terminal**, **Focus**, and **Pin**, and the moons, then the strip, the charts, and the tabs of the sections. The rail comes before all of it, with the small map at its end. What it reaches scrolls into view with its section. Use the arrow keys to read a chart. **Esc** ends a chart reading, then leaves the sections. When inspecting a moon, **Esc** restores the planet’s facts before leaving the page.

The inspector in the Tree and System views gives the first lines to **what it is doing, what changed, and what it needs**.

Show the terminal address and software. A model name marked **(launch)** comes from the launch command. **(process)** identifies a name read from the running process.

- **Now.** Current state, elapsed time, and the agent’s own message when available. Put the actual request first when blocked.
- **Resources.** Group missing measurements under **Not reported**. Demo illustrates context, token rates, model size, and account. In Live, context usage and 5-minute token rates remain **Off** until **Read session records** is enabled in **Settings** → **Data** (`data/simian-space/agent-usage.json`; if saving fails, the in-window choice stays in force until closed or retried); selecting **Off** in an agent's details or the notice above the **Agents** list opens **Settings** → **Data**. When enabled, a per-machine `sh` tail filter reads backwards in 256 KB blocks from matched Claude Code and Codex session records every 30 seconds while visible until the 5-minute window is covered (at most 8 MB per record and 64 MB per machine, marking rates **≥** when truncated; checking only the first 64 KB `session_meta` line of open Codex rollout files so sub-agent rollouts count only toward token rates and never repeat forked messages; reading the sub-agent records Claude Code keeps in `<session id>/subagents` beside the matched record when they changed within the window, after every agent's own record and newest first, counting each answer once and for one agent only; adding helpers to their parent's Read and Written with their share shown separately, never to its context or messages; reporting context used plus 5-minute Read (new and cached input) and Written (output) rates, 60-minute message lines, and 24-hour per-sender message counts in the inspector with **Text is not read** on messages; showing absolute context tokens without a guessed percentage when the record names no context window; and leaving Windows hosts, Codex through its shared background service, and unmatched agents **Not reported**), and a companion 15-minute on-return pass scans up to 8 MB from the end of up to 40 own Claude Code and Codex records from the last 24 hours per machine (at most 200 MB total, 5-second deadline, including ended sessions) to record finished-turn, question, and message timestamps plus each record's read-coverage start time (`readFromMs`, treating unread prefixes as gaps rather than zero and showing **since HH:MM** when 24-hour message coverage is partial) in `data/simian-space/history/` apart from live observations without double-counting observed turns. **Terminal age** comes from `created_ms` (age of the terminal, not of the conversation). **Background tasks** come from the terminal's own `records`: title and state as Herdr has them, and when this window first saw them. Herdr reports no start, so their age is **at least** that long. Titles are kept in memory only. **An agent's past** (context used, resets, and written, new, cached, and tool call counts over time) is read under the same switch, only for the agents a view names while it shows them: one `sh` run at a time per machine for at most eight agents, each at most every five minutes (after 30 seconds when the factories' repositories changed and it has pull requests), at most 8 seconds per run, reading a session record from its end backwards (the whole file the first time, then only what was added; anew if the file is another one, shrank, or no longer has the same two times at its start and at the place where reading stopped). When the time runs out, the trail starts where reading stopped. Counts come in 5-minute stretches for the last 24 hours and 1-hour stretches before; context keeps both sides of every reset (of the newest 1,000; the line begins at the oldest of those) and the lowest and the highest point of each stretch of 5 minutes in the last 24 hours, and of 15 minutes to 4 hours before, by the length of the record. Pull requests that Claude Code links to the session are named only when they belong to a repository on one of the factories' boards: the script gets a salted SHA-256 digest of each instead of its name (one salt per window; process arguments are open to every account on a machine, and a digest only lets someone who already guesses a name check it) and answers with position, number, and first time; it only counts the others, and a paused factory's repositories are among those. At most the newest 500 are kept. They are marked **at least** when there are more, when a reading ran out of time before the start of the record, or when the record began more than 90 days ago. No links in a record means "No pull request in this record", since an older Claude Code may not have noted them; Codex notes none, so there they are not reported. Whether one was merged, and which issues it closed, comes only from what was already read for a factory. A pull request that is not merged may be open or closed: the record does not keep which. It is kept in memory only. The switch is asked again on disk before each run, so one turned off in another window holds here too; a run already under way when it is turned off ends within 12 seconds, and its result is dropped. Only the present session is read, helpers count in their parent's tokens and tool calls with their part told apart, never in its context (Codex sub-agents that are still open, and every sub-agent Claude Code wrote to that session's `subagents` folder, finished ones too; when time ran out before all of those were read, the trail says since when they are whole), and other software is not reported.
- **Related work.** Show the parent, moons, and other child processes, plus 24-hour received message counts by sender (`Messages, 24 h`) and recent observed inter-agent messages when session reading is switched on in Live. Herdr signs a message from another machine with the ID of that machine: show the sender by the name the machine has here, one of this computer without a machine, and one whose ID no known machine has by the first eight characters of the ID. Demo adds assignments, worktrees, and scripted exchanges.
- **Latest report.** Read the current message and last action near the top. Only Demo adds a **History** section.
- **Footer.** Terminal, Focus, and Pin. Keep actions in fixed slots. Explain unavailable actions. When the pin state is missing, disable **Pin** and show “Pin state not reported by Herdr.”

**Planet cards.** Show a model line only when known. If any drawn planet has one, reserve its height across the system and center the age on plates without a model. Otherwise shorten every plate. Keep **Unknown** in the inspector for a missing model. The **Ownership** scan uses the account line instead.

**Task previews.** Use the first nonblank request, current task, or last action. If all three are blank, show a quiet **No task reported**. For a waiting agent use **No message reported**, matching **Agents**. Only the planet card’s task line and the **Now** cell in **Agents** remove paired bold markers at word boundaries. For example, `[**ready**]` becomes `[ready]`, `(**done**)` becomes `(done)`, and `**file**-based` becomes `file-based`. Leave `well-**known**` unchanged. Keep backticks, file patterns, and other punctuation intact. The inspector shows the message as reported. Show requests verbatim everywhere, including in previews.

**Walkthrough A.** Open **Needs you**, select the waiting moon, and check its parent and terminal address. Choose **Terminal** to open it. The operator answers there. Clear the warning when the agent reports a new state.

**Map popover.** A selected planet or moon offers **Terminal**, then **Focus**, then icon-only Center and Tree. **Focus** shows the terminal in the terminal area and keeps the map, zoom, selection, and popover when Simian Space sits in a layout block. A split pane belongs to one tab, so **Focus** on another tab’s agent switches away from it. The focus icon means this action only; moving around the map uses the zoom and center icons. **System** cards and an agent’s own screen carry the same Terminal and Focus pair.

**Terminal windows.** **Terminal** opens a window over the Herdr window: Herdr’s `peek` bar above the live terminal. One window per terminal, several at once. Drag by the bar. Opening an open one brings it forward and does not move it. Each new one sits 28 px right of and below the one before, inside the Herdr window. A remembered place, where the person dragged it, wins over that.

**Keyboard.** A new window does not have the keyboard: click the terminal to type. Herdr offers a mod no way to give it the keyboard without moving to another pane. When the mod was a dialog, which closes so the window can be seen, the window holds the keyboard itself, so early typing reaches no terminal.

**Terminal window size.** Keep the terminal’s present columns and rows, plus bar, padding, and border. Use at least 80 × 24 and at most 90% of the Herdr window; a smaller window gets its 90%. A terminal that still has the 200 × 120 it started with, or reports no size, is taken as shown nowhere and gets 110 × 34 in at most 60% of the window in both directions. Cell size follows Herdr’s font size and cell settings. If the window size is unavailable, request 90% in both dimensions.

The mod stays open in a layout slot. As a dialog it closes, or the window would open behind it. An agent without a pane can still be a planet, and its terminal can be opened. Focus takes the operator to an existing pane. Before Terminal, Focus, or Pin, check the terminal list. If the address is absent, check the agent list. If the check fails, run no command. Keep the map, overlay, and selection in place. Show the applicable notice above the bottom bar with **Dismiss**.

- **“This terminal is no longer running.”** Herdr lists the terminal as finished.
- **“Terminal state unrecognized. Nothing ran.”** Herdr lists the terminal but supplies no state or a state this version doesn’t recognize.
- **“Herdr no longer lists this terminal.”** The address appears in neither list. The terminal may still be running.

If Herdr refuses a command after the check, its own notification reports the error. The temporary map may already have closed.

## 5 · Events | Read the latest report

The switch at the top left chooses **Latest** or **Activity**. Latest opens first.

### Latest

In Live, **Latest reported states** has one row per reporting agent, including every moon. Keep every row, even beyond the first 50. Sort by **State since**, newest first. Show **Not reported** for missing times, sort those rows last, and break ties by terminal address. Filter the whole list so the oldest blocked agent still appears under **Needs you**.

Below 900 px of canvas width, put the short terminal ID between the state and the title when available. Omit a duplicate ID if it already serves as the title. Use the location line to tell machines apart. Hover any row for the full title. Keep row height constant.

Select a row or a footer mark to inspect the same report. The map stays current. **Back to live**, Escape, or closing the inspector ends inspection.

**Demo timeline** uses scripted events. A shuttle shows the sender and recipient of a message. Select the exchange for details. Its direction says nothing about acknowledgment.

### Activity

Answer what has been happening, and what every agent has been doing. Show one stretch of time, **1 h**, **24 h**, or **14 d**, that ends now. Fourteen days are the whole local days that the history keeps, with today as the last one.

1. **Since your last visit.** Say when that was. A visit ends once the window has been out of sight for five minutes, so a glance elsewhere does not end it. The first visit says that it is the first. Demo has a scripted visit.
2. **Four counts.** Needs you, turns finished, merged, and closed. Each says the time it covers. When a part of that time was not observed, the count reads **at least**; when none of it was, it says so instead of showing zero.
3. **One lane for each agent.** Agents that wait for a person come first, then all others that are still there, then those that ended. Within each group the most finished turns come first. The first six are open, and so is every agent that waits. **+ N more** opens the rest and says how many of them are **still there**, whether they work or are idle. A solid stretch is work, a thin one is idle time, an alert one waits for a person. A dot is a finished turn that was seen when it ended, and a ring is one that session records added afterwards. Marks that would cover each other become one mark with a count.
4. **One lane for each factory,** on the same time axis: a diamond is a merge, and a gray dot is a closed issue. The time after its last reading of GitHub is unknown and is drawn so.
5. **Entries,** newest first, grouped by day, hour, and agent.

**Hatched time was not observed.** It is never drawn as idle. Recording goes on while the window is minimized, covered, or on another workspace; only the agents are looked at then, and nothing is drawn or read from GitHub or from session records. It stops while Simian Space or Herdr is closed and while the computer sleeps. When session records are off, a line says that they can fill the gap and leads to the switch in Settings.

**An agent that is gone stops counting.** From the look that misses it, its time is **Not there**. While its machine cannot be reached, its time is not observed, its counts read **at least**, and all other agents go on. Herdr can need about 45 seconds to notice a lost connection; until then the last state counts on. **Not there, or not reported** is left for time in which the record cannot tell the two apart. Days recorded before Simian Space noted this stay as they are: there, an agent that ended keeps its last state until the recording paused, so its hours can be too high.

**The record of a day is never thrown away to go on writing.** A day is its file in `data/simian-space/history/` and the parts beside it; every chart reads them joined. A file that is damaged or full is kept as `<date>.part-<16 hex characters>.json` before a new one begins. A day that holds more than this build can read belongs to a later one: it is left alone, and this build writes to `<date>.v2.json`. Only a list that a later build added at the top of a file, with rows that begin with their time, is kept unchanged while this build goes on writing; no screen shows it. One day has at most 16 parts, and a file holds at most 256 KB. Files go after 14 days, and only when 14 recorded days lie between them and today, so that a wrong clock cannot clear them. What cannot be read or saved is said with the day or the time that it concerns.

Every number leads to its evidence. Choosing a count or a mark leaves only the entries that it counts and fades the rest of the chart. **Clear** or Escape ends that. **Review** opens the request, a lane opens its agent or factory, and a merge opens on GitHub. Back returns to the same time and the same place on the page.

Point at a lane to read a time. With the keys, Tab reaches the lanes, Up and Down change the lane, Left and Right step through it, Home and End go to its ends, and Enter opens what is read there. Below 700 px of view width, the text at the end of a lane moves under its name.

Prepare lanes beside the drawing, in short slices, and keep one native view for each track. A press must never lay out a lane while the window is being drawn.

## 6 · Agents | Find a terminal

List planets and moons together across machines. Put pinned agents first. Within each group, show requests, errors, **Working**, unseen completions, **Idle**, and unknown states in that order. Sort unseen results and completions with no reported read status together, newest first. A seen result keeps its **Finished** label and sorts with **Idle**. Sort all other states oldest first. Put missing times last and break ties by terminal address.

Show the counts beside **Agents**, for example **12 total · 2 need you · 3 unseen · 1 pinned**. Count only results Herdr reports as unseen, including pinned results. Keep **0 unseen** visible at zero. Explain the count on hover over that number and label alone.

Hide the context column when no agent reports it. In that case, append **Context not reported** to the wide summary only. **Flow** shows how many turns an agent finished and how long it waited for a person. It describes flow, not quality. Intervals nobody observed stay gaps, partly observed ones are marked, and nothing is extrapolated. At narrow widths stack the name, location, and current task. Select a row to inspect the agent and double-click to zoom.

**Tiles** puts every agent into one scrolling area, in as many columns as fit. All tiles have one height: name, software, planet, usage, flow, and state keep their places, with or without data. A long name is cut; its tooltip shows it in full. The header above the tiles takes its rows from the width of the window alone, never from a number or note that changes; where the share of the helpers does not fit, it moves to the tooltip of the token line. Draw only the rows in view and one above and below. Keep the scroll position while numbers and states change and while the inspector opens or closes; the agent in use stays in view. A selection scrolls to its tile once, and a new sort order starts at the top. The wheel over a long stack of moons moves the stack until its end, then the tiles.


**The order holds.** Agents keep their places while someone looks, in the tiles, the carousel, and the list. Set the order when **Agents** opens or its window is shown again, on a change between **Combined**, **List**, and **Tiles**, between Demo and Live, on a click on a sort or its direction, on **nearly full**, and on another interval while **Turns** or **Waiting** sorts. A new state, a new number, a selection, or another width never moves an agent. A sort that waits for its first data is done once when the data arrives. When sorting now would give another order, **Re-sort** appears in a place that is always kept free, and stays until the next order. Put new agents at the end. An agent that ended keeps its place, dimmed, with its last name and the word **Ended**; it has no numbers, no action, and is in no total, and the next order removes it. When a return or a change of layout brings another order, the tiles and the list show the selected agent from the first drawing on, or start at the top without one; when the order came out equal, they keep their scroll position.

**Who needs a person.** Because the order no longer brings them to the front, a waiting agent shows it in its place: a red border and a tinted footer in the tiles, a red bar and line in the list. A failed agent has the same weight, with the word **Failed**. On **Agents**, each press on **Needs you** goes to the next one: those that wait, the longest first, then those that failed, then the first again. It opens the inspector of that agent and scrolls to its place. Pass over an agent that no longer waits; one that begins to wait joins by its time. When nobody needs a person, and on every other tab, the button opens the list of requests.

## 7 · Factory | Follow the work

**Several factories.** The overview answers one question first: which factories are moving and which are standing still? The band at the top says so in words, names its evidence (**Line** or **Repository**), and shows merged pull requests and closed issues per day. All bars share one scale so that factories can be compared. An opened factory shows the row and the score below instead of this band. The two signals are never added up: a quiet board with a busy repository is a finding, not an error to be hidden.

**The score.** Above the stations of an opened factory, a row of factories is the way to the next one: picture, mark, name, and age, the opened one marked, with an arrow at each end. Below it, **Score** draws one rising line per factory in its own color and mark, the opened one strong, with tabs **Merged**, **Closed**, **Opened**, and **Points**, by **Age** or **Calendar**. A flag marks where the opened factory last passed each other one; a press on another line opens that factory. **Points** names the share of closed issues without a size. **This week** beside it counts merges against the median at the same point of up to 12 earlier full weeks, or says **Building baseline** below four, then splits them into Night, Day, and Evening by the time of the merge. The ticks under the score are the merges of the last 30 days; a press opens the pull request, and on several merges drawn as one the latest. **Flow** shows issues opened against closed by week, and the pull requests merged within seven days by the week they were opened, as counts. The chevron folds everything below the row for as long as the window lives.

Say each factory's state in words: waiting for its board, opening its record, not started, reading history, paused until, failed with **Retry**, or written by a newer version. Until its file has been opened, never say that a record is not started. A factory without a record is named as missing and not ranked; one factory alone has no ranking. A record cut to fit its file says **since** a date: its line starts there, its age counts from there, and it takes no place and no flag, because its total leaves out what came before. On **Calendar**, compare the totals at the latest moment all records have been read, and name that day. A repository listed by two factories counts in both, and the panel says so. Never count in a render: the host stops one after 50 ms. Count the records beside it, a few milliseconds at a time, keep the result with the record until the record or the hour changes, and show **Counting the records…** until it is there.

**Entry.** Without a registered factory, **Factories** shows one card that leads to **Settings**, **Factories**. Choose the machine there, then find boards or paste a GitHub Projects v2 address. A project view identifies the whole board, including filtered cards. A board saved by an earlier version becomes the first registered factory.

**Looks.** Give every factory its own color and a sky from the nearest palette when it is registered, and store both in `looks.json`, so that adding or removing one factory never changes another. Use the color for the card’s edge, the underline of the name, and the factory’s own chart series; keep cyan for selection and orange for work, and never assign an orange sky. In **Settings**, **Factories**, **Looks** changes the color, the sky, or uses an own picture; **Default** goes back. While no picture was chosen, the sky follows the color. In an opened factory, the arrows beside the name step to the previous and next factory.

**Board access.** Run `gh api graphql` on the selected machine with its GitHub CLI sign-in. Simian Space only reads GitHub, except when you press the button in **Settings** that creates a board via the skill’s own scripts after a dry run and confirmation. Keep `factories.json`, `repositories.json`, `board-config.json`, and `factory-cache*.json` private under `data/simian-space/` in the Herdr app home. **Settings** names each part of `repositories.json` that it cannot read and writes it back unchanged with every save.

**Cache.** On open, use a version 4 snapshot only when the board address, machine, and blueprint version all match. The blueprint version includes a 12-character content digest after `#`. Skip incompatible snapshots and read fresh without showing the old board. In the Factory footer, a warning about missing lanes takes precedence over the version. Ignore a damaged file. The next successful save replaces it. If the new snapshot exceeds 1 MiB, skip caching it and say why. If a write fails, show “Could not save the board cache this time. Live refreshes still work.” Only when the previous file was unreadable and the write also failed, show this notice instead.

> Cache save failed. Remove data/simian-space/factory-cache.json from your Herdr home to let caching resume. Live refreshes still work.

**Refresh.** Read only while **Factories** is open, one board at a time. Load a matching cached snapshot on open while requesting a fresh copy. Read on opening **Factories** if due, on **Refresh**, and every five minutes while it stays open in Live. On the other screens, use the saved list and readings. Demo uses fictional data and starts no reads. On returning to Live, refresh if due. Keep the selected station or card visible while refreshing. Ignore duplicate refresh requests during a read. Replace the board only after all pages arrive. If the first load fails, show **Retry**. If a refresh fails, keep the previous snapshot and display its age and the error.

**Record.** For the score, keep each factory’s whole record of pull requests and issues. Read it with `gh api graphql` from `repository(owner, name)`, 100 items per page, never through `search`, which stops at 1,000 results. Ask only for the number, the opening, update, merge, and close times, the state, and the labels, which serve only to read `size: N`. Never ask for or keep a title, an author, or a text. The first reading goes oldest first, page by page, and keeps its cursor after every page, so a stop in the middle goes on later. Until it is complete, say so with the date it reaches, and never present the record as whole. Then run one update from the time the first reading started, taken from the `Date` header of GitHub’s answer and never from this computer’s clock, so nothing changed meanwhile is lost. Later updates ask only for what changed since the newest change seen, with five minutes of overlap, merged by number, at most every 15 minutes per factory. Read only while **Factories** is open and the window is visible, at most two factories at once, the next one as soon as one ends. Open the files already on disk before asking GitHub anything, so that a known score never waits for a reading. Below 500 remaining GitHub requests, or when GitHub refuses a spent budget, pause and show when reading goes on. For a factory you paused, show the stored record as not current and ask GitHub nothing. After a failure, wait at least five minutes; never retry in a loop. Keep one file per factory, `data/simian-space/records/<factory id>.json`, version 1, with numbers and times to the second in compact arrays: about 320 KB per 10,000 items, never more than 1 MiB. When it would grow past that, drop the oldest items and keep the date from which the record is complete; never call a total of such a record all time, and never take a dropped item back. Write it only over the copy last read, so two windows take the newer state instead of overwriting each other, and a claim in the file keeps a second window from reading the same factory at the same time. Set a damaged file aside once and never delete it. Leave a file written by a newer version untouched and read nothing for that factory. Keep a removed factory’s record. Merge several repositories of one factory, each with its own cursor. Show a renamed or unreadable repository as **Not read** with its name, never as zero.

**Event inspection.** Disable terminal actions while inspecting an event. A valid GitHub link on a real card opens the current page, which may have changed since the event. Keep fictional Demo links disabled.

**Left rail.** Show the board, repository, decision count, **Refreshed**, and **Board updated**. Hover over the board name to see its source. Group missing line state and workforce under **Not reported**. Look above the diagram for discrepancies and unclassified cards. A pause banner leaves the cards in their stations.

**Canvas.** Read production from top to bottom. Put the main delivery path in the center, carving and dependencies on one side, and human decisions and recovery on the other. Keep the delivery overview forward-only. Focus Review with **Exits** or select a review station to see its possible returns to Work. A dashed cyan arrow points uphill. The exit list labels these destinations **Rework**. At fit-to-window scale, group phases and retain branches, totals, and every exception. Expand a phase in place to expose individual stations. In a phase box below 284 px, the counts and **Exits** drop their words, which stay in the tooltips; at least one drawing of a card’s kind stays in every row.

When three columns no longer fit, use **Delivery**, **Carving**, and **Decisions, parked + recovery**. Show the active count first on **Delivery** and list **Done** separately when nonzero. When Panel has cards, label the last branch **Decisions, panel, parked + recovery**. Give the breakdown on hover. Following an exit switches branches when needed. Keep the diagram’s scroll position when focusing exits, toggling a phase, selecting a station, or switching branches, so the branch tabs stay under the pointer. Start at the top when switching factories.

**Place by exact status name.** Keep case and leading emoji distinct. A card in **🟢 Ready** stays separate from one in **Ready**. Matching a station to a blueprint lane is a separate step.

An unmatched board status gets a neutral **board-only** station with an unknown role. Count its cards in the station and in the header’s board-only total. Explain the count on hover. Skip discrepancy checks there, even if the status is called Done.

When cards lack a matching station, open the **Unclassified** count above the diagram or use the tray below it. Include cards with no status and cards whose recorded status matches no board option. A card of unknown kind stays in its station. **Decisions** counts Needs decision and Needs human. Panel review is work in both modes. It stays in the right branch total, with a separate subtotal on hover when populated. Parked stays separate.

### Which arrows appear

Arrows describe possible transitions. They show neither traffic volume nor a card’s history. Use the blueprint for transitions and phase order. Within each phase preserve the board’s status order, even when station codes appear out of numerical order. Append blueprint-only stations in blueprint order and mark them unavailable.

1. Resolve direct blueprint edges between distinct stations. Ignore internal routing steps, self-loops, and transitions within a phase for the overview. Count each directed station pair once, regardless of how many events or guards permit it.
2. Read the delivery phases in workflow order. Draw a forward arrow between each consecutive pair only when a direct edge connects them in that direction. Never bridge a gap.
3. For each side phase, draw at most one entry from delivery and one return to delivery. Choose each independently. The phase pair with the most distinct directed station pairs wins. Break ties by the earliest delivery phase in workflow order. Omit a direction with no candidates. A return can point back to the same phase that supplied the entry.
4. This preserves the vertical reading order and shows where each branch connects to the most stations. Keep routes stable across resizes, queue changes, and family selection. Make routes to unavailable stations visibly subdued. Keep other alternatives, including side-to-side routes, available on inspection.
5. On phase selection, show every distinct outgoing phase destination for that phase. On station selection, use only exits from that station. Show the complete destination and condition list in the inspector, including same-phase exits and internal routing steps. Never draw a line through a card.

For example, three guards from A to B count as one pair. Two different stations feeding B count as two. A phase with five hundred cards follows the same routing rules as one with none.

The following sketch shows selected routes. Solid arrows move the same issue. The dotted arrow creates a relationship to other issues. The production diagram should come from the skill’s versioned statechart. The sketch omits guards, recovery paths, and several lanes.

```mermaid
flowchart TD
    A1[Inbox] --> A2[Appraising]
    A2 --> A3[Confirming close] --> T2[Closed without code]
    A2 --> C1[To carve] --> C2[Carving] --> C3[Confirming cut]
    C3 --> C4[Spawning children] --> C5[Epic with children in flight]
    C4 -.-> Kids[Separate child issues]
    C5 --> C6[Revisiting] --> C7[Rolling up]
    C7 --> A2
    C7 --> T2
    A2 --> B1[Ready] --> D1[Coding] --> D2[Proving]
    B1 --> W1[Blocked by sibling]
    D2 --> E1[Ready for review] --> E2[Evidence under review]
    E2 --> D4[Sent back] --> D2
    E2 --> D2
    E2 --> F1[Approved] --> F3[Checks pending]
    F1 --> F2[Catching up] --> E1
    F3 --> F5[Merging] --> T1[Merged] --> T3[Verified on the floor]
```

**Keep the full machine legible.** Select a station to see its routes. Read the conditions in the inspector. They describe possible moves. The board does not supply a transition history. Give waits, exhausted retries, panel review, and human handoffs their own named stations. Empty stations keep a faint outline. A draft is a possible state rather than a mandatory stop on every successful path.

### Station inspector

Keep the station name, count, and queue filter visible. Put **Arrivals / exits**, **Retries**, and **Wait share** side by side when available. Group missing metrics on one line. Give the board or blueprint note a heading and up to three lines of text, with the full note on hover. The **Recovery** heading identifies dead-letter stations in both modes. Hover over it for **Dead letters**.

Show the summary at its natural height when it fits. For up to three exits, let the summary grow if the queue retains at least 132 px, enough for two detailed rows. For four or more, cap the summary at 240 px or less as space permits. When destinations overflow, show only whole rows. Put the visible range, **Prev**, and **Next** beside **Legal exits**. Keep the last page full and dim controls at the ends.

The wheel over an exit moves the paged list one row. In a very short window, scroll the summary to reach the exits, one at a time when several exist. Scroll over the heading to return to the metrics. Keep the queue position independent. Use plain language for known exit conditions. Keep unfamiliar expressions intact. Hover over a known condition for the full wording above the exact blueprint expression. Show an unfamiliar expression only once. A refresh of the same station keeps the exit position. Choosing a different station resets it.

### From one glyph to GitHub

1. **Station.** Read the name, total, and card glyphs. Show the oldest known placement beside the card count in the inspector and on station hover. Hover over the subtitle for the board name. A missing station reads **Unavailable on board**. If none of its cards has a placement time, show **Oldest placement unknown**. Omit the age for empty stations. A timestamp on the status field records its last update. Rewriting the same value can reset that time. Small queues show one glyph per issue. Large queues use a bounded sample and an explicit remainder, for example 7 visible and +33. A collapsed phase counts each issue once.
2. **Glyph.** The drawing gives the kind and its color flags a workflow condition: a sprout for features, a wrench for fixes, a flask for tests, two arrows for refactors, a page for docs, and an empty ring for unknown kinds. The tooltip names the kind. The branch sign beside a kind marks a parent in the diagram, station queue, and Unclassified tray. It adds no card to the count.
3. **Select a station.** Open a translucent, searchable list of cards. Each row shows a kind icon, a title, and any known reference and wait reason. Hover anywhere on the row or its diagram glyph for the same reference and full title. Show the draft or redacted label only once and reveal no hidden details. Show the filtered and total counts. Preserve the complete list even when the diagram samples it.
4. **Select an issue.** Read the recorded station, tracker state, links, and any available assignment or pull request details. The inspector shows the current snapshot only. Use **Show family** to trace children and **GitHub** to open the live item. Keep **Locate agent** disabled without an assignment link. Back restores the station and row. While the search field owns focus, typing a number must never change views.
5. **Show family.** Highlight related glyphs across stations. On narrow layouts, give each matching branch a gold badge. Count the parent separately from its children. Keep station totals visible. In a mixed queue, dim unrelated rows. When no visible card matches, say **0 family matches**, dim only the marks, and keep titles readable. Blocking dependencies stay separate from family links.

### Walkthrough B · A synthetic factory

Use this 100-card example to test the diagram at several scales. All counts describe recorded board placement. DLQ means dead-letter queue, where work goes after automated attempts fail.

| Recorded station | Cards | Recorded station | Cards |
| --- | ---: | --- | ---: |
| Inbox | 8 | Ready | 6 |
| To carve | 1 | Epic with children in flight | 4 |
| Approved | 2 | Checks pending | 1 |
| Blocked by sibling | 5 | Paused by epic | 2 |
| Carve DLQ | 1 | Landing DLQ | 1 |
| Needs decision | 3 | Needs human | 2 |
| Parked | 7 | No status or phase | 2 |
| Merged | 40 | Closed without code | 15 |

**Reconciliation test.** Account for 100 cards, including the two unplaced cards in a visible Unclassified tray. Suppose 57 issues are closed, including the 55 in Done and two still marked Parked. Keep those two in their recorded lane and show the discrepancy. Counting them again in Done would inflate the total.

**Family test.** Select an epic in Epic with children in flight. Highlight its ten children across the board, with **4 of 8 Inbox, 5 of 6 Ready, and 1 of 7 Parked**. Click Ready and select a highlighted issue. Check that its fictional GitHub link is disabled, then go back. Keep the unrelated ready issue visible but dimmed. The parent still occupies its own station.

**What we learn.** One family accounts for five of six ready cards. The snapshot alone cannot tell us how long they waited, whether dispatch was paused, or whether another worker would help.

### Finding a real bottleneck

A queue is a place to investigate. A board snapshot gives placement and counts. Establishing flow, retries, or time spent waiting requires observations over time. Use the questions below to decide what evidence to seek.

| Observation | Inspect before acting |
| --- | --- |
| Ready grows while workers appear idle | Line switch, eligibility, claims, dispatch attempts, and the shared work limit |
| Review fills while new fixes stop | Reviewer availability, requests for proof, and how many work slots remain occupied downstream |
| Approved cards accumulate | Serial merge queue, checks, base movement, and repeated catch-ups |
| High token use with little delivery | Repeated revisions, proof invalidations, and time spent coordinating |
| Many parked issues | Closed cards, deliberate holds, and decisions that are genuinely actionable |

The reviewed skill couples coding, review, and landing under one work-in-progress limit and serializes merge. Keep station occupancy separate from independently schedulable capacity. Judge an experiment by delivery time, successful outcomes, rework, and cost together. Preserve the distinction between Merged, Closed without code, and Verified on the floor.

## 8 · Evidence and failure states

A useful factory opens from GitHub alone. The current board supplies placement. Tracker facts such as claims, labels, issue relationships, and pull requests can explain or challenge that placement. The matching skill defines possible transitions. Read those sources independently. Opening a visualization never reconciles the board by writing to it.

| Source | Display confidently | Leave unknown without more evidence |
| --- | --- | --- |
| Herdr live state | Address, title, status, reported parent, and available navigation | Model size, account identity, token rate, and a complete task narrative |
| GitHub board and tracker | Recorded placement, issue state, available relationships, and links | Driver liveness, line switch, active seat, and unseen intermediate moves |
| Burndown blueprint | Versioned lanes, transitions, and guards | Which path an individual issue actually took |
| Live Events, Latest | Latest reported state and its start time when supplied | Earlier transitions, messages, and gaps |
| Live Events, Activity | Recorded states, finished turns, requests, and each factory’s merges and closed issues | Anything in a hatched stretch; a total whose time was only partly read, which says **at least** |

**Version mismatch.** A board created with an earlier skill may lack a lane such as Panel review. Show an unavailable station distinctly from an empty one. Keep unmatched statuses accessible. Keep their cards in the board total without assigning them a workflow role.

Preserve stable identities across views. Link assignments by issue and run, worktree and revision, and terminal session and time interval. A reused terminal address, a shared folder, or a familiar title is insufficient evidence by itself. On a partial refresh show the last complete snapshot with its age and the failed source. Keep a first-load failure distinct from an empty factory.

### Review sequence

1. **Comprehension.** At a glance, can a reviewer distinguish a hot agent, a full context, a blocked moon, and an unavailable machine? With no movement or color, can they still find the request?
2. **Continuity.** Can they inspect a message, answer the exact session, and return without losing place? Can they tell whether they are looking at the past?
3. **Accounting.** Can they recover all 100 cards, trace the ten children, and explain why the six ready cards alone do not prove a capacity shortage?
4. **Evolution.** Can an unfamiliar lane, a missing agent, or a changed blueprint appear without corrupting counts or inventing history?

**Questions for the reviewers.** Which information should always survive at the widest zoom? Which native Herdr grouping best matches the working system? Where should a dense station switch from individual glyphs to a count? What minimum event record would let us distinguish a slow seat from a blocked line?

### Source notes

- [Burndown skill](https://github.com/simiancraft/simiancraft-skills/blob/HEAD/skills/burn-down-github-issues/SKILL.md), [state machine](https://github.com/simiancraft/simiancraft-skills/blob/HEAD/skills/burn-down-github-issues/references/state-machine.md), and [machine definition](https://github.com/simiancraft/simiancraft-skills/blob/HEAD/skills/burn-down-github-issues/lib/machine.ts). Reviewed Git blob prefixes were `a2018ff8`, `b5a0b046`, and `0c6ff6f6` respectively.
- Herdr references include the installed `herdr.d.ts` declarations and the Spaces, Agents, Peek, Changes, and Workspace Status mods.
