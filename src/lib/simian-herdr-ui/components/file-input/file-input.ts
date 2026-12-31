/**
 * Headless `file-input` primitive and GPUI adapter renderer.
 *
 * Pure and injectable across host and test contexts: accepts an injected
 * `pickFiles` callback and `hostAvailable` capability flag rather than
 * importing `herdr`, wires native GPUI `.on_drop` on the dropzone, validates
 * post-pick and post-drop file extensions, and surfaces selection,
 * replacement, pending, host-unavailable, and error states.
 */

import { v_flex } from 'gpui-base';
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
import {
  type ChangeDetails,
  type ChangeSource,
  type ControllerHandle,
  createChange,
  createController,
} from '../../store.ts';

type FileInputChangeReason = 'pick' | 'drop' | 'replace' | 'remove' | 'clear' | 'imperative';
type FileInputPicker = (options?: {
  readonly prompt?: string | undefined;
  readonly multiple?: boolean | undefined;
}) => Promise<readonly string[] | null>;

interface FileInputApi {
  readonly getFiles: () => readonly string[];
  readonly getError: () => string | null;
  readonly isPending: () => boolean;
  readonly isHostAvailable: () => boolean;
  readonly pick: (source?: ChangeSource) => Promise<boolean>;
  readonly drop: (paths: readonly string[]) => boolean;
  readonly remove: (path: string, source?: ChangeSource) => boolean;
  readonly clear: (source?: ChangeSource) => boolean;
  readonly setFiles: (paths: readonly string[]) => boolean;
  readonly clearError: () => void;
}

type FileInputController = ControllerHandle<FileInputApi>;
type FileInputStoreState = ReturnType<typeof syncFlags> & {
  files: readonly string[];
  pending: boolean;
  error: string | null;
};
type FileInputPartState = {
  disabled: boolean;
  pending: boolean;
  invalid: boolean;
  selected: boolean;
  hostAvailable: boolean;
};
type FileItemSlotProps = BaseSlotProps & { path: string; index: number };

interface FileInputOptions extends PrimitiveBaseOptions {
  readonly files?: readonly string[] | undefined;
  readonly defaultFiles?: readonly string[] | undefined;
  readonly onFilesChange?:
    | ((files: readonly string[], details: ChangeDetails<FileInputChangeReason>) => void)
    | undefined;
  readonly pickFiles?: FileInputPicker | undefined;
  readonly hostAvailable?: boolean | undefined;
  readonly multiple?: boolean | undefined;
  readonly acceptExtensions?: readonly string[] | undefined;
  readonly prompt?: string | undefined;
  readonly chooseLabel?: string | undefined;
  readonly replaceLabel?: string | undefined;
  readonly placeholder?: string | undefined;
  readonly ariaLabel?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly error?: string | null | undefined;
  readonly defaultError?: string | null | undefined;
  readonly controller?: FileInputController | undefined;
}

interface FileInputRenderOptions extends Omit<FileInputOptions, 'id'> {
  readonly id: string;
  readonly density?: KitDensity | undefined;
  readonly tone?: KitTone | undefined;
  readonly reducedMotion?: boolean | undefined;
  readonly focused?: boolean | undefined;
  readonly instance?: ReturnType<typeof fileInputPrimitive.create> | undefined;
}

const HOST_UNAVAILABLE_NOTICE = 'Host file dialog unavailable; drop path or inject picker';

