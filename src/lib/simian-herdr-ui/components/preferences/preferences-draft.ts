/** The settings of a form and their draft: which values are still missing, changed, or wrong. */

export type PreferenceValue = boolean | number | string;

export type PreferenceSettingSpec =
  | {
      readonly kind: 'boolean';
      readonly id: string;
      readonly label: string;
      readonly description?: string | undefined;
      readonly defaultValue: boolean;
      readonly restartRequired?: boolean | undefined;
    }
  | {
      readonly kind: 'choice';
      readonly id: string;
      readonly label: string;
      readonly description?: string | undefined;
      readonly options: readonly { readonly value: string; readonly label: string }[];
      readonly presentation?: 'segmented' | 'select' | undefined;
      readonly defaultValue: string;
      readonly restartRequired?: boolean | undefined;
    }
  | {
      readonly kind: 'number';
      readonly id: string;
      readonly label: string;
      readonly description?: string | undefined;
      readonly unit?: string | undefined;
      readonly min?: number | undefined;
      readonly max?: number | undefined;
      readonly step?: number | undefined;
      readonly defaultValue: number;
      readonly restartRequired?: boolean | undefined;
    }
  | {
      readonly kind: 'text';
      readonly id: string;
      readonly label: string;
      readonly description?: string | undefined;
      readonly placeholder?: string | undefined;
      readonly defaultValue: string;
      readonly validate?: ((v: string) => string | null) | undefined;
      readonly restartRequired?: boolean | undefined;
    };

export interface PreferenceGroupSpec {
  readonly id: string;
  readonly title: string;
  readonly description?: string | undefined;
  readonly settings: readonly PreferenceSettingSpec[];
}

export function buildCommittedValues(
  groups: readonly PreferenceGroupSpec[],
  source?: Readonly<Record<string, PreferenceValue>>,
): Readonly<Record<string, PreferenceValue>> {
  const out: Record<string, PreferenceValue> = source ? { ...source } : {};
  for (const group of groups) {
    for (const setting of group.settings) {
      if (out[setting.id] === undefined) {
        out[setting.id] = setting.defaultValue;
      }
    }
  }
  return out;
}

export function mergeMissingDefaults(
  groups: readonly PreferenceGroupSpec[],
  existing: Readonly<Record<string, PreferenceValue>>,
): Readonly<Record<string, PreferenceValue>> {
  let copy: Record<string, PreferenceValue> | null = null;
  for (const group of groups) {
    for (const setting of group.settings) {
      if (existing[setting.id] === undefined) {
        if (copy === null) copy = { ...existing };
        copy[setting.id] = setting.defaultValue;
      }
    }
  }
  return copy ?? existing;
}

export function sameRecordValues(
  a: Readonly<Record<string, PreferenceValue>>,
  b: Readonly<Record<string, PreferenceValue>>,
): boolean {
  if (a === b) return true;
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  for (const key of keysA) {
    if (!Object.is(a[key], b[key])) return false;
  }
  return true;
}

export function resolveActiveGroupId(
  groups: readonly PreferenceGroupSpec[],
  requested?: string | undefined,
): string {
  if (requested !== undefined && groups.some((g) => g.id === requested)) {
    return requested;
  }
  return groups[0]?.id ?? '';
}

export function findSettingSpec(
  groups: readonly PreferenceGroupSpec[],
  settingId: string,
): PreferenceSettingSpec | undefined {
  for (const group of groups) {
    for (const setting of group.settings) {
      if (setting.id === settingId) return setting;
    }
  }
  return undefined;
}

export function collectDirtyIds(
  groups: readonly PreferenceGroupSpec[],
  committed: Readonly<Record<string, PreferenceValue>>,
  draft: Readonly<Record<string, PreferenceValue>>,
): string[] {
  const dirty: string[] = [];
  for (const group of groups) {
    for (const setting of group.settings) {
      const base = committed[setting.id] ?? setting.defaultValue;
      const cur = draft[setting.id] ?? base;
      if (!Object.is(cur, base)) {
        dirty.push(setting.id);
      }
    }
  }
  return dirty;
}

export function countGroupDirty(
  group: PreferenceGroupSpec,
  committed: Readonly<Record<string, PreferenceValue>>,
  draft: Readonly<Record<string, PreferenceValue>>,
): number {
  let count = 0;
  for (const setting of group.settings) {
    const base = committed[setting.id] ?? setting.defaultValue;
    const cur = draft[setting.id] ?? base;
    if (!Object.is(cur, base)) count += 1;
  }
  return count;
}

export function evaluateSettingError(
  setting: PreferenceSettingSpec,
  value: PreferenceValue | undefined,
): string | null {
  if (setting.kind !== 'text' || setting.validate === undefined) return null;
  const msg = setting.validate(String(value ?? setting.defaultValue));
  if (msg === null || msg.trim().length === 0) return null;
  return msg.trim();
}

export function hasAnyValidationError(
  groups: readonly PreferenceGroupSpec[],
  draft: Readonly<Record<string, PreferenceValue>>,
): boolean {
  for (const group of groups) {
    for (const setting of group.settings) {
      if (evaluateSettingError(setting, draft[setting.id]) !== null) {
        return true;
      }
    }
  }
  return false;
}

export function formatSettingValue(setting: PreferenceSettingSpec, value: PreferenceValue): string {
  switch (setting.kind) {
    case 'boolean':
      return value === true ? 'Enabled' : 'Disabled';
    case 'choice': {
      const match = setting.options.find((opt) => opt.value === String(value));
      return match?.label ?? String(value);
    }
    case 'number': {
      const numText = String(value);
      if (setting.unit === undefined || setting.unit.trim().length === 0) return numText;
      const unit = setting.unit.trim();
      return unit === '%' ? `${numText}%` : `${numText} ${unit}`;
    }
    case 'text': {
      const str = String(value);
      return str.length > 0 ? str : 'empty';
    }
  }
}
