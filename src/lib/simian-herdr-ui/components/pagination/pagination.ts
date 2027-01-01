/**
 * Headless `pagination` primitive and GPUI adapter renderer.
 *
 * Supports discrete page navigation (`1..totalPages`) in both compact mode
 * (previous + fixed-width "current of total" caption + next) and selectable
 * page-list mode with deterministic ellipsis ranges. Keeps both boundary
 * controls present at first and last pages with disabled boundary states.
 */

import { div, type NativeElement } from 'gpui-kit';
import {
  type KitRenderContext,
  mountPrimitive,
  renderPart,
  renderSlotPendingMark,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type KitKeyEvent,
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';
import type { KitDensity, KitSize, KitTone } from '../../skins/contract.ts';
import {
  type ChangeDetails,
  type ChangeDispatchOptions,
  type ChangeSource,
  type ControllerHandle,
  createChange,
  createController,
} from '../../store.ts';

type PaginationMode = 'compact' | 'pages';
export type PaginationChangeReason =
  'previous-press' | 'next-press' | 'page-press' | 'step-key' | 'imperative';

export type PaginationItem =
  | { readonly kind: 'page'; readonly page: number }
  | { readonly kind: 'ellipsis'; readonly id: string };

export interface PaginationPageSlotProps extends BaseSlotProps {
  readonly value: number;
}

export interface PaginationEllipsisSlotProps extends BaseSlotProps {
  readonly id: string;
}

export interface PaginationPartState {
  readonly page: number;
  readonly totalPages: number;
  readonly mode: PaginationMode;
  readonly disabled: boolean;
  readonly pending: boolean;
  readonly selected?: boolean | undefined;
}

interface PaginationStoreState {
  readonly page: number;
  readonly totalPages: number;
  readonly mode: PaginationMode;
  readonly showCaption: boolean;
  readonly siblingCount: number;
  readonly boundaryCount: number;
  readonly disabled: boolean;
  readonly pending: boolean;
  readonly reservePendingSpace: boolean;
  readonly ariaLabel: string;
}

export interface PaginationApi {
  readonly getPage: () => number;
  readonly getTotalPages: () => number;
  readonly canPrevious: () => boolean;
  readonly canNext: () => boolean;
  readonly setPage: (
    nextPage: number,
    details?: ChangeDispatchOptions<PaginationChangeReason>,
  ) => boolean;
  readonly previous: (source?: ChangeSource) => boolean;
  readonly next: (source?: ChangeSource) => boolean;
  readonly first: (source?: ChangeSource) => boolean;
  readonly last: (source?: ChangeSource) => boolean;
  readonly handleKeyDown: (event: KitKeyEvent) => void;
}

export type PaginationController = ControllerHandle<PaginationApi>;

export interface PaginationOptions extends PrimitiveBaseOptions {
  readonly page?: number | undefined;
  readonly defaultPage?: number | undefined;
  readonly totalPages: number;
  readonly mode?: PaginationMode | undefined;
  readonly showCaption?: boolean | undefined;
  readonly siblingCount?: number | undefined;
  readonly boundaryCount?: number | undefined;
  readonly disabled?: boolean | undefined;
  readonly pending?: boolean | undefined;
  readonly reservePendingSpace?: boolean | undefined;
  readonly ariaLabel?: string | undefined;
  readonly onPageChange?:
    | ((page: number, details: ChangeDetails<PaginationChangeReason>) => void)
    | undefined;
  readonly controller?: PaginationController | undefined;
}

export interface PaginationRenderOptions extends Omit<PaginationOptions, 'id'> {
  readonly id: string;
  readonly focusedPart?: 'previous' | 'next' | number | undefined;
  readonly wrapPages?: boolean | undefined;
  readonly pageTooltip?: ((page: number) => string | undefined) | undefined;
  readonly previousLabel?: string | undefined;
  readonly nextLabel?: string | undefined;
  readonly captionSeparator?: string | undefined;
  readonly tone?: KitTone | undefined;
  readonly density?: KitDensity | undefined;
  readonly size?: KitSize | undefined;
  readonly instance?: PaginationPrimitiveInstance | undefined;
}

const PAGINATION_KEYS = ['ArrowLeft', 'ArrowRight', 'Home', 'End'] as const;

/**
 * Computes the ordered sequence of selectable page items and ellipsis markers
 * for `page` within `1..totalPages`, never replacing a single page with an ellipsis.
 */
export function computePaginationItems(
  page: number,
  totalPages: number,
  siblingCount = 1,
  boundaryCount = 1,
): PaginationItem[] {
  const total = normalizeTotalPages(totalPages);
  const current = clampPage(page, total);
  const siblings = Math.max(0, Math.round(siblingCount));
  const boundaries = Math.max(1, Math.round(boundaryCount));

  const wanted = new Set<number>();
  for (let p = 1; p <= Math.min(boundaries, total); p += 1) wanted.add(p);
  for (let p = Math.max(1, total - boundaries + 1); p <= total; p += 1) wanted.add(p);
  for (let p = Math.max(1, current - siblings); p <= Math.min(total, current + siblings); p += 1) {
    wanted.add(p);
  }

  const sorted = [...wanted].sort((a, b) => a - b);
  const items: PaginationItem[] = [];
  let ellipsisIndex = 0;

  for (let i = 0; i < sorted.length; i += 1) {
    const p = sorted[i];
    if (p === undefined) continue;
    const prev = i > 0 ? sorted[i - 1] : undefined;
    if (prev !== undefined && p - prev === 2) {
      items.push({ kind: 'page', page: prev + 1 });
    } else if (prev !== undefined && p - prev > 2) {
      ellipsisIndex += 1;
      items.push({ kind: 'ellipsis', id: `gap-${ellipsisIndex}` });
    }
    items.push({ kind: 'page', page: p });
  }
  return items;
}

export const paginationPrimitive = definePrimitive({
  name: 'pagination',
  options: {
    page: 'number',
    defaultPage: 'number',
    totalPages: 'number',
    mode: 'string',
    showCaption: 'boolean',
    siblingCount: 'number',
    boundaryCount: 'number',
    disabled: 'boolean',
    pending: 'boolean',
    reservePendingSpace: 'boolean',
    ariaLabel: 'string',
    onPageChange: 'callback',
    controller: 'value',
  },
  state: (options: PaginationOptions): PaginationStoreState => {
    const base = syncPaginationFlags(options);
    return { ...base, page: clampPage(options.page ?? options.defaultPage ?? 1, base.totalPages) };
  },
  controlled: ['page'],
  sync: (options: PaginationOptions, prev: PaginationStoreState): Partial<PaginationStoreState> => {
    const base = syncPaginationFlags(options);
    return { ...base, page: clampPage(options.page ?? prev.page, base.totalPages) };
  },
  api: (context): PaginationApi => {
    const change = createChange(context);
    const isBlocked = (): boolean => {
      const s = context.store.get();
      return s.disabled || s.pending;
    };
    const setPage = (
      raw: number,
      details?: ChangeDispatchOptions<PaginationChangeReason>,
    ): boolean => {
      if (isBlocked()) return false;
      return change('page', clampPage(raw, context.store.get().totalPages), details);
    };
    const previous = (source: ChangeSource = 'pointer'): boolean =>
      setPage(change.latest('page') - 1, { reason: 'previous-press', source });
    const next = (source: ChangeSource = 'pointer'): boolean =>
      setPage(change.latest('page') + 1, { reason: 'next-press', source });
    const first = (source: ChangeSource = 'keyboard'): boolean =>
      setPage(1, { reason: 'step-key', source });
    const last = (source: ChangeSource = 'keyboard'): boolean =>
      setPage(context.store.get().totalPages, { reason: 'step-key', source });

    return {
      getPage: () => change.latest('page'),
      getTotalPages: () => context.store.get().totalPages,
      canPrevious: () => !isBlocked() && change.latest('page') > 1,
      canNext: () => !isBlocked() && change.latest('page') < context.store.get().totalPages,
      setPage,
      previous,
      next,
      first,
      last,
      handleKeyDown: (event: KitKeyEvent) => {
        if (isBlocked()) return;
        switch (event.key) {
          case 'ArrowLeft':
            event.stopPropagation();
            previous('keyboard');
            return;
          case 'ArrowRight':
            event.stopPropagation();
            next('keyboard');
            return;
          case 'Home':
            event.stopPropagation();
            first('keyboard');
            return;
          case 'End':
            event.stopPropagation();
            last('keyboard');
        }
      },
    };
  },
  slots: (slot) => ({
    root: slot<BaseSlotProps, PaginationPartState>({
      role: 'navigation',
      state: projectBaseState,
      attrs: (s) => ({
        'aria-label': s.ariaLabel,
        ...(s.disabled ? { 'aria-disabled': 'true', 'data-disabled': '' } : {}),
        ...(s.pending ? { 'aria-busy': 'true', 'data-pending': '' } : {}),
        'data-mode': s.mode,
        'data-page': String(s.page),
        'data-total': String(s.totalPages),
      }),
    }),
    previous: slot<BaseSlotProps, PaginationPartState>({
      role: 'button',
      focus: 'tab-stop',
      keys: PAGINATION_KEYS,
      state: (s) => ({ ...projectBaseState(s), disabled: s.disabled || s.pending || s.page <= 1 }),
      attrs: (s) => ({
        'aria-label': 'Previous page',
        ...(s.disabled || s.pending || s.page <= 1 ? { 'data-disabled': '' } : {}),
      }),
      press: ({ api }, event) => {
        api.previous(event?.source ?? 'pointer');
      },
      on: { keyDown: (ev, { api }) => api.handleKeyDown(ev) },
    }),
    next: slot<BaseSlotProps, PaginationPartState>({
      role: 'button',
      focus: 'tab-stop',
      keys: PAGINATION_KEYS,
      state: (s) => ({
        ...projectBaseState(s),
        disabled: s.disabled || s.pending || s.page >= s.totalPages,
      }),
      attrs: (s) => ({
        'aria-label': 'Next page',
        ...(s.disabled || s.pending || s.page >= s.totalPages ? { 'data-disabled': '' } : {}),
      }),
      press: ({ api }, event) => {
        api.next(event?.source ?? 'pointer');
      },
      on: { keyDown: (ev, { api }) => api.handleKeyDown(ev) },
    }),
    caption: slot<BaseSlotProps, PaginationPartState>({
      role: 'status',
      present: (s) => s.showCaption,
      state: projectBaseState,
      attrs: (s) => ({ 'data-page': String(s.page), 'data-total': String(s.totalPages) }),
    }),
    current: slot<BaseSlotProps, PaginationPartState>({ state: projectBaseState }),
    total: slot<BaseSlotProps, PaginationPartState>({ state: projectBaseState }),
    list: slot<BaseSlotProps, PaginationPartState>({
      role: 'list',
      present: (s) => s.mode === 'pages',
      state: projectBaseState,
    }),
    page: slot<PaginationPageSlotProps, PaginationPartState>({
      role: 'button',
      focus: 'tab-stop',
      props: { value: 'number' },
      keys: PAGINATION_KEYS,
      state: (s, { props }) => ({
        ...projectBaseState(s),
        selected: s.page === props.value,
        disabled: s.disabled || s.pending,
      }),
      attrs: (s, { props }) => ({
        'aria-label': `Page ${props.value}`,
        ...(s.page === props.value ? { 'aria-current': 'page', 'data-selected': '' } : {}),
        ...(s.disabled || s.pending ? { 'data-disabled': '' } : {}),
      }),
      press: ({ props, api }, event) => {
        api.setPage(props.value, { reason: 'page-press', source: event?.source ?? 'pointer' });
      },
      on: { keyDown: (ev, { api }) => api.handleKeyDown(ev) },
    }),
    ellipsis: slot<PaginationEllipsisSlotProps, PaginationPartState>({
      role: 'presentation',
      props: { id: 'string' },
      state: projectBaseState,
    }),
    spinner: slot<BaseSlotProps, PaginationPartState>({
      role: 'presentation',
      present: (s) => s.pending || s.reservePendingSpace,
      state: projectBaseState,
    }),
  }),
  agent: { actions: ['setPage', 'previous', 'next', 'first', 'last'] },
});

type PaginationPrimitiveInstance = ReturnType<typeof paginationPrimitive.create>;

/** Creates an external imperative controller for a `pagination` instance. */
export function createPaginationController(): PaginationController {
  return createController<PaginationApi>();
}

/** Renders a `pagination` component into a GPUI `NativeElement` using the active skin. */
export function renderPagination(
  context: KitRenderContext | undefined,
  options: PaginationRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const instance = mountPrimitive(paginationPrimitive, options, env, options.instance);
  const s = instance.getState();
  const shared = {
    instance,
    context,
    variant: s.mode,
    notifyOnActivation: options.page !== undefined && options.onPageChange !== undefined,
    tone: options.tone,
    density: options.density,
    size: options.size,
  };

  const prevEl = renderPart({
    ...shared,
    part: instance.part('previous'),
    container: 'row',
    focused: options.focusedPart === 'previous',
    ...(options.previousLabel === undefined
      ? { glyphOrientation: 'left' }
      : { children: [options.previousLabel] }),
  });

  const currentEl = renderPart({
    ...shared,
    part: instance.part('current'),
    container: 'row',
    children: [String(s.page)],
  });
  const totalEl = renderPart({
    ...shared,
    part: instance.part('total'),
    children: [String(s.totalPages)],
  });
  const captionEl = renderPart({
    ...shared,
    part: instance.part('caption'),
    container: 'row',
    children: [currentEl, div().child(options.captionSeparator ?? ' of '), totalEl],
  });

  const pageEls =
    s.mode === 'pages'
      ? computePaginationItems(s.page, s.totalPages, s.siblingCount, s.boundaryCount).map((item) =>
          item.kind === 'ellipsis'
            ? renderPart({
                ...shared,
                part: instance.part('ellipsis', { id: item.id }),
                container: 'row',
                children: ['…'],
              })
            : renderPart({
                ...shared,
                part: instance.part('page', { value: item.page }),
                container: 'row',
                focused: options.focusedPart === item.page,
                tooltip: options.pageTooltip?.(item.page),
                children: [String(item.page)],
              }),
        )
      : [];
  const listEl = renderPart({
    ...shared,
    part: instance.part('list'),
    container: 'row',
    children: pageEls,
  });

  if (options.wrapPages) listEl?.min_w(env.tokens.space.s0).flex_wrap();

  const nextEl = renderPart({
    ...shared,
    part: instance.part('next'),
    container: 'row',
    focused: options.focusedPart === 'next',
    ...(options.nextLabel === undefined
      ? { glyphOrientation: 'right' }
      : { children: [options.nextLabel] }),
  });

  const pendingMark = s.pending
    ? renderSlotPendingMark(env, {
        component: 'pagination',
        part: 'spinner',
        density: options.density ?? env.density,
        size: options.size,
        states: ['busy'],
      })
    : null;
  const spinnerEl = renderPart({
    ...shared,
    part: instance.part('spinner'),
    container: 'row',
    children: pendingMark !== null ? [pendingMark] : [],
  });

  const rootEl = renderPart({
    ...shared,
    part: instance.part('root'),
    container: 'row',
    children: [prevEl, listEl, captionEl, nextEl, spinnerEl],
  });
  return rootEl ?? div().id(options.id);
}

function syncPaginationFlags(options: PaginationOptions) {
  const mode: PaginationMode = options.mode ?? 'compact';
  return {
    totalPages: normalizeTotalPages(options.totalPages),
    mode,
    showCaption: options.showCaption ?? mode === 'compact',
    siblingCount: Math.max(0, Math.round(options.siblingCount ?? 1)),
    boundaryCount: Math.max(1, Math.round(options.boundaryCount ?? 1)),
    disabled: options.disabled === true,
    pending: options.pending === true,
    reservePendingSpace: options.reservePendingSpace === true,
    ariaLabel: options.ariaLabel ?? 'Pagination',
  };
}

function normalizeTotalPages(raw: number): number {
  return Number.isFinite(raw) ? Math.max(1, Math.round(raw)) : 1;
}

function clampPage(raw: number, totalPages: number): number {
  return Number.isFinite(raw) ? Math.max(1, Math.min(totalPages, Math.round(raw))) : 1;
}

function projectBaseState(s: PaginationStoreState): PaginationPartState {
  return {
    page: s.page,
    totalPages: s.totalPages,
    mode: s.mode,
    disabled: s.disabled,
    pending: s.pending,
  };
}
