import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { HEADING_FONT } from '../../../../lib/simian-herdr-ui/skins/tokens.ts';
import { ICONS } from '../../model/assets.ts';
import { formatMachineSummary } from '../../model/format/fleet.ts';
import { formatCountNoun } from '../../model/format/grammar.ts';
import { displayTitle } from '../../ui/display-title.ts';
import { emptyState } from '../../ui/empty.ts';
import { iconWord } from '../../ui/icon-word.ts';
import { ICON_SIZE, SPACE, TEXT_SIZE, type UiTokens } from '../../ui/tokens.ts';
import { universeScene } from './layout.ts';
import { renderMachineCard } from './parts/machine-card.ts';
import {
  renderRemoteHelpersCard,
  renderSystemSummaryCard,
  systemNameLines,
} from './parts/system-card.ts';
import type { UniverseCanvasProps } from './types.ts';

/** Renders the Universe overview scale showing one galaxy card per reported machine. */
export function renderUniverseScale(props: UniverseCanvasProps): NativeElement {
  const { t, snapshot, index } = props;
  const online = snapshot.machines.filter((m) => m.connection === 'connected').length;
  const detail = `${online} of ${formatCountNoun(snapshot.machines.length, 'machine', 'machines')} online`;
  const cards = snapshot.machines.map((machine, idx) =>
    renderMachineCard(props, machine, index.systemsByMachine.get(machine.id) ?? [], idx),
  );
  return buildUniverseScene(t, null, detail, cards, 'Waiting for Herdr to report a machine.');
}

/** Renders the Galaxy scale showing all systems and hosted-elsewhere helpers for one machine. */
export function renderGalaxyScale(props: UniverseCanvasProps): NativeElement {
  const { index, machineId, t } = props;
  const machine = machineId !== null ? index.machineById.get(machineId) : undefined;
  if (!machine) {
    return buildUniverseScene(t, 'Machine', '', [], 'Select a machine in Universe.');
  }
  const systems = index.systemsByMachine.get(machine.id) ?? [];
  const remoteHelpers = index.remoteHelpersByMachine.get(machine.id) ?? [];
  const nameLines = systemNameLines(systems);
  const cards = systems.map((sys) => renderSystemSummaryCard(props, sys, nameLines));
  if (remoteHelpers.length > 0) {
    cards.push(renderRemoteHelpersCard(props, remoteHelpers));
  }
  const subtitle = formatMachineSummary(systems.length, remoteHelpers.length);
  return buildUniverseScene(
    t,
    machine.displayName,
    subtitle,
    cards,
    'No systems reported on this machine.',
  );
}

function buildUniverseScene(
  t: UiTokens,
  title: string | null,
  detail: string,
  cardZones: NativeElement[],
  emptyText: string,
): NativeElement {
  return universeScene(t, {
    titleZone:
      title === null
        ? iconWord({
            icon: ICONS.universe,
            word: displayTitle('UNIVERSE', 15, t.text),
            color: t.text,
            size: ICON_SIZE.xl,
            gap: SPACE.s8,
          })
        : iconWord({
            icon: ICONS.machine,
            word: title,
            color: t.text,
            size: ICON_SIZE.xl,
            gap: SPACE.s8,
          })
            .max_w_full()
            .font_family(HEADING_FONT)
            .text_size(TEXT_SIZE.displaySm),
    detailZone: div()
      .font_family(HEADING_FONT)
      .text_size(TEXT_SIZE.lead)
      .text_color(t.textMuted)
      .child(detail),
    contentZones:
      cardZones.length > 0
        ? cardZones
        : [emptyState(t, { variant: 'inline', tone: 'muted', size: 'md', description: emptyText })],
  });
}
