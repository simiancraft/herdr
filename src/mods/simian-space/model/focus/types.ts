import type { AgentControl } from './roster-controls.ts';
/**
 * Canonical pure types for Simian Space keyboard navigation (Focus Path + Stops).
 * Imports ONLY canonical model types from `../types.ts` (zero `io/` or `ui/` imports).
 */

import type { AboutTargetId } from '../about.ts';
import type { ScanMode, SettingsSection, TopTab } from '../types.ts';

/** What the buttons beside a planet do to its agent. */
export type AgentAction = 'terminal' | 'focus' | 'pin';

type FocusScope = 'shell' | 'narrow-inspector' | 'board-settings' | 'about-modal';

type FocusOrientation = 'single' | 'horizontal' | 'vertical' | 'grid' | 'input';

export type FocusStopId =
  | 'shell:tabs'
  | 'shell:needs-you'
  | 'shell:decisions'
  | 'shell:mode'
  | 'shell:close-overlay'
  | 'shell:back-crumbs'
  | 'shell:scans'
  | 'shell:rail-actions'
  | 'shell:small-map'
  | 'factory:overview'
  | 'planet:place'
  | 'planet:actions'
  | 'planet:moons'
  | 'canvas:agents-roster'
  | 'canvas:agents-controls'
  | 'settings:sections'
  | 'settings:guide'
  | 'settings:data-usage'
  | 'settings:data-memory'
  | 'settings:about-links'
  | 'shell:notice'
  | 'shell:return-to-live'
  | 'shell:footer-events'
  | 'shell:motion'
  | 'shell:about'
  | 'about:close'
  | 'about:home'
  | 'about:github'
  | 'about:x'
  | 'about:kofi';

/** Stable element/entity identifier (never a positional array index). */
export type FocusMemberId = string;

export type FocusTarget =
  | { readonly kind: 'minimap'; readonly key: string }
  | { readonly kind: 'guide-agents'; readonly view: 'context' | 'work' | 'turns' }
  | { readonly kind: 'events-activity' }
  | { readonly kind: 'agents-control'; readonly control: AgentControl }
  | { readonly kind: 'tab'; readonly tab: TopTab }
  | { readonly kind: 'settings-section'; readonly section: SettingsSection }
  | { readonly kind: 'toggle-agent-usage' }
  | { readonly kind: 'retry-save-agent-usage' }
  | { readonly kind: 'measure-script-memory' }
  | { readonly kind: 'needs-you' }
  | { readonly kind: 'decisions' }
  | { readonly kind: 'toggle-demo' }
  | { readonly kind: 'close-overlay' }
  | { readonly kind: 'back' }
  | { readonly kind: 'crumb-all' }
  | { readonly kind: 'crumb-machine'; readonly machineId: string }
  | { readonly kind: 'crumb-system'; readonly systemId: string }
  | { readonly kind: 'scan'; readonly scan: ScanMode }
  | { readonly kind: 'peer-step'; readonly delta: -1 | 1 }
  | { readonly kind: 'select-factory'; readonly factoryId: string }
  | { readonly kind: 'body'; readonly bodyId: string }
  | { readonly kind: 'open-body'; readonly bodyId: string }
  | { readonly kind: 'agent-action'; readonly action: AgentAction; readonly bodyId: string }
  | { readonly kind: 'notice-dismiss' }
  | { readonly kind: 'return-to-live' }
  | { readonly kind: 'replay-event'; readonly eventId: string }
  | { readonly kind: 'motion' }
  | { readonly kind: 'legend' }
  | { readonly kind: 'open-about' }
  | { readonly kind: 'about-close' }
  | { readonly kind: 'about-open-link'; readonly targetId: AboutTargetId };