export const fileInputPrimitive = definePrimitive({
  name: 'file-input',
  options: {
    files: 'list',
    defaultFiles: 'list',
    onFilesChange: 'callback',
    pickFiles: 'callback',
    hostAvailable: 'boolean',
    multiple: 'boolean',
    acceptExtensions: 'list',
    prompt: 'string',
    chooseLabel: 'string',
    replaceLabel: 'string',
    placeholder: 'string',
    ariaLabel: 'string',
    disabled: 'boolean',
    error: 'value',
    defaultError: 'value',
    controller: 'value',
  },
  controlled: ['files'],
  state: (o: FileInputOptions): FileInputStoreState => ({
    ...syncFlags(o),
    files: cleanPaths(o.files ?? o.defaultFiles ?? []),
    pending: false,
    error: o.error !== undefined ? o.error : (o.defaultError ?? null),
  }),
  sync: (o: FileInputOptions): Partial<FileInputStoreState> => ({
    ...syncFlags(o),
    ...(o.files !== undefined ? { files: cleanPaths(o.files) } : {}),
    ...(o.error !== undefined ? { error: o.error } : {}),
  }),
  api: (ctx): FileInputApi => {
    const change = createChange(ctx);
    const get = ctx.store.get;
    let alive = true;
    let runSeq = 0;
    ctx.onDestroy(() => {
      alive = false;
      runSeq += 1;
    });
    const setErr = (error: string | null) => {
      if (ctx.options().error === undefined) ctx.store.set({ error });
    };
    const commit = (raw: readonly string[], mode: 'pick' | 'drop', source: ChangeSource) => {
      const s = get();
      const cleaned = cleanPaths(raw);
      if (cleaned.length === 0) return false;
      const { accepted, rejected } = splitByExt(
        s.multiple ? cleaned : cleaned.slice(0, 1),
        s.acceptExtensions,
      );
      const errMsg = rejected.length > 0 ? formatExtError(rejected, s.acceptExtensions) : null;
      const first = accepted[0];
      if (first === undefined) {
        if (errMsg !== null) setErr(errMsg);
        return false;
      }
      const cur = change.latest('files');
      const next = s.multiple ? [...new Set([...cur, ...accepted])] : [first];
      const reason: FileInputChangeReason =
        mode === 'drop' ? 'drop' : !s.multiple && cur.length > 0 ? 'replace' : 'pick';
      setErr(errMsg);
      return change('files', next, { reason, source });
    };
    const pick = async (source: ChangeSource = 'pointer'): Promise<boolean> => {
      const s = get();
      if (s.disabled || !s.hostAvailable || s.pending) return false;
      const picker = ctx.options().pickFiles;
      if (picker === undefined) {
        setErr('Host file picker callback is not configured.');
        return false;
      }
      const runId = ++runSeq;
      ctx.store.set({ pending: true });
      setErr(null);
      try {
        const prompt = ctx.options().prompt;
        const chosen = await picker({ ...(prompt ? { prompt } : {}), multiple: s.multiple });
        if (!alive || runId !== runSeq) return false;
        ctx.store.set({ pending: false });
        return chosen !== null && chosen.length > 0 ? commit(chosen, 'pick', source) : false;
      } catch (err: unknown) {
        if (!alive || runId !== runSeq) return false;
        ctx.store.set({ pending: false });
        setErr(
          err instanceof Error && err.message.trim() ? err.message.trim() : 'File picker failed.',
        );
        return false;
      }
    };
    return {
      getFiles: () => get().files,
      getError: () => get().error,
      isPending: () => get().pending,
      isHostAvailable: () => get().hostAvailable,
      pick,
      drop: (paths) => !(get().disabled || get().pending) && commit(paths, 'drop', 'pointer'),
      remove: (path, source = 'pointer') => {
        if (get().disabled || get().pending) return false;
        const cur = change.latest('files');
        const next = cur.filter((p) => p !== path);
        if (next.length === cur.length) return false;
        setErr(null);
        return change('files', next, { reason: 'remove', source });
      },
      clear: (source = 'programmatic') => {
        if (get().disabled || get().pending || change.latest('files').length === 0) return false;
        setErr(null);
        return change('files', [], { reason: 'clear', source });
      },
      setFiles: (paths) => {
        const s = get();
        if (s.disabled || s.pending) return false;
        const cleaned = cleanPaths(paths);
        setErr(null);
        return change('files', s.multiple ? [...new Set(cleaned)] : cleaned.slice(0, 1), {
          reason: 'imperative',
          source: 'programmatic',
        });
      },
      clearError: () => {
        ctx.store.set({ error: null });
      },
    };
  },
  slots: (slot) => ({
    root: slot<BaseSlotProps, FileInputPartState>({
      role: 'group',
      state: projectState,
      attrs: (s, ctx) => ({
        'aria-label': s.ariaLabel ?? 'File input',
        ...(s.error !== null
          ? { 'aria-invalid': 'true', 'aria-errormessage': `${ctx.id}-error` }
          : {}),
        ...(s.pending ? { 'aria-busy': 'true', 'data-pending': '' } : {}),
        ...(s.disabled ? { 'data-disabled': '' } : {}),
        'data-host-available': String(s.hostAvailable),
      }),
    }),
    dropzone: slot<BaseSlotProps, FileInputPartState>({
      state: projectState,
      attrs: (s) => ({
        ...(s.disabled ? { 'data-disabled': '' } : {}),
        ...(s.error !== null ? { 'data-invalid': '' } : {}),
        'data-host-available': String(s.hostAvailable),
      }),
    }),
    trigger: slot<BaseSlotProps, FileInputPartState>({
      role: 'button',
      focus: 'tab-stop',
      state: (s) => ({ ...projectState(s), disabled: s.disabled || !s.hostAvailable }),
      attrs: (s) => ({
        ...(s.pending ? { 'aria-busy': 'true', 'aria-disabled': 'true', 'data-pending': '' } : {}),
        ...(s.disabled || !s.hostAvailable ? { 'data-disabled': '' } : {}),
      }),
      press: ({ api }, ev) => {
        api.pick(ev?.source ?? 'pointer');
      },
    }),
    summary: slot<BaseSlotProps, FileInputPartState>({
      state: projectState,
      attrs: () => ({ 'aria-live': 'polite' }),
    }),
    spinner: slot<BaseSlotProps, FileInputPartState>({
      role: 'presentation',
      present: (s) => s.pending,
      state: projectState,
    }),
    list: slot<BaseSlotProps, FileInputPartState>({
      role: 'list',
      present: (s) => s.files.length > 0,
      state: projectState,
      attrs: () => ({ 'aria-label': 'Selected files' }),
    }),
    item: slot<FileItemSlotProps, FileInputPartState>({
      role: 'listitem',
      props: { path: 'string', index: 'number' },
      state: projectState,
      attrs: (s, ctx) => ({
        'aria-posinset': String(ctx.props.index + 1),
        'aria-setsize': String(s.files.length),
      }),
    }),
    path: slot<FileItemSlotProps, FileInputPartState>({
      props: { path: 'string', index: 'number' },
      state: projectState,
    }),
    remove: slot<FileItemSlotProps, FileInputPartState>({
      role: 'button',
      focus: 'tab-stop',
      props: { path: 'string', index: 'number' },
      state: projectState,
      attrs: (s, ctx) => ({
        'aria-label': `Remove ${extractBasename(ctx.props.path)}`,
        ...(s.pending ? { 'aria-disabled': 'true' } : {}),
        ...(s.disabled ? { 'data-disabled': '' } : {}),
      }),
      press: ({ api, props }, ev) => {
        api.remove(props.path, ev?.source ?? 'pointer');
      },
    }),
    error: slot<BaseSlotProps, FileInputPartState>({
      role: 'alert',
      present: (s) => s.error !== null && s.error.length > 0,
      state: projectState,
      attrs: () => ({ 'aria-live': 'assertive' }),
    }),
  }),
  agent: { actions: ['pick', 'drop', 'remove', 'clear', 'setFiles', 'clearError'] },
});

