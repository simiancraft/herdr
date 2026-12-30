import { describe, expect, test } from 'bun:test';
import {
  EVENTS_COMPACT_BREAKPOINT_W,
  formatEventDisplay,
  formatEventRowHeader,
  formatEventTitle,
  formatShortTerminalId,
} from '../../../../../src/mods/simian-space/model/format/event.ts';

describe('Polish P5: formatShortTerminalId and formatEventRowHeader', () => {
  test('Polish P5: formatShortTerminalId and formatEventRowHeader put short terminal id beside state on compact rows with verbatim title tooltip', () => {
    expect(EVENTS_COMPACT_BREAKPOINT_W).toBe(900);
    expect(formatShortTerminalId('t6')).toBe('t6');
    expect(formatShortTerminalId('t6qd')).toBe('t6qd');
    expect(formatShortTerminalId('ash/t3')).toBe('t3');
    expect(formatShortTerminalId('  long-workstation-07/t14  ')).toBe('t14');
    expect(formatShortTerminalId('machine/')).toBe('machine/');
    expect(formatShortTerminalId(null)).toBeNull();
    expect(formatShortTerminalId(undefined)).toBeNull();
    expect(formatShortTerminalId('')).toBeNull();
    expect(formatShortTerminalId('   ')).toBeNull();

    const sharedEv = {
      title: 'Shared clipped prefix: **review** src/**/a.ts',
      detail: 'This computer / Alpha / ash/t3',
    };

    // Compact row with remote address -> short terminal id 't3', verbatim title & tooltip
    expect(formatEventRowHeader(sharedEv, 'ash/t3', true)).toEqual({
      shortTerminalId: 't3',
      title: sharedEv.title,
      titleTooltip: sharedEv.title,
    });

    // Compact row with local address -> short terminal id 't6qd'
    expect(formatEventRowHeader(sharedEv, 't6qd', true)).toEqual({
      shortTerminalId: 't6qd',
      title: sharedEv.title,
      titleTooltip: sharedEv.title,
    });

    // Wide row omits shortTerminalId while keeping verbatim title & tooltip
    expect(formatEventRowHeader(sharedEv, 'ash/t3', false)).toEqual({
      shortTerminalId: null,
      title: sharedEv.title,
      titleTooltip: sharedEv.title,
    });

    // Missing body address or address-only title omits duplicate shortTerminalId
    expect(formatEventRowHeader(sharedEv, null, true)).toEqual({
      shortTerminalId: null,
      title: sharedEv.title,
      titleTooltip: sharedEv.title,
    });
    expect(formatEventRowHeader({ title: 't6' }, 't6', true)).toEqual({
      shortTerminalId: null,
      title: 't6',
      titleTooltip: 't6',
    });
    expect(formatEventRowHeader({ title: 'ash/t3' }, 'ash/t3', true)).toEqual({
      shortTerminalId: null,
      title: 'ash/t3',
      titleTooltip: 'ash/t3',
    });
    // Remote address whose title is already the bare short id (case-insensitive) omits duplicate chip
    expect(formatEventRowHeader({ title: 't3' }, 'ash/t3', true)).toEqual({
      shortTerminalId: null,
      title: 't3',
      titleTooltip: 't3',
    });
    expect(formatEventRowHeader({ title: 'T3' }, 'ash/t3', true)).toEqual({
      shortTerminalId: null,
      title: 'T3',
      titleTooltip: 'T3',
    });
  });

  test('G2 & H4: formatEventTitle returns title verbatim; formatEventDisplay requires body, keeps explicit detail verbatim, and formats linked body location when detail is null', () => {
    expect(formatEventTitle({ title: 'Demo ev · **bold**' })).toBe('Demo ev · **bold**');
    expect(formatEventDisplay({ title: 'Demo ev', detail: 'Explicit note' }, null)).toEqual({
      title: 'Demo ev',
      detail: 'Explicit note',
    });

    expect(
      formatEventDisplay(
        { title: 'Helper', detail: null },
        {
          machineId: 'machine:beta',
          machineName: 'beta',
          systemName: 'S',
          address: 'beta/t2',
        },
        {
          machineId: 'machine:alpha',
          machineName: 'alpha',
          name: 'S',
        },
      ),
    ).toEqual({
      title: 'Helper',
      detail: 'alpha / S · host: beta · beta/t2',
    });

    expect(formatEventDisplay({ title: 'Orphan', detail: null }, null, null)).toEqual({
      title: 'Orphan',
      detail: '',
    });
  });
});
