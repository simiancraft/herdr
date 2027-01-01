/**
 * Element-tree inspector and interactive keyboard/pointer driver for
 * `simian-herdr-ui` pattern checks and component tests.
 *
 * Pure ES2022 TypeScript so `tsc -p src` verifies it alongside the kit while
 * `esbuild` omits it from production mod bundles that do not import `testing/`.
 */

import type { Context, MouseButtonEvent } from 'gpui-kit';
import { CutRender } from '../adapter/cut-render.ts';
import { createKitHost, formatPartAddress, type KitHost } from '../adapter/host.ts';
import { enablePartMetaTracking, getPartMeta } from '../adapter/meta.ts';
import {
  clearSuppressedKeyboardClicks,
  type KitRenderContext,
  releaseHeldKeyboardActivation,
} from '../adapter/render-part.ts';
import type { KitDensity, KitSkin } from '../skins/contract.ts';
import { NEUTRAL_SKIN } from '../skins/neutral.ts';
import { type KitTokens, resolveKitTokens } from '../skins/tokens.ts';

interface InspectableCall {
  readonly method: string;
  readonly args: readonly unknown[];
}

export interface InspectableNode {
  readonly kind: string;
  readonly idName: string | null;
  readonly texts: readonly string[];
  readonly tooltipText: string | null;
  readonly childNodes: readonly InspectableNode[];
  readonly calls: readonly InspectableCall[];
  readonly onClick: ((...args: unknown[]) => unknown) | null;
  readonly onKeyDown: ((...args: unknown[]) => unknown) | null;
  readonly onKeyUp: ((...args: unknown[]) => unknown) | null;
}

interface DriverKeyModifiers {
  readonly shift?: boolean | undefined;
  readonly control?: boolean | undefined;
  readonly alt?: boolean | undefined;
  readonly platform?: boolean | undefined;
  readonly isHeld?: boolean | undefined;
}

export interface MountedTreeDriver {
  readonly host: KitHost;
  readonly context: KitRenderContext;
  readonly root: () => InspectableNode;
  readonly rerender: () => InspectableNode;
  readonly focusedId: () => string | null;
  readonly focusedNode: () => InspectableNode | null;
  readonly focus: (target: string | InspectableNode) => InspectableNode | null;
  readonly tab: () => InspectableNode | null;
  readonly shiftTab: () => InspectableNode | null;
  readonly tabStops: () => readonly InspectableNode[];
  readonly click: (target: string | InspectableNode) => void;
  /** One press of the pointer as the host reports it: outside presses first, then down and up. */
  readonly press: (target: string | InspectableNode) => void;
  readonly pressKey: (key: string, modifiers?: DriverKeyModifiers) => void;
  readonly dispose: () => void;
}

export interface TreeDriverOptions {
  readonly tokens?: KitTokens | undefined;
  readonly skin?: KitSkin | undefined;
  readonly host?: KitHost | undefined;
  readonly density?: KitDensity | undefined;
  readonly reducedMotion?: boolean | undefined;
}

/**
 * Collects all visible text strings beneath `node` in depth-first order.
 */
export function collectNodeText(node: InspectableNode): string[] {
  const result = [...node.texts];
  for (const child of node.childNodes) {
    result.push(...collectNodeText(child));
  }
  return result;
}

/**
 * Returns the last argument passed to `methodName` on `node`, or `undefined`.
 */
export function readLastCallArg(node: InspectableNode, methodName: string): unknown {
  for (let i = node.calls.length - 1; i >= 0; i -= 1) {
    const entry = node.calls[i];
    if (entry !== undefined && entry.method === methodName) {
      return entry.args[0];
    }
  }
  return undefined;
}

/**
 * Reads the canonical WAI-ARIA role of `node` from its part metadata or GPUI `.role(...)` call.
 */
export function roleOfNode(node: InspectableNode): string | undefined {
  const meta = getPartMeta(node);
  if (meta?.role !== undefined) {
    return meta.role;
  }
  const gpuiRole = readLastCallArg(node, 'role');
  if (typeof gpuiRole === 'string') {
    return GPUI_ROLE_TO_ARIA[gpuiRole] ?? gpuiRole;
  }
  return undefined;
}

/**
 * Reads the GPUI `.role(...)` value recorded on `node`.
 */
