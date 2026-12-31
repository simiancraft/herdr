/**
 * WAI-ARIA role taxonomy, compile-time role profiles, required and permitted ARIA
 * state attributes, and runtime validation helpers for primitive slot definitions.
 *
 * Pure TypeScript with zero host imports.
 */

export const KIT_ROLES = [
  'alert',
  'alertdialog',
  'application',
  'article',
  'banner',
  'blockquote',
  'button',
  'caption',
  'cell',
  'checkbox',
  'code',
  'columnheader',
  'combobox',
  'complementary',
  'contentinfo',
  'definition',
  'deletion',
  'dialog',
  'document',
  'emphasis',
  'feed',
  'figure',
  'form',
  'generic',
  'grid',
  'gridcell',
  'group',
  'heading',
  'img',
  'insertion',
  'link',
  'list',
  'listbox',
  'listitem',
  'log',
  'main',
  'marquee',
  'math',
  'menu',
  'menubar',
  'menuitem',
  'menuitemcheckbox',
  'menuitemradio',
  'meter',
  'navigation',
  'none',
  'note',
  'option',
  'paragraph',
  'presentation',
  'progressbar',
  'radio',
  'radiogroup',
  'region',
  'row',
  'rowgroup',
  'rowheader',
  'scrollbar',
  'search',
  'searchbox',
  'separator',
  'slider',
  'spinbutton',
  'status',
  'strong',
  'subscript',
  'superscript',
  'switch',
  'tab',
  'table',
  'tablist',
  'tabpanel',
  'term',
  'textbox',
  'time',
  'timer',
  'toolbar',
  'tooltip',
  'tree',
  'treegrid',
  'treeitem',
] as const;

const FOCUSABLE_ROLES = [
  'button',
  'checkbox',
  'combobox',
  'gridcell',
  'link',
  'menuitem',
  'menuitemcheckbox',
  'menuitemradio',
  'option',
  'radio',
  'searchbox',
  'slider',
  'spinbutton',
  'switch',
  'tab',
  'textbox',
  'treeitem',
] as const;

const PRESSABLE_ROLES = [
  'button',
  'checkbox',
  'link',
  'menuitem',
  'menuitemcheckbox',
  'menuitemradio',
  'option',
  'radio',
  'switch',
  'tab',
  'treeitem',
] as const;

const KEYED_ROLES = [
  'combobox',
  'grid',
  'listbox',
  'menu',
  'menubar',
  'radiogroup',
  'slider',
  'spinbutton',
  'tablist',
  'toolbar',
  'tree',
  'treegrid',
] as const;

const NAMELESS_ROLES = [
  'caption',
  'code',
  'deletion',
  'emphasis',
  'generic',
  'insertion',
  'none',
  'paragraph',
  'presentation',
  'strong',
  'subscript',
  'superscript',
] as const;

