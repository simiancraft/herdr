import { describe, expect, test } from 'bun:test';
import {
  EVENTS_COMPACT_BREAKPOINT_W,
  formatEventDisplay,
  formatEventRequest,
  formatEventRowHeader,
  formatEventRowSubtitle,
  formatEventTitle,
  formatShortTerminalId,
} from '../../../../../src/mods/simian-space/model/format/event.ts';

describe('formatShortTerminalId and formatEventRowHeader', () => {
  test('formatShortTerminalId and formatEventRowHeader put short terminal id beside state on compact rows with verbatim title tooltip', () => {
    expect(EVENTS_COMPACT_BREAKPOINT_W).toBe(900);
    expect(formatShortTerminalId('t6')).toBe('t6');
    expect(formatShortTerminalId('t9ab')).toBe('t9ab');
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

    // Compact row with local address -> short terminal id 't9ab'
    expect(formatEventRowHeader(sharedEv, 't9ab', true)).toEqual({
      shortTerminalId: 't9ab',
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

  test('formatEventTitle returns title verbatim; formatEventDisplay requires body, keeps explicit detail verbatim, and formats linked body location when detail is null', () => {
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

  test('formatEventRequest resolves current waiting question verbatim, falls back to kind label, and rejects old or non-waiting events', () => {
    const tCurrent = 1_760_000_000_000;
    const tOld = tCurrent - 120_000;
    const blockedBody = {
      status: 'blocked' as const,
      sinceMs: tCurrent,
      blockedKind: 'permission' as const,
      blockedRequest: '**Approve** running `scripts/*.sh`?',
    };
    const attention = {
      waitingSinceMs: tCurrent,
      blockedKind: 'permission' as const,
      requestSummary: '**Approve** running `scripts/*.sh`?',
    };

    // Current waiting event keeps reported request text verbatim.
    const current = formatEventRequest(
      { kind: 'attention', atMs: tCurrent, bodyId: 'planet:t1' },
      blockedBody,
      attention,
    );
    expect(current).toEqual({
      text: '**Approve** running `scripts/*.sh`?',
      isReportedText: true,
    });
    expect(formatEventRowSubtitle('This computer / Alpha / t1', current)).toBe(
      '**Approve** running `scripts/*.sh`? · This computer / Alpha / t1',
    );

    // Without text: a known blockedKind says what is asked for.
    for (const [kind, label] of [
      ['permission', 'Asks for permission'],
      ['question', 'Asks a question'],
      ['auth', 'Asks for a sign-in'],
    ] as const) {
      const fallback = formatEventRequest(
        { kind: 'attention', atMs: tCurrent, bodyId: 'planet:t1' },
        { ...blockedBody, blockedKind: kind, blockedRequest: '   ' },
        { waitingSinceMs: tCurrent, blockedKind: kind, requestSummary: '   ' },
      );
      expect(fallback).toEqual({ text: label, isReportedText: false });
      expect(formatEventRowSubtitle('Alpha / t1', fallback)).toBe(`${label} · Alpha / t1`);
    }

    // Without text and without kind: returns null so caller keeps today's detail.
    const none = formatEventRequest(
      { kind: 'attention', atMs: tCurrent, bodyId: 'planet:t1' },
      { ...blockedBody, blockedKind: null, blockedRequest: null },
      { waitingSinceMs: tCurrent, blockedKind: null, requestSummary: null },
    );
    expect(none).toEqual({ text: null, isReportedText: false });
    expect(formatEventRowSubtitle('Alpha / t1', none)).toBe('Alpha / t1');

    // Old attention event never receives a newer question's text.
    expect(
      formatEventRequest(
        { kind: 'attention', atMs: tOld, bodyId: 'planet:t1' },
        blockedBody,
        attention,
      ),
    ).toEqual({ text: null, isReportedText: false });

    // Non-attention event at the same timestamp never receives a question.
    expect(
      formatEventRequest(
        { kind: 'transition', atMs: tCurrent, bodyId: 'planet:t1' },
        blockedBody,
        attention,
      ),
    ).toEqual({ text: null, isReportedText: false });

    // Agent no longer blocked never receives stale request text.
    expect(
      formatEventRequest(
        { kind: 'attention', atMs: tCurrent, bodyId: 'planet:t1' },
        { ...blockedBody, status: 'working' },
        attention,
      ),
    ).toEqual({ text: null, isReportedText: false });
  });
});
