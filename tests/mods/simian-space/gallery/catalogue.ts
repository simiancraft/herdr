/**
 * Central primitive gallery catalogue for Simian Space.
 *
 * Every Tier 1 (`ui/`, excluding `ui/tokens.ts`) and Tier 2 (`bodies/`, `marks/`) primitive file
 * has a one-to-one entry here exercising its visual variants and axes with fictional fixtures.
 */

import type { WorldPictures } from '../../../../src/mods/simian-space/bodies/spatial.ts';
import {
  ART,
  ICONS,
  planetArtPath,
  planetThumbPath,
} from '../../../../src/mods/simian-space/model/assets.ts';
import type {
  GeneratedBodyPixelPaths,
  GeneratedBodySpec,
} from '../../../../src/mods/simian-space/model/body/spec.ts';
import type {
  AgentStatus,
  BlockedKind,
  Body,
  Card,
} from '../../../../src/mods/simian-space/model/types.ts';
import { installKitStandin, makeFakeInputState, type RecordedNode } from '../kit-standin.ts';
import type { GalleryElement, GalleryTokens, PrimitiveGalleryEntry } from './types.ts';

await installKitStandin();

const { div } = (await import('gpui-kit' as string)) as {
  div: () => GalleryElement;
};

type TokenFn = (tokens: GalleryTokens, options: Record<string, unknown>) => RecordedNode;
type OptionsOnlyFn = (options: Record<string, unknown>) => RecordedNode;

// Tier 1: ui/ primitives (literal dynamic imports so static analysis traces every file)
const { accordion } = (await import(
  '../../../../src/mods/simian-space/ui/accordion.ts'
)) as unknown as { accordion: TokenFn };
const { alert } = (await import('../../../../src/mods/simian-space/ui/alert.ts')) as unknown as {
  alert: TokenFn;
};
const { badge } = (await import('../../../../src/mods/simian-space/ui/badge.ts')) as unknown as {
  badge: TokenFn;
};
const { breadcrumb } = (await import(
  '../../../../src/mods/simian-space/ui/breadcrumb.ts'
)) as unknown as { breadcrumb: TokenFn };
const { button } = (await import('../../../../src/mods/simian-space/ui/button.ts')) as unknown as {
  button: TokenFn;
};
const { card } = (await import('../../../../src/mods/simian-space/ui/card.ts')) as unknown as {
  card: TokenFn;
};
const { dialog } = (await import('../../../../src/mods/simian-space/ui/dialog.ts')) as unknown as {
  dialog: TokenFn;
};
const { disclosureToggle } = (await import(
  '../../../../src/mods/simian-space/ui/disclosure.ts'
)) as unknown as { disclosureToggle: TokenFn };
const { dot } = (await import('../../../../src/mods/simian-space/ui/dot.ts')) as unknown as {
  dot: TokenFn;
};
const { emptyState } = (await import(
  '../../../../src/mods/simian-space/ui/empty.ts'
)) as unknown as { emptyState: TokenFn };
const { applyKeyboardFocusMark } = (await import(
  '../../../../src/mods/simian-space/ui/focus.ts'
)) as unknown as {
  applyKeyboardFocusMark: <E extends RecordedNode>(
    el: E,
    tokens: GalleryTokens,
    focused: boolean,
    ariaRole?: string,
  ) => E;
};
const { textInput } = (await import(
  '../../../../src/mods/simian-space/ui/input.ts'
)) as unknown as { textInput: TokenFn };
const { labelValue } = (await import(
  '../../../../src/mods/simian-space/ui/label-value.ts'
)) as unknown as { labelValue: TokenFn };
const { listItem } = (await import(
  '../../../../src/mods/simian-space/ui/list-item.ts'
)) as unknown as { listItem: TokenFn };
const { panel } = (await import('../../../../src/mods/simian-space/ui/panel.ts')) as unknown as {
  panel: TokenFn;
};
const { segmentedProgress } = (await import(
  '../../../../src/mods/simian-space/ui/progress.ts'
)) as unknown as { segmentedProgress: TokenFn };
const { scrollArea } = (await import(
  '../../../../src/mods/simian-space/ui/scroll-area.ts'
)) as unknown as { scrollArea: OptionsOnlyFn };
const { displayTitle } = (await import(
  '../../../../src/mods/simian-space/ui/display-title.ts'
)) as unknown as { displayTitle: (label: string, height: number, color: string) => RecordedNode };
const { sectionEyebrow } = (await import(
  '../../../../src/mods/simian-space/ui/section.ts'
)) as unknown as {
  sectionEyebrow: (
    tokens: GalleryTokens,
    title: string,
    trailingZone?: string | RecordedNode,
  ) => RecordedNode;
};
const { separator } = (await import(
  '../../../../src/mods/simian-space/ui/separator.ts'
)) as unknown as {
  separator: (
    tokens: GalleryTokens,
    options?: { orientation?: 'horizontal' | 'vertical'; tone?: 'hairline' | 'strong' },
  ) => RecordedNode;
};
const { numericStepper } = (await import(
  '../../../../src/mods/simian-space/ui/stepper.ts'
)) as unknown as { numericStepper: TokenFn };
const { tabs } = (await import('../../../../src/mods/simian-space/ui/tabs.ts')) as unknown as {
  tabs: TokenFn;
};
const { tailLine } = (await import('../../../../src/mods/simian-space/ui/text.ts')) as unknown as {
  tailLine: (
    tokens: GalleryTokens,
    text: string,
    options?: { id?: string; tooltip?: string; size?: number; color?: string },
  ) => RecordedNode;
};
const { toggleChip } = (await import(
  '../../../../src/mods/simian-space/ui/toggle.ts'
)) as unknown as { toggleChip: TokenFn };
const { virtualList } = (await import(
  '../../../../src/mods/simian-space/ui/virtual-list.ts'
)) as unknown as { virtualList: OptionsOnlyFn };

