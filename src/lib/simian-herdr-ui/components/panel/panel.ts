/**
 * Headless `panel` primitive and GPUI adapter renderer: glass or opaque
 * overlay section/inspector shell with conditional `region` landmark, plate
 * heading band, right-aligned non-focusable utilities, 16px body gap, and footer.
 */

import { div, type NativeElement } from 'gpui-kit';
import {
  type KitRenderContext,
  mountPrimitive,
  renderPart,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';
import type { KitDensity, KitTone } from '../../skins/contract.ts';

type PanelVariant = 'docked' | 'overlay';
type PanelHeadingLevel = 1 | 2 | 3 | 4 | 5 | 6;
type PanelZone =
  | NativeElement
  | string
  | readonly (NativeElement | string | null | undefined)[]
  | null
  | undefined;

interface PanelOptions extends PrimitiveBaseOptions {
  readonly title?: string | undefined;
  readonly ariaLabel?: string | undefined;
  readonly headingLevel?: number | undefined;
  readonly variant?: PanelVariant | undefined;
  readonly hasTitleZone?: boolean | undefined;
  readonly hasUtilities?: boolean | undefined;
  readonly hasFooter?: boolean | undefined;
  readonly selected?: boolean | undefined;
  readonly busy?: boolean | undefined;
}

interface PanelState {
  readonly variant: PanelVariant;
  readonly title: string;
  readonly ariaLabel: string | undefined;
  readonly hasTitle: boolean;
  readonly hasUtilities: boolean;
  readonly hasHeader: boolean;
  readonly hasFooter: boolean;
  readonly isRegion: boolean;
  readonly headingLevel: PanelHeadingLevel;
  readonly selected: boolean;
  readonly busy: boolean;
}

interface PanelRenderOptions
  extends Omit<PanelOptions, 'id' | 'hasTitleZone' | 'hasUtilities' | 'hasFooter'> {
  readonly id: string;
  readonly titleZone?: NativeElement | string | null | undefined;
  readonly utilitiesZone?: PanelZone;
  readonly bodyZone?: PanelZone;
  readonly footerZone?: PanelZone;
  readonly density?: KitDensity | undefined;
  readonly tone?: KitTone | undefined;
  readonly tooltip?: string | undefined;
  readonly instance?: PanelPrimitiveInstance | undefined;
}

export const panelPrimitive = definePrimitive({
  name: 'panel',
  options: {
    title: 'string',
    ariaLabel: 'string',
    headingLevel: 'number',
    variant: 'string',
    hasTitleZone: 'boolean',
    hasUtilities: 'boolean',
    hasFooter: 'boolean',
    selected: 'boolean',
    busy: 'boolean',
  },
  state: buildPanelState,
  sync: buildPanelState,
  api: ({ store }) => ({
    getVariant: (): PanelVariant => store.get().variant,
    getTitle: (): string => store.get().title,
    getHeadingLevel: (): PanelHeadingLevel => store.get().headingLevel,
    isRegion: (): boolean => store.get().isRegion,
    hasHeader: (): boolean => store.get().hasHeader,
    hasUtilities: (): boolean => store.get().hasUtilities,
    hasFooter: (): boolean => store.get().hasFooter,
  }),
  slots: (slot) => ({
    root: slot<BaseSlotProps, PanelState>({
      role: 'region',
      state: (s) => s,
      attrs: (s, { id }) => ({
        ...(s.ariaLabel !== undefined
          ? { 'aria-label': s.ariaLabel }
          : s.hasTitle
            ? { 'aria-labelledby': `${id}-heading` }
            : {}),
        ...(s.busy ? { 'aria-busy': 'true', 'data-busy': '' } : {}),
        ...(s.selected ? { 'data-selected': '' } : {}),
        'data-variant': s.variant,
      }),
    }),
    header: slot<BaseSlotProps, PanelState>({
      present: (s) => s.hasHeader,
      state: (s) => s,
      attrs: (s) => ({ 'data-variant': s.variant }),
    }),
    heading: slot<BaseSlotProps, PanelState>({
      role: 'heading',
      present: (s) => s.hasTitle,
      state: (s) => s,
      attrs: (s, { id }) => ({ id: `${id}-heading`, 'aria-level': String(s.headingLevel) }),
    }),
    utilities: slot<BaseSlotProps, PanelState>({
      present: (s) => s.hasUtilities,
      state: (s) => s,
    }),
    body: slot<BaseSlotProps, PanelState>({
      state: (s) => s,
      attrs: (s) => ({ 'data-variant': s.variant }),
    }),
    footer: slot<BaseSlotProps, PanelState>({
      present: (s) => s.hasFooter,
      state: (s) => s,
      attrs: (s) => ({ 'data-variant': s.variant }),
    }),
  }),
});

type PanelPrimitiveInstance = ReturnType<typeof panelPrimitive.create>;

/** Renders a `panel` component into a GPUI `NativeElement` using the active skin. */
export function renderPanel(
  context: KitRenderContext | undefined,
  options: PanelRenderOptions,
): NativeElement {
  const utilitiesChildren = normalizeZone(options.utilitiesZone);
  const bodyChildren = normalizeZone(options.bodyZone);
  const footerChildren = normalizeZone(options.footerZone);

  const instance = mountPrimitive(
    panelPrimitive,
    {
      id: options.id,
      title: options.title,
      ariaLabel: options.ariaLabel,
      headingLevel: options.headingLevel,
      variant: options.variant,
      selected: options.selected,
      busy: options.busy,
      hasTitleZone: options.titleZone !== undefined && options.titleZone !== null,
      hasUtilities: utilitiesChildren.length > 0,
      hasFooter: footerChildren.length > 0,
    },
    resolveRenderEnvironment(context),
    options.instance,
  );

  const s = instance.getState();
  const base = {
    instance,
    context,
    variant: s.variant,
    tone: options.tone,
    density: options.density,
  };
  const headingContent = options.titleZone ?? (s.title.length > 0 ? s.title : null);
  const emit = (
    name: 'header' | 'heading' | 'utilities' | 'body' | 'footer',
    children: readonly (NativeElement | string | null | undefined)[],
    container?: 'div' | 'row' | 'column',
    justifyEnd?: boolean,
  ) =>
    renderPart({
      ...base,
      part: instance.part(name),
      container,
      styleOverride: justifyEnd ? { justifyContent: 'end' } : undefined,
      children,
    });

  const rawRoot = instance.part('root');
  const headerChildren = [
    emit('heading', headingContent !== null ? [headingContent] : []),
    emit('utilities', utilitiesChildren, 'row'),
  ];
  return (
    renderPart({
      ...base,
      part: s.isRegion ? rawRoot : { ...rawRoot, role: undefined },
      container: 'column',
      tooltip: options.tooltip,
      children: [
        emit('header', headerChildren, 'row', !s.hasTitle),
        emit('body', bodyChildren, 'column'),
        emit('footer', footerChildren, 'row'),
      ],
    }) ?? div().id(options.id)
  );
}

function buildPanelState(options: PanelOptions): PanelState {
  const title = options.title?.trim() ?? '';
  const ariaLabel = options.ariaLabel?.trim() || undefined;
  const hasTitle = title.length > 0 || options.hasTitleZone === true;
  const hasUtilities = options.hasUtilities === true;
  const lvl = options.headingLevel;
  const headingLevel = (
    typeof lvl === 'number' && Number.isFinite(lvl) ? Math.min(6, Math.max(1, Math.round(lvl))) : 2
  ) as PanelHeadingLevel;
  return {
    variant: options.variant ?? 'docked',
    title,
    ariaLabel,
    hasTitle,
    hasUtilities,
    hasHeader: hasTitle || hasUtilities,
    hasFooter: options.hasFooter === true,
    isRegion: hasTitle || ariaLabel !== undefined,
    headingLevel,
    selected: options.selected === true,
    busy: options.busy === true,
  };
}

function normalizeZone(zone: PanelZone): Array<NativeElement | string> {
  if (zone === null || zone === undefined) return [];
  return Array.isArray(zone)
    ? zone.filter((item): item is NativeElement | string => item !== null && item !== undefined)
    : [zone as NativeElement | string];
}
