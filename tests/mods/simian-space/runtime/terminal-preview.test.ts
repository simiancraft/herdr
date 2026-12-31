import { afterEach, expect, test } from 'bun:test';
import { buildDemoSnapshot } from '../../../../src/mods/simian-space/model/demo.ts';
import type { Body } from '../../../../src/mods/simian-space/model/types.ts';
import {
  collectText,
  findById,
  herdrMock,
  importMod,
  installKitStandin,
  type RecordedNode,
  resetHerdrMock,
} from '../kit-standin.ts';

await installKitStandin();
afterEach(() => resetHerdrMock());
const { terminalTail } =
  await importMod<typeof import('../../../../src/mods/simian-space/io/terminal-preview.ts')>(
    'io/terminal-preview.ts',
  );
const { uiTokens } = await importMod<{ uiTokens: () => unknown }>('ui/tokens.ts');
const { TerminalPreview } = await importMod<{
  TerminalPreview: new (
    read: (address: string) => string | null,
  ) => {
    open: (body: Body, cx: unknown) => void;
    close: () => void;
    isOpen: () => boolean;
    handleEscape: (cx: unknown) => boolean;
    render: (t: unknown, width: number, height: number) => RecordedNode | null;
  };
}>('runtime/terminal-preview.ts');

test('the preview reads at most the bounded tail, preserving leading blanks, empty cells, and wide characters', () => {
  const calls: number[][] = [];
  const tail = terminalTail('terminal', (_, from, count) => {
    calls.push([from, count]);
    return {
      total: 8192,
      rows:
        count === 0
          ? []
          : [['', '木', '', '+', ''], [], ['x'], []].map((chars) => ({
              cells: chars.map((text) => ({ text, wide: text === '木' })),
              wrapped: false,
            })),
    };
  });
  expect(calls).toEqual([
    [0, 0],
    [8128, 64],
  ]);
  expect(tail).toBe(' 木 +\n\nx');
  expect(terminalTail('missing', () => null)).toBeNull();
  expect(
    terminalTail('gone', () => {
      throw new Error('gone');
    }),
  ).toBeNull();
});

test('preview is read-only, refreshes only on changes while visible, and stops on Escape', () => {
  const { preview, readCount, redraws, commands, render, cx, tick, setText, open, cancelled } =
    fixture();
  expect(preview.handleEscape(cx)).toBe(false);
  expect(render()).toBeNull();
  expect(readCount()).toBe(0);
  open();
  expect(preview.isOpen()).toBe(true);
  expect(readCount()).toBe(1);
  tick();
  expect(redraws()).toBe(1);
  herdrMock.window = () => ({ visible: false });
  setText('more');
  tick();
  expect(readCount()).toBe(2);
  herdrMock.window = () => ({ visible: true });
  tick();
  expect(redraws()).toBe(2);
  const visible = render();
  if (!visible) throw new Error('missing dialog');
  expect(collectText(visible)).toContain('more');
  expect(collectText(visible)).toContain('Read only');
  expect(preview.handleEscape(cx)).toBe(true);
  expect(preview.isOpen()).toBe(false);
  expect(cancelled()).toBe(1);
  tick();
  expect(readCount()).toBe(3);
  expect(commands).toEqual([]);
});

test('detached views drop old output and both dismissal targets return to the canvas', () => {
  const { preview, cx, open, render, setText, tick, cancelled } = fixture();
  open();
  setText(null);
  tick();
  expect(cancelled()).toBe(1);
  const dialog = render();
  if (!dialog) throw new Error('missing dialog');
  expect(collectText(dialog)).not.toContain('first');
  expect(collectText(dialog).join(' ')).toContain('unavailable');
  for (const id of ['terminal-preview-close', 'terminal-preview-backdrop']) {
    open();
    const panel = render();
    if (!panel) throw new Error('missing dialog');
    findById(panel, id)?.onClick?.({}, cx);
    expect(preview.isOpen()).toBe(false);
  }
  expect(cancelled()).toBe(1);
});

function fixture() {
  const body = buildDemoSnapshot(1).bodies[0];
  if (!body) throw new Error('missing demo body');
  let reads = 0,
    updates = 0,
    stops = 0;
  const commands: string[] = [];
  herdrMock.run = (command) => commands.push(command);
  herdrMock.openOverlay = () => {
    commands.push('overlay');
    return 'unwanted';
  };
  let text: string | null = 'first';
  const preview = new TerminalPreview((id) => {
    expect(id).toBe(body.address);
    reads++;
    return text;
  });
  let tick = () => {};
  const cx = {
    notify() {
      updates++;
    },
    stop_propagation() {},
    timer: {
      every(_ms: number, f: (ctx: unknown) => void) {
        tick = () => f(cx);
        return {
          cancel() {
            stops++;
          },
        };
      },
    },
  };
  return {
    preview,
    cx,
    open: () => preview.open(body, cx),
    render: () => preview.render(uiTokens(), 780, 480),
    readCount: () => reads,
    redraws: () => updates,
    cancelled: () => stops,
    tick: () => tick(),
    setText: (s: string | null) => {
      text = s;
    },
    commands,
  };
}