const ARIA_SUPPORT = {
  'aria-activedescendant': [
    'application',
    'combobox',
    'grid',
    'group',
    'listbox',
    'menu',
    'menubar',
    'radiogroup',
    'row',
    'searchbox',
    'spinbutton',
    'tablist',
    'textbox',
    'toolbar',
    'tree',
    'treegrid',
  ],
  'aria-autocomplete': ['combobox', 'searchbox', 'textbox'],
  'aria-checked': [
    'checkbox',
    'menuitemcheckbox',
    'menuitemradio',
    'option',
    'radio',
    'switch',
    'treeitem',
  ],
  'aria-colcount': ['grid', 'table', 'treegrid'],
  'aria-colindex': ['cell', 'columnheader', 'gridcell', 'row', 'rowheader'],
  'aria-colspan': ['cell', 'columnheader', 'gridcell', 'rowheader'],
  'aria-expanded': [
    'application',
    'button',
    'checkbox',
    'columnheader',
    'combobox',
    'gridcell',
    'link',
    'listbox',
    'menuitem',
    'menuitemcheckbox',
    'menuitemradio',
    'row',
    'rowheader',
    'switch',
    'tab',
    'treeitem',
  ],
  'aria-level': ['heading', 'listitem', 'row', 'treeitem'],
  'aria-modal': ['alertdialog', 'dialog'],
  'aria-multiline': ['searchbox', 'textbox'],
  'aria-multiselectable': ['grid', 'listbox', 'tablist', 'tree', 'treegrid'],
  'aria-orientation': [
    'listbox',
    'menu',
    'menubar',
    'radiogroup',
    'scrollbar',
    'separator',
    'slider',
    'tablist',
    'toolbar',
    'tree',
    'treegrid',
  ],
  'aria-placeholder': ['searchbox', 'textbox'],
  'aria-posinset': [
    'article',
    'listitem',
    'menuitem',
    'menuitemcheckbox',
    'menuitemradio',
    'option',
    'radio',
    'row',
    'tab',
    'treeitem',
  ],
  'aria-pressed': ['button'],
  'aria-readonly': [
    'checkbox',
    'columnheader',
    'combobox',
    'grid',
    'gridcell',
    'listbox',
    'menuitemcheckbox',
    'menuitemradio',
    'radiogroup',
    'rowheader',
    'searchbox',
    'slider',
    'spinbutton',
    'switch',
    'textbox',
  ],
  'aria-required': [
    'checkbox',
    'columnheader',
    'combobox',
    'gridcell',
    'listbox',
    'radiogroup',
    'rowheader',
    'searchbox',
    'spinbutton',
    'switch',
    'textbox',
    'tree',
    'treegrid',
  ],
  'aria-rowcount': ['grid', 'table', 'treegrid'],
  'aria-rowindex': ['cell', 'columnheader', 'gridcell', 'row', 'rowheader'],
  'aria-rowspan': ['cell', 'columnheader', 'gridcell', 'rowheader'],
  'aria-selected': ['columnheader', 'gridcell', 'option', 'row', 'rowheader', 'tab', 'treeitem'],
  'aria-setsize': [
    'article',
    'listitem',
    'menuitem',
    'menuitemcheckbox',
    'menuitemradio',
    'option',
    'radio',
    'row',
    'tab',
    'treeitem',
  ],
  'aria-sort': ['columnheader', 'rowheader'],
  'aria-valuemax': ['meter', 'progressbar', 'scrollbar', 'separator', 'slider', 'spinbutton'],
  'aria-valuemin': ['meter', 'progressbar', 'scrollbar', 'separator', 'slider', 'spinbutton'],
  'aria-valuenow': ['meter', 'progressbar', 'scrollbar', 'separator', 'slider', 'spinbutton'],
  'aria-valuetext': ['meter', 'progressbar', 'scrollbar', 'separator', 'slider', 'spinbutton'],
} as const satisfies Record<string, readonly (typeof KIT_ROLES)[number][]>;

const REQUIRED_ROLE_STATES = {
  checkbox: ['aria-checked'],
  combobox: ['aria-expanded'],
  heading: ['aria-level'],
  menuitemcheckbox: ['aria-checked'],
  menuitemradio: ['aria-checked'],
  meter: ['aria-valuenow'],
  option: ['aria-selected'],
  radio: ['aria-checked'],
  slider: ['aria-valuenow'],
  spinbutton: ['aria-valuenow'],
  switch: ['aria-checked'],
  tab: ['aria-selected'],
} as const satisfies Partial<
  Record<(typeof KIT_ROLES)[number], readonly (keyof typeof ARIA_SUPPORT)[]>
>;

export type KitRole = (typeof KIT_ROLES)[number];
export type FocusableRole = (typeof FOCUSABLE_ROLES)[number];
export type PressableRole = (typeof PRESSABLE_ROLES)[number];
export type KeyedRole = (typeof KEYED_ROLES)[number];
export type NamelessRole = (typeof NAMELESS_ROLES)[number];
export type RoleAriaAttribute = keyof typeof ARIA_SUPPORT;

export type AriaOfRole<R extends KitRole> = {
  [K in RoleAriaAttribute]: R extends (typeof ARIA_SUPPORT)[K][number] ? K : never;
}[RoleAriaAttribute];

export type RequiredAriaOfRole<R extends KitRole> = R extends keyof typeof REQUIRED_ROLE_STATES
  ? (typeof REQUIRED_ROLE_STATES)[R][number]
  : never;

/**
 * Focus participation strategy for a focusable slot.
 * - `tab-stop`: directly reachable in the Tab order (`tab_index(0)`, `tab_stop(true)`).
 * - `roving`: one item in the group holds the Tab stop (`0`), peers hold `-1`.
 * - `active-descendant`: keyboard focus stays on an ancestor input/container.
 * - `native`: managed by an underlying host editor (`InputState`, `TextareaState`).
 */
export type FocusMode = 'tab-stop' | 'roving' | 'active-descendant' | 'native';

/**
 * Canonical keyboard key names handled by slots and behaviors.
 */
export type HandledKey =
  | 'ArrowUp'
  | 'ArrowDown'
  | 'ArrowLeft'
  | 'ArrowRight'
  | 'Home'
  | 'End'
  | 'PageUp'
  | 'PageDown'
  | 'Enter'
  | 'Space'
  | 'Escape'
  | 'Tab'
  | 'Backspace'
  | 'Delete'
  | 'typeahead'
  | (string & {});