/** Creates an external imperative controller for a `file-input` instance. */
export function createFileInputController(): FileInputController {
  return createController<FileInputApi>();
}

/** Renders a `file-input` component into a GPUI `NativeElement` using the active skin. */
export function renderFileInput(
  context: KitRenderContext | undefined,
  options: FileInputRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const instance = mountPrimitive(fileInputPrimitive, options, env, options.instance);
  const s = instance.getState();
  const t = env.tokens;
  const base = {
    instance,
    context,
    density: options.density ?? env.density ?? 'regular',
    tone: options.tone,
    reducedMotion: options.reducedMotion,
  };

  const dropzoneEl = renderPart({
    ...base,
    part: instance.part('dropzone'),
    container: 'row',
    children: [
      renderPart({
        ...base,
        part: instance.part('trigger'),
        container: 'row',
        focused: options.focused,
        children: [!s.multiple && s.files.length > 0 ? s.replaceLabel : s.chooseLabel],
      }),
      renderPart({ ...base, part: instance.part('summary'), children: [formatSummary(s)] }),
      renderPart({
        ...base,
        part: instance.part('spinner'),
        container: 'row',
        pendingIndicator: true,
      }),
    ],
  });
  dropzoneEl?.on_drop((ev, cx) => {
    const revBefore = instance.store.version();
    instance.api.drop(ev.paths);
    if (instance.store.version() !== revBefore && typeof cx?.notify === 'function') cx.notify();
  });

  const itemEls = s.files.map((filePath, index) => {
    const props = { id: String(index), path: filePath, index };
    const name = extractBasename(filePath);
    const pathEl = renderPart({
      ...base,
      part: instance.part('path', props),
      tooltip: filePath,
      children: [filePath],
    });
    const nameEl = div()
      .w_full()
      .min_w(t.space.s0)
      .truncate()
      .text_color(s.disabled ? t.colors.disabled : t.colors.foreground)
      .text_size(t.fontSize.sm)
      .font_weight(t.fontWeight.medium)
      .child(name);
    const meta = v_flex()
      .flex_grow(t.space.s1)
      .min_w(t.space.s0)
      .gap(t.space.s2)
      .overflow_hidden()
      .children(pathEl !== null ? [nameEl, pathEl] : [nameEl]);
    const removeEl = renderPart({
      ...base,
      part: instance.part('remove', props),
      container: 'row',
      tooltip: `Remove ${name}`,
      children: ['×'],
    });
    return renderPart({
      ...base,
      part: instance.part('item', props),
      container: 'row',
      children: [meta, removeEl],
    });
  });

  const errorEl = renderPart({
    ...base,
    part: instance.part('error'),
    container: 'row',
    children: s.error !== null ? [s.error] : [],
  });
  errorEl?.whitespace_normal();
  const rootEl = renderPart({
    ...base,
    part: instance.part('root'),
    container: 'column',
    children: [
      dropzoneEl,
      renderPart({ ...base, part: instance.part('list'), container: 'column', children: itemEls }),
      errorEl,
    ],
  });
  return rootEl ?? div().id(options.id);
}

