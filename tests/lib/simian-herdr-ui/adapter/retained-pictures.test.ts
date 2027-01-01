import { describe, expect, test } from 'bun:test';
import type { Context, NativeElement } from 'gpui-kit';
import { type NestedViewClass, nestedView } from '../../../nested-view.ts';
import { makeFakeContext, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { RetainedPictures } = await import(
  '../../../../src/lib/simian-herdr-ui/adapter/retained-pictures.ts'
);

/** A context that makes native views, and counts those that were made and let go. */
function viewContext() {
  const live = new Set<object>();
  let made = 0;
  const cx = {
    ...makeFakeContext(),
    new: (view: NestedViewClass<NativeElement>, props: unknown) => {
      made += 1;
      const entity = {
        element: nestedView(view, props).render(),
        release: () => {
          if (!live.delete(entity)) throw new Error('a view was let go twice');
        },
      };
      live.add(entity);
      return entity;
    },
  };
  return { cx: cx as unknown as Context, made: () => made, live: () => live.size };
}

/** Pictures as short names; a plain drawing returns the name, a kept one an element. */
function harness() {
  let asked = 0;
  let plain = 0;
  const pictures = new RetainedPictures(() => {
    asked += 1;
  });
  const make = (name: string) => () => {
    plain += 1;
    return name as unknown as NativeElement;
  };
  return {
    pictures,
    make,
    asked: () => asked,
    plain: () => plain,
    /** True when the drawing used a kept view and made nothing. */
    drawsKept: (id: string, ...parts: unknown[]) => {
      const before = plain;
      pictures.draw(id, parts, make(id));
      return plain === before;
    },
  };
}

describe('adapter/retained-pictures', () => {
  test('a picture is drawn plainly once, kept by settle, and then only shown', () => {
    const h = harness();
    const host = viewContext();
    expect(h.pictures.draw('a', [1], h.make('a'))).toBe('a' as unknown as NativeElement);
    expect(h.asked()).toBe(1);
    h.pictures.settle(host.cx);
    expect(host.made()).toBe(1);
    expect(h.drawsKept('a', 1)).toBe(true);
    // Nothing changed, so nobody has to settle again.
    expect(h.asked()).toBe(1);
  });

  test('other parts are another picture; the one before it stays for the way back', () => {
    const h = harness();
    const host = viewContext();
    for (const part of ['wide', 'narrow']) {
      h.drawsKept('a', part);
      h.pictures.settle(host.cx);
    }
    expect(host.live()).toBe(2);
    expect(h.drawsKept('a', 'wide')).toBe(true);
    expect(h.drawsKept('a', 'narrow')).toBe(true);
    // A third one takes the place of the picture that was not drawn for longest.
    expect(h.drawsKept('a', 'wide')).toBe(true);
    expect(h.drawsKept('a', 'other')).toBe(false);
    h.pictures.settle(host.cx);
    expect(host.live()).toBe(2);
    expect(h.drawsKept('a', 'wide')).toBe(true);
    expect(h.drawsKept('a', 'narrow')).toBe(false);
  });

  test('a batch makes pictures ahead, several for one id, and each is drawn from its view', () => {
    const h = harness();
    const host = viewContext();
    const batch = h.pictures.batch(host.cx);
    batch.add('a', ['wide'], h.make('a'));
    batch.add('a', ['narrow'], h.make('a'));
    batch.add('a', ['wide'], h.make('a'));
    expect(host.made()).toBe(2);
    expect(h.drawsKept('a', 'wide')).toBe(true);
    expect(h.drawsKept('a', 'narrow')).toBe(true);
    expect(h.drawsKept('b', 'wide')).toBe(false);
  });

  test('a fourth batch lets go of the oldest one, and an old batch adds nothing more', () => {
    const h = harness();
    const host = viewContext();
    const oldest = h.pictures.batch(host.cx);
    oldest.add('a', [0], h.make('a'));
    for (const part of [1, 2, 3]) h.pictures.batch(host.cx).add('a', [part], h.make('a'));
    expect(host.live()).toBe(3);
    oldest.add('a', [4], h.make('a'));
    expect(host.made()).toBe(4);
    expect(h.drawsKept('a', 0)).toBe(false);
    expect(h.drawsKept('a', 1)).toBe(true);
  });

  test('ids that left the screen, and everything on close, are let go once', () => {
    const h = harness();
    const host = viewContext();
    for (const id of ['a', 'b']) h.drawsKept(id, 1);
    h.pictures.settle(host.cx);
    h.pictures.batch(host.cx).add('c', [1], h.make('c'));
    h.pictures.keepOnly(new Set(['b']));
    // Views are let go after the drawing, not in it.
    expect(host.live()).toBe(3);
    h.pictures.settle(host.cx);
    expect(host.live()).toBe(2);
    expect(h.drawsKept('a', 1)).toBe(false);
    h.pictures.close();
    expect(host.live()).toBe(0);
  });

  test('a host without native views goes on drawing plainly', () => {
    const h = harness();
    const cx = makeFakeContext() as unknown as Context;
    h.pictures.batch(cx).add('a', [1], h.make('a'));
    h.drawsKept('a', 1);
    h.pictures.settle(cx);
    expect(h.drawsKept('a', 1)).toBe(false);
  });
});