export interface FocusMember {
  /** Exact DOM/recorded element id in the rendered tree (or virtual-list item key for Agents rows). */
  readonly id: FocusMemberId;
  readonly target: FocusTarget;
  /** Optional 2D grid coordinates for `orientation: 'grid'` stops. */
  readonly grid?: { readonly col: number; readonly row: number };
  /** Disabled controls stay focusable to expose their reason, but never activate. */
  readonly disabled?: boolean;
  /** Full hint/tooltip text exposed on keyboard focus (null when none). */
  readonly hint: string | null;
  /** Optional scroll item index for reveal-on-focus in virtualized or scrollable lists. */
  readonly scrollIndex?: number;
}

export interface FocusStop {
  readonly initialMemberId?: string;
  readonly id: FocusStopId;
  readonly orientation: FocusOrientation;
  readonly members: readonly FocusMember[];
  /** Number of visible rows per page for PageUp / PageDown movement on long lists. */
  readonly pageSize?: number;
}

export interface FocusPath {
  readonly scope: FocusScope;
  /** True for temporary overlays and covering panels; false lets docked maps exit to Herdr. */
  readonly wrapAtEnds: boolean;
  readonly stops: readonly FocusStop[];
}

interface FocusInvoker {
  readonly stopId: FocusStopId;
  readonly memberId: FocusMemberId;
}

/**
 * Keyboard focus state kept beside `NavState` (separate from `selection` and `history`).
 * Uses `ReadonlyMap` (never `Record<string, ...>`) because member/stop keys may derive from outside IDs.
 */
export interface FocusState {
  readonly visible: boolean;
  readonly activeStopId: FocusStopId | null;
  readonly activeMemberId: FocusMemberId | null;
  readonly rememberedByStop: ReadonlyMap<FocusStopId, FocusMemberId>;
  readonly lastOrderByStop: ReadonlyMap<FocusStopId, readonly FocusMemberId[]>;
  readonly invokerStack: readonly FocusInvoker[];
  readonly hintDismissedFor: FocusMemberId | null;
  /**
   * What had the mark is gone, and the mark went on by itself. The next Enter or Space was meant
   * for what is gone, so it does nothing.
   */
  readonly displaced: boolean;
}

/** The hint line above the footer: drawn, or only its place, as high as `text` makes it. */
export interface FocusHintLine {
  readonly text: string;
  readonly shown: boolean;
}

export type FocusAction =
  | { readonly type: 'enter-keyboard'; readonly defaultTab: TopTab }
  | { readonly type: 'tab-next'; readonly defaultTab?: TopTab }
  | { readonly type: 'tab-prev'; readonly defaultTab?: TopTab }
  | {
      readonly type: 'arrow';
      readonly direction: 'up' | 'down' | 'left' | 'right';
      readonly defaultTab?: TopTab;
    }
  | { readonly type: 'home'; readonly defaultTab?: TopTab }
  | { readonly type: 'end'; readonly defaultTab?: TopTab }
  | { readonly type: 'page'; readonly direction: 'up' | 'down'; readonly defaultTab?: TopTab }
  | { readonly type: 'activate'; readonly isHeld: boolean }
  | { readonly type: 'escape-hint' }
  | {
      readonly type: 'pointer-adopt';
      readonly stopId: FocusStopId;
      readonly memberId: FocusMemberId;
    }
  | { readonly type: 'hide-mark' }
  | { readonly type: 'sync-tab'; readonly tab: TopTab }
  | {
      readonly type: 'enter-modal';
      readonly invoker: { readonly stopId: FocusStopId; readonly memberId: FocusMemberId };
      readonly initialStopId: FocusStopId;
      readonly initialMemberId: FocusMemberId;
      readonly visible: boolean;
    }
  | { readonly type: 'exit-modal'; readonly visible: boolean }
  | { readonly type: 'focus-stop'; readonly stopId: FocusStopId }
  | { readonly type: 'reconcile' };

export type FocusEffect =
  | { readonly kind: 'none' }
  | { readonly kind: 'leave-host'; readonly direction: 'next' | 'prev' }
  | { readonly kind: 'activate'; readonly target: FocusTarget }
  | { readonly kind: 'reveal'; readonly stopId: FocusStopId; readonly scrollIndex: number };

export interface FocusReduceResult {
  readonly state: FocusState;
  readonly effect: FocusEffect;
}
