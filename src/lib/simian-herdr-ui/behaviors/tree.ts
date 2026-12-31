/**
 * Pure hierarchical tree flattening, ancestry resolution, and WAI-ARIA APG
 * keyboard navigation (`flattenVisibleTree`, `findTreeAncestry`, `resolveTreeKeyAction`).
 *
 * Zero host imports.
 */

export interface TreeNodeInput {
  readonly id: string;
  readonly label: string;
  readonly detail?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly children?: readonly TreeNodeInput[] | undefined;
}

export interface FlattenedTreeNode {
  readonly id: string;
  readonly label: string;
  readonly detail: string | undefined;
  readonly level: number;
  readonly posInSet: number;
  readonly setSize: number;
  readonly parentId: string | null;
  readonly ancestryIds: readonly string[];
  readonly ancestryLabels: readonly string[];
  readonly isBranch: boolean;
  readonly isExpanded: boolean;
  readonly childCount: number;
  readonly disabled: boolean;
}

export type TreeKeyAction =
  | { readonly kind: 'none' }
  | { readonly kind: 'focus'; readonly id: string }
  | { readonly kind: 'expand'; readonly id: string }
  | { readonly kind: 'collapse'; readonly id: string }
  | { readonly kind: 'select'; readonly id: string };

/**
 * Flattens `roots` in depth-first visible order, descending only into branches
 * present in `expandedIds`, and records 1-based `level`, `posInSet`, `setSize`,
 * and full ancestor trails (`ancestryIds`, `ancestryLabels`).
 */
export function flattenVisibleTree(
  roots: readonly TreeNodeInput[],
  expandedIds: ReadonlySet<string>,
): FlattenedTreeNode[] {
  const out: FlattenedTreeNode[] = [];
  walkLevel(roots, expandedIds, 1, null, [], [], false, out);
  return out;
}

/**
 * Finds the full ancestor label trail from the root down to `targetId` across
 * the entire tree (even if an ancestor is currently collapsed).
 */
export function findTreeAncestry(
  roots: readonly TreeNodeInput[],
  targetId: string,
): { readonly ids: readonly string[]; readonly labels: readonly string[] } | null {
  for (const node of roots) {
    if (node.id === targetId) {
      return { ids: [node.id], labels: [node.label] };
    }
    if (node.children !== undefined && node.children.length > 0) {
      const sub = findTreeAncestry(node.children, targetId);
      if (sub !== null) {
        return {
          ids: [node.id, ...sub.ids],
          labels: [node.label, ...sub.labels],
        };
      }
    }
  }
  return null;
}

/**
 * Resolves WAI-ARIA APG Tree keyboard transitions (`ArrowDown`, `ArrowUp`,
 * `ArrowRight`, `ArrowLeft`, `Home`, `End`, `Enter`, and `Space`).
 */
export function resolveTreeKeyAction(
  visibleNodes: readonly FlattenedTreeNode[],
  focusedId: string,
  key: string,
): TreeKeyAction {
  const enabled = visibleNodes.filter((n) => !n.disabled);
  if (enabled.length === 0) return { kind: 'none' };

  const current = visibleNodes.find((n) => n.id === focusedId);
  const enabledIdx = enabled.findIndex((n) => n.id === focusedId);

  if (key === 'ArrowDown') {
    const next = enabled[enabledIdx === -1 ? 0 : Math.min(enabled.length - 1, enabledIdx + 1)];
    return next !== undefined && next.id !== focusedId
      ? { kind: 'focus', id: next.id }
      : { kind: 'none' };
  }
  if (key === 'ArrowUp') {
    const prev = enabled[enabledIdx === -1 ? enabled.length - 1 : Math.max(0, enabledIdx - 1)];
    return prev !== undefined && prev.id !== focusedId
      ? { kind: 'focus', id: prev.id }
      : { kind: 'none' };
  }
  if (key === 'Home') {
    const first = enabled[0];
    return first !== undefined ? { kind: 'focus', id: first.id } : { kind: 'none' };
  }
  if (key === 'End') {
    const last = enabled[enabled.length - 1];
    return last !== undefined ? { kind: 'focus', id: last.id } : { kind: 'none' };
  }
  if (current === undefined || current.disabled) {
    return { kind: 'none' };
  }
  if (key === 'ArrowRight') {
    if (!current.isBranch) return { kind: 'none' };
    if (!current.isExpanded) return { kind: 'expand', id: current.id };
    const firstChild = enabled.find((n) => n.parentId === current.id);
    return firstChild !== undefined ? { kind: 'focus', id: firstChild.id } : { kind: 'none' };
  }
  if (key === 'ArrowLeft') {
    if (current.isBranch && current.isExpanded) {
      return { kind: 'collapse', id: current.id };
    }
    if (current.parentId !== null) {
      const parent = enabled.find((n) => n.id === current.parentId);
      if (parent !== undefined) {
        return { kind: 'focus', id: parent.id };
      }
    }
    return { kind: 'none' };
  }
  if (key === 'Enter' || key === 'Space') {
    return { kind: 'select', id: current.id };
  }
  return { kind: 'none' };
}

function walkLevel(
  siblings: readonly TreeNodeInput[],
  expandedIds: ReadonlySet<string>,
  level: number,
  parentId: string | null,
  ancestryIds: readonly string[],
  ancestryLabels: readonly string[],
  parentDisabled: boolean,
  out: FlattenedTreeNode[],
): void {
  const setSize = siblings.length;
  for (let i = 0; i < setSize; i += 1) {
    const node = siblings[i];
    if (node === undefined) continue;
    const children = node.children ?? [];
    const isBranch = children.length > 0;
    const isExpanded = isBranch && expandedIds.has(node.id);
    const disabled = parentDisabled || node.disabled === true;
    const nextIds = [...ancestryIds, node.id];
    const nextLabels = [...ancestryLabels, node.label];
    out.push({
      id: node.id,
      label: node.label,
      detail: node.detail,
      level,
      posInSet: i + 1,
      setSize,
      parentId,
      ancestryIds: nextIds,
      ancestryLabels: nextLabels,
      isBranch,
      isExpanded,
      childCount: children.length,
      disabled,
    });
    if (isExpanded) {
      walkLevel(children, expandedIds, level + 1, node.id, nextIds, nextLabels, disabled, out);
    }
  }
}
