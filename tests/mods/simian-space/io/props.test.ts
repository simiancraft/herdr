import { describe, expect, mock, test } from 'bun:test';
import type { ParsedModProps } from '../../../../src/mods/simian-space/io/props.ts';

// Mock Herdr's runtime-only `'herdr'` module before dynamically importing IO modules.
// Includes all exports mocked by io.test.ts so test file execution order never breaks either suite.
await mock.module('herdr', () => ({
  agents: () => [],
  appHome: () => '/home/me/.config/herdr-app',
  checking: () => false,
  closeOverlay: () => null,
  exec: async () => ({ code: 1, stdout: '', stderr: 'unexpected default exec call' }),
  hc: async () => ({ code: 1, stdout: '', stderr: 'unexpected default hc call' }),
  machines: () => [],
  openOverlay: () => 'overlay-id',
  panes: () => [],
  pickFiles: async () => [],
  pickFolder: async () => null,
  props: () => ({}),
  readTextFile: async () => null,
  run: () => null,
  setShared: () => null,
  settings: () => ({}),
  shared: () => undefined,
  spaces: () => [],
  terminals: () => [],
  theme: () => ({}),
  window: () => ({ visible: true }),
  writeTextFile: async () => null,
}));

const { parseModProps } = await import('../../../../src/mods/simian-space/io/props.ts');

const EMPTY: ParsedModProps = {
  demo: false,
  overlay: null,
  initialTab: null,
  initialSettingsSection: null,
  initialScale: null,
  keyboardHold: false,
};

describe('parseModProps', () => {
  test('returns defaults for null, undefined, primitives, and arrays', () => {
    expect(parseModProps(null)).toEqual(EMPTY);
    expect(parseModProps(undefined)).toEqual(EMPTY);
    expect(parseModProps('demo')).toEqual(EMPTY);
    expect(parseModProps(42)).toEqual(EMPTY);
    expect(parseModProps(true)).toEqual(EMPTY);
    expect(parseModProps(['universe'])).toEqual(EMPTY);
  });

  test('parses valid demo, overlay, tab, and scale values', () => {
    expect(
      parseModProps({
        demo: true,
        overlay: 'ov-123',
        tab: 'factories',
        scale: 'system',
      }),
    ).toEqual({
      demo: true,
      overlay: 'ov-123',
      initialTab: 'factories',
      initialSettingsSection: null,
      initialScale: 'system',
      keyboardHold: false,
    });
  });

  test('maps scale alias "universe" to "all"', () => {
    expect(parseModProps({ scale: 'universe' })).toEqual({
      ...EMPTY,
      initialScale: 'all',
      keyboardHold: false,
    });
    expect(parseModProps({ scale: 'all' })).toEqual({
      ...EMPTY,
      initialScale: 'all',
      keyboardHold: false,
    });
  });

  test('accepts every valid TopTab, redirects legacy debug and components to Settings Components, and parses UniverseScale', () => {
    for (const tab of ['universe', 'factories', 'agents', 'events', 'settings'] as const) {
      expect(parseModProps({ tab }).initialTab).toBe(tab);
    }
    expect(parseModProps({ tab: 'settings', section: 'about' })).toEqual({
      ...EMPTY,
      initialTab: 'settings',
      initialSettingsSection: 'about',
    });
    for (const legacy of ['debug', 'components'] as const) {
      expect(parseModProps({ tab: legacy })).toEqual({
        ...EMPTY,
        initialTab: 'settings',
        initialSettingsSection: 'components',
      });
    }
    for (const scale of ['all', 'galaxy', 'system', 'planet'] as const) {
      expect(parseModProps({ scale }).initialScale).toBe(scale);
    }
  });

  test('rejects invalid demo, overlay, tab, and scale values', () => {
    expect(
      parseModProps({
        demo: 'true',
        overlay: '',
        tab: 'unknown',
        scale: 'moon',
      }),
    ).toEqual(EMPTY);

    expect(
      parseModProps({
        demo: 1,
        overlay: '   ',
        tab: 123,
        scale: null,
      }),
    ).toEqual(EMPTY);
  });
});
