import { describe, expect, test } from 'bun:test';
import {
  formatAgentNowCell,
  formatPlanetCardTask,
} from '../../../../../src/mods/simian-space/model/format/agent.ts';
import { formatEventDisplay } from '../../../../../src/mods/simian-space/model/format/event.ts';
import {
  cleanPreviewBold,
  formatReportedRequest,
  isWaitingOnPerson,
  messageLine,
  NO_MESSAGE_REPORTED,
  NO_TASK_REPORTED,
} from '../../../../../src/mods/simian-space/model/format/request.ts';

describe('messageLine', () => {
  test('returns trimmed message or fallback when null or blank', () => {
    expect(messageLine('Building release package', 'No status reported')).toBe(
      'Building release package',
    );
    expect(messageLine('  Approve file write?  ', 'No message reported')).toBe(
      'Approve file write?',
    );
    expect(messageLine(null, 'No status reported')).toBe('No status reported');
    expect(messageLine('', 'No status reported')).toBe('No status reported');
    expect(messageLine('   \t\n ', 'No message reported')).toBe('No message reported');
  });
});

describe('cleanPreviewBold and view-text selectors (requests, inspectors, and events verbatim)', () => {
  test('cleanPreviewBold strips only word-boundary bold markers and leaves globs, quotes, backticks, headings, and unpaired markers untouched', () => {
    // Glob sentences stay verbatim
    expect(cleanPreviewBold('Approve write to src/**/index.ts and src/**/types.ts?')).toBe(
      'Approve write to src/**/index.ts and src/**/types.ts?',
    );
    expect(cleanPreviewBold('Checking src/**/*.ts and tests/**/*.ts')).toBe(
      'Checking src/**/*.ts and tests/**/*.ts',
    );
    expect(cleanPreviewBold('see **/foo/** and bar')).toBe('see **/foo/** and bar');
    expect(cleanPreviewBold('path C:\\**\\x and D:\\**\\y')).toBe('path C:\\**\\x and D:\\**\\y');
    expect(cleanPreviewBold('**foo/** bar')).toBe('**foo/** bar');
    expect(cleanPreviewBold('**foo\\** bar')).toBe('**foo\\** bar');

    // Quoted bold stays verbatim
    expect(cleanPreviewBold('grep -r "**TODO**" .')).toBe('grep -r "**TODO**" .');
    expect(cleanPreviewBold('"**TODO**"')).toBe('"**TODO**"');

    // Glob followed by real word-boundary bold cleans ONLY the real bold
    expect(cleanPreviewBold('write src/**/*.ts **now**')).toBe('write src/**/*.ts now');

    // Real word-boundary bold (including accented letters, opener brackets/quotes, and closer punctuation/hyphen)
    expect(cleanPreviewBold('**Guard false positives.** When')).toBe('Guard false positives. When');
    expect(cleanPreviewBold('**Élan** and **123**')).toBe('Élan and 123');
    for (const open of ['(', '[', '{', '"', "'", '\u201C', '\u2018']) {
      expect(cleanPreviewBold(`${open}**word** next`)).toBe(`${open}word next`);
    }
    expect(cleanPreviewBold('(**word**)')).toBe('(word)');
    expect(cleanPreviewBold('[**word**]')).toBe('[word]');
    for (const punct of ['.', ',', ';', ':', '!', '?', ')', ']', '-']) {
      expect(cleanPreviewBold(`Run **ok**${punct} next`)).toBe(`Run ok${punct} next`);
    }
    expect(cleanPreviewBold('**word**-based')).toBe('word-based');
    expect(cleanPreviewBold('well-**known** fact')).toBe('well-**known** fact');
    expect(cleanPreviewBold('a**b**-c')).toBe('a**b**-c');
    expect(cleanPreviewBold('**unclosed')).toBe('**unclosed');
    expect(cleanPreviewBold('** spaced **')).toBe('** spaced **');

    // No backtick rule, no heading rule
    expect(cleanPreviewBold('`bun run gate` passed')).toBe('`bun run gate` passed');
    expect(cleanPreviewBold('# of failing tests: 3')).toBe('# of failing tests: 3');
    expect(cleanPreviewBold('## Heading stays')).toBe('## Heading stays');

    // Unpaired, whitespace-flanked (including tab/CR/LF), asterisk-containing, and intraword cases stay untouched
    expect(cleanPreviewBold('a ** b')).toBe('a ** b');
    expect(cleanPreviewBold('**a ** b')).toBe('**a ** b');
    expect(cleanPreviewBold('**a\t** b')).toBe('**a\t** b');
    expect(cleanPreviewBold('**a\n** b')).toBe('**a\n** b');
    expect(cleanPreviewBold('**a\r** b')).toBe('**a\r** b');
    expect(cleanPreviewBold('** x**')).toBe('** x**');
    expect(cleanPreviewBold('**\nx**')).toBe('**\nx**');
    expect(cleanPreviewBold('line1\n**bold**\nnext')).toBe('line1\nbold\nnext');
    expect(cleanPreviewBold('col1\t**bold**\r\nnext')).toBe('col1\tbold\r\nnext');
    expect(cleanPreviewBold('**a * b**')).toBe('**a * b**');
    expect(cleanPreviewBold('**a *** b**')).toBe('**a *** b**');
    expect(cleanPreviewBold('***triple***')).toBe('***triple***');
    expect(cleanPreviewBold('2**3**4')).toBe('2**3**4');
    expect(cleanPreviewBold('x**y** z')).toBe('x**y** z');
    expect(cleanPreviewBold('x **y**z')).toBe('x **y**z');
    expect(cleanPreviewBold('snake_case_name')).toBe('snake_case_name');
    expect(cleanPreviewBold('2*3 and *italic* and _under_')).toBe('2*3 and *italic* and _under_');
    expect(cleanPreviewBold('')).toBe('');

    // An earlier invalid opener does not disable cleaning of a later valid bold span
    expect(cleanPreviewBold('**a ** b **real bold**')).toBe('**a ** b real bold');

    // Idempotent
    const sample = '**Guard false positives.** Checking src/**/*.ts **now** and `bun test`';
    expect(cleanPreviewBold(cleanPreviewBold(sample))).toBe(cleanPreviewBold(sample));
  });

  test('cleanPreviewBold stays linear on 100,000 repeated unclosed bold openers (under 1s)', () => {
    const LINEAR_CEILING_MS = 1_000;
    const MAX_RETRIES = 2;
    const pathological = '**a '.repeat(100_000);
    const measurePass = () => {
      const start = performance.now();
      const cleaned = cleanPreviewBold(pathological);
      return { cleaned, elapsedMs: performance.now() - start };
    };

    const first = measurePass();
    expect(first.cleaned).toBe(pathological);

    const attempts = [first.elapsedMs];
    let fastestMs = first.elapsedMs;
    while (fastestMs >= LINEAR_CEILING_MS && attempts.length <= MAX_RETRIES) {
      const retryMs = measurePass().elapsedMs;
      attempts.push(retryMs);
      if (retryMs < fastestMs) {
        fastestMs = retryMs;
      }
    }

    expect(
      fastestMs,
      `cleanPreviewBold fastest pass (${fastestMs.toFixed(2)} ms; attempts: ${attempts.map((ms) => `${ms.toFixed(2)} ms`).join(', ')}) reached ${LINEAR_CEILING_MS} ms ceiling`,
    ).toBeLessThan(LINEAR_CEILING_MS);
  });

  test('requests, inspector messages, and event title/detail always stay verbatim; only compact non-request previews clean bold', () => {
    const rawRequest =
      '**Approve** write to `src/**/index.ts` and src/**/types.ts? # of failing tests: 3';

    // formatReportedRequest & messageLine (inspectors + Needs you): 100% verbatim
    expect(formatReportedRequest(rawRequest)).toEqual({ text: rawRequest, known: true });
    expect(formatReportedRequest(null)).toEqual({ text: 'No message reported', known: false });
    expect(messageLine(rawRequest, 'No status')).toBe(rawRequest);
    expect(messageLine('**Guard false positives.** When', 'No status')).toBe(
      '**Guard false positives.** When',
    );

    // Planet card task: blockedRequest verbatim; non-request currentTask/lastAction cleans bold only;
    // blank waiting planet uses shared 'No message reported' (quiet); non-waiting uses 'No task reported' (quiet)
    expect(NO_MESSAGE_REPORTED).toBe('No message reported');
    expect(NO_TASK_REPORTED).toBe('No task reported');
    expect(isWaitingOnPerson({ status: 'blocked' })).toBe(true);
    expect(isWaitingOnPerson({ status: 'working' })).toBe(false);
    expect(isWaitingOnPerson({ status: 'idle' })).toBe(false);
    expect(isWaitingOnPerson({ status: 'done' })).toBe(false);
    expect(isWaitingOnPerson({ status: 'error' })).toBe(false);
    expect(isWaitingOnPerson({ status: 'unknown' })).toBe(false);

    expect(
      formatPlanetCardTask({
        status: 'blocked',
        blockedRequest: rawRequest,
        currentTask: '**Ignored while blocked**',
        lastAction: null,
      }),
    ).toEqual({ text: rawRequest, quiet: false });
    expect(
      formatPlanetCardTask({
        status: 'working',
        blockedRequest: null,
        currentTask: '**Guard false positives.** Run `bun run gate` on src/**/*.ts',
        lastAction: null,
      }),
    ).toEqual({
      text: 'Guard false positives. Run `bun run gate` on src/**/*.ts',
      quiet: false,
    });
    expect(
      formatPlanetCardTask({
        status: 'working',
        blockedRequest: null,
        currentTask: null,
        lastAction: '**Finished** check',
      }),
    ).toEqual({ text: 'Finished check', quiet: false });
    expect(
      formatPlanetCardTask({
        status: 'working',
        blockedRequest: null,
        currentTask: '   ',
        lastAction: '**Fallback** action',
      }),
    ).toEqual({ text: 'Fallback action', quiet: false });
    expect(
      formatPlanetCardTask({
        status: 'working',
        blockedRequest: null,
        currentTask: null,
        lastAction: null,
      }),
    ).toEqual({ text: 'No task reported', quiet: true });
    expect(
      formatPlanetCardTask({
        status: 'idle',
        blockedRequest: '  ',
        currentTask: '',
        lastAction: ' \t ',
      }),
    ).toEqual({ text: 'No task reported', quiet: true });
    // Waiting on a person with request, task, and lastAction all blank reads 'No message reported' (quiet)
    expect(
      formatPlanetCardTask({
        status: 'blocked',
        blockedRequest: null,
        currentTask: null,
        lastAction: null,
      }),
    ).toEqual({ text: 'No message reported', quiet: true });
    expect(
      formatPlanetCardTask({
        status: 'blocked',
        blockedRequest: '  ',
        currentTask: '',
        lastAction: ' ',
      }),
    ).toEqual({ text: 'No message reported', quiet: true });
    // Blocked planet with blank request but non-blank currentTask still shows the reported task
    expect(
      formatPlanetCardTask({
        status: 'blocked',
        blockedRequest: null,
        currentTask: 'Waiting on **review**',
        lastAction: null,
      }),
    ).toEqual({ text: 'Waiting on review', quiet: false });

    // Agents "now" cell: blockedRequest and title verbatim; non-request currentTask cleans bold only
    expect(
      formatAgentNowCell({
        status: 'blocked',
        blockedKind: 'permission',
        blockedRequest: rawRequest,
        currentTask: null,
        title: null,
      }),
    ).toEqual({ text: `[permission] ${rawRequest}`, muted: false });
    expect(
      formatAgentNowCell({
        status: 'working',
        blockedKind: null,
        blockedRequest: null,
        currentTask: '**Guard false positives.** When',
        title: null,
      }),
    ).toEqual({ text: 'Guard false positives. When', muted: false });
    expect(
      formatAgentNowCell({
        status: 'idle',
        blockedKind: null,
        blockedRequest: null,
        currentTask: null,
        title: '**Lead** # 2 reviewer',
      }),
    ).toEqual({ text: 'Title: **Lead** # 2 reviewer', muted: true });

    // Event title and detail come back verbatim (never cleaned)
    expect(
      formatEventDisplay(
        {
          title: 'Fix `auth` in src/**/a.ts and src/**/b.ts **Lead**',
          detail: 'This computer / `api` **v2** / t1',
        },
        null,
      ),
    ).toEqual({
      title: 'Fix `auth` in src/**/a.ts and src/**/b.ts **Lead**',
      detail: 'This computer / `api` **v2** / t1',
    });
    expect(
      formatEventDisplay(
        {
          title: '# 2 reviewer',
          detail: 'This computer / Alpha / t2',
        },
        null,
      ),
    ).toEqual({
      title: '# 2 reviewer',
      detail: 'This computer / Alpha / t2',
    });
  });
});
