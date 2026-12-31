import { h_flex, type InputState, v_flex } from 'gpui-base';
import { type Context, div, image, type NativeElement } from 'gpui-kit';
import { renderCard } from '../../../lib/simian-herdr-ui/components/card/card.ts';
import { SIMIAN_SPACE_SKIN } from '../../../lib/simian-herdr-ui/skins/simian-space/skin.ts';
import { simianSpaceTokens } from '../../../lib/simian-herdr-ui/skins/tokens.ts';
import { parseBoardUrl } from '../model/board-url.ts';
import { formatAgeAgo } from '../model/format/time.ts';
import type { SimianSpaceSnapshot } from '../model/types.ts';
import { button } from '../ui/button.ts';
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
  const entries = state.register?.entries ?? [];
  const items: NativeElement[] = [];
  const top = panel().child(label('Factories', true));
  items.push(top);
  if (add)
    top
      .child(label('No active factories. Add a board or resume a paused factory in Settings.'))
      .child(action('open', '+ Add factory', add));
  else if (snapshot.mode === 'demo')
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
      const picks = panel().child(
        action(
          'batch',
          selected.length === 0
            ? 'Choose boards first'
            : `Add ${selected.length} board${selected.length === 1 ? '' : 's'}`,
          (cx) =>
            state.save(
              {
                kind: 'batch',
                boards: selected.map((b) => ({ name: b.name, url: b.url, machine: state.machine })),
              },
              cx,
            ),
          !selected.length,
        ),
      );
      const cards = row();
      const context = {
        tokens: simianSpaceTokens(),
        skin: SIMIAN_SPACE_SKIN,
        density: 'compact' as const,
      };
      for (const [idx, b] of state.found.entries()) {
        cards.child(
          div()
            .w(230)
            .flex_none()
            .child(
              renderCard(context, {
                id: `registration-pick-${idx}`,
                title: b.name,
                subtitle: b.owner,
                tooltip: b.url,
                selected: b.checked,
                selectable: true,
                disabled: state.busy,
                onSelectedChange: (next) => {
                  b.checked = next;
                },
                bodyZone: action(
                  `choose-${idx}`,
                  b.checked ? '✓ Selected' : 'Select board',
                  (cx) => {
                    b.checked = !b.checked;
                    cx.notify();
                  },
                ),
              }),
            ),
        );
      }
      picks.child(cards);
      items.push(picks);
    }
    const known = new Map(snapshot.factories.map((f) => [f.id, f]));
    for (const entry of entries) {
      const { id, name, paused, machine } = entry;
      const f = known.get(id);
      const card = panel();
      const title = row();
      const path = skies?.get(id);
      if (path) title.child(image(path).w(96).h(54).flex_none());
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
      card.child(title).child(label(entry.url));
      const repos = (f?.summary ?? cached?.counts)?.repositories;
      if (repos?.length) card.child(label(repos.join(' · ')));
      const tools = row()
        .child(action(`check-${id}`, 'Check now', (cx) => state.check(entry, cx), !!paused))
        .child(
          action(`pause-${id}`, paused ? 'Resume' : 'Pause', (cx) =>
            state.save({ kind: 'pause', id, paused: !paused }, cx),
          ),
        )
        .child(action(`rename-${id}`, 'Rename', (cx) => state.edit(entry, cx)));
      if (machine !== state.machine)
        tools.child(
          action(`move-${id}`, `Use ${choices.get(state.machine) ?? 'chosen machine'}`, (cx) =>
            state.save({ kind: 'machine', machine: state.machine, id }, cx),
          ),
        );
      tools.child(action(`remove-${id}`, 'Remove', (cx) => state.save({ kind: 'remove', id }, cx)));
      items.push(card.child(tools));
    }
  }
  return scrollArea({
    id: 'registered-factories',
    fill: true,
    padding: SPACE.s12,
    gap: SPACE.s12,
    itemZones: items,
  });
}