export function gpuiRoleOfNode(node: InspectableNode): string | undefined {
  const raw = readLastCallArg(node, 'role');
  return typeof raw === 'string' ? raw : undefined;
}

/**
 * Reads a semantic ARIA or `data-*` attribute recorded on `node`.
 */
export function attrOfNode(node: InspectableNode, attrName: string): string | undefined {
  const meta = getPartMeta(node);
  if (meta !== undefined) {
    if (attrName === 'data-slot') return meta.dataSlot;
    if (attrName === 'id') return meta.domId;
    if (attrName in meta.attrs) return meta.attrs[attrName];
  }
  if (attrName === 'id' && node.idName !== null) {
    return node.idName;
  }
  if (attrName === 'aria-label') {
    const labelCall = readLastCallArg(node, 'accessibility_label');
    if (typeof labelCall === 'string') return labelCall;
  }
  if (attrName === 'aria-level') {
    const lvlCall = readLastCallArg(node, 'aria_level');
    if (typeof lvlCall === 'number') return String(lvlCall);
  }
  return undefined;
}

/**
 * Computes the accessible name of `node` inside `treeRoot`:
 * `aria-label`, then referenced `aria-labelledby` text, then visible descendant text.
 */
export function accessibleNameOf(node: InspectableNode, treeRoot: InspectableNode): string {
  const directLabel = attrOfNode(node, 'aria-label');
  if (directLabel !== undefined && directLabel.trim().length > 0) {
    return directLabel.trim();
  }
  const labelledBy = attrOfNode(node, 'aria-labelledby');
  if (labelledBy !== undefined && labelledBy.trim().length > 0) {
    const parts: string[] = [];
    for (const refId of splitIdList(labelledBy)) {
      const target = findNodeById(treeRoot, refId);
      if (target !== null) {
        const text = collectNodeText(target).join(' ').trim();
        if (text.length > 0) parts.push(text);
      }
    }
    if (parts.length > 0) {
      return parts.join(' ');
    }
  }
  return collectNodeText(node).join(' ').trim();
}

/**
 * Returns true when `node` is natively disabled or carries `aria-disabled="true"`.
 */
export function isNodeDisabled(node: InspectableNode): boolean {
  const meta = getPartMeta(node);
  if (meta?.disabled === true) return true;
  if (attrOfNode(node, 'aria-disabled') === 'true') return true;
  return readLastCallArg(node, 'disabled') === true;
}

/**
 * Returns true when `node` carries `aria-readonly="true"`.
 */
export function isNodeReadOnly(node: InspectableNode): boolean {
  return attrOfNode(node, 'aria-readonly') === 'true';
}

/**
 * Reads the tab-stop configuration of `node` from GPUI calls and metadata.
 */
export function tabStopInfoOf(node: InspectableNode): {
  readonly tabIndex: number | null;
  readonly tabStop: boolean;
} {
  const tabIndexCall = readLastCallArg(node, 'tab_index');
  const tabStopCall = readLastCallArg(node, 'tab_stop');
  const meta = getPartMeta(node);
  const tabIndex = typeof tabIndexCall === 'number' ? tabIndexCall : (meta?.tabIndex ?? null);
  const tabStop =
    typeof tabStopCall === 'boolean'
      ? tabStopCall
      : (meta?.tabStop ?? (tabIndex !== null && tabIndex >= 0));
  return { tabIndex, tabStop };
}

/**
 * Flattens every node in `root` in pre-order depth-first sequence.
 */
export function findAllNodes(root: InspectableNode): InspectableNode[] {
  const out: InspectableNode[] = [root];
  for (const child of root.childNodes) {
    out.push(...findAllNodes(child));
  }
  return out;
}

/**
 * Finds the first node with `idName === targetId`.
 */
export function findNodeById(root: InspectableNode, targetId: string): InspectableNode | null {
  if (root.idName === targetId) return root;
  for (const child of root.childNodes) {
    const match = findNodeById(child, targetId);
    if (match !== null) return match;
  }
  return null;
}

/** The node with this id; an error says which one is missing. */
export function requireNode(root: InspectableNode, id: string): InspectableNode {
  const node = findNodeById(root, id);
  if (node === null) {
    throw new Error(`Expected node #${id} to exist in rendered tree`);
  }
  return node;
}

