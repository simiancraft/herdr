/**
 * Headless `carousel` primitive and GPUI adapter renderer.
 *
 * Bounded landscape slide gallery with controlled or uncontrolled index state,
 * optional looping (default false), outside disc arrows, roving keyboard
 * navigation across slides via ArrowLeft, ArrowRight, Home, and End, media or
 * unavailable-image placeholders, cyan selected caption edges, and an
 * end-aligned position readout.
 */

import { div, image, type NativeElement } from 'gpui-kit';
import {
  type KitRenderContext,
  mountPrimitive,
  renderPart,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import { idPart } from '../../behaviors/id-part.ts';
import { createRovingFocus, type RovingFocusBehavior } from '../../behaviors/roving-focus.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';
import { type KitDensity, resolvePartStyle } from '../../skins/contract.ts';
import { NEUTRAL_SKIN } from '../../skins/neutral.ts';
import {
  type ChangeDetails,
  type ChangeDispatchOptions,
  type ControllerHandle,
  createChange,
  createController,
} from '../../store.ts';

export type CarouselChangeReason =
  'previous-press' | 'next-press' | 'slide-press' | 'slide-navigation' | 'imperative';

type ChangeOpts = ChangeDispatchOptions<CarouselChangeReason>;
type RoleAttrs = {
  readonly [dataAttr: `data-${string}`]: string | undefined;
  readonly id?: string | undefined;
  readonly tabindex?: string | undefined;
  readonly 'aria-roledescription': 'carousel' | 'slide';
  readonly 'aria-label': string;
  readonly 'aria-current'?: 'true' | undefined;
  readonly 'aria-disabled'?: 'true' | undefined;
};

interface SlideProps extends BaseSlotProps {
  readonly value: string;
  readonly index: number;
  readonly disabled?: boolean | undefined;
  readonly unavailable?: boolean | undefined;
  readonly ariaLabel?: string | undefined;
}

interface StoreState {
  readonly index: number;
  readonly count: number;
  readonly loop: boolean;
  readonly disabled: boolean;
  readonly label: string;
  readonly focusedKey: string | null;
  readonly viewportWidth: number | null;
}

interface SlideState {
  readonly selected: boolean;
  readonly disabled: boolean;
  readonly unavailable: boolean;
}

interface CarouselApi {
  readonly index: () => number;
  readonly count: () => number;
  readonly selectedKey: () => string | null;
  readonly isSelected: (slideIndex: number) => boolean;
  readonly canPrevious: () => boolean;
  readonly canNext: () => boolean;
  readonly goTo: (i: number, details?: ChangeOpts) => boolean;
  readonly previous: (details?: ChangeOpts) => boolean;
  readonly next: (details?: ChangeOpts) => boolean;
  readonly first: (details?: ChangeOpts) => boolean;
  readonly last: (details?: ChangeOpts) => boolean;
  readonly focus: (slideKey?: string) => string | null;
  readonly roving: RovingFocusBehavior<StoreState, SlideProps>;
}

interface CarouselOptions extends PrimitiveBaseOptions {
  readonly index?: number | undefined;
  readonly defaultIndex?: number | undefined;
  readonly onIndexChange?:
    | ((index: number, details: ChangeDetails<CarouselChangeReason>) => void)
    | undefined;
  readonly count?: number | undefined;
  readonly loop?: boolean | undefined;
  readonly disabled?: boolean | undefined;
  readonly label?: string | undefined;
  readonly controller?: ControllerHandle<CarouselApi> | undefined;
}

export interface CarouselSlideInput {
  readonly id: string;
  readonly caption: string;
  readonly captionZone?: NativeElement | undefined;
  readonly src?: string | null | undefined;
  readonly imageFailed?: boolean | undefined;
  readonly unavailableLabel?: string | undefined;
  readonly ariaLabel?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly focused?: boolean | undefined;
  readonly tooltip?: string | undefined;
}

interface CarouselSlideSize {
  readonly width: number;
  readonly mediaWidth: number;
  readonly mediaHeight: number;
}

interface CarouselRenderOptions extends Omit<CarouselOptions, 'count'> {
  readonly id: string;
  readonly items: readonly CarouselSlideInput[];
  readonly visibleSlides?: number | undefined;
  /** Sizes in place of the skin's, for tiles that are not landscape pictures. */
  readonly slideSize?: CarouselSlideSize | undefined;
  /** Where the caption stands; beside the media makes a row of compact tiles. */
  readonly captionPlacement?: 'below' | 'beside' | undefined;
  /** `false` leaves out the `3 of 5` line. */
  readonly showPosition?: boolean | undefined;
  /** What the arrows are for, as their tooltips. */
  readonly previousLabel?: string | undefined;
  readonly nextLabel?: string | undefined;
  readonly density?: KitDensity | undefined;
  readonly instance?: ReturnType<typeof carouselPrimitive.create> | undefined;
}

const SLIDE_SCHEMA = {
  value: 'string',
  index: 'number',
  disabled: 'boolean',
  unavailable: 'boolean',
  ariaLabel: 'string',
} as const;

export const carouselPrimitive = definePrimitive({
  name: 'carousel',
  options: {
    index: 'number',
    defaultIndex: 'number',
    onIndexChange: 'callback',
    count: 'number',
    loop: 'boolean',
    disabled: 'boolean',
    label: 'string',
    controller: 'value',
  },
  state: (o: CarouselOptions): StoreState => ({
    ...syncState(o, o.defaultIndex ?? 0),
    focusedKey: null,
    viewportWidth: null,
  }),
  controlled: ['index'],
  sync: (o: CarouselOptions, cur: StoreState): Partial<StoreState> => syncState(o, cur.index),
  api: (ctx): CarouselApi => {
    const change = createChange(ctx);
    const cur = () => clamp(change.latest('index'), ctx.store.get().count);
    const canPrev = () => {
      const s = ctx.store.get();
      return !s.disabled && s.count > 1 && (s.loop || cur() > 0);
    };
    const canNext = () => {
      const s = ctx.store.get();
      return !s.disabled && s.count > 1 && (s.loop || cur() < s.count - 1);
    };
    const goTo = (nextIdx: number, d?: ChangeOpts) => {
      const s = ctx.store.get();
      if (s.disabled || s.count <= 0 || !Number.isFinite(nextIdx)) return false;
      const whole = Math.trunc(nextIdx);
      const target =
        whole >= 0 && whole < s.count
          ? whole
          : s.loop
            ? ((whole % s.count) + s.count) % s.count
            : clamp(whole, s.count);
      return change('index', target, { reason: d?.reason ?? 'imperative', source: d?.source });
    };
    const roving = createRovingFocus<CarouselOptions, StoreState, SlideProps>(ctx, {
      slot: 'slide',
      stateKey: 'focusedKey',
      tabStopMode: 'roving',
      orientation: () => 'horizontal',
      loop: () => ctx.store.get().loop,
      disabled: ({ props }) => ctx.store.get().disabled || props.disabled === true,
      preferred: ({ props }) => ctx.store.get().index === props.index,
    });
    return {
      index: cur,
      count: () => ctx.store.get().count,
      selectedKey: () =>
        ctx.partsOf('slide').find((r) => (r.props as SlideProps).index === cur())?.key ?? null,
      isSelected: (i) => cur() === i,
      canPrevious: canPrev,
      canNext,
      goTo,
      previous: (d) =>
        canPrev()
          ? goTo(cur() - 1, { reason: d?.reason ?? 'previous-press', source: d?.source })
          : false,
      next: (d) =>
        canNext()
          ? goTo(cur() + 1, { reason: d?.reason ?? 'next-press', source: d?.source })
          : false,
      first: (d) => goTo(0, d),
      last: (d) => goTo(Math.max(0, ctx.store.get().count - 1), d),
      focus: (k) => roving.focus(k),
      roving,
    };
  },
  slots: (slot) => ({
    root: slot<BaseSlotProps, StoreState>({
      role: 'region',
      state: (s) => s,
      attrs: (s): RoleAttrs => ({
        'aria-roledescription': 'carousel',
        'aria-label': s.label,
        'data-index': String(s.index),
        'data-count': String(s.count),
        'data-loop': s.loop ? 'true' : 'false',
        ...(s.disabled ? { 'data-disabled': '' } : {}),
      }),
    }),
    controls: slot<BaseSlotProps, StoreState>({
      state: (s) => s,
      attrs: (s) => (s.disabled ? { 'data-disabled': '' } : {}),
    }),
    previous: slot<BaseSlotProps, { readonly disabled: boolean }>({
      role: 'button',
      focus: 'tab-stop',
      state: (_s, { api }) => ({ disabled: !api.canPrevious() }),
      attrs: (_s, { id, api }) => ({
        id: `${id}-previous`,
        'aria-label': 'Previous slide',
        ...(!api.canPrevious() ? { 'data-disabled': '' } : {}),
      }),
      press: ({ api }, ev) => {
        api.previous({ reason: 'previous-press', source: ev?.source });
      },
    }),
    viewport: slot<BaseSlotProps, StoreState>({
      state: (s) => s,
      attrs: (s, { id }) => ({ id: `${id}-viewport`, 'data-count': String(s.count) }),
    }),
    track: slot<BaseSlotProps, StoreState>({
      state: (s) => s,
      attrs: (s, { id }) => ({ id: `${id}-track`, 'data-index': String(s.index) }),
    }),
    slide: slot<SlideProps, SlideState>({
      role: 'group',
      focus: 'roving',
      props: SLIDE_SCHEMA,
      keys: ['ArrowLeft', 'ArrowRight', 'Home', 'End'],
      on: {
        keyDown: (ev, { key, props, state, api }) => {
          if (state.disabled || props.disabled === true) return;
          const moved = api.roving.handleKeyDown(key, ev);
          const target =
            moved !== undefined ? api.roving.items().find((c) => c.key === moved.key) : undefined;
          if (target !== undefined)
            api.goTo(target.props.index, { reason: 'slide-navigation', source: 'keyboard' });
        },
        focus: ({ key, api }) => api.roving.handleItemFocus(key),
      },
      state: projectSlide,
      attrs: slideAttrs,
      press: ({ key, props, state, api }, ev) => {
        if (state.disabled || props.disabled === true) return;
        api.roving.handleItemFocus(key);
        api.goTo(props.index, { reason: 'slide-press', source: ev?.source });
      },
    }),
    media: slot<SlideProps, SlideState>({
      props: SLIDE_SCHEMA,
      state: projectSlide,
      attrs: (s, { id, key, props }) => ({
        id: `${id}-media-${idPart(key)}`,
        'data-state': props.unavailable === true ? 'unavailable' : 'ready',
        ...(s.index === props.index ? { 'data-selected': '' } : {}),
      }),
    }),
    caption: slot<SlideProps, SlideState>({
      props: SLIDE_SCHEMA,
      state: projectSlide,
      attrs: (s, { id, key, props }) => ({
        id: `${id}-caption-${idPart(key)}`,
        'data-state': s.index === props.index ? 'active' : 'inactive',
        ...(s.index === props.index ? { 'data-selected': '' } : {}),
      }),
    }),
    next: slot<BaseSlotProps, { readonly disabled: boolean }>({
      role: 'button',
      focus: 'tab-stop',
      state: (_s, { api }) => ({ disabled: !api.canNext() }),
      attrs: (_s, { id, api }) => ({
        id: `${id}-next`,
        'aria-label': 'Next slide',
        ...(!api.canNext() ? { 'data-disabled': '' } : {}),
      }),
      press: ({ api }, ev) => {
        api.next({ reason: 'next-press', source: ev?.source });
      },
    }),
    position: slot<BaseSlotProps, StoreState>({
      role: 'status',
      state: (s) => s,
      attrs: (s, { id }) => ({
        id: `${id}-position`,
        'aria-live': 'polite',
        'data-position': formatPosition(s.index, s.count),
      }),
    }),
  }),
  agent: { actions: ['goTo', 'previous', 'next', 'first', 'last', 'focus'] },
});

/** Creates an external imperative controller for a `carousel` instance. */
export function createCarouselController(): ControllerHandle<CarouselApi> {
  return createController<CarouselApi>();
}

/**
 * Renders a bounded gallery on one retained track. Long lists should window
 * their items with the headless primitive, as the Agents strip does.
 */
export function renderCarousel(
  context: KitRenderContext | undefined,
  options: CarouselRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const { items, density, instance: explicit, index, defaultIndex, ...rest } = options;
  const instance = mountPrimitive(
    carouselPrimitive,
    {
      ...rest,
      ...(index !== undefined ? { index } : { defaultIndex: defaultIndex ?? 0 }),
      count: items.length,
    },
    env,
    explicit,
  );
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    if (item !== undefined) instance.part('slide', toSlideProps(item, i));
  }

  const s = instance.getState();
  const base = { instance, context, density };
  const row = (
    part: Parameters<typeof renderPart>[0]['part'],
    children?: (NativeElement | string | null | undefined)[],
    extra?: Partial<Parameters<typeof renderPart>[0]>,
  ) => renderPart({ ...base, part, container: 'row', children, ...extra });

  // Keep one retained track so a second press can retarget an in-flight slide.
  // The viewport clips the strip, including partial tiles on narrow layouts.
  const partStyle = (part: string) =>
    resolvePartStyle(
      env.skin,
      env.tokens,
      { component: 'carousel', part, density: density ?? env.density },
      NEUTRAL_SKIN,
    );
  const size = options.slideSize;
  const beside = options.captionPlacement === 'beside';
  const slideWidth = size?.width ?? partStyle('slide').width;
  const gap = partStyle('track').gap ?? 0;
  const stride = typeof slideWidth === 'number' ? slideWidth + gap : 0;
  const limit = Number.isFinite(options.visibleSlides)
    ? Math.max(1, Math.trunc(options.visibleSlides ?? 1))
    : items.length;
  const maxWidth = stride > 0 && limit < items.length ? limit * stride - gap : undefined;
  const trackWidth = Math.max(0, items.length * stride - gap);
  const viewportWidth = Math.min(s.viewportWidth ?? trackWidth, maxWidth ?? trackWidth);
  const capacity =
    stride > 0 ? Math.max(1, Math.floor((viewportWidth + gap) / stride)) : items.length;
  const first = Math.max(0, s.index - Math.floor((capacity - 1) / 2));
  const offset = Math.min(first * stride, Math.max(0, trackWidth - viewportWidth));
  // Register the full collection for arrow navigation, but only give the keyboard
  // to fully visible slides. A slide wider than the viewport keeps its own stop.
  const inView = (i: number) =>
    i === s.index || (i * stride >= offset && (i + 1) * stride - gap <= offset + viewportWidth);
  // The pointer reaches what the edge leaves of a slide, and a press brings all of it into view.
  const cutByEdge = (i: number) =>
    (i + 1) * stride - gap > offset && i * stride < offset + viewportWidth;
  const available = (i: number) => inView(i) && items[i]?.disabled !== true;
  const remembered = items.findIndex((item) => item.id === s.focusedKey);
  const stop =
    remembered >= 0 && available(remembered)
      ? remembered
      : available(s.index)
        ? s.index
        : items.findIndex((_, i) => available(i));
  const slides = items.map((item, i) => {
    const props = toSlideProps(item, i);
    const unavailable = props.unavailable === true;
    const mediaChild =
      !unavailable && typeof item.src === 'string'
        ? image(item.src).size_full()
        : (item.unavailableLabel ?? 'Media unavailable');
    const slide = instance.part('slide', props);
    const visible = inView(i);
    const tabindex = i === stop && !s.disabled ? '0' : '-1';
    return renderPart({
      ...base,
      part: visible
        ? { ...slide, attrs: { ...slide.attrs, tabindex } }
        : {
            ...slide,
            role: 'presentation',
            attrs: { id: slide.attrs.id, 'aria-hidden': 'true' },
            focusMode: undefined,
            hasPress: slide.hasPress && cutByEdge(i),
            onKeyDown: undefined,
            onFocus: undefined,
          },
      container: beside ? 'row' : 'column',
      focused: visible && item.focused,
      tooltip: visible ? item.tooltip : undefined,
      styleOverride: size === undefined ? undefined : { width: size.width },
      children: [
        row(instance.part('media', props), [mediaChild], {
          variant: unavailable ? 'unavailable' : 'ready',
          styleOverride:
            size === undefined
              ? undefined
              : { width: size.mediaWidth, height: size.mediaHeight, flexShrink: 0 },
        }),
        row(
          instance.part('caption', props),
          // A sized tile keeps its zone out of view too: its words would jump as it slides in.
          [
            (visible || size !== undefined) && !slide.state.disabled
              ? (item.captionZone ?? item.caption)
              : item.caption,
          ],
          size === undefined ? {} : { styleOverride: { minWidth: 0, truncate: false } },
        ),
      ],
    });
  });

  const track = row(instance.part('track'), slides, {
    styleOverride: {
      position: 'relative',
      flexShrink: 0,
      inset: { left: 0 - offset },
      transitions: [{ property: 'left', duration: env.tokens.motion.normalMs, easing: 'ease-out' }],
    },
  });
  const viewport = row(instance.part('viewport'), [track], { styleOverride: { maxWidth } });
  if (env.host || explicit)
    viewport?.on_size_change(({ width }, cx) => {
      if (Number.isFinite(width) && width > 0 && instance.getState().viewportWidth !== width) {
        instance.store.set({ viewportWidth: width });
        cx.notify();
      }
    });

  const controls = row(instance.part('controls'), [
    row(instance.part('previous'), undefined, {
      glyphOrientation: 'left',
      tooltip: options.previousLabel ?? 'Previous slide',
    }),
    viewport,
    row(instance.part('next'), undefined, {
      glyphOrientation: 'right',
      tooltip: options.nextLabel ?? 'Next slide',
    }),
  ]);
  const position =
    options.showPosition === false
      ? null
      : row(instance.part('position'), [
          options.visibleSlides ? `${s.index + 1} / ${s.count}` : formatPosition(s.index, s.count),
        ]);
  if (options.visibleSlides) position?.justify_center();
  return (
    renderPart({
      ...base,
      part: instance.part('root'),
      container: 'column',
      children: [controls, position],
    }) ?? div().id(options.id)
  );
}

