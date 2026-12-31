/**
 * Shared `chart-tooltip` primitive and GPUI adapter renderer.
 *
 * Displays a datum heading, optional summary subtitle, and keyed series rows
 * with grayscale-distinct marker glyphs, series color chips, and right-aligned
 * monospace numeric values and units. Reused across all six chart components
 * (`area-chart`, `bar-chart`, `line-chart`, `pie-chart`, `radar-chart`, and
 * `radial-chart`) and shown in its own catalogue entry.
 */

import { type Color, div, type NativeElement } from 'gpui-kit';
import {
  type KitRenderContext,
  mountPrimitive,
  renderPart,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import {
  type ChartSeriesColorKey,
  resolveSeriesColorKey,
  resolveSeriesMarker,
} from '../../behaviors/chart-geometry.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';
import type { KitDensity } from '../../skins/contract.ts';
import type { KitTokens } from '../../skins/tokens.ts';

export interface ChartTooltipSeriesRow {
  readonly id: string;
  readonly label: string;
  readonly value: number | string | null;
  readonly unit?: string | undefined;
  readonly seriesIndex?: number | undefined;
  readonly colorKey?: ChartSeriesColorKey | undefined;
  readonly marker?: string | undefined;
  readonly highlighted?: boolean | undefined;
}

export interface ChartTooltipOptions extends PrimitiveBaseOptions {
  readonly title: string;
  readonly subtitle?: string | undefined;
  readonly rows: readonly ChartTooltipSeriesRow[];
  readonly footer?: string | undefined;
  readonly open?: boolean | undefined;
}

export interface ChartTooltipRenderOptions extends ChartTooltipOptions {
  readonly id: string;
  readonly density?: KitDensity | undefined;
  readonly instance?: ChartTooltipPrimitiveInstance | undefined;
}

interface ChartTooltipStoreState {
  readonly open: boolean;
  readonly title: string;
  readonly hasSubtitle: boolean;
  readonly hasFooter: boolean;
  readonly rowCount: number;
}

type RowSlotProps = BaseSlotProps & {
  readonly id: string;
  readonly highlighted?: boolean | undefined;
  readonly missing?: boolean | undefined;
  readonly colorKey?: string | undefined;
};

type SeriesLabelSlotProps = BaseSlotProps & {
  readonly id: string;
  readonly highlighted?: boolean | undefined;
};

type ValueSlotProps = BaseSlotProps & {
  readonly id: string;
  readonly highlighted?: boolean | undefined;
  readonly missing?: boolean | undefined;
};

type UnitSlotProps = BaseSlotProps & {
  readonly id: string;
  readonly hasUnit?: boolean | undefined;
};

type RowIdProps = BaseSlotProps & { readonly id: string };

const ROW_ID_SCHEMA = { id: 'string' } as const;

export const chartTooltipPrimitive = definePrimitive({
  name: 'chart-tooltip',
  options: {
    title: 'string',
    subtitle: 'string',
    rows: 'list',
    footer: 'string',
    open: 'boolean',
  },
  state: buildChartTooltipState,
  sync: buildChartTooltipState,
  api: (context) => ({
    isOpen: () => context.store.get().open,
    getTitle: () => context.store.get().title,
    getRowCount: () => context.store.get().rowCount,
  }),
  slots: (slot) => ({
    root: slot<BaseSlotProps, { readonly open: boolean }>({
      role: 'status',
      present: (s) => s.open,
      state: (s) => ({ open: s.open }),
      attrs: (s) => ({
        'aria-live': 'polite',
        'aria-label': s.title,
        'data-open': s.open ? 'true' : 'false',
      }),
    }),
    header: slot<BaseSlotProps, Record<string, never>>({}),
    title: slot<BaseSlotProps, Record<string, never>>({}),
    subtitle: slot<BaseSlotProps, Record<string, never>>({
      present: (s) => s.hasSubtitle,
    }),
    list: slot<BaseSlotProps, Record<string, never>>({
      role: 'list',
    }),
    row: slot<RowSlotProps, { readonly highlighted: boolean }>({
      role: 'listitem',
      props: {
        id: 'string',
        highlighted: 'boolean',
        missing: 'boolean',
        colorKey: 'string',
      },
      state: (_s, { props }) => ({ highlighted: props.highlighted === true }),
      attrs: (_s, { props }) => ({
        ...(props.colorKey ? { 'data-series-color': props.colorKey } : {}),
        ...(props.highlighted === true ? { 'data-highlighted': 'true' } : {}),
        ...(props.missing === true ? { 'data-missing': 'true' } : {}),
      }),
    }),
    marker: slot<RowIdProps, Record<string, never>>({
      role: 'presentation',
      props: ROW_ID_SCHEMA,
      attrs: () => ({ 'aria-hidden': 'true' }),
    }),
    swatch: slot<RowIdProps, Record<string, never>>({
      role: 'presentation',
      props: ROW_ID_SCHEMA,
      attrs: () => ({ 'aria-hidden': 'true' }),
    }),
    seriesLabel: slot<SeriesLabelSlotProps, { readonly highlighted: boolean }>({
      props: { id: 'string', highlighted: 'boolean' },
      state: (_s, { props }) => ({ highlighted: props.highlighted === true }),
    }),
    valueGroup: slot<RowIdProps, Record<string, never>>({
      props: ROW_ID_SCHEMA,
    }),
    value: slot<ValueSlotProps, { readonly highlighted: boolean }>({
      props: { id: 'string', highlighted: 'boolean', missing: 'boolean' },
      state: (_s, { props }) => ({ highlighted: props.highlighted === true }),
    }),
    unit: slot<UnitSlotProps, Record<string, never>>({
      props: { id: 'string', hasUnit: 'boolean' },
      present: (_s, { props }) => props.hasUnit === true,
    }),
    footer: slot<BaseSlotProps, Record<string, never>>({
      present: (s) => s.hasFooter,
    }),
  }),
});

export type ChartTooltipPrimitiveInstance = ReturnType<typeof chartTooltipPrimitive.create>;

/** Renders the shared chart datum tooltip card. */
export function renderChartTooltip(
  context: KitRenderContext | undefined,
  options: ChartTooltipRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const instance = mountPrimitive(chartTooltipPrimitive, options, env, options.instance);
  const s = instance.getState();
  if (!s.open) {
    return div().id(`${options.id}-closed`);
  }

  const colShared = {
    instance,
    context,
    container: 'column' as const,
    density: options.density,
  };
  const rowShared = {
    instance,
    context,
    container: 'row' as const,
    density: options.density,
  };

  const headerNode = renderPart({
    ...colShared,
    part: instance.part('header'),
    children: [
      renderPart({
        ...colShared,
        part: instance.part('title'),
        children: [options.title],
      }),
      renderPart({
        ...colShared,
        part: instance.part('subtitle'),
        children: options.subtitle ? [options.subtitle] : [],
      }),
    ],
  });

  const rowNodes = options.rows.map((row, index) => {
    const seriesIndex = row.seriesIndex ?? index;
    const colorKey = row.colorKey ?? resolveSeriesColorKey(seriesIndex);
    const seriesColor = resolveSeriesColor(env.tokens, colorKey);
    const markerGlyph = row.marker ?? resolveSeriesMarker(seriesIndex);
    const isMissing = row.value === null;
    const formattedValue = isMissing ? '-' : String(row.value);
    const highlighted = row.highlighted === true;
    const hasUnit = !isMissing && Boolean(row.unit && row.unit.length > 0);

    return renderPart({
      ...rowShared,
      part: instance.part('row', {
        id: row.id,
        highlighted,
        missing: isMissing,
        colorKey,
      }),
      extraStates: highlighted ? ['highlighted'] : undefined,
      children: [
        renderPart({
          ...rowShared,
          part: instance.part('marker', { id: row.id }),
          styleOverride: { textColor: seriesColor },
          children: [markerGlyph],
        }),
        renderPart({
          ...rowShared,
          part: instance.part('swatch', { id: row.id }),
          styleOverride: { bg: seriesColor },
        }),
        renderPart({
          ...rowShared,
          part: instance.part('seriesLabel', { id: row.id, highlighted }),
          extraStates: highlighted ? ['highlighted'] : undefined,
          children: [row.label],
        }),
        renderPart({
          ...rowShared,
          part: instance.part('valueGroup', { id: row.id }),
          children: [
            renderPart({
              ...rowShared,
              part: instance.part('value', { id: row.id, highlighted, missing: isMissing }),
              variant: isMissing ? 'missing' : 'present',
              extraStates: highlighted ? ['highlighted'] : undefined,
              children: [formattedValue],
            }),
            renderPart({
              ...rowShared,
              part: instance.part('unit', { id: row.id, hasUnit }),
              children: hasUnit && row.unit ? [row.unit] : [],
            }),
          ],
        }),
      ],
    });
  });

  const listNode = renderPart({
    ...colShared,
    part: instance.part('list'),
    children: rowNodes,
  });

  const footerNode = renderPart({
    ...colShared,
    part: instance.part('footer'),
    children: options.footer ? [options.footer] : [],
  });

  return (
    renderPart({
      ...colShared,
      part: instance.part('root'),
      children: [headerNode, listNode, footerNode],
    }) ?? div().id(options.id)
  );
}

function buildChartTooltipState(options: ChartTooltipOptions): ChartTooltipStoreState {
  return {
    open: options.open ?? true,
    title: options.title,
    hasSubtitle: Boolean(options.subtitle && options.subtitle.length > 0),
    hasFooter: Boolean(options.footer && options.footer.length > 0),
    rowCount: options.rows.length,
  };
}

function resolveSeriesColor(tokens: KitTokens, key: ChartSeriesColorKey): Color {
  return tokens.colors[key];
}