/**
 * Finds all nodes whose WAI-ARIA role is in `roles`.
 */
export function findNodesByRole(
  root: InspectableNode,
  roles: readonly string[],
): InspectableNode[] {
  const allowed = new Set<string>(roles);
  return findAllNodes(root).filter((node) => {
    const role = roleOfNode(node);
    return role !== undefined && allowed.has(role);
  });
}

/**
 * Finds all nodes matching a kit `data-slot` value (for example `'switch-thumb'`).
 */
export function findNodesBySlot(root: InspectableNode, dataSlot: string): InspectableNode[] {
  return findAllNodes(root).filter((node) => attrOfNode(node, 'data-slot') === dataSlot);
}

/** A press beside everything that is drawn, as the host reports it. */
export function pressOutside(root: InspectableNode, cx: unknown): void {
  hearPressOutside(root, null, pressAt(0), cx as Context);
}

/**
 * Builds a child -> parent map for event bubbling and ancestor queries.
 */
export function buildParentMap(
  root: InspectableNode,
): ReadonlyMap<InspectableNode, InspectableNode> {
  const parents = new Map<InspectableNode, InspectableNode>();
  const visit = (parent: InspectableNode): void => {
    for (const child of parent.childNodes) {
      parents.set(child, parent);
      visit(child);
    }
  };
  visit(root);
  return parents;
}

/**
 * Finds the nearest ancestor of `node` (inclusive) whose WAI-ARIA role equals `targetRole`.
 */
export function findClosestRole(
  node: InspectableNode,
  targetRole: string,
  parents: ReadonlyMap<InspectableNode, InspectableNode>,
): InspectableNode | null {
  let cursor: InspectableNode | undefined = node;
  while (cursor !== undefined) {
    if (roleOfNode(cursor) === targetRole) {
      return cursor;
    }
    cursor = parents.get(cursor);
  }
  return null;
}

/**
 * Splits a whitespace-separated ARIA ID-reference attribute into non-empty IDs.
 */
