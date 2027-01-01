/** The card of a registered factory in Settings: when its board was read, Check now, and what More holds. */

import { v_flex } from 'gpui-base';
import { type Context, div, image, type NativeElement } from 'gpui-kit';
import type { Registration } from '../io/factory-register.ts';
import { ICONS } from '../model/assets.ts';
import { formatAgeAgo } from '../model/format/time.ts';
import type { Factory } from '../model/types.ts';
import { button } from '../ui/button.ts';
import { SPACE, type UiTokens } from '../ui/tokens.ts';
import { factoryCardFrame } from './factory-cards.ts';
import {
  type FactoryLooksRegistrationAdapter,
  renderSettingsPictureThumb,
} from './factory-looks-view.ts';
import type { FactorySettings } from './factory-settings.ts';
import { registrationParts } from './registration-parts.ts';

interface RegisteredFactoryCard {
  readonly t: UiTokens;
  readonly state: FactorySettings;
  readonly entry: Registration;
  /** What this visit has read of the board; missing until the first read. */
  readonly factory: Factory | undefined;
  readonly machineNames: ReadonlyMap<string | null, string>;
  readonly sky: string | undefined;
  readonly now: number;
  readonly width: number;
  readonly looks: FactoryLooksRegistrationAdapter | undefined;
}

export function renderRegisteredFactoryCard(params: RegisteredFactoryCard): NativeElement {
  const { t, state, entry, factory, machineNames, sky, now, width, looks } = params;
  const { label, row, action } = registrationParts(t, state.busy);
  const { id, name, paused, machine } = entry;
  const look = looks?.lookFor(id);
  const path = look?.picture.kind === 'file' ? look.picture.path : sky;
  const cached = state.lastRead.get(id);
  const time = factory?.refreshedAtMs || cached?.time;
  const age = time ? formatAgeAgo(time, now) : null;
  const status = paused
    ? 'Paused'
    : factory?.staleError
      ? 'Could not read'
      : age
        ? `Read ${age}`
        : 'Not read';
  const rawName = label(name, true);
  const card = factoryCardFrame(t, id, {
    picture: looks
      ? renderSettingsPictureThumb(t, path)
      : (path ? image(path) : div().bg(t.cardBg)).w(88).h(52).flex_none(),
    name: looks ? looks.styleName(rawName, id) : rawName,
    line: label(`${machineNames.get(machine) ?? machine} · ${status}`),
    tooltip: entry.url,
  });
  looks?.decorateCard(t, card, id);
  const repos = (factory?.summary ?? cached?.counts)?.repositories;
  if (repos?.length) card.child(label(repos.join(' · ')));
  const open = state.menu === id;
  card.child(
    row()
      .child(
        action(`registration-check-${id}`, 'Check now', (cx) => state.check(entry, cx), !!paused),
      )
      .child(div().flex_1())
      .child(
        action(
          `registration-more-${id}`,
          open ? 'Close' : 'More',
          (cx) => {
            state.menu = open ? null : id;
            cx.notify();
          },
          false,
          open ? ICONS.chevronUp : ICONS.chevronDown,
        ),
      ),
  );
  if (open) card.child(renderMenu(params));
  const editor = looks?.renderEditor(t, id, width);
  if (editor) card.child(editor);
  return card;
}

function renderMenu({ t, state, entry, machineNames, looks }: RegisteredFactoryCard) {
  const { id, paused, machine } = entry;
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
  const menu = v_flex()
    .id(`registration-menu-${id}`)
    .role('menu')
    .w_full()
    .gap(SPACE.s4)
    .bg(t.panelDenseBg)
    .child(
      command('pause', paused ? 'Resume' : 'Pause', (cx) =>
        state.save({ kind: 'pause', id, paused: !paused }, cx),
      ),
    )
    .child(command('rename', 'Rename', (cx) => state.edit(entry, cx)));
  if (looks) menu.child(command('looks', 'Looks', (cx) => looks.toggleEditor(id, cx)));
  if (machine !== state.machine)
    menu.child(
      command('move', `Use ${machineNames.get(state.machine) ?? 'chosen machine'}`, (cx) =>
        state.save({ kind: 'machine', machine: state.machine, id }, cx),
      ),
    );
  return menu.child(command('remove', 'Remove', (cx) => state.save({ kind: 'remove', id }, cx)));
}
