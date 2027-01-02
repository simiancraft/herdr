# Simian Herdr UI

`simian-herdr-ui` is a strict-TypeScript, headless-first UI component kit for [Herdr](https://herdr.dev) mods. It lives under [`src/lib/simian-herdr-ui/`](../src/lib/simian-herdr-ui/) and contains no mod-specific domain logic: it knows nothing about agents, planets, or GitHub boards.

Because Herdr loads JavaScript and does not allow imports outside a mod's own folder, `bun run build` bundles only the pieces of `src/lib/simian-herdr-ui/` that a mod imports into that mod's own files. In Simian Space the catalogue and its scenes are in `components.js`, which is loaded when the **Components** tab opens. You can inspect every registered component and its interactive scenes live inside Simian Space's **Components** tab (key `6`).

## Layers

The kit separates interaction logic, host rendering, design scales, and visual styling into four layers:

1. **Behaviors (`behaviors/`):** Pure TypeScript state and interaction logic with zero host (`gpui-kit`, `gpui-base`, or `herdr`) imports: `press`, `toggle`, `disclosure`, `roving-focus`, `typeahead`, `selection`, `popup`, `tree`, `virtualizer`, `calendar-month`, `viewport`, `connect`, `text-entry`, `date-time-segments`, `value-axis`, `series-look`, `category-geometry`, `round-geometry`, `sparkline-geometry`, `trend-geometry` (lines over a real-valued axis, with gaps), `lane-geometry` (stretches and moments over time), `label-placement` (names that must not cover each other), `mark-geometry`, and `tick-geometry`. Each behavior is unit tested on its own.
2. **Headless component (`define-primitive.ts`, `components/<id>/`):** `definePrimitive` registers a component's options schema, internal store (`store.ts`), controlled-prop synchronization, behavior-backed API, and typed slots. `roles.ts` enforces role, focus, press, key-handler, and ARIA attribute contracts at compile time and registration time. A primitive renders nothing.
3. **Host adapter (`adapter/`):** `createKitHost()` retains primitive instances across GPUI render passes, allocates `FocusHandle`, `InputState`, and `TextareaState` lazily from event contexts (never during `render`), and schedules delayed work through `cx.spawn` and `asyncCx.sleep` with no JavaScript timers. `renderPart` turns evaluated slots into GPUI `NativeElement`s (`div`, `h_flex`, `v_flex`) with listeners, focus tracking, accessibility metadata, and native transitions.
4. **Tokens and skins (`skins/`):**
   - **Tokens (`skins/tokens.ts`):** Named scales for colors (resolved from Herdr's `theme()` for dark and light appearances, or `simianSpaceTokens()`), typography (`HEADING_FONT`, `READOUT_FONT`), font sizes, line heights, spacing, radii, strokes, opacity, `compact` and `regular` density metrics, control sizes, shadows, and motion durations. Component definitions and skins avoid bare style numbers.
   - **Skins (`skins/contract.ts`, `skins/neutral.ts`, `skins/simian-space/`):** Herdr's GPUI runtime has no stylesheet, so a skin is a typed table mapping `(component, part, states, variant, tone, density, size)` to style values resolved against `KitTokens` (box geometry, borders, per-side edge rules, gradients, chamfered notches, glows, inset focus frames, glyphs, pending indicators, hover/active states, and transitions). Every component renders legibly under `NEUTRAL_SKIN` by default, and a custom skin such as `SIMIAN_SPACE_SKIN` restyles components without changing their behavior.

`tests/lib/simian-herdr-ui/` enforces that every component folder under `src/lib/simian-herdr-ui/components/` is registered in `catalogue.ts`, supplies kitchen-sink scenes, and passes keyboard, focus, and role pattern checks.

## Using a component

Create one `KitHost` for your view's lifetime (dispose it on close), build a `KitRenderContext` with your tokens and skin, and pass it to the component's renderer:

```ts
import type { NativeElement } from 'gpui-kit';
import { createKitHost } from '../../lib/simian-herdr-ui/adapter/host.ts';
import type { KitRenderContext } from '../../lib/simian-herdr-ui/adapter/render-part.ts';
import { renderButton } from '../../lib/simian-herdr-ui/components/button/button.ts';
import { NEUTRAL_SKIN } from '../../lib/simian-herdr-ui/skins/neutral.ts';
import { resolveKitTokens } from '../../lib/simian-herdr-ui/skins/tokens.ts';

const host = createKitHost();

function renderToolbarAction(reducedMotion: boolean, onDeploy: () => void): NativeElement {
  const ctx: KitRenderContext = {
    host,
    tokens: resolveKitTokens(),
    skin: NEUTRAL_SKIN, // or SIMIAN_SPACE_SKIN with simianSpaceTokens()
    density: 'regular',
    reducedMotion,
  };

  return renderButton(ctx, {
    id: 'toolbar-deploy',
    label: 'Deploy',
    variant: 'solid',
    tone: 'accent',
    onPress: () => onDeploy(),
  });
}

// Call host.dispose() when the view tears down.
```

Herdr gives the keyboard to a pressed part that has a tab index, and only the host can take it back. A part drawn without a host therefore gets no tab index, unless you pass `tabIndex`; use that for a part whose keys your view reads itself.

To use only the headless state machine and slot attributes without the GPUI adapter (for custom rendering or unit testing), call `buttonPrimitive.create({ id: 'toolbar-deploy', label: 'Deploy', onPress })` directly and read `instance.api` and `instance.part('root')`.

## Showing measurements

Seven components answer the common questions about numbers over time. They take plain numbers for the horizontal axis (milliseconds or days of age, for example), and the caller supplies the words: ticks, labels, and formats.

| Question | Component |
| --- | --- |
| How do several lines compare, and where did they cross? | `trend-chart` |
| When did single things happen? | `tick-strip` |
| When did several kinds of things happen, under a chart? | `moment-rows` |
| Which part of a long stretch is shown large? | `range-strip` |
| What did several things do over one stretch of time? | `lane-chart` |
| How large is a value beside its usual one? | `meter` with `reference` |
| What is the one number, and is it better or worse than usual? | `stat` |

```ts
renderTrendChart(ctx, {
  id: 'visits',
  label: 'Visits per hour',
  emptyLabel: 'Nobody has visited yet.',
  domain: { min: 0, max: 24 },
  ticks: [0, 6, 12, 18, 24].map((hour) => ({ value: hour, label: `${hour}:00` })),
  lines: [
    {
      id: 'north',
      label: 'North door',
      points: northPoints, // { x, y } with y: null where nothing was measured
      color: tokens.colors.series1,
      mark: 'circle',
      dash: 'solid',
      emphasis: 'strong',
    },
  ],
  gaps: [{ from: 6, to: 8, label: '2h gap' }],
  onLinePress: (id) => select(id),
});
```

A chart with thousands of marks can keep a native view for each part that rarely changes. Pass one `RetainedPictures` (`adapter/retained-pictures.ts`) as the `pictures` of a `lane-chart`, and call `settle(cx)` outside drawing, for example from the function its constructor takes. Until a view exists, the part is drawn directly, so the first drawing is complete. Call `look(cx)` from a timer while the chart is on screen: when the host cut the drawing of such a view short, it asks for one more. `prepareLane` does the layout ahead of time, and the next drawing finds it ready.

- **What is not known is never drawn as zero.** A `null` interrupts a line, `gaps` hatches a stretch, and `trend-chart`, `tick-strip`, and `stat` take a sentence (`emptyLabel` or `missingLabel`) for the case that there is nothing to show. `meter` says "Not reported" by itself.
- **Pass the same `points` array while the data stays the same.** Geometry and vector paths are kept as long as the array is the same object; a new array means new data.
- **Give a line `valueAt` when its value between two points is known**, as for a running total. A reading then lists every line at every place, and an event is read exactly where it happened.
- **Charts that stand under each other share `sides` and `activeX`.** With the same room beside their plots and the same place being read, `trend-chart` and `moment-rows` line up hour by hour, and a pointer or a key in one of them is read in all.
- **Names and flags find their own place in `trend-chart`.** A name inside the plot covers no line, end mark, flag, or other name; without such a place it moves to the column at the right, with a guide from its line. A flag changes its side or the length of its pole before it covers an end mark. The same data stands in the same places.
- **`behaviors/time-ticks.ts` makes the ticks of a horizontal axis over time:** `dayCountTicks` for days counted from zero, `calendarTicks` for dates.
- **Line colors come from the caller**, who answers for a contrast of 4.5:1 on whatever is behind the chart. Give each line its own `mark` and `dash`, so that the chart reads without color.
- **`components/chart-parts.ts` holds what every chart needs** besides its drawing: sizes, the plot box, reading by keyboard, the spoken label, thinned axis labels, and the legend row. Use it in a new chart instead of writing these helpers again.

## Component catalogue

The tables below are generated from [`src/lib/simian-herdr-ui/catalogue.ts`](../src/lib/simian-herdr-ui/catalogue.ts) by [`scripts/kit-docs.ts`](../scripts/kit-docs.ts). Run `bun run build` (or `bun scripts/kit-docs.ts`) after adding, removing, or editing a catalogue entry; `bun run ci:build` and `bun run gate` fail if this list falls out of date.

<!-- KIT-CATALOGUE:START -->

<!-- Generated from src/lib/simian-herdr-ui/catalogue.ts by scripts/kit-docs.ts. Do not edit by hand. -->

**87 components** across **4 groups** (**274 scenes**), rendered live in Simian Space's **Components** tab.

### Basics (38)

| Component | Parts | Scenes | Summary |
| --- | --- | ---: | --- |
| [Accordion](../src/lib/simian-herdr-ui/components/accordion/) | `root`, `item`, `header`, `trigger`, `indicator`, `identity`, `title`, `count`, `status`, `spinner`, `panel` | 4 | Expand sections in place. Use the arrow keys to move between headings. |
| [Alert](../src/lib/simian-herdr-ui/components/alert/) | `root`, `toneMark`, `content`, `heading`, `message`, `actions`, `spinner` | 3 | Show a status update or explain how to resolve a problem. |
| [Art Row](../src/lib/simian-herdr-ui/components/art-row/) | `root`, `row`, `edge`, `start`, `lines`, `end`, `place`, `art`, `artTarget`, `ring`, `title`, `line`, `lane`, `facts`, `fact`, `when`, `time`, `note`, `toggle`, `detail` | 3 | Tell one thing that happened, with its picture, and where it went. |
| [Avatar](../src/lib/simian-herdr-ui/components/avatar/) | `root`, `image`, `fallback`, `mark` | 3 | Show a portrait, an initial, or an availability mark. |
| [Badge](../src/lib/simian-herdr-ui/components/badge/) | `root`, `symbol`, `count`, `spinner` | 3 | Show a count beside a status symbol. |
| [Breadcrumb](../src/lib/simian-herdr-ui/components/breadcrumb/) | `root`, `list`, `item`, `link`, `ellipsis`, `divider`, `current` | 4 | Show the current location and links back to earlier levels. |
| [Button](../src/lib/simian-herdr-ui/components/button/) | `root`, `leading`, `label`, `trailing`, `spinner` | 4 | Choose a style by the importance of the action. |
| [Card](../src/lib/simian-herdr-ui/components/card/) | `root`, `art`, `identity`, `selectTrigger`, `title`, `subtitle`, `rows`, `footer` | 4 | Group a title, details, and actions in one card. |
| [Carousel](../src/lib/simian-herdr-ui/components/carousel/) | `root`, `controls`, `previous`, `viewport`, `track`, `slide`, `media`, `caption`, `next`, `position`, `marks`, `mark` | 6 | Browse images one slide at a time. |
| [Checkbox](../src/lib/simian-herdr-ui/components/checkbox/) | `root`, `box`, `indicator`, `label`, `description`, `spinner` | 3 | Select one option or a whole group. |
| [Collapsible](../src/lib/simian-herdr-ui/components/collapsible/) | `root`, `trigger`, `title`, `count`, `spinner`, `chevron`, `body` | 4 | Show or hide a section from its heading. |
| [Empty State](../src/lib/simian-herdr-ui/components/empty-state/) | `root`, `heading`, `reason`, `action` | 2 | Explain why a view is empty and offer a next step. |
| [Keyboard Hint](../src/lib/simian-herdr-ui/components/keyboard-hint/) | `root`, `keys`, `keycap`, `joiner`, `action` | 2 | Show the keys for a command. |
| [Label](../src/lib/simian-herdr-ui/components/label/) | `root`, `caption`, `required`, `spinner` | 3 | Name a field and show whether it is required. |
| [Label Value](../src/lib/simian-herdr-ui/components/label-value/) | `root`, `labelGroup`, `glyph`, `caption`, `valueGroup`, `value`, `unit`, `spinner` | 3 | Pair a measurement with its name and unit. |
| [List Item](../src/lib/simian-herdr-ui/components/list-item/) | `root`, `main`, `glyph`, `content`, `title`, `subtitle`, `metadata`, `trailingAction`, `spinner` | 5 | Show a title, a value, and an optional action in one row. |
| [Meter](../src/lib/simian-herdr-ui/components/meter/) | `root`, `glyph`, `label`, `track`, `fill`, `segment`, `threshold`, `reference`, `value`, `status`, `spinner`, `missing` | 4 | Read a value against its scale. |
| [Pagination](../src/lib/simian-herdr-ui/components/pagination/) | `root`, `previous`, `list`, `page`, `ellipsis`, `caption`, `current`, `total`, `next`, `spinner` | 3 | Move through a set of pages. |
| [Panel](../src/lib/simian-herdr-ui/components/panel/) | `root`, `header`, `heading`, `utilities`, `body`, `footer` | 3 | Group related information and actions in one place. |
| [Progress](../src/lib/simian-herdr-ui/components/progress/) | `root`, `header`, `label`, `value`, `track`, `fill` | 2 | Track work from start to finish. |
| [Radio](../src/lib/simian-herdr-ui/components/radio/) | `root`, `item`, `circle`, `dot`, `label`, `description` | 3 | Choose one option from a group. |
| [Rating](../src/lib/simian-herdr-ui/components/rating/) | `root`, `marks`, `mark`, `glyph`, `caption`, `clear`, `spinner` | 3 | Preview a score before choosing it. |
| [Resizable](../src/lib/simian-herdr-ui/components/resizable/) | `root`, `firstPane`, `handle`, `line`, `grip`, `secondPane` | 4 | Adjust how much space each pane uses. |
| [Scroll Area](../src/lib/simian-herdr-ui/components/scroll-area/) | `root`, `viewport`, `content`, `rail`, `thumb`, `spinner` | 2 | Browse a long list in a fixed space. |
| [Segmented Control](../src/lib/simian-herdr-ui/components/segmented-control/) | `root`, `segment`, `glyph`, `label`, `divider` | 5 | Switch between related views in a single row. |
| [Separator](../src/lib/simian-herdr-ui/components/separator/) | `root`, `leadingRule`, `caption`, `trailingRule` | 3 | Divide related controls or sections. |
| [Skeleton](../src/lib/simian-herdr-ui/components/skeleton/) | `root`, `image`, `title`, `value`, `empty` | 2 | Reserve space while a row loads. |
| [Slider](../src/lib/simian-herdr-ui/components/slider/) | `root`, `label`, `track`, `rail`, `fill`, `thumb`, `value`, `spinner` | 3 | Set a value within a range. |
| [Spinner](../src/lib/simian-herdr-ui/components/spinner/) | `root`, `arc`, `label` | 2 | Show that work is underway when the duration is unknown. |
| [Stat](../src/lib/simian-herdr-ui/components/stat/) | `root`, `headline`, `valueGroup`, `value`, `unit`, `comparison`, `mark`, `note`, `missing` | 4 | Show one number, and whether it is better or worse than usual. |
| [Stepper](../src/lib/simian-herdr-ui/components/stepper/) | `root`, `step`, `trigger`, `mark`, `label`, `description`, `connector`, `spinner` | 2 | Show progress through a series of steps. |
| [Switch](../src/lib/simian-herdr-ui/components/switch/) | `root`, `track`, `thumb`, `label`, `description`, `spinner` | 3 | Change a setting and see its value immediately. |
| [Tabs](../src/lib/simian-herdr-ui/components/tabs/) | `root`, `list`, `trigger`, `indicator`, `panel` | 4 | Switch between related panels. |
| [Tag](../src/lib/simian-herdr-ui/components/tag/) | `root`, `action`, `glyph`, `label`, `remove`, `spinner` | 4 | Label an item or let people select and remove a filter. |
| [Timeline](../src/lib/simian-herdr-ui/components/timeline/) | `root`, `row`, `timestamp`, `rail`, `node`, `spine`, `entry`, `title`, `detail` | 3 | Follow events in the order they arrived. |
| [Toggle](../src/lib/simian-herdr-ui/components/toggle/) | `root`, `glyph`, `label`, `mark`, `spinner` | 3 | Turn an option on or off with a press. |
| [Toolbar](../src/lib/simian-herdr-ui/components/toolbar/) | `root`, `group`, `separator`, `item`, `icon`, `label`, `spinner` | 2 | Group related actions and toggles. |
| [Tooltip](../src/lib/simian-herdr-ui/components/tooltip/) | `root`, `anchor`, `surface` | 5 | Show a short hint on hover or focus. |

### Text entry (10)

| Component | Parts | Scenes | Summary |
| --- | --- | ---: | --- |
| [Date Input](../src/lib/simian-herdr-ui/components/date-input/) | `root`, `field`, `segment`, `literal`, `clear`, `status` | 3 | Segmented YYYY-MM-DD date entry with roving spinbutton focus, digit auto-advance, and per-segment invalid identification. |
| [Field](../src/lib/simian-herdr-ui/components/field/) | `root`, `header`, `meta`, `control`, `help`, `error` | 3 | Group a control with its label, help, and validation message. |
| [File Input](../src/lib/simian-herdr-ui/components/file-input/) | `root`, `dropzone`, `trigger`, `summary`, `list`, `item`, `path`, `remove`, `spinner`, `error` | 3 | Choose a file and show the selection, replacement, and failure states where the host permits. |
| [Input](../src/lib/simian-herdr-ui/components/input/) | `root`, `field`, `leading`, `editor`, `clear`, `trailing`, `message` | 3 | Edit one line of text with a visible caret, selection, and validation feedback. |
| [Number Input](../src/lib/simian-herdr-ui/components/number-input/) | `root`, `field`, `spinbutton`, `unit`, `controls`, `decrement`, `increment`, `message` | 3 | Edit a numeric value with units, bounds, and optional increment controls. |
| [Password Input](../src/lib/simian-herdr-ui/components/password-input/) | `root`, `field`, `editor`, `reveal`, `message` | 3 | Mask a secret by default and expose a clearly indicated reveal control only if supported. |
| [Search](../src/lib/simian-herdr-ui/components/search/) | `root`, `icon`, `input`, `count`, `spinner`, `clear`, `shortcut` | 3 | Filter lists, lanes, and rosters with instant match counts and clear controls. |
| [Textarea](../src/lib/simian-herdr-ui/components/textarea/) | `root`, `field`, `editor`, `footer`, `message` | 3 | Edit multiline text with wrapping, selection, and vertical overflow. |
| [Time Input](../src/lib/simian-herdr-ui/components/time-input/) | `root`, `field`, `segment`, `literal`, `unit`, `error` | 3 | Segmented time editor with 24-hour and 12-hour AM/PM cycles, optional seconds, explicit unit badge, and per-segment invalid feedback. |
| [Token Input](../src/lib/simian-herdr-ui/components/token-input/) | `root`, `field`, `list`, `item`, `editor`, `clear`, `count`, `message` | 3 | Discrete multi-value token input composing removable tag chips beside a trailing draft editor with delimiter commit, paste splitting, and per-token removal. |

### Layers & collections (22)

| Component | Parts | Scenes | Summary |
| --- | --- | ---: | --- |
| [Alert Dialog](../src/lib/simian-herdr-ui/components/alert-dialog/) | `root`, `trigger`, `veil`, `panel`, `symbol`, `header`, `title`, `description`, `body`, `footer`, `cancelAction`, `confirmAction` | 3 | Require an explicit decision before returning to the underlying task. Distinguish cancellation from the consequential action. |
| [Autocomplete](../src/lib/simian-herdr-ui/components/autocomplete/) | `root`, `control`, `leading`, `editor`, `clearButton`, `surface`, `list`, `suggestion`, `suggestionLabel`, `suggestionMeta`, `freeTextNotice` | 3 | Offer suggestions while typing and accept free text even when none matches. |
| [Calendar](../src/lib/simian-herdr-ui/components/calendar/) | `root`, `header`, `prevButton`, `monthLabel`, `nextButton`, `grid`, `weekdayRow`, `weekday`, `weekRow`, `day`, `todayMarker`, `footer` | 3 | Browse months and select a day with clear today, selected, and unavailable states. |
| [Color Picker](../src/lib/simian-herdr-ui/components/color-picker/) | `root`, `previewRow`, `swatch`, `readoutCol`, `hexField`, `metaReadout`, `channels`, `presets`, `presetSwatch`, `error`, `hostNote` | 3 | Choose and inspect an in-window color with a live swatch alongside an editable hex text value, channel sliders, and token presets. |
| [Combobox](../src/lib/simian-herdr-ui/components/combobox/) | `root`, `committedReadout`, `control`, `editor`, `clearButton`, `toggleButton`, `surface`, `list`, `groupLabel`, `option`, `indicator`, `optionLabel`, `optionDescription`, `optionMeta`, `empty` | 3 | Filter a popup collection and commit a selected option. Keep the typed query distinct from the chosen value. |
| [Command](../src/lib/simian-herdr-ui/components/command/) | `root`, `searchBar`, `searchGlyph`, `input`, `clearButton`, `countReadout`, `list`, `group`, `groupLabel`, `item`, `itemGlyph`, `itemLabel`, `itemDescription`, `itemShortcut`, `empty`, `footer` | 3 | Find and run an action by name with grouped results and keyboard hints. |
| [Date Picker](../src/lib/simian-herdr-ui/components/date-picker/) | `root`, `fieldRow`, `trigger`, `surface`, `status` | 3 | Coordinate a segmented date field and an anchored calendar popover so both reflect one chosen date. |
| [Dialog](../src/lib/simian-herdr-ui/components/dialog/) | `root`, `trigger`, `veil`, `panel`, `header`, `title`, `description`, `body`, `footer`, `close` | 3 | Open a focused task over the current view and return to the invoking context on close. |
| [Drawer](../src/lib/simian-herdr-ui/components/drawer/) | `root`, `context`, `trigger`, `veil`, `panel`, `header`, `title`, `description`, `body`, `footer`, `close` | 3 | Reveal an edge panel while retaining spatial context beside it. |
| [Hover Card](../src/lib/simian-herdr-ui/components/hover-card/) | `root`, `trigger`, `surface`, `header`, `glyph`, `eyebrow`, `title`, `subtitle`, `body`, `footer` | 3 | Preview the same subject from a row or glyph on hover or focus. Keep a route to full inspection. |
| [Listbox](../src/lib/simian-herdr-ui/components/listbox/) | `root`, `groupLabel`, `option`, `indicator`, `glyph`, `label`, `description`, `meta`, `empty` | 3 | Select from a visible collection and distinguish the current keyboard target from the committed choice. |
| [Menu](../src/lib/simian-herdr-ui/components/menu/) | `root`, `groupLabel`, `separator`, `item`, `checkboxItem`, `radioItem`, `indicator`, `glyph`, `label`, `shortcut` | 3 | Present a group of actions with labels, optional shortcuts, and unavailable states. |
| [Menubar](../src/lib/simian-herdr-ui/components/menubar/) | `root`, `itemWrapper`, `trigger`, `triggerLabel`, `indicator`, `popupSurface` | 3 | Move among persistent menu headings and open their action lists. |
| [Navigation Menu](../src/lib/simian-herdr-ui/components/navigation-menu/) | `root`, `list`, `item`, `link`, `trigger`, `glyph`, `label`, `badge`, `indicator`, `viewport`, `subList`, `subItem`, `subLink`, `subDescription` | 3 | Move among destinations and preserve a distinct current location. |
| [Popover](../src/lib/simian-herdr-ui/components/popover/) | `root`, `trigger`, `surface`, `header`, `title`, `description`, `body`, `footer`, `close` | 3 | Open a short anchored panel on demand, keeping its trigger visible. |
| [Preferences](../src/lib/simian-herdr-ui/components/preferences/) | `root`, `groupBody`, `settingRow`, `dirtyIndicator` | 2 | Organize settings into named groups with current values and clear indications of pending changes. |
| [Select](../src/lib/simian-herdr-ui/components/select/) | `root`, `controlRow`, `trigger`, `valueGlyph`, `valueText`, `indicator`, `clearButton`, `surface`, `status` | 3 | Choose a value from a closed set and show the committed value when collapsed. |
| [Table](../src/lib/simian-herdr-ui/components/table/) | `root`, `viewport`, `table`, `header`, `headerRow`, `columnHeader`, `sortTrigger`, `sortIndicator`, `body`, `row`, `selectCheckbox`, `cell`, `thumbnail`, `glyph`, `cellText`, `secondaryText`, `unit`, `empty` | 3 | Compare dense telemetry records with sorting, row selection, and inline actions. |
| [Toast](../src/lib/simian-herdr-ui/components/toast/) | `root`, `symbol`, `content`, `title`, `description`, `timestamp`, `action`, `dismiss` | 3 | Announce a transient outcome without interrupting the current task. |
| [Tree](../src/lib/simian-herdr-ui/components/tree/) | `root`, `ancestryBar`, `ancestryTrail`, `ancestryDetail`, `tree`, `item`, `chevron`, `glyph`, `label`, `detail`, `empty` | 3 | Expand nested branches in place and inspect a selected node without losing its ancestry. |
| [Trigger Menu](../src/lib/simian-herdr-ui/components/trigger-menu/) | `root`, `trigger`, `triggerGlyph`, `triggerLabel`, `indicator`, `surface` | 3 | Pair an invoking control with an anchored action menu, including open and return states. |
| [Virtual List](../src/lib/simian-herdr-ui/components/virtual-list/) | `root`, `header`, `viewport`, `row`, `glyph`, `title`, `subtitle`, `meta`, `empty` | 3 | Browse thousands of fixed or variable rows inside a bounded viewport. |

### Canvas & charts (17)

| Component | Parts | Scenes | Summary |
| --- | --- | ---: | --- |
| [Area Chart](../src/lib/simian-herdr-ui/components/area-chart/) | `root`, `plotFrame`, `legend`, `tooltipSlot`, `empty` | 3 | Stacked and layered cartesian area chart rendered in a single GPUI vector surface with translucent polygons, monochrome-safe dashed top strokes and markers, and shared tooltip inspection with stacked totals. |
| [Bar Chart](../src/lib/simian-herdr-ui/components/bar-chart/) | `root`, `plotFrame`, `legend`, `legendItem`, `tooltipSlot`, `empty` | 3 | Grouped and stacked categorical bar chart rendered in a single GPUI vector surface across vertical and horizontal orientations with direct value labels, non-color legend keys, and shared tooltip inspection. |
| [Chart Tooltip](../src/lib/simian-herdr-ui/components/chart-tooltip/) | `root`, `header`, `heading`, `title`, `note`, `subtitle`, `list`, `row`, `rank`, `marker`, `swatch`, `seriesLabel`, `valueGroup`, `value`, `unit`, `footer` | 3 | Shared chart datum readout presenting a category heading, grayscale-distinct series markers and swatches, and right-aligned monospace values and units. |
| [Flow Graph](../src/lib/simian-herdr-ui/components/flow-graph/) | `root`, `toolbar`, `statusBanner`, `stage`, `empty`, `node`, `port` | 3 | Directed node-and-port workflow graph with single-pass cubic vector edges, typed port wiring with validation feedback, keyboard node nudging, and viewport pan/zoom controls. |
| [Galactic Backdrop](../src/lib/simian-herdr-ui/components/galactic-backdrop/) | `root`, `stage`, `outgoing`, `layer`, `shootingStars`, `veil`, `hud` | 3 | Procedural SVG skies with staggered fog-to-star transitions, independent star glints, and palette-matched shooting stars. |
| [Image Cropper](../src/lib/simian-herdr-ui/components/image-cropper/) | `root`, `toolbar`, `workspace`, `stage`, `cropFrame`, `resizeHandle`, `previewPane`, `previewViewport`, `readout`, `hostNote`, `footer` | 3 | Frame part of an image and preview the intended crop before accepting. |
| [Lane Chart](../src/lib/simian-herdr-ui/components/lane-chart/) | `root`, `axis`, `axisHead`, `tick`, `lane`, `head`, `track`, `tail`, `cursor`, `readout`, `legend`, `legendItem` | 3 | One stretch of time shared by many lanes: each lane has a head, stretches in five tones, moments that merge into counted marks, and a tail, read by pointer or arrow keys. |
| [Line Chart](../src/lib/simian-herdr-ui/components/line-chart/) | `root`, `plotFrame`, `legend`, `legendItem`, `tooltipSlot`, `empty` | 3 | Multi-series cartesian line chart rendered in a single GPUI vector surface with monochrome-safe dash patterns and markers, unbridged null gaps, and shared datum tooltip inspection. |
| [Moment Rows](../src/lib/simian-herdr-ui/components/moment-rows/) | `root`, `plot`, `rowLabel`, `count`, `guide` | 2 | Mark what happened when, in a few named rows under a chart with the same axis. |
| [Pie Chart](../src/lib/simian-herdr-ui/components/pie-chart/) | `root`, `plotFrame`, `legend`, `legendItem`, `tooltipSlot`, `empty` | 3 | Part-to-whole donut and solid pie chart rendered in a single GPUI vector surface with centered donut totals, slice marker glyphs, clickable percentage legend rows, and shared tooltip inspection. |
| [Radar Chart](../src/lib/simian-herdr-ui/components/radar-chart/) | `root`, `plotFrame`, `legend`, `legendItem`, `tooltipSlot`, `empty` | 3 | Multivariate polar web chart rendered in a single GPUI vector surface with concentric rings, active spoke highlighting, dashed series polygons, vertex markers, and shared spoke tooltip inspection. |
| [Radial Chart](../src/lib/simian-herdr-ui/components/radial-chart/) | `root`, `plotFrame`, `legend`, `legendItem`, `tooltipSlot`, `empty` | 3 | Concentric radial progress rings and 270-degree open-bottom gauge dials rendered in a single GPUI vector surface with a centered summary readout, clickable ring legend rows, and shared tooltip inspection. |
| [Range Strip](../src/lib/simian-herdr-ui/components/range-strip/) | `root`, `strip`, `frame` | 2 | See a whole stretch in small and choose the part that is shown large. |
| [Sparkline](../src/lib/simian-herdr-ui/components/sparkline/) | `root`, `label`, `plotFrame`, `readoutGroup`, `trendGlyph`, `value`, `unit`, `empty` | 3 | Compact inline vector trendline with optional area fill, min/max/end extreme overlays, monospace value and unit readout, and non-color trend glyphs. |
| [Tick Strip](../src/lib/simian-herdr-ui/components/tick-strip/) | `root`, `label`, `name`, `note`, `strip`, `count`, `reading`, `empty` | 4 | See when things happened over a stretch of time. |
| [Trend Chart](../src/lib/simian-herdr-ui/components/trend-chart/) | `root`, `plotFrame`, `lineName`, `lineText`, `nameLabel`, `endValue`, `legend`, `gapLabel`, `guide`, `event`, `empty` | 7 | Compare lines over time and read all of them at one place. |
| [Viewport](../src/lib/simian-herdr-ui/components/viewport/) | `root`, `toolbar`, `hud`, `stage`, `item` | 3 | Interactive 2D pan and zoom spatial canvas supporting drag panning, wheel zoom-toward-pointer, keyboard navigation, fit-to-bounds, and projected item selection. |

<!-- KIT-CATALOGUE:END -->
