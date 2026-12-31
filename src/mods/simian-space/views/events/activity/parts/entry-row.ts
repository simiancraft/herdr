import { div, type NativeElement } from 'gpui-kit';
import type { KitRenderContext } from '../../../../../../lib/simian-herdr-ui/adapter/render-part.ts';
import { renderButton } from '../../../../../../lib/simian-herdr-ui/components/button/button.ts';
import {
  type LaneSwatch,
  renderLaneChartSwatch,
} from '../../../../../../lib/simian-herdr-ui/components/lane-chart/lane-chart.ts';
import { renderListItem } from '../../../../../../lib/simian-herdr-ui/components/list-item/list-item.ts';
import type { ActionAvailability } from '../../../../model/actions.ts';
import type { ActivityEntry } from '../../../../model/activity/types.ts';
import { ICONS } from '../../../../model/assets.ts';
import { formatEntryText } from '../../../../model/format/activity.ts';
import { formatClock } from '../../../../model/format/time.ts';
import type { UiTokens } from '../../../../ui/tokens.ts';
import { entryLayout } from '../layout.ts';

export interface EntryActions {
  readonly openAgent: (bodyId: string) => void;
  readonly openFactory: (factoryId: string) => void;
  readonly openUrl: (url: string) => void;
  /** Whether a page can be opened from here, and what to say about it. */
  readonly pageAction: (url: string) => ActionAvailability;
}

export interface EntryRowProps {
  readonly t: UiTokens;
  readonly kit: KitRenderContext;
  readonly entry: ActivityEntry;
  /** How many of its turns are shown. */
  readonly count: number;
  readonly nowMs: number;
  readonly timeWidth: number;
  /** Buttons are an icon with a tooltip. */
  readonly isShort: boolean;
  readonly selected: boolean;
  readonly actions: EntryActions;
}

interface EntryButton {
  readonly label: string;
  readonly icon: string;
  readonly tooltip: string;
  readonly press: (() => void) | null;
}

/** One line of what happened: when, who, what, and the way there. */
export function renderEntryRow(props: EntryRowProps): NativeElement {
  const { t, kit, entry, count, nowMs, actions } = props;
  const text = formatEntryText(entry, count, nowMs);
  const button = entryButton(entry, actions);
  const open = openInside(entry, actions);
  const id = `activity-entry-${entry.key}`;
  return entryLayout({
    t,
    timeWidth: props.timeWidth,
    timeZone: div().child(entryTime(entry)),
    itemZone: renderListItem(kit, {
      id,
      title: entryTitle(entry),
      subtitle: text,
      tooltip: text,
      density: 'compact',
      selected: props.selected,
      interactive: open !== null,
      glyphZone: renderLaneChartSwatch(kit, `${id}-swatch`, entrySwatch(entry)),
      trailingActionZone:
        button === null
          ? null
          : renderButton(kit, {
              id: `${id}-open`,
              size: 'sm',
              leadingIcon: button.icon,
              ...(props.isShort ? {} : { label: button.label }),
              ariaLabel: `${button.label}: ${entryTitle(entry)}`,
              tooltip: button.tooltip,
              disabled: button.press === null,
              ...(button.press !== null ? { onPress: button.press } : {}),
            }),
      ...(open !== null ? { onPress: open } : {}),
    }),
  });
}

function entryTitle(entry: ActivityEntry): string {
  return 'laneKey' in entry ? entry.label : entry.factoryName;
}

function entryTime(entry: ActivityEntry): string {
  if (entry.kind === 'request' && entry.waitingSinceMs === null) return 'Now';
  return formatClock(entry.atMs);
}

function entrySwatch(entry: ActivityEntry): LaneSwatch {
  switch (entry.kind) {
    case 'request':
      return { kind: 'stretch', tone: 'alert' };
    case 'turns':
      return { kind: 'moment', shape: entry.readAfterwards ? 'ring' : 'dot' };
    case 'merged-pull-request':
      return { kind: 'moment', shape: 'diamond' };
    case 'closed-issue':
      return { kind: 'moment', shape: 'dot', tone: 'neutral' };
  }
}

function entryButton(entry: ActivityEntry, actions: EntryActions): EntryButton | null {
  const { target } = entry;
  switch (target.kind) {
    case 'agent': {
      const { bodyId } = target;
      if (bodyId === null) return null;
      const press = () => actions.openAgent(bodyId);
      return entry.kind === 'request'
        ? { label: 'Review', icon: ICONS.attention, tooltip: 'Open the request', press }
        : { label: 'Agent', icon: ICONS.agents, tooltip: 'Open this agent', press };
    }
    case 'factory': {
      const { factoryId } = target;
      const press = () => actions.openFactory(factoryId);
      return { label: 'Factory', icon: ICONS.factory, tooltip: 'Open this factory', press };
    }
    case 'url': {
      const { url } = target;
      const action = actions.pageAction(url);
      const what = entry.kind === 'closed-issue' ? 'issue' : 'pull request';
      return {
        label: 'Open',
        icon: ICONS.brandGithub,
        tooltip: action.available ? `Open this ${what} on GitHub` : action.reason,
        press: action.available ? () => actions.openUrl(url) : null,
      };
    }
  }
}

// A press on the line itself stays in Simian Space.
function openInside(entry: ActivityEntry, actions: EntryActions): (() => void) | null {
  if ('factoryId' in entry) return () => actions.openFactory(entry.factoryId);
  const { target } = entry;
  if (target.kind !== 'agent' || target.bodyId === null) return null;
  const { bodyId } = target;
  return () => actions.openAgent(bodyId);
}