// Tier 2: bodies/ primitives
const { drawWorld } = (await import(
  '../../../../src/mods/simian-space/bodies/spatial.ts'
)) as unknown as {
  drawWorld: (
    worlds: WorldPictures,
    body: Body,
    size: number,
    tokens: GalleryTokens,
    zone: string,
    animated: boolean,
  ) => RecordedNode;
};
const { closeOrbit } = (await import(
  '../../../../src/mods/simian-space/bodies/close-orbit.ts'
)) as unknown as {
  closeOrbit: (
    tokens: GalleryTokens,
    body: Body,
    moons: readonly Body[],
    size: number,
    pictures: {
      planet: (body: Body, size: number) => RecordedNode;
      phase: (body: Body) => number;
    },
    select: () => void,
    zone: string,
  ) => RecordedNode;
};
const { galaxyBody } = (await import(
  '../../../../src/mods/simian-space/bodies/galaxy.ts'
)) as unknown as { galaxyBody: TokenFn };
const { generatedBody } = (await import(
  '../../../../src/mods/simian-space/bodies/generated-body.ts'
)) as unknown as {
  generatedBody: (
    tokens: GalleryTokens,
    spec: GeneratedBodySpec,
    options: {
      pixels: GeneratedBodyPixelPaths | null;
      animateClouds?: boolean;
      pulseGlow?: boolean;
      id?: string;
    },
  ) => RecordedNode;
};
const { moonBody } = (await import(
  '../../../../src/mods/simian-space/bodies/moon.ts'
)) as unknown as { moonBody: TokenFn };
const { orbitalRing } = (await import(
  '../../../../src/mods/simian-space/bodies/orbital.ts'
)) as unknown as { orbitalRing: TokenFn };
const { planetBody } = (await import(
  '../../../../src/mods/simian-space/bodies/planet.ts'
)) as unknown as { planetBody: TokenFn };
const { planetVisual } = (await import(
  '../../../../src/mods/simian-space/bodies/planet-visual.ts'
)) as unknown as {
  planetVisual: (
    tokens: GalleryTokens,
    planet: Body,
    options: {
      scale: 'card' | 'zoom';
      selected: boolean;
      reducedMotion: boolean;
      blockedMoons: readonly Body[];
      blockedMoonsLastKnown?: boolean;
      isMoonWaiting: (moon: Body) => boolean;
      moonWaitingCount?: (moon: Body) => number;
      moons?: readonly Body[];
      totalMoons: number;
      directMoons?: number;
      selectedMoonId?: string | null;
      frameSize?: number;
      onSelectMoon?: (moonId: string, cx: unknown) => void;
    },
  ) => RecordedNode;
};
const { contextMeter } = (await import(
  '../../../../src/mods/simian-space/marks/context-meter.ts'
)) as unknown as {
  contextMeter: (
    tokens: GalleryTokens,
    used: number | null,
    capacity: number | null,
    compact?: boolean,
  ) => RecordedNode;
};
const { issueGlyphChip } = (await import(
  '../../../../src/mods/simian-space/marks/issue-chip.ts'
)) as unknown as {
  issueGlyphChip: (
    tokens: GalleryTokens,
    issue: Card,
    options: {
      variant?: 'chip' | 'inline';
      highlighted: boolean;
      dimmed: boolean;
      selected: boolean;
      ambiguousNumbers?: ReadonlySet<number>;
      onClick: (cx: unknown) => void;
    },
  ) => RecordedNode;
};
const { requestKindBadge } = (await import(
  '../../../../src/mods/simian-space/marks/request-kind-badge.ts'
)) as unknown as {
  requestKindBadge: (tokens: GalleryTokens, kind: BlockedKind) => RecordedNode;
};
const { statusBadge } = (await import(
  '../../../../src/mods/simian-space/marks/status-badge.ts'
)) as unknown as {
  statusBadge: (
    tokens: GalleryTokens,
    status: AgentStatus,
    options?: { compact?: boolean; suffix?: string; tooltip?: string; lastKnown?: boolean },
  ) => RecordedNode;
};

const noop = () => {};

function makeGalleryCard(overrides: Partial<Card> & { id: string; number: number | null }): Card {
  return {
    itemType: 'issue',
    repository: 'example-org/example-repo',
    title: 'Sample gallery card',
    kind: 'feature',
    kindSource: 'label',
    stationId: 'station-work',
    trackerState: 'open',
    discrepancy: null,
    flag: null,
    isParent: false,
    parentRepository: null,
    parentNumber: null,
    childKeys: [],
    childrenReported: 0,
    blockedByKeys: [],
    blockedByTotal: 0,
    waitReason: null,
    placedAtMs: 1_760_000_000_000,
    seatLabel: null,
    bodyId: null,
    worktreePath: null,
    prNumber: null,
    prUrl: null,
    url: null,
    latestEvidence: null,
    ...overrides,
  };
}

function makeGalleryBody(overrides: Partial<Body> & { id: string; label: string }): Body {
  return {
    address: 't10',
    machineId: 'machine-alpha',
    machineName: 'Node Alpha',
    placedMachineId: 'machine-alpha',
    systemId: 'system-alpha',
    systemName: 'Workspace Alpha',
    ownSpaceName: null,
    paneId: 'pane-1',
    role: 'planet',
    parentId: null,
    rootPlanetId: overrides.id,
    labelKind: 'name',
    title: overrides.label,
    software: 'claude',
    modelName: 'example-model',
    modelSource: 'reported',
    modelSizeLabel: 'medium',
    sizeBand: 'medium',
    account: null,
    accountInferred: false,
    status: 'working',
    sinceMs: 1_760_000_000_000,
    sinceSource: 'agent',
    pinned: false,
    focused: false,
    unreadCompletion: false,
    currentTask: 'Running verification checks',
    lastAction: null,
    lastActionAtMs: null,
    blockedKind: null,
    blockedRequest: null,
    rateLabel: null,
    intensity: null,
    contextUsed: 96_000,
    contextCapacity: 200_000,
    cwd: '/work/example-org/example-repo',
    branch: 'main',
    workstationId: null,
    cardKey: null,
    cardNumber: null,
    cardTitle: null,
    factoryId: null,
    moonIds: [],
    processes: [],
    history: [],
    ...overrides,
  };
}

const sampleFeatureCard = makeGalleryCard({ id: 'card-feature', number: 101, kind: 'feature' });
const sampleFixCard = makeGalleryCard({ id: 'card-fix', number: 102, kind: 'fix' });
const sampleParentCard = makeGalleryCard({
  id: 'card-parent',
  number: 103,
  kind: 'refactor',
  isParent: true,
});
const sampleDiscrepancyCard = makeGalleryCard({
  id: 'card-discrepancy',
  number: 104,
  kind: 'test',
  trackerState: 'closed',
  discrepancy: 'Closed in tracker while active on board',
});
const sampleFlaggedCard = makeGalleryCard({
  id: 'card-flagged',
  number: 105,
  kind: 'docs',
  flag: 'decision',
});

const workingPlanet = makeGalleryBody({
  id: 'body-planet-working',
  label: 'Navigator',
  status: 'working',
  sizeBand: 'medium',
});
const blockedPlanet = makeGalleryBody({
  id: 'body-planet-blocked',
  label: 'Builder',
  status: 'blocked',
  blockedKind: 'permission',
  blockedRequest: 'Approve workspace step',
  sizeBand: 'large',
  moonIds: ['body-moon-working', 'body-moon-blocked'],
});
const errorPlanet = makeGalleryBody({
  id: 'body-planet-error',
  label: 'Verifier',
  status: 'error',
  sizeBand: 'small',
});
const workingMoon = makeGalleryBody({
  id: 'body-moon-working',
  label: 'Helper Alpha',
  role: 'moon',
  parentId: blockedPlanet.id,
  rootPlanetId: blockedPlanet.id,
  status: 'working',
});
const blockedMoon = makeGalleryBody({
  id: 'body-moon-blocked',
  label: 'Helper Beta',
  role: 'moon',
  parentId: blockedPlanet.id,
  rootPlanetId: blockedPlanet.id,
  status: 'blocked',
  blockedKind: 'question',
  blockedRequest: 'Confirm target path',
});
const errorMoon = makeGalleryBody({
  id: 'body-moon-error',
  label: 'Helper Gamma',
  role: 'moon',
  parentId: blockedPlanet.id,
  rootPlanetId: blockedPlanet.id,
  status: 'error',
});

