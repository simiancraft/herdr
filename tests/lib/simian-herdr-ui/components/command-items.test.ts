import { describe, expect, test } from 'bun:test';
import {
  type CommandItem,
  computeStepActive,
  filterCommandItems,
  firstEnabledId,
  groupItems,
  resolveActive,
} from '../../../../src/lib/simian-herdr-ui/components/command/command-items.ts';

const items: readonly CommandItem[] = [
  {
    id: 'nav-switcher',
    label: 'Open Quick Switcher',
    group: 'Navigation',
    description: 'Jump to any active panel',
    keywords: ['jump', 'palette'],
  },
  {
    id: 'nav-disabled',
    label: 'Lock Navigation',
    group: 'Navigation',
    description: 'Unavailable in read-only mode',
    keywords: ['jump', 'locked'],
    disabled: true,
  },
  {
    id: 'telemetry-refresh',
    label: 'Refresh Telemetry',
    group: 'Telemetry',
    description: 'Poll frame metrics and latency',
    keywords: ['metrics', 'diagnostics'],
  },
  {
    id: 'workspace-units',
    label: 'Go to Units',
    group: 'Workspace',
    description: 'Open unit roster view',
    keywords: ['roster', 'fleet'],
  },
];

describe('command items', () => {
  test('filterCommandItems matches case-insensitively across label, group, description, and keywords', () => {
    expect(filterCommandItems(items, '').map((i) => i.id)).toEqual([
      'nav-switcher',
      'nav-disabled',
      'telemetry-refresh',
      'workspace-units',
    ]);
    expect(filterCommandItems(items, 'SWITCHER').map((i) => i.id)).toEqual(['nav-switcher']);
    expect(filterCommandItems(items, 'telemetry').map((i) => i.id)).toEqual(['telemetry-refresh']);
    expect(filterCommandItems(items, 'latency').map((i) => i.id)).toEqual(['telemetry-refresh']);
    expect(filterCommandItems(items, 'fleet').map((i) => i.id)).toEqual(['workspace-units']);
    expect(filterCommandItems(items, 'navigation jump').map((i) => i.id)).toEqual([
      'nav-switcher',
      'nav-disabled',
    ]);
    expect(filterCommandItems(items, 'no-such-command')).toEqual([]);
  });

  test('items with the same group stand together, in the order the groups first appear', () => {
    const item = (id: string, group?: string): CommandItem => ({ id, label: id, group });
    const groups = groupItems([item('a', 'Go'), item('b'), item('c', 'Go '), item('d', 'Run')]);
    expect(groups.map((g) => [g.key, g.label, g.items.map((i) => i.id)])).toEqual([
      ['1-Go', 'Go', ['a', 'c']],
      ['ungrouped-2', '', ['b']],
      ['3-Run', 'Run', ['d']],
    ]);
  });

  test('a step goes around the enabled items, and Home and End to the first and the last', () => {
    expect(computeStepActive(items, 'nav-switcher', 1)).toBe('telemetry-refresh');
    expect(computeStepActive(items, 'nav-switcher', -1)).toBe('workspace-units');
    expect(computeStepActive(items, 'workspace-units', 1)).toBe('nav-switcher');
    expect(computeStepActive(items, null, 1)).toBe('nav-switcher');
    expect(computeStepActive(items, null, -1)).toBe('workspace-units');
    expect(computeStepActive(items, 'telemetry-refresh', 'first')).toBe('nav-switcher');
    expect(computeStepActive(items, 'telemetry-refresh', 'last')).toBe('workspace-units');
    expect(computeStepActive([], null, 1)).toBeNull();
  });

  test('the active item is the wished one when it is enabled, otherwise the first', () => {
    expect(resolveActive(items, 'telemetry-refresh')).toBe('telemetry-refresh');
    expect(resolveActive(items, 'nav-disabled')).toBe('nav-switcher');
    expect(resolveActive(items, undefined)).toBe('nav-switcher');
    expect(resolveActive(items, null)).toBeNull();
    expect(firstEnabledId([])).toBeNull();
  });
});
