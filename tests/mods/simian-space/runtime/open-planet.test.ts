import { expect, test } from 'bun:test';
import { navigate } from '../../../../src/mods/simian-space/model/nav/reduce.ts';
import {
  createInitialNavState,
  type NavAction,
  type NavState,
} from '../../../../src/mods/simian-space/model/nav/state.ts';
import { openBody } from '../../../../src/mods/simian-space/model/select/planet-steps.ts';
import { indexSnapshot } from '../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import { OpenPlanet } from '../../../../src/mods/simian-space/runtime/open-planet.ts';
import { crowdedSystem } from '../views/universe/band/crowded.ts';

const { snapshot, index, planets } = crowdedSystem(Date.UTC(2026, 0, 15, 12), 3, 0);
const [first, second, third] = planets.map(({ id }) => id);
if (first === undefined || second === undefined || third === undefined) {
  throw new Error('the system has three planets');
}
const without = (...gone: readonly string[]) => {
  const left = { ...snapshot, bodies: snapshot.bodies.filter(({ id }) => !gone.includes(id)) };
  return { snapshot: left, index: indexSnapshot(left) };
};

test('the steps of an open screen lead on from the place of an agent that ended', () => {
  const open = new OpenPlanet();
  expect(open.join(index, second)).toBe(index);
  const gone = without(second);
  const joined = open.join(gone.index, second);
  expect(joined.bodyById.has(second)).toBe(false);
  expect(openBody(joined, second)?.label).toBe('Sample 2');

  const start = createInitialNavState({
    demo: false,
    initialTab: 'universe',
    initialScale: null,
  });
  const at = navigate(start, { type: 'zoom-body', bodyId: second }, snapshot, index);
  for (const [delta, next] of [
    [1, third],
    [-1, first],
  ] as const) {
    const { camera } = navigate(at, { type: 'step-peer', delta }, gone.snapshot, joined);
    expect(camera).toMatchObject({ bodyId: next });
  }
});

test('the same snapshot gives the same index, and another screen forgets the agent', () => {
  const open = new OpenPlanet();
  open.join(index, second);
  const gone = without(second);
  const joined = open.join(gone.index, second);
  expect(open.join(gone.index, second)).toBe(joined);
  const later = without(second, third);
  expect(open.join(later.index, second)).not.toBe(joined);
  expect(open.join(later.index, second).former?.order).toEqual([first, second, third]);

  // It came back, and then ended for good.
  expect(open.join(index, second)).toBe(index);
  expect(open.join(gone.index, second).former).toBeDefined();
  expect(open.join(gone.index, null)).toBe(gone.index);
  expect(open.join(gone.index, second)).toBe(gone.index);
});

test('an agent that ended has its name again when Back leads to its screen', () => {
  const open = new OpenPlanet();
  open.join(index, second);
  const gone = without(second);
  expect(openBody(open.join(gone.index, second), second)?.label).toBe('Sample 2');
  // On to its system, from where Back still opens its screen.
  expect(open.join(gone.index, null, [null, second])).toBe(gone.index);
  const back = open.join(gone.index, second, [null]);
  expect(openBody(back, second)?.label).toBe('Sample 2');
  expect(back.former?.order).toEqual([first, second, third]);

  // Once no way leads back to it, it is forgotten.
  open.join(gone.index, null, [null]);
  expect(openBody(open.join(gone.index, second), second)).toBeNull();
});

test('Back after steps finds the agent one has stepped to chosen', () => {
  const start = createInitialNavState({ demo: false, initialTab: 'universe', initialScale: null });
  const go = (state: NavState, ...actions: readonly NavAction[]) =>
    actions.reduce((at, action) => navigate(at, action, snapshot, index), state);
  const steps = [
    { type: 'step-peer', delta: 1 },
    { type: 'step-peer', delta: 1 },
    { type: 'back' },
  ] as const;
  const chosen = go(start, { type: 'select-body', bodyId: first });
  const back = go(chosen, { type: 'zoom-body', bodyId: first }, ...steps);
  expect(back.selection).toEqual({ kind: 'body', bodyId: third });
  expect(back.camera).toEqual(start.camera);

  // What was chosen there for another reason stays chosen, and nothing where nothing was.
  const other = go(chosen, { type: 'zoom-body', bodyId: second }, { type: 'step-peer', delta: 1 });
  expect(go(other, { type: 'back' }).selection).toEqual({ kind: 'body', bodyId: first });
  expect(go(start, { type: 'zoom-body', bodyId: first }, ...steps).selection.kind).toBe('none');
});

test('stepping through the agent that was chosen for another reason leaves it chosen', () => {
  const start = createInitialNavState({ demo: false, initialTab: 'universe', initialScale: null });
  const actions: readonly NavAction[] = [
    { type: 'select-body', bodyId: first },
    { type: 'zoom-body', bodyId: second },
    { type: 'step-peer', delta: -1 },
    { type: 'step-peer', delta: 1 },
    { type: 'back' },
  ];
  const back = actions.reduce((at, action) => navigate(at, action, snapshot, index), start);
  expect(back.selection).toEqual({ kind: 'body', bodyId: first });
});

test('the side panel of the agent one has stepped to begins at its top', () => {
  const start = createInitialNavState({ demo: false, initialTab: 'universe', initialScale: null });
  const chosen = navigate(start, { type: 'select-body', bodyId: first }, snapshot, index);
  const scrolled: NavState = { ...chosen, inspectorScrollIndex: 7 };
  const opened = navigate(scrolled, { type: 'zoom-body', bodyId: first }, snapshot, index);
  expect(navigate(opened, { type: 'back' }, snapshot, index).inspectorScrollIndex).toBe(7);
  const stepped = navigate(opened, { type: 'step-peer', delta: 1 }, snapshot, index);
  const back = navigate(stepped, { type: 'back' }, snapshot, index);
  expect(back.selection).toEqual({ kind: 'body', bodyId: second });
  expect(back.inspectorScrollIndex).toBeNull();
});

test.each([
  ['the cards', 'universe'],
  ['Agents', 'agents'],
  ['Tree', 'tree'],
] as const)(
  'Back after one step, three steps, and a visit to the system leads to %s',
  (_name, tab) => {
    const start = createInitialNavState({ demo: false, initialTab: tab, initialScale: null });
    const go = (state: NavState, ...actions: readonly NavAction[]) =>
      actions.reduce((at, action) => navigate(at, action, snapshot, index), state);
    const next = { type: 'step-peer', delta: 1 } as const;
    const back = { type: 'back' } as const;
    const system = snapshot.systems[0];
    if (system === undefined) throw new Error('the system is missing');
    const visit = { type: 'zoom-system', systemId: system.id, bodyId: second } as const;
    const chosen = go(start, { type: 'select-body', bodyId: first });
    const opened = go(chosen, { type: 'zoom-body', bodyId: first });
    for (const [steps, at] of [
      [[next], second],
      [[next, next, { type: 'step-peer', delta: -1 }], second],
      [[next, visit, back], second],
      [[next, visit, back, next], third],
      [[next, { type: 'step-peer', delta: -1 }], first],
    ] as const) {
      const end = go(opened, ...steps, back);
      expect(end.camera).toEqual(start.camera);
      expect(end.selection).toEqual({ kind: 'body', bodyId: at });
      expect(end.history).toEqual(chosen.history);
    }
  },
);
