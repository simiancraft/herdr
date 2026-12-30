# Spaces Plus
## A visual design for running agents and software factories in Herdr

Design proposal · Draft 01

**Come back after twenty minutes away. Where is work moving, who needs you, and what happened while you were gone?** The first screen should answer the first two questions at a glance. One selection should put the evidence for the third within reach.

Start with two views of the same work. **Universe** organizes people’s attention around agents and their relationships. **Factories** follows issues through a production process. Select a worker in a factory to visit its planet. Select an assignment on the planet to return to the exact issue, station, and production line.

This proposal describes interactions for review. All workspace and issue examples are fictional. The factory view uses the public [Simiancraft burndown skill](https://github.com/simiancraft/simiancraft-skills/tree/HEAD/skills/burn-down-github-issues) as its first workflow.

### Two walkthroughs for review

1. **Help a moon.** Start with all machines visible. A subordinate in a shared workspace needs a decision. Find the exact terminal, see what led to the request, assist it, and resume watching the system. The parent is still working.
2. **Explain a queue.** Open a factory. Find the children of a selected epic, inspect what is ready, and open one issue on GitHub. Decide whether the evidence warrants adding workers. Repeat with every agent offline.

## 1 · What belongs where

### On-screen glossary

Use the same noun in the map, inspector, filters, empty states, and actions. The Universe view starts at **All**. A typical path reads **All / Machine / System / Planet**. Use actual names after All. The **Agents** view and totals include both planets and moons. Name the selected role in the inspector. When the role is unknown, use **Selection**.

| Label | Meaning | What persists |
| --- | --- | --- |
| Universe | All connected machines | Last known positions when a machine drops out |
| Machine | One host, drawn as a galaxy | Machine identity and connection state |
| System | A Herdr space on one machine | Its name and arrangement as agents change state |
| Planet | One agent session | Identity through changes of task, model, and role |
| Moon | A subordinate agent with a known parent | Its own state, history, and ability to request help |
| Shuttle | A message with a sender and destination | An inspectable event when history is available |
| Factory | One GitHub project running a workflow | Its board and blueprint across runs |
| Phase | A collapsible group of stations | Its member stations and combined count |
| Station | One workflow state | A stable place on the diagram, even when empty |
| Card | One project item, including an issue, draft, or pull request | Its identity across retries, worktrees, and handoffs |
| Workstation | A checkout or worktree used for an assignment | Machine, repository, path, branch, and revision |

Preserve titles and status names from GitHub. Use **Recorded station** for the card’s location and **Placed** for the date it entered that station. Use **Waiting** for an agent requesting input. Name a card’s GitHub kind when it changes the action, such as **Open pull request**. Use **Inspecting event** while reading a single observation. Reserve **Replay** for a view that can reconstruct past state.

Use **Unknown** for a missing measurement. A board snapshot alone cannot tell us how often a card retried or how much time it spent waiting. Use **Unavailable** when a station exists in the blueprint and the board has no matching status. Use **Empty** only after a complete read confirms zero cards at a station. **Refreshed** dates the last complete read. **Board updated** dates a change on GitHub.

**Keep three relationships distinct.** An agent belongs somewhere, reports to someone when it has a parent, and may work on an issue. An issue can have children of its own. Creating ten child issues creates zero moons until subordinate agents actually exist. A build process gets a row under its workstation. A terminal running a build doesn’t automatically become a planet.

Use the machine hosting the terminal as its home. A model served elsewhere appears as a service dependency. A pinned moon remains one agent even if it has its own pane. A subagent on a second machine gets a link at its parent and one counted home. If the relationship is unknown, leave it unassigned.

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

- **Upper left.** Icon tabs with text tooltips and a cyan active icon. Keep global totals in place. Below them, stack independent cards appropriate to the view. The rail ends with its content.
- **Top center.** A small view title and scan selector. A breadcrumb names the selected machine, system, and agent as space permits.
- **Upper right.** A persistent count of distinct agents needing help. Opening it lists the actual requests, oldest first. A separate count covers factory decisions so a ticket never silently becomes an agent alert.
- **Inspector.** A single click selects and opens a translucent overlay. A second, explicit Zoom action changes scale. Back restores the previous camera, selection, filter, and scroll position. On narrow windows, the inspector covers the lower rail and leaves global navigation accessible.
- **Bottom.** Time controls stay in one place. When the selected task needs a dock, use separate columns of small cards above the timeline.

### Beside the terminal

The optional split gives the focused terminal an initial width of 812 logical pixels. Keep that width steady as the window grows so the map gets the extra room. Let the operator drag the divider. Font and zoom determine the actual column count.

At 640 logical pixels of map width, preserve Back, the current view, the scan control, both alert counts, and the mode switch. Shorten the breadcrumb first. Open the inspector over the right side without squeezing the remaining planets into a sliver. Keep the subject, close control, and action footer visible while the evidence scrolls.

### Visual grammar

From [Endless Space 2](https://interfaceingame.com/games/endless-space-2/), carry forward the way information sits over a scene. Use original artwork and recognizable desktop interactions.

| Reference | Gesture to keep |
| --- | --- |
| Star System Management, Raia | A centered name, aligned icon metrics, object, and status form one column. Selection reveals the outline of the whole column. |
| Primus I and Planet View | A dense reading card can cover the lower rail. The enlarged subject continues behind the inspector. |
| Senate and Military Status | Independent columns with aligned outer edges. External headings, square cards, and local action footers. |
| Quests and Events | A horizontal collection above a detailed selection, with previous, next, position, and pin controls. |
| Discovery and quest dialogs | A focused decision has a title, evidence, and a stable footer of explicit actions. |
| Economy Scan | Keep spatial landmarks fixed while changing which information gets emphasis. |

Use square corners and hairline rules. Reserve circles for controls, progress, and relationships. Let the scene show through quiet areas. Increase opacity behind dense text and terminal output. Use warm light text on dark surfaces, cyan for selection, and small semantic accents. Adapt contrast to the active theme. Start at 14 px for reading text, 12 px for compact values, and 20 px for section headings at normal zoom.

Keep selection separate from alerts. A selected blocked agent retains both signals. Give every color a shape or label equivalent. Provide keyboard traversal, visible focus, and a static alternative to motion. Never move a live control under the pointer when a count, title, or queue changes.

### Color and shape

A selected blocked moon keeps its alert badge and cyan outline. Selecting a flagged card keeps its status color visible inside the cyan outline. A gold highlight shows family membership independently.

In the Factory, the glyph shape identifies the card kind. Its color can also flag a condition derived from the board. A discrepancy takes precedence over the station role. Otherwise a decision station marks its cards as needing a decision, and a dead-letter queue marks its cards as dead letters. Hover the glyph to read the reason. These marks do not indicate GitHub priority or change where a card is counted.

| Token | Signal | Visual cue |
| --- | --- | --- |
| `selection` | Current selection | Cyan outline |
| `attention` | A planet or moon needs input | Theme blocked color, warning triangle, and Needs you |
| `decision` | Board decision | Apricot factory icon and matching counts in the rail and header |
| `cardFlag` | Card needs a decision or is in a dead-letter queue | Rose glyph with the reason in its tooltip |
| `discrepancy` | Tracker state conflicts with board placement | Lilac glyph, diamond beside the station count, and an explanation in the inspector |
| `paused` | Confirmed workflow pause | Gray pause bars |
| `eventInspection` | Reading an event | Periwinkle clock and timestamp |
| `family` | Related cards | Gold bracket |
| `link` | Navigable text | Pale blue text with a destination |
| `kindRefactor` | Refactor card | Mint hollow ring |

## 3 · Universe, Machine, and System

### Universe and Machine | Find the exception

At the widest scale, each machine has a name, connection indicator, working count, and attention count. Inside a galaxy, systems have stable positions. Summarize each with its name, active agents, subordinate count, and recent activity. Keep quiet systems visible. Selecting a machine reveals its systems in place. Zooming into one reveals individual agents.

A blocked moon adds **one** to each enclosing summary. The planet carries a small satellite warning while its own status remains Working. Clicking the warning goes directly to the moon. Clicking the body inspects the parent. A disconnected machine shows when it was last seen. Its old counts stay separate from live totals.

### System | Read a team

Start with three peer sessions in one working group. Use their roles as labels when known and fall back to the session title.

```text
    Machine  /  Working group                              Activity ▾

        Architect                Designer                   Reviewer
        [metrics]               [metrics]                 [metrics]

           ◉  · · · · · · ▷         ◉                        ◉

       [current task]           [current task]            [current task]
          [state]                  [state]                   [state]

    [Recent exchanges]              [Assignments]            [Workstations]
```

Each planet has a stable position. A label above gives its role and a short description of what it is doing. Where an agent only reports a title, show that title as such. The bottom dock holds related objects. Selecting an exchange, assignment, or workstation opens its details without moving the team.

| Signal | Encoding | Guard against misreading |
| --- | --- | --- |
| Model family | Surface pattern and named model | Keep agent software, account, and model distinct |
| Model size | Bounded diameter bands and exact reported parameter label | Use a neutral unknown size for undisclosed models. Distinguish total and active parameters when supplied. |
| Recent intensity | Atmospheric brightness and a labeled rate | Compare like units over the same interval. Show the interval and distinguish output from input. |
| Context | A segmented arc and used / capacity | A nearly full context can belong to an idle agent. Unknown capacity gets an open, unfilled indicator labeled unknown. |
| Subordinates | Moons, then a grouped count when crowded | Preserve an individual marker for any blocked moon |
| Needs help | Persistent amber exclamation and waiting time | A long-running task alone never earns this marker |
| Error / unseen completion | Broken red outline / small completion dot | Reading a result clears its unread state while retaining the completion event |

**Hot, full, and stuck are independent.** Test a busy small local model, a quiet frontier model with nearly full context, and an idle-looking agent explicitly waiting for input. All three should be distinguishable with animation disabled. Provide an optional diagnostic for suspected stalls only when evidence and a reason can be shown.

### Scans | Ask a different question in the same place

Activity is the default. Attention dims everything except requests and their paths. Communication emphasizes routes. Consumption shows comparable rates or costs for a named interval. Context highlights remaining capacity. Ownership highlights accounts and providers. Each scan carries a compact legend and preserves camera position. History applies to every scan.

## 4 · Planet and Moon | Inspect and assist

Zooming in lets the selected body fill the canvas. Keep the identifying surface and orientation recognizable. The left rail holds identity, previous and next controls, and compact totals. The inspector overlaps the right edge of the planet. Give the first lines to **what it is doing, what changed, and what it needs**.

Show the agent software, model, and account on the identity card. Place the machine, working group, and terminal address directly below. Identify inferred or unavailable attributes.

- **Now.** Current assignment, last observed action with timestamp, current state, and elapsed time. Put the actual request first when blocked.
- **Resources.** Context used and available, token rates and totals, account, model size, and measured local usage when attributable. Machine-wide GPU utilization belongs on the machine.
- **Related work.** Moons, worktrees, active processes, issue links, and recent messages. A workstation opens its branch, revision, changed files, conflicts, and associated sessions. Keep unassigned worktrees reachable from the repository.
- **History.** A chronological record of assignments, state changes, messages, and interventions with source and time.
- **Footer.** Peek, Assist, Focus, and Pin. Keep actions in fixed slots. Explain unavailable actions.

**Walkthrough A.** Select the amber count on the affected machine. The list names the moon, its parent, its stack, and how long it has waited. Inspect the last exchange. Choose Assist to open the live terminal over the scene with the exact machine and terminal identity visible. The operator answers in the terminal. Dismiss it and return to the same view. Clear the warning when the agent reports a new state. If the session has ended or changed, keep its history and disable interaction with the old target.

Peek is temporary. Focus takes the operator to the existing workspace. A subordinate without a pane can be inspected using Herdr’s terminal overlay. Giving it a permanent pane is a separate choice.

## 5 · Traffic and time | Reconstruct events

A shuttle marks one observed message. Its direction shows sender and recipient. Selection opens the timestamp, endpoints, payload when available, and surrounding exchange. After the flight fades, the route and its history remain selectable through the dock. At wider scales bundle traffic by system or machine, with directional counts. With motion reduced use arrows and timestamps. A flight never implies acknowledgment.

Drag the time cursor backward to enter a visibly dated **Replay** mode. Preserve the scene and show the selected object as it was known then. Step between events or play forward. Draw gaps where capture stopped. Mark snapshot differences as observations, since intermediate transitions may be missing. Live requests remain visible in a separate badge. **Return to live** revalidates the target before Assist is available.

Keep message history and terminal recording separate. Start with event metadata. Expose retained bodies only where access and recording policy permit it. A missing body still leaves a useful route. Retention duration and which sources may store text need a decision.

## 6 · Other navigation tabs

Use the same shell and selection model for cross-cutting concerns. Opening one of these views preserves the originating agent or factory as a return destination.

| Screen | Main composition | Question |
| --- | --- | --- |
| Agents | Priority table with pinned entries, grouped alternative, and a selected-agent preview | Who needs me across all machines? |
| Accounts | Account cards, allowance and usage where known, and a linked agent table | What is drawing on this account? |
| Services and models | Service health, model inventory, and a dependent-agent list | Which agents are affected if this endpoint disappears? |
| Resources | Time series above a sortable breakdown by agent, model, machine, or factory | Who consumed what, over which interval? |
| Tasks and events | Filtered card strip above the selected event and its evidence | What changed while I was away? |

Keep ordinary Spaces and Agents available. The map adds another route into existing work. Clicking through to a native view should retain the selected terminal whenever possible.

## 7 · Factory | Follow the work

**Entry.** Open **Factories** in Live. Paste a GitHub Projects v2 URL for an organization or user, choose **This machine** or a connected machine, and select **Save & load**. A link to a project view identifies the whole board. View filters do not limit the card count. **Board** reopens the settings. An agent with a known assignment can also lead directly to its card.

**Board access.** With a saved board, Spaces Plus runs `gh api graphql` on the selected machine through Herdr. The command uses that machine’s GitHub CLI sign-in and contacts GitHub over the network. It reads project and issue data and never writes to GitHub. The Herdr app home holds the settings in `data/spaces-plus/board-config.json` and the last complete board in `data/spaces-plus/factory-cache.json`. Both files can contain private information. Keep them out of shared examples and screenshots.

**Refresh.** Load a matching cached snapshot on open while requesting a fresh copy. Read on **Save & load**, on **Refresh**, and every five minutes while the window is visible in Live, including when another tab is selected. Demo uses fictional data and starts no reads. On returning to Live, refresh if due. Keep the selected station or card visible while refreshing. Ignore duplicate refresh requests during a read. Replace the board only after all pages arrive. If the first load fails, show **Retry** and **Board settings**. If a refresh fails, keep the previous snapshot and display its age and the error.

**Event inspection.** Disable terminal actions while inspecting an event. A valid GitHub link on a real card opens the current page, which may have changed since the event. Keep fictional Demo links disabled.

**Left rail.** Stack the factory selector, source and last refresh, line state, workforce, and exceptions. The line can be active, paused, finishing, or unknown to this viewer. A pause belongs in a banner above the diagram. It never moves every card into a paused lane.

**Canvas.** Read production from top to bottom. Put the main delivery path in the center, carving and dependencies on one side, and human decisions and recovery on the other. Reserve separate return paths for rework. Keep the production line still as counts change. At fit-to-window scale, group phases and retain branches, totals, and every exception. Expand a phase in place to expose individual stations.

When three columns no longer fit, use a single column with branch selectors for Delivery, Carving, and Decisions and recovery. Keep the other branches’ counts visible. Activating an exit opens its destination even when that requires switching branches. A selected family keeps a visible match count on collapsed phases.

Keep the **Unclassified** count within reach above the diagram. A card with a recorded station and no known kind belongs in its station with an unknown glyph. A card with no recorded station belongs in Unclassified, even if its kind is known. **Decisions** combines Needs decision and Needs human. A parked card stays visible under Parked until it moves.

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

**Keep the full machine legible.** Show relevant exits when a station is selected, with the condition on each edge. Distinguish legal routes from actual moves recorded in history. Give waits, exhausted retries, panel review, and human handoffs their own named stations. Empty stations keep a faint outline. Highlight the route back from review to proof or revision. A draft is a possible state rather than a mandatory stop on every successful path.

### From one glyph to GitHub

1. **Station.** Heading, exact count, packed card glyphs, and oldest known placement. A timestamp on the status field records its last update. Rewriting the same value can reset that time. Small queues show one glyph per issue. Large queues use a bounded sample and an explicit remainder, for example 12 visible and +28. A collapsed phase counts each issue once.
2. **Glyph.** Use shape for kind and a separate marker for urgency. Use ◆ for features, ● for fixes, ▲ for tests, ⬡ for refactors, ▤ for docs, and ○ for unknown kinds. Add a small branch mark for a parent. Prefer meaningful explicit issue types and repository labels, then recognized title prefixes. Explain the source on hover or keyboard focus. Leave conflicts unclassified.
3. **Select a station.** Open a translucent, searchable list of cards. Each row has a kind icon, issue number, title, and any known wait reason. Show the filtered and total counts. Preserve the complete list even when the diagram samples it.
4. **Select an issue.** Show recorded lane, tracker state, dependency and parent links, responsible seats, worktree, PR, latest evidence, and history as available. Offer **Show family**, **Locate agent**, and **Open on GitHub**. Go to the issue’s actual URL. Back restores the station and row. While the search field owns focus, typing a number must never change views.
5. **Show family.** Highlight related glyphs across stations. Dim unrelated work, keep station totals visible, and separate parentage from blocking dependencies. If the parent itself matches, count it separately from its children.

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

**Family test.** Select an epic in Epic with children in flight. Highlight its ten children across the board, with **4 of 8 Inbox, 5 of 6 Ready, and 1 of 7 Parked**. Click Ready and select a highlighted issue. Open it on GitHub and return. Keep the unrelated ready issue visible but dimmed. The parent still occupies its own station.

**What we learn.** One family accounts for five of six ready cards. The snapshot alone cannot tell us how long they waited, whether dispatch was paused, or whether another worker would help.

### Finding a real bottleneck

A queue is a place to investigate. Selecting a station should reveal arrivals, exits, age distribution, time waiting versus time being worked, retries, and occupied versus available seats over the same interval. Show the number of observed cases and gaps. Separate first attempts from rework. Compare runs by blueprint version, issue size, model mix, and concurrency.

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
| Collected events | Observed messages, assignments, status changes, and durations within coverage | Anything before capture or during gaps |

**Version mismatch.** A board created with an earlier skill may lack a lane such as Panel review. Show an unavailable station distinctly from an empty one. Keep unmatched statuses accessible. If the exact historical blueprint is unknown, label the displayed version as a comparison. Never replay old events as if the current rules always applied.

Preserve stable identities across views. Link assignments by issue and run, worktree and revision, and terminal session and time interval. A reused terminal address, a shared folder, or a familiar title is insufficient evidence by itself. On a partial refresh show the last complete snapshot with its age and the failed source. Keep a first-load failure distinct from an empty factory.

### Review sequence

1. **Comprehension.** At a glance, can a reviewer distinguish a hot agent, a full context, a blocked moon, and an offline machine? With no movement or color, can they still find the request?
2. **Continuity.** Can they inspect a message, assist the exact session, and return without losing place? Can they tell whether they are looking at the past?
3. **Accounting.** Can they recover all 100 cards, trace the ten children, and explain why the six ready cards alone do not prove a capacity shortage?
4. **Evolution.** Can an unfamiliar lane, a missing agent, or a changed blueprint appear without corrupting counts or inventing history?

**Questions for the reviewers.** Which information should always survive at the widest zoom? Which native Herdr grouping best matches the working system? Where should a dense station switch from individual glyphs to a count? What minimum event record would let us distinguish a slow seat from a blocked line?

### Source notes

- [Burndown skill](https://github.com/simiancraft/simiancraft-skills/blob/HEAD/skills/burn-down-github-issues/SKILL.md), [state machine](https://github.com/simiancraft/simiancraft-skills/blob/HEAD/skills/burn-down-github-issues/references/state-machine.md), and [machine definition](https://github.com/simiancraft/simiancraft-skills/blob/HEAD/skills/burn-down-github-issues/lib/machine.ts). Reviewed Git blob prefixes were `a2018ff8`, `b5a0b046`, and `0c6ff6f6` respectively.
- Herdr references include the installed `herdr.d.ts` declarations and the Spaces, Agents, Peek, Changes, and Workspace Status mods. The proposed screens have not been run in Herdr.