export function splitIdList(raw: string | undefined): string[] {
  if (raw === undefined) return [];
  return raw
    .split(/\s+/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

/**
 * Returns any `idName` strings that appear more than once in `root`.
 */
export function findDuplicateIds(root: InspectableNode): string[] {
  const counts = new Map<string, number>();
  for (const node of findAllNodes(root)) {
    if (node.idName !== null && node.idName.length > 0) {
      counts.set(node.idName, (counts.get(node.idName) ?? 0) + 1);
    }
  }
  const duplicates: string[] = [];
  for (const [id, count] of counts.entries()) {
    if (count > 1) duplicates.push(id);
  }
  return duplicates.sort();
}

/**
 * Mounts a kit render callback with an interactive `KitHost`, focus tracker,
 * event bubbling simulator, and automatic re-render on `cx.notify()`.
 */
export function createTreeDriver(
  renderFn: (ctx: KitRenderContext) => unknown,
  options?: TreeDriverOptions,
): MountedTreeDriver {
  enablePartMetaTracking(true);
  const host = options?.host ?? createKitHost();
  const ownsHost = options?.host === undefined;
  const tokens = options?.tokens ?? resolveKitTokens();
  const skin = options?.skin ?? NEUTRAL_SKIN;
  const context: KitRenderContext = {
    tokens,
    skin,
    host,
    density: options?.density,
    reducedMotion: options?.reducedMotion,
  };

  const handlePool = new Set<{ focused: boolean }>();
  let inRender = false;
  let activeDomId: string | null = null;
  let pressCount = 0;
  let currentTree: InspectableNode;

  const syncActiveDomIdFromHost = (): void => {
    const addr = host.focusedPartAddress();
    if (addr === null) {
      activeDomId = null;
      return;
    }
    for (const candidate of findAllNodes(currentTree)) {
      const candidateAddr = resolveNodePartAddress(candidate);
      if (candidateAddr === addr) {
        activeDomId = candidate.idName;
        return;
      }
    }
  };

  const createDriverCx = (state: { stopped: boolean; notified: boolean }) => {
    const cx = {
      notify: () => {
        state.notified = true;
      },
      stop_propagation: () => {
        state.stopped = true;
      },
      propagate: () => {
        state.stopped = false;
      },
      focus_handle: () => {
        const cell = { focused: false };
        handlePool.add(cell);
        return {
          focus: () => {
            if (inRender) {
              throw new Error(
                'FocusHandle.focus() cannot run during render or layout; mutate state from an event handler or task',
              );
            }
            for (const other of handlePool) other.focused = false;
            cell.focused = true;
          },
          is_focused: () => cell.focused,
          release: () => {
            handlePool.delete(cell);
            return true;
          },
        };
      },
      spawn: (body: (asyncCx: unknown) => unknown) => {
        const asyncCx = {
          ...cx,
          notify: () => {
            rerender();
          },
          sleep: () => Promise.resolve(),
        };
        const out = body(asyncCx);
        if (
          typeof out === 'object' &&
          out !== null &&
          'catch' in out &&
          typeof (out as { catch: unknown }).catch === 'function'
        ) {
          (out as Promise<unknown>).catch(() => {});
        }
        return {
          cancel: () => {},
          is_done: () => true,
        };
      },
      sleep: () => Promise.resolve(),
    };
    return cx;
  };

  const cutRender = new CutRender();
  const runRenderPass = (): InspectableNode => {
    inRender = true;
    try {
      return cutRender.draw(() => {
        host.beginTabOrderPass();
        return renderFn(context) as InspectableNode;
      });
    } finally {
      inRender = false;
    }
  };

  const renderWithTabOrder = (): InspectableNode => {
    let tree = runRenderPass();
    const syncCx = createDriverCx({ stopped: false, notified: false }) as unknown as Context;
    if (host.consumePendingFocusSync(syncCx)) {
      tree = runRenderPass();
    }
    return tree;
  };

  const rerender = (): InspectableNode => {
    currentTree = renderWithTabOrder();
    syncActiveDomIdFromHost();
    return currentTree;
  };

  currentTree = renderWithTabOrder();
  syncActiveDomIdFromHost();

  const collectTabStops = (): InspectableNode[] => {
    const allNodes = findAllNodes(currentTree);
    if (host.hasActiveModalLayer()) {
      const activeAddresses = host.activeTabStopAddresses();
      const byAddress = new Map<string, InspectableNode>();
      for (const node of allNodes) {
        const addr = resolveNodePartAddress(node);
        if (addr !== null && !byAddress.has(addr)) {
          byAddress.set(addr, node);
        }
      }
      const out: InspectableNode[] = [];
      for (const addr of activeAddresses) {
        const matched = byAddress.get(addr);
        if (matched !== undefined) {
          out.push(matched);
        }
      }
      return out;
    }
    return allNodes.filter((node) => {
      const info = tabStopInfoOf(node);
      if (!info.tabStop || info.tabIndex === null || info.tabIndex < 0) return false;
      const nativeDisabled =
        readLastCallArg(node, 'disabled') === true && attrOfNode(node, 'aria-disabled') !== 'true';
      return !nativeDisabled;
    });
  };

  const resolveTargetNode = (target: string | InspectableNode): InspectableNode | null => {
    if (typeof target === 'string') {
      return findNodeById(currentTree, target);
    }
    if (target.idName !== null) {
      return findNodeById(currentTree, target.idName) ?? target;
    }
    return target;
  };

  const focus = (target: string | InspectableNode): InspectableNode | null => {
    const resolved = resolveTargetNode(target);
    if (resolved === null) return null;
    const targetDomId = resolved.idName;
    const addr = resolveNodePartAddress(resolved);
    if (addr !== null) {
      const focusCx = createDriverCx({ stopped: false, notified: false }) as unknown as Context;
      host.focusPart(addr, focusCx);
    } else {
      activeDomId = targetDomId;
    }
    rerender();
    if (addr === null) {
      activeDomId = targetDomId;
    }
    return activeDomId !== null ? findNodeById(currentTree, activeDomId) : resolved;
  };

  const stepTab = (delta: 1 | -1): InspectableNode | null => {
    if (host.hasActiveModalLayer()) {
      const tabCx = createDriverCx({ stopped: false, notified: false }) as unknown as Context;
      host.moveFocus(delta === 1 ? 'next' : 'prev', tabCx);
      rerender();
      return activeDomId !== null ? findNodeById(currentTree, activeDomId) : null;
    }
    const stops = collectTabStops();
    if (stops.length === 0) return null;
    const currentIdx = activeDomId !== null ? stops.findIndex((n) => n.idName === activeDomId) : -1;
    let nextIdx: number;
    if (currentIdx === -1) {
      nextIdx = delta === 1 ? 0 : stops.length - 1;
    } else {
      nextIdx = currentIdx + delta;
    }
    if (nextIdx < 0 || nextIdx >= stops.length) {
      host.clearFocus();
      activeDomId = null;
      return null;
    }
    const dest = stops[nextIdx];
    return dest !== undefined ? focus(dest) : null;
  };

  const click = (target: string | InspectableNode): void => {
    clearSuppressedKeyboardClicks();
    const startNode = resolveTargetNode(target);
    if (startNode === null) return;
    const parents = buildParentMap(currentTree);
    const dispatchState = { stopped: false, notified: false };
    const cx = createDriverCx(dispatchState);
    const event = {
      click_count: 1,
      modifiers: {
        shift: false,
        control: false,
        alt: false,
        platform: false,
        function: false,
      },
    };

    let cursor: InspectableNode | undefined = startNode;
    while (cursor !== undefined && !dispatchState.stopped) {
      if (cursor.onClick !== null) {
        cursor.onClick(event, cx);
      }
      cursor = parents.get(cursor);
    }

    if (dispatchState.notified) {
      rerender();
    } else {
      syncActiveDomIdFromHost();
    }
  };

  const press = (target: string | InspectableNode): void => {
    clearSuppressedKeyboardClicks();
    const downOn = resolveTargetNode(target);
    if (downOn === null) return;
    pressCount += 1;
    const event = pressAt(pressCount);
    const downState = { stopped: false, notified: false };
    const downCx = createDriverCx(downState) as unknown as Context;
    hearPressOutside(currentTree, downOn, event, downCx);
    bubbleMouse(currentTree, downOn, 'on_mouse_down', event, downCx, downState);
    if (downState.notified) rerender();
    const upOn = resolveTargetNode(target);
    if (upOn !== null) {
      const upState = { stopped: false, notified: false };
      const upCx = createDriverCx(upState) as unknown as Context;
      bubbleMouse(currentTree, upOn, 'on_mouse_up', event, upCx, upState);
      if (upState.notified) rerender();
    }
    // The native click comes last; the gesture has already activated the part once.
    click(target);
  };

  const pressKey = (key: string, mods?: DriverKeyModifiers): void => {
    if (key === 'Tab' && mods?.shift !== true) {
      stepTab(1);
      return;
    }
    if ((key === 'Tab' && mods?.shift === true) || key === 'Shift+Tab') {
      stepTab(-1);
      return;
    }

    let startNode = activeDomId !== null ? findNodeById(currentTree, activeDomId) : null;
    if (startNode === null) {
      startNode = stepTab(1) ?? currentTree;
    }

    const parents = buildParentMap(currentTree);
    const dispatchState = { stopped: false, notified: false };
    const cx = createDriverCx(dispatchState);
    const modifiers = {
      shift: mods?.shift === true,
      control: mods?.control === true,
      alt: mods?.alt === true,
      platform: mods?.platform === true,
      function: false,
    };
    const keyEvent = {
      key,
      keystroke: formatKeystroke(key, modifiers),
      key_char: key.length === 1 ? key : undefined,
      is_held: mods?.isHeld === true,
      modifiers,
    };

    let cursor: InspectableNode | undefined = startNode;
    while (cursor !== undefined && !dispatchState.stopped) {
      if (cursor.onKeyDown !== null) {
        cursor.onKeyDown(keyEvent, cx);
      }
      cursor = parents.get(cursor);
    }

    if (mods?.isHeld !== true) {
      releaseHeldKeyboardActivation(key);
      const upState = { stopped: false, notified: false };
      const upCx = createDriverCx(upState);
      const upEvent = {
        key,
        keystroke: keyEvent.keystroke,
        key_char: keyEvent.key_char,
        modifiers,
      };
      let upCursor: InspectableNode | undefined = startNode;
      while (upCursor !== undefined && !upState.stopped) {
        if (upCursor.onKeyUp !== null) {
          upCursor.onKeyUp(upEvent, upCx);
        }
        upCursor = parents.get(upCursor);
      }
      if (upState.notified) {
        dispatchState.notified = true;
      }
    }

    syncActiveDomIdFromHost();
    if (dispatchState.notified) {
      rerender();
    }
  };

  return {
    host,
    context,
    root: () => currentTree,
    rerender,
    focusedId: () => activeDomId,
    focusedNode: () => (activeDomId !== null ? findNodeById(currentTree, activeDomId) : null),
    focus,
    tab: () => stepTab(1),
    shiftTab: () => stepTab(-1),
    tabStops: collectTabStops,
    click,
    press,
    pressKey,
    dispose: () => {
      if (ownsHost) {
        host.dispose();
      }
    },
  };
}

const GPUI_ROLE_TO_ARIA: Readonly<Record<string, string>> = {
  alert_dialog: 'alertdialog',
  check_box: 'checkbox',
  column_header: 'columnheader',
  combo_box: 'combobox',
  grid_cell: 'gridcell',
  list_box: 'listbox',
  list_box_option: 'option',
  list_item: 'listitem',
  menu_bar: 'menubar',
  menu_item: 'menuitem',
  menu_item_check_box: 'menuitemcheckbox',
  menu_item_radio: 'menuitemradio',
  progress_indicator: 'progressbar',
  radio_button: 'radio',
  radio_group: 'radiogroup',
  row_group: 'rowgroup',
  row_header: 'rowheader',
  scroll_bar: 'scrollbar',
  search_input: 'searchbox',
  spin_button: 'spinbutton',
  tab_list: 'tablist',
  tab_panel: 'tabpanel',
  text_input: 'textbox',
  tree_grid: 'treegrid',
  tree_item: 'treeitem',
};

function formatKeystroke(
  key: string,
  mods: { shift: boolean; control: boolean; alt: boolean; platform: boolean },
): string {
  const parts: string[] = [];
  if (mods.platform) parts.push('cmd');
  if (mods.control) parts.push('ctrl');
  if (mods.alt) parts.push('alt');
  if (mods.shift) parts.push('shift');
  parts.push(key.toLowerCase());
  return parts.join('-');
}

function resolveNodePartAddress(node: InspectableNode): string | null {
  const meta = getPartMeta(node);
  if (meta !== undefined) {
    return formatPartAddress(meta.instanceId, meta.slot, meta.key);
  }
  if (node.idName?.endsWith('-editor')) {
    const baseId = node.idName.slice(0, -'-editor'.length);
    return formatPartAddress(baseId, 'control', '');
  }
  return null;
}

type MouseHandler = (event: MouseButtonEvent, cx: Context) => void;

/** A press of the left button at a place of its own. */
function pressAt(place: number): MouseButtonEvent {
  return {
    button: 'left',
    click_count: 1,
    position: { x: place * 16, y: 0 },
    modifiers: { shift: false, control: false, alt: false, platform: false, function: false },
  };
}

/** Tells every element that does not hold `target` of the press; without one, every element. */
function hearPressOutside(
  root: InspectableNode,
  target: InspectableNode | null,
  event: MouseButtonEvent,
  cx: Context,
): void {
  const parents = buildParentMap(root);
  const holders = new Set<InspectableNode>();
  for (let at = target ?? undefined; at !== undefined; at = parents.get(at)) holders.add(at);
  for (const node of findAllNodes(root)) {
    if (holders.has(node)) continue;
    for (const { method, args } of node.calls) {
      if (method === 'on_mouse_down_out') (args[0] as MouseHandler)(event, cx);
    }
  }
}

function bubbleMouse(
  root: InspectableNode,
  target: InspectableNode,
  method: 'on_mouse_down' | 'on_mouse_up',
  event: MouseButtonEvent,
  cx: Context,
  state: { readonly stopped: boolean },
): void {
  const parents = buildParentMap(root);
  for (let at: InspectableNode | undefined = target; at !== undefined; at = parents.get(at)) {
    for (const call of [...at.calls].reverse()) {
      if (state.stopped) return;
      if (call.method === method && call.args[0] === event.button) {
        (call.args[1] as MouseHandler)(event, cx);
      }
    }
  }
}