/**
 * Explicit opt-out for a role requirement met by another slot or element,
 * recording a human-readable justification.
 */
export interface Unneeded {
  readonly none: string;
}

export type UnmetSlotNeed = 'focus' | 'press' | 'keys' | 'keyDown';

export interface RoleAttrAudit {
  readonly notAllowed: readonly string[];
  readonly missing: readonly string[];
}

const FOCUSABLE_SET: ReadonlySet<string> = new Set<string>(FOCUSABLE_ROLES);
const PRESSABLE_SET: ReadonlySet<string> = new Set<string>(PRESSABLE_ROLES);
const KEYED_SET: ReadonlySet<string> = new Set<string>(KEYED_ROLES);
const NAMELESS_SET: ReadonlySet<string> = new Set<string>(NAMELESS_ROLES);
const NAMING_ATTRS: ReadonlySet<string> = new Set<string>(['aria-label', 'aria-labelledby']);

const SUPPORT_MAP: ReadonlyMap<string, ReadonlySet<string>> = new Map(
  Object.entries(ARIA_SUPPORT).map(([attr, list]) => [attr, new Set<string>(list)]),
);

const REQUIRED_MAP: ReadonlyMap<string, readonly string[]> = new Map(
  Object.entries(REQUIRED_ROLE_STATES),
);

/**
 * Checks at runtime whether a slot satisfies the focus, press, keys, and keyDown
 * obligations of its declared role and key list.
 */
export function findUnmetSlotNeeds(
  role: string | undefined,
  slotShape: {
    readonly focus?: unknown;
    readonly press?: unknown;
    readonly keys?: unknown;
    readonly on?: { readonly keyDown?: unknown } | undefined;
  },
): UnmetSlotNeed[] {
  const unmet: UnmetSlotNeed[] = [];
  if (role !== undefined) {
    if (FOCUSABLE_SET.has(role) && !slotShape.focus) {
      unmet.push('focus');
    }
    if (PRESSABLE_SET.has(role) && !slotShape.press) {
      unmet.push('press');
    }
    if (KEYED_SET.has(role) && !slotShape.keys) {
      unmet.push('keys');
    }
  }
  const hasActiveKeyList = Array.isArray(slotShape.keys) || typeof slotShape.keys === 'function';
  if (hasActiveKeyList && typeof slotShape.on?.keyDown !== 'function') {
    unmet.push('keyDown');
  }
  return unmet;
}

const EMPTY_AUDIT_ISSUES: readonly string[] = [];
const VALID_ROLE_AUDIT: RoleAttrAudit = {
  notAllowed: EMPTY_AUDIT_ISSUES,
  missing: EMPTY_AUDIT_ISSUES,
};

/**
 * Checks at runtime whether the attributes returned by a slot's `attrs` match
 * the permitted and required WAI-ARIA attributes for `role`.
 */
export function auditRoleAttributes(
  role: string,
  attrs: Readonly<Record<string, string | undefined>>,
): RoleAttrAudit {
  let notAllowed: string[] | null = null;
  const isNameless = NAMELESS_SET.has(role);
  for (const attrName in attrs) {
    if (attrs[attrName] === undefined) continue;
    if (attrName.charCodeAt(0) !== 97 || !attrName.startsWith('aria-')) continue;
    const allowedRoles = SUPPORT_MAP.get(attrName);
    if (allowedRoles !== undefined && !allowedRoles.has(role)) {
      if (notAllowed === null) notAllowed = [];
      notAllowed.push(attrName);
    }
    if (isNameless && NAMING_ATTRS.has(attrName)) {
      if (notAllowed === null) notAllowed = [];
      notAllowed.push(attrName);
    }
  }

  const requiredList = REQUIRED_MAP.get(role);
  let missing: string[] | null = null;
  if (requiredList !== undefined) {
    for (let i = 0; i < requiredList.length; i += 1) {
      const reqAttr = requiredList[i];
      if (reqAttr !== undefined && attrs[reqAttr] === undefined) {
        if (missing === null) missing = [];
        missing.push(reqAttr);
      }
    }
  }

  if (notAllowed === null && missing === null) {
    return VALID_ROLE_AUDIT;
  }
  return {
    notAllowed: notAllowed ?? EMPTY_AUDIT_ISSUES,
    missing: missing ?? EMPTY_AUDIT_ISSUES,
  };
}

/**
 * Returns true when `value` is an `{ none: string }` opt-out marker.
 */
export function isUnneeded(value: unknown): value is Unneeded {
  return (
    typeof value === 'object' &&
    value !== null &&
    'none' in value &&
    typeof (value as { none: unknown }).none === 'string'
  );
}
