import { describe, expect, test } from 'bun:test';
import type {
  ArtRowEnd,
  ArtRowRenderOptions,
} from '../../../../src/lib/simian-herdr-ui/components/art-row/art-row.ts';
import type { RecordedNode } from '../../../mods/simian-space/kit-standin.ts';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { artRowPrimitive, renderArtRow } = await import(
  '../../../../src/lib/simian-herdr-ui/components/art-row/art-row.ts'
);
const { collectNodeText, findNodeById, findNodesBySlot, attrOfNode } = await import(
  '../../../../src/lib/simian-herdr-ui/testing/tree.ts'
);

type Options = Partial<ArtRowRenderOptions>;
type Mounted = ReturnType<typeof mountKit>;

const START: ArtRowEnd = { title: 'Harbor', lines: ['North shore'], edge: '#112233' };
const END: ArtRowEnd = { title: 'Mill', lines: ['Up the river'], edge: '#445566' };

function withRow(options: Options, look: (view: Mounted) => void, isStill = false): void {
  const row: ArtRowRenderOptions = { id: 'ar', start: START, width: 800, ...options };
  const view = mountKit((ctx) => renderArtRow(ctx, row), { reducedMotion: isStill });
  try {
    look(view);
  } finally {
    view.dispose();
  }
}

/** Every call of one name below a node, in drawing order. */
function callsOf(node: unknown, method: string): readonly unknown[] {
  const { calls, childNodes } = node as RecordedNode;
  return [
    ...calls.filter((call) => call.method === method).map(({ args }) => args[0]),
    ...childNodes.flatMap((child) => callsOf(child, method)),
  ];
}

const slotsOf = (view: Mounted, slot: string) => findNodesBySlot(view.root(), `art-row-${slot}`);

describe('components/art-row', () => {
  test('a title is enough, and a place that is not given is not drawn', () => {
    withRow({ start: { title: 'Harbor' } }, (view) => {
      expect(collectNodeText(view.root())).toEqual(['Harbor']);
      for (const slot of ['edge', 'lane', 'end', 'lines', 'facts', 'when', 'toggle', 'detail'])
        expect(slotsOf(view, slot)).toHaveLength(0);
    });
  });

  test('each place is a target of its own, and Tab takes start, lines, end, and toggle', () => {
    const pressed: string[] = [];
    const press = (name: string) => () => {
      pressed.push(name);
    };
    withRow(
      {
        start: { ...START, onPress: press('start') },
        end: { ...END, onPress: press('end') },
        lines: { texts: ['Three crates'], onPress: press('lines') },
        toggle: { label: '3 crates', isOpen: false, onToggle: () => pressed.push('toggle') },
      },
      (view) => {
        const names = ['start', 'lines', 'end', 'toggle'];
        for (const name of names) view.click(`ar-${name}`);
        expect(pressed).toEqual(names);
        expect(view.tabStops().map(({ idName }) => idName)).toEqual(
          names.map((name) => `ar-${name}`),
        );
      },
    );
  });

  test('a place without a press is no button, and its tooltip says why', () => {
    withRow({ end: { ...END, state: 'missing', tooltip: 'Mill is closed' } }, (view) => {
      expect(findNodeById(view.root(), 'ar-end')).toBeNull();
      const place = findNodeById(view.root(), 'ar-place-end');
      expect(place).not.toBeNull();
      expect((place as RecordedNode | null)?.tooltipText).toBe('Mill is closed');
      expect(slotsOf(view, 'ring')).toHaveLength(1);
    });
  });

  test('the picture of a row with one end leads to the same place as its title', () => {
    let presses = 0;
    withRow({ start: { ...START, onPress: () => (presses += 1) } }, (view) => {
      view.click('ar-artTarget');
      expect(presses).toBe(1);
    });
  });

  test('an edge color is given once, and the lane takes both', () => {
    withRow({ end: END }, (view) => {
      const [lane] = slotsOf(view, 'lane');
      expect(callsOf(lane, 'bg')).toEqual(['#112233', '#445566']);
      const [first, last] = slotsOf(view, 'edge');
      expect([callsOf(first, 'left'), callsOf(first, 'bg')]).toEqual([[0], ['#112233']]);
      expect([callsOf(last, 'right'), callsOf(last, 'bg')]).toEqual([[0], ['#445566']]);
    });
  });

  test.each([800, 360])('at %p px an arrow stands on the lane, also while it moves', (width) => {
    for (const isMoving of [false, true]) {
      withRow({ end: END, width, isMoving }, (view) => {
        const [lane] = slotsOf(view, 'lane');
        expect(callsOf(lane, 'size').length).toBeGreaterThan(0);
        expect(callsOf(lane, 'frames').length > 0).toBe(isMoving);
      });
    }
    withRow(
      { end: END, width, isMoving: true },
      (view) => expect(callsOf(view.root(), 'frames')).toHaveLength(0),
      true,
    );
  });

  test('what moves goes from start to end, and never past the lane', () => {
    withRow({ end: END, isMoving: true }, (view) => {
      const frames = callsOf(view.root(), 'frames')[0] as readonly string[];
      const lengths = frames.map(({ length }) => length);
      expect(lengths).toEqual(lengths.toSorted((a, b) => a - b));
      expect(frames.at(-1)?.endsWith('●')).toBe(true);
      expect((lengths.at(-1) ?? 0) * 7.2).toBeLessThanOrEqual(800 - 2 * 200 - 24);
    });
    withRow({ end: END, isMoving: true, width: 360 }, (view) => {
      const places = callsOf(slotsOf(view, 'lane')[0], 'frames') as readonly (readonly string[])[];
      expect(places.map((frames) => frames.indexOf('●'))).toEqual([0, 1, 2]);
    });
  });

  test('the picture takes no part in the height of the row, in both forms', () => {
    for (const artForm of ['inset', 'fill'] as const) {
      withRow({ end: END, artForm, artWidth: 200 }, (view) => {
        const arts = slotsOf(view, 'art');
        expect(arts).toHaveLength(2);
        for (const art of arts) {
          expect((art as RecordedNode).isAbsolute).toBe(true);
          expect([callsOf(art, 'top'), callsOf(art, 'bottom')]).toEqual([[0], [0]]);
          expect(callsOf(art, 'h')).toEqual([]);
        }
        const isFill = artForm === 'fill';
        expect(callsOf(arts[0], 'left')).toEqual([isFill ? 0 : 10]);
        expect(callsOf(arts[1], 'right')).toEqual(isFill ? [0] : []);
      });
    }
  });

  test('the detail is there only while the toggle is open, and the toggle says so', () => {
    for (const isOpen of [false, true]) {
      const asked: boolean[] = [];
      const toggle = { label: '2 notes', isOpen, onToggle: (next: boolean) => asked.push(next) };
      withRow({ toggle, detail: 'Wrong address' as never }, (view) => {
        expect(collectNodeText(view.root()).includes('Wrong address')).toBe(isOpen);
        const node = findNodeById(view.root(), 'ar-toggle');
        if (node === null) throw new Error('no toggle');
        expect(attrOfNode(node, 'aria-expanded')).toBe(String(isOpen));
        view.click('ar-toggle');
        expect(asked).toEqual([!isOpen]);
      });
    }
  });

  test('an agent can press what a pointer can, and learns what it cannot', () => {
    const { api } = artRowPrimitive.create({
      id: 'ar',
      start: { ...START, onPress: () => {} },
      end: END,
    });
    expect(['start', 'end', 'lines'].map((id) => api.press(id as 'start'))).toEqual([
      true,
      false,
      false,
    ]);
    expect(api.toggle()).toBe(false);
  });
});