function syncFlags(o: FileInputOptions) {
  return {
    multiple: o.multiple === true,
    acceptExtensions: normalizeExts(o.acceptExtensions),
    hostAvailable: o.hostAvailable ?? o.pickFiles !== undefined,
    disabled: o.disabled === true,
    chooseLabel: o.chooseLabel ?? 'Choose file...',
    replaceLabel: o.replaceLabel ?? 'Replace file...',
    placeholder: o.placeholder,
    ariaLabel: o.ariaLabel,
  };
}

function projectState(s: FileInputStoreState): FileInputPartState {
  return {
    disabled: s.disabled,
    pending: s.pending,
    invalid: s.error !== null,
    selected: s.files.length > 0,
    hostAvailable: s.hostAvailable,
  };
}

function cleanPaths(paths: readonly string[]): string[] {
  return paths.map((p) => p.trim()).filter((p) => p.length > 0);
}

function normalizeExts(exts: readonly string[] | undefined): string[] {
  if (!exts?.length) return [];
  return [
    ...new Set(
      exts
        .map((r) => r.trim().toLowerCase())
        .filter(Boolean)
        .map((s) => (s.startsWith('.') ? s : `.${s}`)),
    ),
  ];
}

function extractBasename(filePath: string): string {
  const norm = filePath.replace(/\\/g, '/').replace(/\/+$/, '');
  const idx = norm.lastIndexOf('/');
  return idx >= 0 ? norm.slice(idx + 1) : norm;
}

function splitByExt(paths: readonly string[], allowed: readonly string[]) {
  if (allowed.length === 0) return { accepted: [...paths], rejected: [] as string[] };
  const accepted: string[] = [];
  const rejected: string[] = [];
  for (const p of paths) {
    const base = extractBasename(p).toLowerCase();
    (allowed.some((ext) => base.endsWith(ext)) ? accepted : rejected).push(p);
  }
  return { accepted, rejected };
}

function formatExtError(rejected: readonly string[], allowed: readonly string[]): string {
  const names = rejected.map((p) => `"${extractBasename(p)}"`).join(', ');
  return `Unsupported ${rejected.length === 1 ? 'file type' : 'file types'} ${names}; expected ${allowed.join(', ')}.`;
}

function formatSummary(s: FileInputStoreState): string {
  if (!s.hostAvailable) return HOST_UNAVAILABLE_NOTICE;
  if (s.pending) return 'Waiting for file selection...';
  if (s.files.length === 0) {
    return (
      s.placeholder ||
      (s.acceptExtensions.length > 0
        ? `No file selected (${s.acceptExtensions.join(', ')})`
        : 'No file selected; choose or drop a file')
    );
  }
  return s.files.length === 1
    ? extractBasename(s.files[0] ?? '')
    : `${s.files.length} files selected`;
}
