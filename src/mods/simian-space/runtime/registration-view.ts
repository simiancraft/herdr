import { h_flex, type InputState, v_flex } from 'gpui-base';
import { type Context, div, image, type NativeElement } from 'gpui-kit';
import { onPressClick } from '../../../lib/simian-herdr-ui/adapter/click-gesture.ts';
import { renderCard } from '../../../lib/simian-herdr-ui/components/card/card.ts';
import { renderCheckbox } from '../../../lib/simian-herdr-ui/components/checkbox/checkbox.ts';
import { SIMIAN_SPACE_SKIN } from '../../../lib/simian-herdr-ui/skins/simian-space/skin.ts';
import { simianSpaceTokens } from '../../../lib/simian-herdr-ui/skins/tokens.ts';
import { ART } from '../model/assets.ts';
import { parseBoardUrl } from '../model/board-url.ts';
import { formatAgeAgo } from '../model/format/time.ts';
import type { SimianSpaceSnapshot } from '../model/types.ts';
import { alert } from '../ui/alert.ts';
import { button } from '../ui/button.ts';
import { card as surface } from '../ui/card.ts';
import { textInput } from '../ui/input.ts';
import { scrollArea } from '../ui/scroll-area.ts';
import { RULE, SPACE, TEXT_SIZE, type UiTokens } from '../ui/tokens.ts';
import type { FactorySettings } from './factory-settings.ts';
import { loaderHost } from './snapshot-store.ts';