const galleryWorlds: WorldPictures = { lookup: (body) => ({ path: planetArtPath(body.id) }) };

function galleryOrbit(tokens: GalleryTokens, body: Body, moons: readonly Body[]) {
  return closeOrbit(
    tokens,
    body,
    moons,
    180,
    {
      planet: (target, size) => drawWorld(galleryWorlds, target, size, tokens, 'gallery', false),
      phase: () => 0,
    },
    noop,
    'gallery',
  );
}

const sampleVirtualItems = ['alpha', 'beta', 'gamma'] as const;

export const PRIMITIVE_GALLERY: readonly PrimitiveGalleryEntry[] = [
  // Tier 1: ui/
  {
    file: 'ui/accordion.ts',
    tier: 'ui',
    name: 'accordion',
    variants: [
      {
        label: 'collapsed neutral',
        render: (tokens) =>
          accordion(tokens, {
            id: 'gal-acc-collapsed',
            headerId: 'gal-acc-collapsed-hdr',
            expanded: false,
            headerZone: div().child('Delivery phase'),
            contentZone: div().child('Hidden body'),
            onToggle: noop,
          }),
      },
      {
        label: 'expanded decision with trailing zone',
        render: (tokens) =>
          accordion(tokens, {
            id: 'gal-acc-expanded',
            headerId: 'gal-acc-expanded-hdr',
            expanded: true,
            tone: 'amber',
            surface: 'card',
            headerZone: div().child('Review gates'),
            trailingZone: div().child('3 open'),
            contentZone: div().child('Station queue body'),
            focused: true,
            onToggle: noop,
          }),
      },
      {
        label: 'disabled borderless',
        render: (tokens) =>
          accordion(tokens, {
            headerId: 'gal-acc-disabled-hdr',
            expanded: false,
            bordered: false,
            indicator: 'none',
            disabled: true,
            headerZone: div().child('Archived phase'),
            onToggle: noop,
          }),
      },
    ],
  },
  {
    file: 'ui/alert.ts',
    tier: 'ui',
    name: 'alert',
    variants: [
      {
        label: 'card neutral',
        render: (tokens) =>
          alert(tokens, {
            id: 'gal-alert-card',
            tone: 'neutral',
            variant: 'card',
            titleZone: div().child('Cached snapshot'),
            contentZone: div().child('Showing the last recorded state while refreshing.'),
          }),
      },
      {
        label: 'strip error with action',
        render: (tokens) =>
          alert(tokens, {
            id: 'gal-alert-strip',
            tone: 'danger',
            variant: 'strip',
            glyph: '×',
            contentZone: div().child('This terminal is no longer running.'),
            actionZone: div().child('Dismiss'),
          }),
      },
      {
        label: 'accent-left attention interactive',
        render: (tokens) =>
          alert(tokens, {
            id: 'gal-alert-attention',
            tone: 'attention',
            variant: 'accent-left',
            icon: ICONS.attention,
            titleZone: div().child('Approval requested'),
            contentZone: div().child('Confirm command execution in workspace.'),
            focused: true,
            onClick: noop,
          }),
      },
    ],
  },
  {
    file: 'ui/badge.ts',
    tier: 'ui',
    name: 'badge',
    variants: [
      {
        label: 'subtle success with glyph',
        render: (tokens) =>
          badge(tokens, {
            tone: 'success',
            variant: 'subtle',
            size: 'sm',
            glyph: '◈',
            label: 'Working',
          }),
      },
      {
        label: 'outline warning with secondary label',
        render: (tokens) =>
          badge(tokens, {
            tone: 'warning',
            variant: 'outline',
            size: 'md',
            glyph: '!',
            label: 'Needs you',
            secondaryLabel: 'Last known',
          }),
      },
      {
        label: 'solid cyan compact',
        render: (tokens) =>
          badge(tokens, {
            tone: 'cyan',
            variant: 'solid',
            size: 'xs',
            label: 'DEMO',
          }),
      },
      {
        label: 'chip selected focused',
        render: (tokens) =>
          badge(tokens, {
            id: 'gal-badge-chip',
            tone: 'gold',
            variant: 'chip',
            glyph: '◆',
            label: 'Parent',
            trailingGlyph: '⑂',
            selected: true,
            focused: true,
            tooltip: 'Filter issue family',
            onClick: noop,
          }),
      },
    ],
  },
  {
    file: 'ui/breadcrumb.ts',
    tier: 'ui',
    name: 'breadcrumb',
    variants: [
      {
        label: 'medium trail with current crumb',
        render: (tokens) =>
          breadcrumb(tokens, {
            id: 'gal-crumb-md',
            size: 'md',
            items: [
              { id: 'c-all', label: 'All', onClick: noop },
              { id: 'c-host', label: 'Node Alpha', onClick: noop },
              { id: 'c-sys', label: 'Workspace Alpha', current: true },
            ],
          }),
      },
      {
        label: 'small trail with focused and disabled crumbs',
        render: (tokens) =>
          breadcrumb(tokens, {
            id: 'gal-crumb-sm',
            size: 'sm',
            separator: '›',
            items: [
              { id: 'c-root', label: 'All', focused: true, onClick: noop },
              { id: 'c-disabled', label: 'Unavailable Host', disabled: true, onClick: noop },
              { id: 'c-leaf', label: 'Builder', shrinkable: true, current: true },
            ],
          }),
      },
    ],
  },
  {
    file: 'ui/button.ts',
    tier: 'ui',
    name: 'button',
    variants: [
      {
        label: 'default medium',
        render: (tokens) =>
          button(tokens, {
            id: 'gal-btn-default',
            label: 'Refresh',
            tone: 'default',
            onClick: noop,
          }),
      },
      {
        label: 'accent selected fill',
        render: (tokens) =>
          button(tokens, {
            id: 'gal-btn-accent',
            label: 'Live',
            icon: ICONS.live,
            tone: 'accent',
            layout: 'fill',
            selected: true,
            onClick: noop,
          }),
      },
      {
        label: 'attention small with trailing zone',
        render: (tokens) =>
          button(tokens, {
            id: 'gal-btn-attention',
            label: 'Needs you',
            tone: 'attention',
            size: 'sm',
            trailingZone: div().child('3'),
            onClick: noop,
          }),
      },
      {
        label: 'icon danger focused',
        render: (tokens) =>
          button(tokens, {
            id: 'gal-btn-icon',
            icon: ICONS.close,
            tone: 'danger',
            size: 'icon',
            focused: true,
            tooltip: 'Close panel',
            onClick: noop,
          }),
      },
      {
        label: 'quiet disabled',
        render: (tokens) =>
          button(tokens, {
            id: 'gal-btn-disabled',
            label: 'Back',
            icon: ICONS.back,
            tone: 'quiet',
            size: 'xs',
            disabled: true,
            onClick: noop,
          }),
      },
      {
        label: 'action variant with icon and danger',
        render: (tokens) =>
          button(tokens, {
            variant: 'action',
            id: 'gal-act-danger',
            label: 'Assist',
            icon: ICONS.assist,
            danger: true,
            tooltip: 'Respond to blocked agent',
            onClick: noop,
          }),
      },
      {
        label: 'action variant active',
        render: (tokens) =>
          button(tokens, {
            variant: 'action',
            id: 'gal-act-active',
            label: 'Pinned',
            icon: ICONS.pin,
            active: true,
            onClick: noop,
          }),
      },
    ],
  },
  {
    file: 'ui/card.ts',
    tier: 'ui',
    name: 'card',
    variants: [
      {
        label: 'default panel card',
        render: (tokens) =>
          card(tokens, {
            id: 'gal-card-default',
            surface: 'panel',
            headerZone: div().child('Workspace Alpha'),
            contentZone: div().child('3 working agents'),
            onClick: noop,
          }),
      },
      {
        label: 'selected accent-bar card with action zone',
        render: (tokens) =>
          card(tokens, {
            id: 'gal-card-selected',
            surface: 'card',
            tone: 'warning',
            accentBar: true,
            padding: 'sm',
            selected: true,
            focused: true,
            headerZone: div().child('Builder'),
            contentZone: div().child('Approve workspace step'),
            footerZone: div().child('2m waiting'),
            actionZone: div().child('Assist'),
            onClick: noop,
          }),
      },
      {
        label: 'dimmed disabled scrim card',
        render: (tokens) =>
          card(tokens, {
            id: 'gal-card-dimmed',
            surface: 'scrim',
            tone: 'slate',
            dimmed: true,
            disabled: true,
            contentZone: div().child('Unavailable host'),
            tooltip: 'Host unreachable',
          }),
      },
    ],
  },
  {
    file: 'ui/dialog.ts',
    tier: 'ui',
    name: 'dialog',
    variants: [
      {
        label: 'resting modal plate',
        render: (tokens) =>
          dialog(tokens, {
            id: 'gal-dialog-rest',
            title: 'Dialog title',
            closeId: 'gal-dialog-close',
            closeIcon: ICONS.close,
            closeLabel: 'Close dialog',
            width: 360,
            bodyZone: div().child('Dialog body content'),
            onClose: noop,
          }),
      },
      {
        label: 'focused close and bounded body scroll',
        render: (tokens) =>
          dialog(tokens, {
            id: 'gal-dialog-focused',
            title: 'Scrollable dialog',
            closeId: 'gal-dialog-focused-close',
            closeIcon: ICONS.close,
            closeLabel: 'Close dialog',
            closeFocused: true,
            width: 320,
            maxBodyHeight: 180,
            bodyZone: div().child('Compact scrollable content'),
            onClose: noop,
          }),
      },
    ],
  },
  {
    file: 'ui/disclosure.ts',
    tier: 'ui',
    name: 'disclosureToggle',
    variants: [
      {
        label: 'button collapsed with chevron',
        render: (tokens) =>
          disclosureToggle(tokens, {
            id: 'gal-disc-btn',
            label: '+4 more',
            expanded: false,
            variant: 'button',
            tone: 'link',
            showChevron: true,
            onToggle: noop,
          }),
      },
      {
        label: 'inline expanded cyan focused',
        render: (tokens) =>
          disclosureToggle(tokens, {
            id: 'gal-disc-inline',
            label: 'Show less',
            expanded: true,
            variant: 'inline',
            tone: 'cyan',
            focused: true,
            onToggle: noop,
          }),
      },
      {
        label: 'block disabled',
        render: (tokens) =>
          disclosureToggle(tokens, {
            id: 'gal-disc-block',
            label: 'Show all',
            expanded: false,
            variant: 'block',
            tone: 'neutral',
            disabled: true,
            onToggle: noop,
          }),
      },
    ],
  },
  {
    file: 'ui/dot.ts',
    tier: 'ui',
    name: 'dot',
    variants: [
      {
        label: 'solid success small',
        render: (tokens) => dot(tokens, { tone: 'success', size: 'sm' }),
      },
      {
        label: 'solid warning medium with tooltip',
        render: (tokens) =>
          dot(tokens, {
            id: 'gal-dot-blocked',
            tone: 'warning',
            size: 'md',
            tooltip: 'Waiting for input',
          }),
      },
      {
        label: 'hollow idle extra-small',
        render: (tokens) => dot(tokens, { tone: 'idle', size: 'xs', hollow: true }),
      },
    ],
  },
  {
    file: 'ui/empty.ts',
    tier: 'ui',
    name: 'emptyState',
    variants: [
      {
        label: 'card with action zone',
        render: (tokens) =>
          emptyState(tokens, {
            id: 'gal-empty-card',
            variant: 'card',
            eyebrow: 'FACTORY',
            title: 'No board configured',
            description: 'Connect a GitHub Project URL to inspect stations.',
            actionZone: div().child('Configure board'),
          }),
      },
      {
        label: 'panel danger tone',
        render: (tokens) =>
          emptyState(tokens, {
            variant: 'panel',
            tone: 'danger',
            size: 'sm',
            title: 'Board unavailable',
            description: 'Could not reach the configured host.',
          }),
      },
      {
        label: 'inline dim',
        render: (tokens) =>
          emptyState(tokens, {
            variant: 'inline',
            tone: 'dim',
            size: 'xs',
            description: 'No task reported',
          }),
      },
    ],
  },
  {
    file: 'ui/focus.ts',
    tier: 'ui',
    name: 'applyKeyboardFocusMark',
    variants: [
      {
        label: 'unfocused',
        render: (tokens) =>
          applyKeyboardFocusMark(div().child('Unfocused control'), tokens, false, 'button'),
      },
      {
        label: 'focused button',
        render: (tokens) =>
          applyKeyboardFocusMark(div().child('Focused button'), tokens, true, 'button'),
      },
      {
        label: 'focused list item',
        render: (tokens) =>
          applyKeyboardFocusMark(div().child('Focused list row'), tokens, true, 'list_item'),
      },
    ],
  },
  {
    file: 'ui/input.ts',
    tier: 'ui',
    name: 'textInput',
    variants: [
      {
        label: 'default medium with leading and trailing zones',
        render: (tokens) =>
          textInput(tokens, {
            id: 'gal-input-default',
            state: makeFakeInputState({ placeholder: 'Search workspace...' }),
            size: 'md',
            leadingZone: div().child('⌕'),
            trailingZone: div().child('Clear'),
          }),
      },
      {
        label: 'invalid small focused',
        render: (tokens) =>
          textInput(tokens, {
            id: 'gal-input-invalid',
            state: makeFakeInputState({ placeholder: 'Board URL...' }),
            size: 'sm',
            tone: 'invalid',
            focused: true,
            tooltip: 'Enter a valid GitHub project URL',
          }),
      },
      {
        label: 'disabled',
        render: (tokens) =>
          textInput(tokens, {
            id: 'gal-input-disabled',
            state: makeFakeInputState({ placeholder: 'Disabled input' }),
            disabled: true,
          }),
      },
    ],
  },
  {
    file: 'ui/label-value.ts',
    tier: 'ui',
    name: 'labelValue',
    variants: [
      {
        label: 'default end-truncated',
        render: (tokens) =>
          labelValue(tokens, {
            id: 'gal-lv-default',
            label: 'Software',
            value: 'claude',
            tone: 'neutral',
          }),
      },
      {
        label: 'start-truncated path',
        render: (tokens) =>
          labelValue(tokens, {
            label: 'Worktree',
            value: '/work/example-org/project/trees/feature',
            truncate: 'start',
            tone: 'link',
          }),
      },
      {
        label: 'custom value zone',
        render: (tokens) =>
          labelValue(tokens, {
            label: 'Status',
            valueZone: div().child('Connected'),
          }),
      },
      {
        label: 'metric variant with secondary qualifier',
        render: (tokens) =>
          labelValue(tokens, {
            variant: 'metric',
            id: 'gal-metric-secondary',
            glyph: '●',
            value: '18',
            label: 'completed',
            accent: tokens.done,
            secondary: 'last 15m',
          }),
      },
    ],
  },
  {
    file: 'ui/list-item.ts',
    tier: 'ui',
    name: 'listItem',
    variants: [
      {
        label: 'compact row',
        render: (tokens) =>
          listItem(tokens, {
            id: 'gal-li-compact',
            kind: 'compact',
            surface: 'plain',
            leadingZone: div().child('◈'),
            titleZone: div().child('Navigator'),
            metaZone: div().child('2m'),
            onClick: noop,
          }),
      },
      {
        label: 'default selected with accent bar and trailing action',
        render: (tokens) =>
          listItem(tokens, {
            id: 'gal-li-default',
            kind: 'default',
            tone: 'warning',
            accentBar: true,
            selected: true,
            focused: true,
            leadingZone: div().child('!'),
            titleZone: div().child('Builder'),
            subtitleZone: div().child('Approve workspace step'),
            trailingZone: div().child('Assist'),
            onClick: noop,
          }),
      },
      {
        label: 'card row dimmed disabled',
        render: (tokens) =>
          listItem(tokens, {
            id: 'gal-li-card',
            kind: 'card',
            tone: 'slate',
            surface: 'tinted',
            dimmed: true,
            disabled: true,
            titleZone: div().child('Parked station'),
            metaZone: div().child('0 cards'),
            subtitleZone: div().child('Awaiting handoff'),
            tooltip: 'Station paused',
          }),
      },
    ],
  },
  {
    file: 'ui/panel.ts',
    tier: 'ui',
    name: 'panel',
    variants: [
      {
        label: 'default panel surface',
        render: (tokens) =>
          panel(tokens, {
            id: 'gal-panel-default',
            surface: 'panel',
            headerZone: div().child('Summary'),
            contentZone: div().child('4 hosts connected'),
          }),
      },
      {
        label: 'dense accent border panel with footer',
        render: (tokens) =>
          panel(tokens, {
            id: 'gal-panel-accent',
            surface: 'dense',
            tone: 'accent',
            padding: 'sm',
            headerZone: div().child('Selected scope'),
            contentZone: div().child('Workspace Alpha'),
            footerZone: div().child('main'),
          }),
      },
      {
        label: 'row plate surface with strong border',
        render: (tokens) =>
          panel(tokens, {
            direction: 'row',
            surface: 'plate',
            tone: 'strong',
            contentZone: div().child('Quiet plate'),
          }),
      },
    ],
  },
  {
    file: 'ui/progress.ts',
    tier: 'ui',
    name: 'segmentedProgress',
    variants: [
      {
        label: 'success standard',
        render: (tokens) =>
          segmentedProgress(tokens, {
            segments: 10,
            filled: 4,
            tone: 'success',
            size: 'md',
            label: 'CTX',
            valueLabel: '80k / 200k',
          }),
      },
      {
        label: 'full compact',
        render: (tokens) =>
          segmentedProgress(tokens, {
            segments: 6,
            filled: 6,
            tone: 'full',
            size: 'sm',
            label: 'CTX',
            valueLabel: '190k / 200k',
          }),
      },
      {
        label: 'unknown unfilled',
        render: (tokens) =>
          segmentedProgress(tokens, {
            id: 'gal-prog-unknown',
            segments: 10,
            filled: 0,
            known: false,
            label: 'CTX',
            valueLabel: 'Unknown',
            tooltip: 'Capacity not reported',
          }),
      },
    ],
  },
  {
    file: 'ui/scroll-area.ts',
    tier: 'ui',
    name: 'scrollArea',
    variants: [
      {
        label: 'vertical visible scrollbar',
        render: () =>
          scrollArea({
            id: 'gal-scroll-y',
            axis: 'y',
            scrollbar: 'visible',
            height: 160,
            gap: 6,
            padding: 8,
            itemZones: [div().child('Row 1'), div().child('Row 2')],
          }),
      },
      {
        label: 'horizontal hidden scrollbar',
        render: () =>
          scrollArea({
            id: 'gal-scroll-x',
            axis: 'x',
            scrollbar: 'hidden',
            width: 240,
            contentZone: div().child('Wide horizontal track'),
          }),
      },
    ],
  },
  {
    file: 'ui/display-title.ts',
    tier: 'ui',
    name: 'displayTitle',
    variants: [
      {
        label: 'route',
        render: (tokens) => displayTitle('UNIVERSE', 11, tokens.text ?? '#ffffff'),
      },
      {
        label: 'component',
        render: (tokens) => displayTitle('Accordion', 12, tokens.text ?? '#ffffff'),
      },
      {
        label: 'fallback',
        render: (tokens) => displayTitle('Custom title', 16, tokens.text ?? '#ffffff'),
      },
    ],
  },
  {
    file: 'ui/section.ts',
    tier: 'ui',
    name: 'sectionEyebrow',
    variants: [
      {
        label: 'title only',
        render: (tokens) => sectionEyebrow(tokens, 'Active agents'),
      },
      {
        label: 'with text trailing zone',
        render: (tokens) => sectionEyebrow(tokens, 'Stations', '14 open'),
      },
      {
        label: 'with element trailing zone',
        render: (tokens) => sectionEyebrow(tokens, 'Helpers', div().child('3')),
      },
    ],
  },
  {
    file: 'ui/separator.ts',
    tier: 'ui',
    name: 'separator',
    variants: [
      {
        label: 'horizontal hairline',
        render: (tokens) => separator(tokens),
      },
      {
        label: 'horizontal strong',
        render: (tokens) => separator(tokens, { orientation: 'horizontal', tone: 'strong' }),
      },
      {
        label: 'vertical hairline',
        render: (tokens) => separator(tokens, { orientation: 'vertical', tone: 'hairline' }),
      },
    ],
  },
  {
    file: 'ui/stepper.ts',
    tier: 'ui',
    name: 'numericStepper',
    variants: [
      {
        label: 'small neutral',
        render: (tokens) =>
          numericStepper(tokens, {
            id: 'gal-stepper-sm',
            decId: 'gal-stepper-sm-dec',
            incId: 'gal-stepper-sm-inc',
            valueLabel: '#42',
            decrementLabel: '-1',
            incrementLabel: '+1',
            size: 'sm',
            tone: 'neutral',
            onDecrement: noop,
            onIncrement: noop,
          }),
      },
      {
        label: 'medium cyan',
        render: (tokens) =>
          numericStepper(tokens, {
            id: 'gal-stepper-md',
            valueLabel: '6 moons',
            size: 'md',
            tone: 'cyan',
            onDecrement: noop,
            onIncrement: noop,
          }),
      },
      {
        label: 'at lower bound',
        render: (tokens) =>
          numericStepper(tokens, {
            id: 'gal-stepper-min',
            valueLabel: '0',
            canDecrement: false,
            onDecrement: noop,
            onIncrement: noop,
          }),
      },
      {
        label: 'disabled',
        render: (tokens) =>
          numericStepper(tokens, {
            id: 'gal-stepper-disabled',
            valueLabel: '#42',
            disabled: true,
            onDecrement: noop,
            onIncrement: noop,
          }),
      },
      {
        label: 'focused increment',
        render: (tokens) =>
          numericStepper(tokens, {
            id: 'gal-stepper-focused',
            valueLabel: '#42',
            focusedTarget: 'increment',
            onDecrement: noop,
            onIncrement: noop,
          }),
      },
    ],
  },
  {
    file: 'ui/tabs.ts',
    tier: 'ui',
    name: 'tabs',
    variants: [
      {
        label: 'single row tab bar',
        render: (tokens) =>
          tabs(tokens, {
            id: 'gal-tabs-row',
            items: [
              { id: 't1', label: 'Carving', selected: true, size: 'sm', onSelect: noop },
              { id: 't2', label: 'Delivery', selected: false, size: 'sm', onSelect: noop },
              {
                id: 't3',
                label: 'Events',
                tone: 'neutral',
                selected: false,
                disabled: true,
                onSelect: noop,
              },
            ],
          }),
      },
      {
        label: 'two-column stacked grid with odd trailing item',
        render: (tokens) =>
          tabs(tokens, {
            id: 'gal-tabs-grid',
            columns: 2,
            items: [
              {
                id: 'g1',
                label: 'Universe',
                icon: ICONS.universe,
                orientation: 'stacked',
                selected: true,
                focused: true,
                onSelect: noop,
              },
              {
                id: 'g2',
                label: 'Factory',
                orientation: 'stacked',
                selected: false,
                onSelect: noop,
              },
              {
                id: 'g3',
                label: 'Debug',
                orientation: 'stacked',
                badgeZone: div().child('1'),
                selected: false,
                onSelect: noop,
              },
            ],
          }),
      },
    ],
  },
  {
    file: 'ui/text.ts',
    tier: 'ui',
    name: 'tailLine',
    variants: [
      {
        label: 'filesystem path',
        render: (tokens) => tailLine(tokens, '/work/example-org/simian-space/src/main.ts'),
      },
      {
        label: 'styled with id and tooltip',
        render: (tokens) =>
          tailLine(tokens, 'example-org/example-repo', {
            id: 'gal-tail-styled',
            size: 11,
            color: tokens.link,
            tooltip: 'example-org/example-repo',
          }),
      },
    ],
  },
  {
    file: 'ui/toggle.ts',
    tier: 'ui',
    name: 'toggleChip',
    variants: [
      {
        label: 'inactive',
        render: (tokens) =>
          toggleChip(tokens, {
            id: 'gal-tchip-inactive',
            label: 'Activity',
            active: false,
            onClick: noop,
          }),
      },
      {
        label: 'active with icon',
        render: (tokens) =>
          toggleChip(tokens, {
            id: 'gal-tchip-active',
            label: 'Attention',
            active: true,
            icon: ICONS.attention,
            tooltip: 'Highlight blocked agents',
            onClick: noop,
          }),
      },
      {
        label: 'small with badge',
        render: (tokens) =>
          toggleChip(tokens, {
            id: 'gal-tchip-compact',
            label: 'Needs you',
            active: false,
            size: 'sm',
            badge: {
              id: 'gal-tchip-badge',
              text: '3',
              tone: 'warning',
            },
            onClick: noop,
          }),
      },
      {
        label: 'keyboard focused',
        render: (tokens) =>
          toggleChip(tokens, {
            id: 'gal-tchip-focused',
            label: 'Context',
            active: true,
            focused: true,
            onClick: noop,
          }),
      },
      {
        label: 'neutral disabled',
        render: (tokens) =>
          toggleChip(tokens, {
            id: 'gal-toggle-dis',
            label: 'Reduced motion',
            active: false,
            tone: 'neutral',
            disabled: true,
            onClick: noop,
          }),
      },
    ],
  },
  {
    file: 'ui/virtual-list.ts',
    tier: 'ui',
    name: 'virtualList',
    variants: [
      {
        label: 'uniform extent with scrollbar',
        render: () =>
          virtualList({
            id: 'gal-vlist-uniform',
            items: sampleVirtualItems,
            itemExtent: 36,
            height: 140,
            getKey: (item: unknown) => String(item),
            onItemClick: noop,
            renderItem: (item: unknown) => div().child(`Row ${String(item)}`),
          }),
      },
      {
        label: 'empty with empty zone',
        render: () =>
          virtualList({
            id: 'gal-vlist-empty',
            items: [],
            itemExtent: 36,
            height: 120,
            scrollbar: 'hidden',
            emptyZone: div().child('No rows to display'),
            renderItem: () => div().child('Unused'),
          }),
      },
    ],
  },

  // Tier 2: bodies/
  {
    file: 'bodies/close-orbit.ts',
    tier: 'bodies',
    name: 'closeOrbit',
    variants: [
      { label: 'solitary planet', render: (tokens) => galleryOrbit(tokens, workingPlanet, []) },
      {
        label: 'selectable helper moons',
        render: (tokens) => galleryOrbit(tokens, blockedPlanet, [workingMoon, blockedMoon]),
      },
    ],
  },
  {
    file: 'bodies/spatial.ts',
    tier: 'bodies',
    name: 'drawWorld',
    variants: [
      {
        label: 'delegating planet',
        render: (tokens) => drawWorld(galleryWorlds, blockedPlanet, 96, tokens, 'gallery', false),
      },
      {
        label: 'small moon',
        render: (tokens) => drawWorld(galleryWorlds, workingMoon, 32, tokens, 'gallery', false),
      },
      {
        label: 'awaiting surface',
        render: (tokens) =>
          drawWorld(
            { lookup: () => ({ path: undefined }) },
            workingPlanet,
            96,
            tokens,
            'gallery',
            false,
          ),
      },
    ],
  },
  {
    file: 'bodies/galaxy.ts',
    tier: 'bodies',
    name: 'galaxyBody',
    variants: [
      {
        label: 'connected working disc',
        render: (tokens) =>
          galaxyBody(tokens, {
            id: 'gal-galaxy-working',
            diameter: 120,
            discSrc: ART.galaxyVariants[0],
            orbitSrc: ART.orbit,
            tone: 'working',
          }),
      },
      {
        label: 'selected interactive with overlay',
        render: (tokens) =>
          galaxyBody(tokens, {
            id: 'gal-galaxy-selected',
            diameter: 120,
            discSrc: ART.galaxyVariants[1],
            orbitSrc: ART.orbit,
            tone: 'blocked',
            selected: true,
            focused: true,
            overlayZone: div().child('!'),
            onClick: noop,
          }),
      },
      {
        label: 'dimmed unavailable',
        render: (tokens) =>
          galaxyBody(tokens, {
            diameter: 96,
            discSrc: ART.galaxyVariants[2],
            dimmed: true,
            disabled: true,
            tooltip: 'Host unavailable',
          }),
      },
    ],
  },
  {
    file: 'bodies/moon.ts',
    tier: 'bodies',
    name: 'moonBody',
    variants: [
      {
        label: 'working resting',
        render: (tokens) =>
          moonBody(tokens, {
            id: 'gal-moon-working',
            thumbSrc: planetThumbPath('moon-alpha'),
            diameter: 30,
            tone: 'working',
            onClick: noop,
          }),
      },
      {
        label: 'blocked attention selected',
        render: (tokens) =>
          moonBody(tokens, {
            id: 'gal-moon-blocked',
            thumbSrc: planetThumbPath('moon-beta'),
            diameter: 46,
            tone: 'blocked',
            alertKind: 'attention',
            selected: true,
            focused: true,
            tooltip: 'Helper Beta · Needs you',
            onClick: noop,
          }),
      },
      {
        label: 'error disabled',
        render: (tokens) =>
          moonBody(tokens, {
            id: 'gal-moon-error',
            thumbSrc: planetThumbPath('moon-gamma'),
            diameter: 30,
            tone: 'error',
            alertKind: 'error',
            disabled: true,
          }),
      },
    ],
  },
  {
    file: 'bodies/orbital.ts',
    tier: 'bodies',
    name: 'orbitalRing',
    variants: [
      {
        label: 'pulsing track with positioned moons',
        render: (tokens) =>
          orbitalRing(tokens, {
            frameSize: 192,
            trackDiameter: 148,
            orbitSrc: ART.orbit,
            tone: 'working',
            pulsing: true,
            reducedMotion: false,
            centerZone: div().child('Core'),
            slots: [
              {
                left: 140,
                top: 24,
                moonZone: moonBody(tokens, {
                  thumbSrc: planetThumbPath('orb-1'),
                  diameter: 28,
                  tone: 'working',
                }),
              },
              {
                left: 24,
                top: 132,
                moonZone: moonBody(tokens, {
                  thumbSrc: planetThumbPath('orb-2'),
                  diameter: 28,
                  tone: 'blocked',
                  alertKind: 'attention',
                }),
              },
            ],
            overflow: {
              id: 'gal-orb-overflow',
              label: '2 moons',
              badgeText: '! 1',
              tone: 'blocked',
              onClick: noop,
            },
          }),
      },
      {
        label: 'dashed error track reduced motion',
        render: (tokens) =>
          orbitalRing(tokens, {
            frameSize: 192,
            trackDiameter: 148,
            orbitSrc: ART.orbitDashed,
            tone: 'error',
            emphasized: true,
            reducedMotion: true,
            selectionRimDiameter: 160,
            selected: true,
          }),
      },
    ],
  },
  {
    file: 'bodies/planet.ts',
    tier: 'bodies',
    name: 'planetBody',
    variants: [
      {
        label: 'working sphere with clouds and ring',
        render: (tokens) =>
          planetBody(tokens, {
            id: 'gal-planet-working',
            frameSize: 192,
            diameter: 128,
            surfaceSrc: planetArtPath('planet-alpha'),
            cloudSrc: ART.clouds[0],
            ringSrc: ART.rings[0],
            tone: 'working',
            orbital: {
              trackDiameter: 146,
              orbitSrc: ART.orbit,
              tone: 'working',
              pulsing: true,
              reducedMotion: false,
            },
          }),
      },
      {
        label: 'blocked selected with alert mark and focus',
        render: (tokens) =>
          planetBody(tokens, {
            id: 'gal-planet-blocked',
            frameSize: 220,
            diameter: 148,
            surfaceSrc: planetArtPath('planet-beta'),
            selectionRimDiameter: 178,
            selected: true,
            alertMark: 'attention',
            tone: 'blocked',
            focused: true,
            onClick: noop,
          }),
      },
      {
        label: 'unread completion quiet',
        render: (tokens) =>
          planetBody(tokens, {
            frameSize: 192,
            diameter: 120,
            surfaceSrc: planetArtPath('planet-gamma'),
            alertMark: 'unread',
            tone: 'done',
          }),
      },
    ],
  },
  {
    file: 'bodies/generated-body.ts',
    tier: 'bodies',
    name: 'generatedBody',
    variants: [
      {
        label: 'loading placeholder',
        render: (tokens) =>
          generatedBody(
            tokens,
            {
              seed: 42,
              size: 96,
              biome: 'verdant',
              rings: false,
              role: 'planet',
              modelSize: 'large',
              contextShare: 0.4,
              tokenRate: 64,
            },
            { id: 'gal-gen-loading', pixels: null },
          ),
      },
      {
        label: 'ringed verdant sphere with cloud transition and glow pulse',
        render: (tokens) =>
          generatedBody(
            tokens,
            {
              seed: 42,
              size: 96,
              biome: 'verdant',
              rings: true,
              role: 'planet',
              modelSize: 'large',
              contextShare: 0.65,
              tokenRate: 64,
            },
            {
              id: 'gal-gen-ringed',
              pixels: {
                surface: 'data/simian-space/bodies/surf-sample.png',
                cumulus: 'data/simian-space/bodies/cum-sample.png',
                overcast: 'data/simian-space/bodies/over-sample.png',
                ringBack: 'data/simian-space/bodies/rb-sample.png',
                ringFront: 'data/simian-space/bodies/rf-sample.png',
                ringWidth: 168,
                ringHeight: 96,
              },
              animateClouds: true,
              pulseGlow: true,
            },
          ),
      },
      {
        label: 'not-reported context and model cues',
        render: (tokens) =>
          generatedBody(
            tokens,
            {
              seed: 7,
              size: 96,
              biome: 'ocean',
              rings: false,
              role: 'planet',
              modelSize: null,
              contextShare: null,
              tokenRate: null,
            },
            {
              pixels: {
                surface: 'data/simian-space/bodies/surf-ocean.png',
                cumulus: 'data/simian-space/bodies/cum-ocean.png',
                overcast: 'data/simian-space/bodies/over-ocean.png',
                ringBack: null,
                ringFront: null,
                ringWidth: 168,
                ringHeight: 96,
              },
            },
          ),
      },
    ],
  },

  {
    file: 'bodies/planet-visual.ts',
    tier: 'bodies',
    name: 'planetVisual',
    variants: [
      {
        label: 'card working',
        render: (tokens) =>
          planetVisual(tokens, workingPlanet, {
            scale: 'card',
            selected: false,
            reducedMotion: false,
            blockedMoons: [],
            isMoonWaiting: () => false,
            totalMoons: 0,
          }),
      },
      {
        label: 'card blocked with moons',
        render: (tokens) =>
          planetVisual(tokens, blockedPlanet, {
            scale: 'card',
            selected: false,
            reducedMotion: false,
            moons: [workingMoon, blockedMoon],
            blockedMoons: [blockedMoon],
            isMoonWaiting: (moon) => moon.status === 'blocked',
            moonWaitingCount: (moon) => (moon.status === 'blocked' ? 1 : 0),
            totalMoons: 2,
            onSelectMoon: noop,
          }),
      },
      {
        label: 'card error reduced motion',
        render: (tokens) =>
          planetVisual(tokens, errorPlanet, {
            scale: 'card',
            selected: false,
            reducedMotion: true,
            blockedMoons: [],
            isMoonWaiting: () => false,
            totalMoons: 0,
          }),
      },
      {
        label: 'zoom selected with orbiting moons',
        render: (tokens) =>
          planetVisual(tokens, blockedPlanet, {
            scale: 'zoom',
            selected: true,
            reducedMotion: false,
            moons: [workingMoon, blockedMoon, errorMoon],
            blockedMoons: [blockedMoon],
            isMoonWaiting: (moon) => moon.status === 'blocked',
            moonWaitingCount: (moon) => (moon.status === 'blocked' ? 1 : 0),
            totalMoons: 3,
            selectedMoonId: blockedMoon.id,
            onSelectMoon: noop,
          }),
      },
    ],
  },
  {
    file: 'marks/context-meter.ts',
    tier: 'marks',
    name: 'contextMeter',
    variants: [
      {
        label: 'cool band',
        render: (tokens) => contextMeter(tokens, 48_000, 200_000),
      },
      {
        label: 'warm band',
        render: (tokens) => contextMeter(tokens, 140_000, 200_000),
      },
      {
        label: 'full band',
        render: (tokens) => contextMeter(tokens, 185_000, 200_000),
      },
      {
        label: 'unknown capacity',
        render: (tokens) => contextMeter(tokens, null, null),
      },
      {
        label: 'compact',
        render: (tokens) => contextMeter(tokens, 120_000, 200_000, true),
      },
    ],
  },
  {
    file: 'marks/issue-chip.ts',
    tier: 'marks',
    name: 'issueGlyphChip',
    variants: [
      {
        label: 'feature default',
        render: (tokens) =>
          issueGlyphChip(tokens, sampleFeatureCard, {
            highlighted: false,
            dimmed: false,
            selected: false,
            onClick: noop,
          }),
      },
      {
        label: 'fix selected',
        render: (tokens) =>
          issueGlyphChip(tokens, sampleFixCard, {
            highlighted: false,
            dimmed: false,
            selected: true,
            onClick: noop,
          }),
      },
      {
        label: 'parent highlighted',
        render: (tokens) =>
          issueGlyphChip(tokens, sampleParentCard, {
            highlighted: true,
            dimmed: false,
            selected: false,
            onClick: noop,
          }),
      },
      {
        label: 'discrepancy',
        render: (tokens) =>
          issueGlyphChip(tokens, sampleDiscrepancyCard, {
            highlighted: false,
            dimmed: false,
            selected: false,
            onClick: noop,
          }),
      },
      {
        label: 'flagged dimmed',
        render: (tokens) =>
          issueGlyphChip(tokens, sampleFlaggedCard, {
            highlighted: false,
            dimmed: true,
            selected: false,
            onClick: noop,
          }),
      },
      {
        label: 'inline station glyph',
        render: (tokens) =>
          issueGlyphChip(tokens, sampleParentCard, {
            variant: 'inline',
            highlighted: false,
            dimmed: false,
            selected: false,
            onClick: noop,
          }),
      },
    ],
  },
  {
    file: 'marks/request-kind-badge.ts',
    tier: 'marks',
    name: 'requestKindBadge',
    variants: [
      {
        label: 'permission',
        render: (tokens) => requestKindBadge(tokens, 'permission'),
      },
      {
        label: 'question',
        render: (tokens) => requestKindBadge(tokens, 'question'),
      },
      {
        label: 'auth',
        render: (tokens) => requestKindBadge(tokens, 'auth'),
      },
    ],
  },
  {
    file: 'marks/status-badge.ts',
    tier: 'marks',
    name: 'statusBadge',
    variants: [
      {
        label: 'working',
        render: (tokens) => statusBadge(tokens, 'working'),
      },
      {
        label: 'blocked with tooltip',
        render: (tokens) =>
          statusBadge(tokens, 'blocked', { tooltip: 'Waiting on permission approval' }),
      },
      {
        label: 'done',
        render: (tokens) => statusBadge(tokens, 'done'),
      },
      {
        label: 'idle',
        render: (tokens) => statusBadge(tokens, 'idle'),
      },
      {
        label: 'error',
        render: (tokens) => statusBadge(tokens, 'error'),
      },
      {
        label: 'unknown',
        render: (tokens) => statusBadge(tokens, 'unknown'),
      },
      {
        label: 'compact with suffix',
        render: (tokens) => statusBadge(tokens, 'working', { compact: true, suffix: '4m' }),
      },
      {
        label: 'last known',
        render: (tokens) => statusBadge(tokens, 'blocked', { lastKnown: true }),
      },
    ],
  },
];

export const PRIMITIVE_GALLERY_BY_FILE: ReadonlyMap<string, PrimitiveGalleryEntry> = new Map(
  PRIMITIVE_GALLERY.map((entry) => [entry.file, entry]),
);
