import { afterEach, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { hostWindow, type OwnPart } from '../../../host-window.ts';
import {
  collectTooltips,
  findById,
  herdrMock,
  importMod,
  installKitStandin,
  makeFakeContext,
  type RecordedNode,
  resetHerdrMock,
  signsOf,
} from '../kit-standin.ts';
import { seedLiveLead } from '../live-lead.ts';

await installKitStandin();
const { default: SimianSpace } = await importMod<{
  default: new () => {
    init(props: unknown, cx: unknown): void;
    close(cx: unknown): void;
    render(): RecordedNode;
  };
}>('main.ts');

// Each page is opened anew for each press, and a busy computer takes its time.
setDefaultTimeout(30_000);

const WATCH_MS = 100;
const CLICK = { click_count: 1, position: { x: 0, y: 0 } };
const KEY = { is_held: false, modifiers: {} };
const everyNode = (root: RecordedNode): RecordedNode[] => [
  root,
  ...root.childNodes.flatMap(everyNode),
];
const isPart = (node: object): node is OwnPart<RecordedNode> & RecordedNode => 'draw' in node;
/** Every way to press a thing in `root`: the pointer, Enter, and Space. */
const presses = (root: RecordedNode) =>
  everyNode(root).flatMap(({ idName, onClick, onKeyDown }) => [
    ...(onClick ? [{ name: idName, run: (cx: unknown) => onClick(CLICK, cx) }] : []),
    ...['enter', 'space'].flatMap((key) =>
      onKeyDown
        ? [{ name: `${idName} ${key}`, run: (cx: unknown) => onKeyDown({ ...KEY, key }, cx) }]
        : [],
    ),
  ]);

/** The window with one page open, after the watch has made the views of their own. */
function open(steps: readonly string[], width: number) {
  herdrMock.window = () => ({ visible: true });
  const host = hostWindow<RecordedNode>(makeFakeContext());
  const view = new SimianSpace();
  host.call((cx) => view.init({}, cx));
  const render = () => host.draw(() => view.render());
  const frames = (count: number) => {
    for (let n = 0; n < count; n += 1) {
      render().onSizeChange?.({ width, height: 1080 }, makeFakeContext());
      host.tick(WATCH_MS);
    }
  };
  for (const id of steps) {
    frames(1);
    const node = findById(render(), id);
    if (node === null) throw new Error(`no ${id} on this page`);
    host.press('the window', (cx) => node.onClick?.(CLICK, cx));
  }
  // One gives the size, one the views of their own, and one the parts that need both.
  frames(3);
  const ownParts = () => everyNode(render()).filter(isPart);
  /** What the window itself draws; a part of its own draws without it. */
  const page = () => {
    const root = render();
    return [signsOf(root), ...collectTooltips(root)].join(' ');
  };
  return { host, ownParts, page, close: () => host.call((cx) => view.close(cx)) };
}

const PAGES: readonly (readonly [string, boolean, readonly string[]])[] = [
  ['the map', true, []],
  ['the tree', true, ['nav-tree']],
  ['a system', true, ['current-system']],
  ['a planet with records', true, ['current-system', 'zoom-planet-planet-arch']],
  ['a planet whose records are off', false, ['current-system', 'zoom-planet-planet:t1']],
];
const SWEEPS = PAGES.flatMap((page) => [1440, 360].map((width) => [...page, width] as const));

describe('a press in a part with a view of its own', () => {
  afterEach(resetHerdrMock);

  test.each(SWEEPS)('reaches the whole window on the page of %s', (_page, demo, steps, width) => {
    if (demo) herdrMock.props = () => ({ demo: true });
    else seedLiveLead();
    const first = open(steps, width);
    const counts = first.ownParts().map((part) => presses(part.draw()).length);
    first.close();
    const lost: (string | null)[] = [];
    let pressed = 0;
    for (const [at, count] of counts.entries())
      for (let n = 0; n < count; n += 1) {
        const { host, ownParts, page, close } = open(steps, width);
        const part = ownParts()[at];
        const press = part && presses(part.draw())[n];
        if (part && press) {
          const before = page();
          host.asked.clear();
          host.press(part, press.run);
          pressed += 1;
          // What the part can show by itself, and what it shows once the window has drawn.
          const alone = signsOf(part.draw());
          const isAsked = host.asked.has('the window');
          if (!isAsked && (page() !== before || signsOf(part.draw()) !== alone))
            lost.push(press.name);
        }
        close();
      }
    expect(lost).toEqual([]);
    expect(pressed).toBeGreaterThan(0);
  });
});