function syncState(o: CarouselOptions, fallbackIndex: number) {
  const count =
    o.count !== undefined && Number.isFinite(o.count) ? Math.max(0, Math.trunc(o.count)) : 0;
  return {
    index: clamp(o.index ?? fallbackIndex, count),
    count,
    loop: o.loop === true,
    disabled: o.disabled === true,
    label: o.label ?? 'Carousel',
  };
}

function clamp(raw: number, count: number): number {
  return count > 0 && Number.isFinite(raw) ? Math.max(0, Math.min(count - 1, Math.trunc(raw))) : 0;
}

function formatPosition(index: number, count: number): string {
  return count <= 0 ? '0 of 0' : `${clamp(index, count) + 1} of ${count}`;
}

function toSlideProps(item: CarouselSlideInput, index: number): SlideProps {
  const unavailable =
    item.imageFailed === true || typeof item.src !== 'string' || item.src.trim().length === 0;
  return { value: item.id, index, disabled: item.disabled, unavailable, ariaLabel: item.ariaLabel };
}

function projectSlide(s: StoreState, ctx: { readonly props: SlideProps }): SlideState {
  return {
    selected: s.index === ctx.props.index,
    disabled: s.disabled || ctx.props.disabled === true,
    unavailable: ctx.props.unavailable === true,
  };
}

function slideAttrs(
  s: StoreState,
  ctx: {
    readonly id: string;
    readonly key: string;
    readonly props: SlideProps;
    readonly api: CarouselApi;
  },
): RoleAttrs {
  const selected = s.index === ctx.props.index;
  const disabled = s.disabled || ctx.props.disabled === true;
  return {
    id: `${ctx.id}-slide-${idPart(ctx.key)}`,
    tabindex: String(ctx.api.roving.tabIndexFor(s, ctx.key, disabled)),
    'aria-roledescription': 'slide',
    'aria-label': ctx.props.ariaLabel ?? formatPosition(ctx.props.index, s.count),
    ...(selected ? { 'aria-current': 'true', 'data-selected': '' } : {}),
    ...(disabled ? { 'aria-disabled': 'true', 'data-disabled': '' } : {}),
    'data-state': selected ? 'active' : 'inactive',
    'data-index': String(ctx.props.index),
  };
}