export function renderRegistration(
  t: UiTokens,
  state: FactorySettings,
  snapshot: SimianSpaceSnapshot,
  input: InputState | null,
  skies: ReadonlyMap<string, string> | undefined,
  toggle: (cx: Context) => void,
  now: number,
  add?: (cx: Context) => void,
  width = 0,
  scroll?: import('gpui-base').ScrollHandle | null,
) {
  const label = (s: string, strong = false) =>
    div()
      .text_size(strong ? TEXT_SIZE.titleSm : TEXT_SIZE.body)
      .text_color(strong ? t.text : t.textMuted)
      .whitespace_normal()
      .child(s);
  const row = () => h_flex().w_full().flex_wrap().items_center().gap(SPACE.s8);
  const panel = () =>
    v_flex()
      .w_full()
      .flex_none()
      .border(RULE.hairline)
      .border_color(t.borderStrong)
      .bg(t.panelDenseBg)
      .p(SPACE.s12)
      .gap(SPACE.s8);
  const action = (id: string, title: string, onClick: (cx: Context) => void, disabled = false) =>
    button(t, {
      variant: 'compact',
      id: `registration-${id}`,
      label: title,
      size: 'md',
      tone: 'default',
      disabled: disabled || state.busy,
      onClick,
    });
  if (add || snapshot.mode !== 'demo') {
    const failed = state.registerState === 'failed' && !state.busy;
    if (failed)
      return panel()
        .id('registration-error')
        .child(label(state.registerNotice ?? 'Cannot read the factory register.', true))
        .child(
          label('Check data/simian-space/factories.json in this Herdr home, then read it again.'),
        )
        .child(action('retry', 'Read again', (cx) => state.readAgain(cx)));
    if (add ? state.registerState === 'pending' : !state.register)
      return panel().id('registration-pending').child(label('Reading registered factories…'));
  }
  if (add) {
    const paused = state.allPaused;
    const card = renderCard(
      { skin: SIMIAN_SPACE_SKIN, tokens: simianSpaceTokens() },
      {
        id: 'registration-welcome',
        title: paused ? 'All factories are paused' : 'Your first factory',
        artSrc: ART.galaxy,
        bodyZone: label(
          paused
            ? 'In Settings, choose More › Resume on a paused factory.'
            : 'A factory is a read-only view of a GitHub Projects board.',
        ),
        footerZone: action('open', paused ? 'Resume a factory' : '+ Add factory', add),
      },
    );
    return scrollArea({
      id: 'registered-factories',
      fill: true,
      padding: SPACE.s16,
      align: 'center',
      itemZones: [v_flex().w_full().max_w(480).flex_none().child(card)],
    });
  }
  const entries = state.register?.entries ?? [];
  const items: NativeElement[] = [];
  const top = panel().child(label('Factories', true));
  items.push(top);
  if (snapshot.mode === 'demo')
    top
      .child(label('Demo uses fictional boards. Switch to Live to manage this home’s factories.'))
      .child(action('live', 'Switch to Live', toggle));
  else if (input) {
    const machines = row().child(label('Read on'));
    const choices = new Map<string | null, string>([[null, 'This machine']]);
    for (const m of snapshot.machines) if (m.machineKey) choices.set(m.machineKey, m.displayName);
    if (state.machine && !choices.has(state.machine)) choices.set(state.machine, state.machine);
    let i = 0;
    for (const [key, name] of choices)
      machines.child(
        action(`machine-${i++}`, state.machine === key ? `✓ ${name}` : name, (cx) =>
          state.select(key, cx),
        ),
      );
    top.child(machines);
    const controls = row()
      .child(action('find', 'Find boards', (cx) => state.find(cx), !state.register))
      .child(action('reload', 'Reload list', (cx) => state.load(loaderHost(cx))));
    const undo = state.undo;
    if (undo)
      controls.child(
        action('undo', 'Undo removal', (cx) => state.save({ kind: 'restore', ...undo }, cx)),
      );
    top.child(controls);
    if (state.discoveryWarning)
      top.child(
        alert(t, {
          id: 'registration-incomplete',
          variant: 'strip',
          tone: 'slate',
          titleZone: label(state.discoveryWarning).flex_1().min_w(SPACE.s0),
        }),
      );
    if (state.message) top.child(label(state.message));
    if (state.register) {
      const form = row()
        .child(
          div()
            .flex_1()
            .min_w(150)
            .child(
              textInput(t, {
                id: 'registration-field',
                state: input,
                size: 'md',
                variant: 'plain',
                stopMouseDown: true,
              }),
            ),
        )
        .child(
          action(
            'submit',
            state.editing ? 'Save name' : 'Add board',
            (cx) => state.submit(cx),
            state.editing ? !state.draft.trim() : !parseBoardUrl(state.draft),
          ),
        );
      if (state.editing) form.child(action('cancel', 'Cancel', (cx) => state.edit(null, cx)));
      top
        .child(label(state.editing ? 'Factory name' : 'Or paste a GitHub project address'))
        .child(form);
    }
    if (state.found.length) {
      const selected = state.found.filter((b) => b.checked);
      const picks = panel().child(label('Found boards', true));
      const cards = row();
      const context = {
        tokens: simianSpaceTokens(),
        skin: SIMIAN_SPACE_SKIN,
        density: 'regular' as const,
        reducedMotion: true,
      };
      for (const [idx, b] of state.found.entries()) {
        const id = `registration-pick-${idx}`;
        const pick = surface(t, {
          layout: 'row',
          align: 'center',
          fullWidth: false,
          surface: 'card',
          padding: 'compact',
          gap: 'sm',
          selected: b.checked,
          tone: b.checked ? 'cyan' : 'neutral',
          disabled: state.busy,
          headerZone: renderCheckbox(context, {
            id: `registration-checkmark-${idx}`,
            checked: b.checked,
            readOnly: true,
          }),
          contentZone: v_flex()
            .flex_1()
            .min_w(SPACE.s0)
            .gap(SPACE.s4)
            .child(label(b.name, true))
            .child(label(b.owner)),
        })
          .relative()
          .py(SPACE.s8)
          .w(Math.min(270, Math.max(210, width - 64)))
          .flex_none();
        // The marker is read-only. The whole card is one hit target, including the marker.
        if (!state.busy)
          pick.child(
            onPressClick(
              div().absolute().inset_0().id(id).role('button').cursor_pointer().tooltip(b.url),
              id,
              (_, cx) => {
                b.checked = !b.checked;
                cx.notify();
              },
            ),
          );
        cards.child(pick);
      }
      picks.child(cards).child(
        button(t, {
          id: 'registration-batch',
          tone: 'accent',
          label: `Add selected (${selected.length})`,
          disabled: state.busy || !selected.length,
          onClick: (cx) =>
            state.save(
              {
                kind: 'batch',
                boards: selected.map((b) => ({ name: b.name, url: b.url, machine: state.machine })),
              },
              cx,
            ),
        }).h(36),
      );
      items.push(picks);
    }
    const known = new Map(snapshot.factories.map((f) => [f.id, f]));
    const columns = width >= 2 * 360 + 3 * SPACE.s12 ? 2 : 1;
    let group = h_flex();
    for (const [index, entry] of entries.entries()) {
      if (index % columns === 0) {
        group = h_flex().w_full().flex_none().items_start().gap(SPACE.s12);
        items.push(group);
      }

      const { id, name, paused, machine } = entry;
      const f = known.get(id);
      const card = surface(t, {
        id: `registration-board-${id}`,
        surface: 'dense',
        padding: 'md',
        gap: 'sm',
        minWidth: SPACE.s0,
      }).flex_1();
      const title = h_flex().w_full().items_center().gap(SPACE.s8);
      const path = skies?.get(id);
      title.child((path ? image(path) : div().bg(t.cardBg)).w(88).h(52).flex_none());
      const cached = state.lastRead.get(id);
      const time = f?.refreshedAtMs || cached?.time;
      const age = time ? formatAgeAgo(time, now) : null;
      const status = paused
        ? 'Paused'
        : f?.staleError
          ? 'Could not read'
          : age
            ? `Read ${age}`
            : 'Not read';
      title.child(
        v_flex()
          .min_w(SPACE.s0)
          .flex_1()
          .gap(SPACE.s4)
          .child(label(name, true))
          .child(label(`${choices.get(machine) ?? machine} · ${status}`)),
      );
      card.child(title.tooltip(entry.url));
      const repos = (f?.summary ?? cached?.counts)?.repositories;
      if (repos?.length) card.child(label(repos.join(' · ')));
      const open = state.menu === id;
      const tools = row()
        .child(action(`check-${id}`, 'Check now', (cx) => state.check(entry, cx), !!paused))
        .child(div().flex_1())
        .child(
          action(`more-${id}`, open ? 'Close ▴' : 'More ▾', (cx) => {
            state.menu = open ? null : id;
            cx.notify();
          }),
        );
      card.child(tools);
      if (open) {
        const menu = v_flex()
          .id(`registration-menu-${id}`)
          .role('menu')
          .w_full()
          .gap(SPACE.s4)
          .bg(t.panelDenseBg);
        const command = (key: string, text: string, run: (cx: Context) => void) =>
          button(t, {
            id: `registration-${key}-${id}`,
            label: text,
            tone: key === 'remove' ? 'danger' : 'quiet',
            align: 'start',
            disabled: state.busy,
            onClick: (cx) => {
              state.menu = null;
              run(cx);
            },
          })
            .w_full()
            .role('menu_item');
        menu
          .child(
            command('pause', paused ? 'Resume' : 'Pause', (cx) =>
              state.save({ kind: 'pause', id, paused: !paused }, cx),
            ),
          )
          .child(command('rename', 'Rename', (cx) => state.edit(entry, cx)));
        if (machine !== state.machine)
          menu.child(
            command('move', `Use ${choices.get(state.machine) ?? 'chosen machine'}`, (cx) =>
              state.save({ kind: 'machine', machine: state.machine, id }, cx),
            ),
          );
        menu.child(command('remove', 'Remove', (cx) => state.save({ kind: 'remove', id }, cx)));
        card.child(menu);
      }
      group.child(card);
    }
    if (entries.length % columns)
      group.child(div().flex_1().p(SPACE.s12).border(RULE.hairline).border_color(t.transparent));
  }
  return scrollArea({
    handle: scroll,
    id: 'registered-factories',
    fill: true,
    padding: SPACE.s12,
    gap: SPACE.s12,
    itemZones: items,
  });
}
