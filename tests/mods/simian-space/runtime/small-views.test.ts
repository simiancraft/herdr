import { afterEach, describe, expect, test } from 'bun:test';
import { cutShort } from '../../../lib/simian-herdr-ui/cut-short.ts';
import { type NestedViewClass, nestedView } from '../../../nested-view.ts';
import { importMod, installKitStandin, resetHerdrMock } from '../kit-standin.ts';

type Draw = () => unknown;
interface Owner {
  /** Draws the part as a frame of the screen does. */
  frame: () => void;
  /** What the watch does every 100 ms. */
  watch: (cx: unknown) => void;
}

await installKitStandin();
const { KeptView } = await importMod<{
  KeptView: new (
    draw: Draw,
  ) => { place(key: readonly unknown[]): unknown; flush(cx: unknown): void };
}>('runtime/kept-view.ts');
const { StillParts } = await importMod<{
  StillParts: new () => {
    begin(): void;
    part(id: string, key: readonly unknown[], draw: Draw): unknown;
    flush(cx: unknown): void;
  };
}>('runtime/still-parts.ts');
const { Galaxies } = await importMod<{
  Galaxies: new () => {
    prepare(ids: string[], activity: Map<string, unknown>): void;
    draw(id: string, color: string, size: number, foreground: string): unknown;
    flush(cx: unknown): void;
  };
}>('views/atlas/spiral.ts');
const { ActivityController } = await importMod<{
  ActivityController: new () => {
    pictures: {
      draw(id: string, parts: readonly unknown[], make: Draw): unknown;
      settle(cx: unknown): void;
    };
    watch(cx: unknown): void;
  };
}>('runtime/activity-controller.ts');

const owners: Record<string, (draw: Draw) => Owner> = {
  'the band of a system': (draw) => {
    const kept = new KeptView(draw);
    return { frame: () => kept.place(['same']), watch: (cx) => kept.flush(cx) };
  },
  'a part of a tile': (draw) => {
    const parts = new StillParts();
    return {
      frame: () => {
        parts.begin();
        parts.part('a', ['same'], draw);
      },
      watch: (cx) => parts.flush(cx),
    };
  },
  'a galaxy on the map': () => {
    const galaxies = new Galaxies();
    galaxies.prepare(['star'], new Map());
    return {
      frame: () => galaxies.draw('star', '#992200', 40, '#ffffff'),
      watch: (cx) => galaxies.flush(cx),
    };
  },
  'a picture in Events': (draw) => {
    const events = new ActivityController();
    return {
      frame: () => events.pictures.draw('a', ['same'], draw),
      watch: (cx) => {
        events.pictures.settle(cx);
        events.watch(cx);
      },
    };
  },
};

describe('a small view whose render the host cut short', () => {
  // A render that was cut never leaves the stand-in's render pass by itself.
  afterEach(() => resetHerdrMock());

  for (const [name, own] of Object.entries(owners)) {
    test(`${name} is asked for one more render, and for none when it is whole`, () => {
      let stop: (() => never) | null = null;
      const views: { entity: object; render: () => unknown }[] = [];
      const asked: unknown[] = [];
      const cx = {
        new(ViewClass: NestedViewClass, props: unknown) {
          const view = nestedView(ViewClass, props);
          const entity = { release: () => true };
          views.push({ entity, render: () => view.render() });
          return entity;
        },
        notify: (target: unknown) => asked.push(target),
      };
      const owner = own(() => (stop ? stop() : 'whole'));
      const watch = (looks: number) => {
        for (let n = 0; n < looks; n += 1) owner.watch(cx);
      };
      for (let n = 0; n < 3; n += 1) {
        owner.frame();
        watch(1);
      }
      expect(views).toHaveLength(1);
      const [view] = views;
      if (!view) throw new Error('Expected a view');
      watch(40);
      expect(asked).toEqual([]);

      // The very first render, as while the app loads: there is no earlier picture to fall back on.
      const { window } = globalThis as unknown as { window: { paint_path: unknown } };
      const paint = window.paint_path;
      try {
        cutShort((hold) => {
          stop = hold;
          window.paint_path = hold;
          view.render();
        });
      } finally {
        stop = null;
        window.paint_path = paint;
      }
      watch(40);
      expect(asked).toEqual([view.entity]);
      view.render();
      watch(40);
      expect(asked).toHaveLength(1);
    });
  }
});

test('small views share one class, and each draws its own part', () => {
  const classes = new Set<unknown>();
  const views: { render(): unknown }[] = [];
  const cx = {
    new(ViewClass: NestedViewClass, props: unknown) {
      classes.add(ViewClass);
      views.push(nestedView(ViewClass, props));
      return { release: () => true };
    },
    notify: () => undefined,
  };
  const names = Object.entries(owners).map(([name, own]) => {
    const owner = own(() => name);
    for (let n = 0; n < 3; n += 1) {
      owner.frame();
      owner.watch(cx);
    }
    return name;
  });
  expect(views).toHaveLength(names.length);
  // A class made at run time holds itself, so each one more would wait for the engine's clean-up.
  expect(classes.size).toBe(1);
  for (const [n, name] of names.entries())
    if (name !== 'a galaxy on the map') expect(views[n]?.render()).toBe(name);
});
