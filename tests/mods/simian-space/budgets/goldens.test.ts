/**
 * Golden full-tree hashes for every render-budget scene (all 34 scenes).
 *
 * Captures a deterministic SHA-256 digest of the complete recorded element tree for each
 * scene (every node, text, tooltip, id, handler registration, builder call + argument,
 * and nested `.hover`/`.active`/`.focus` style callback).
 *
 * Refactors must keep every hash identical, or explicitly record each changed scene and prove
 * that the diff is strictly a removed wrapper or an added id.
 */

import { describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { measureRender, type RecordedNode } from '../kit-standin.ts';
import { div } from './harness.ts';
import { ALL_BUDGET_SCENES } from './scenes.ts';

const STYLE_CALLBACK_METHODS = new Set(['hover', 'active', 'focus']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isRecordedNode(value: unknown): value is RecordedNode {
  return (
    isRecord(value) &&
    typeof value.kind === 'string' &&
    Array.isArray(value.childNodes) &&
    Array.isArray(value.calls) &&
    Array.isArray(value.texts)
  );
}

/** Captures calls made inside a `.hover(s => ...)`, `.active(s => ...)`, or `.focus(s => ...)` callback. */
function captureStyleCallback(fn: (el: unknown) => unknown): unknown[] {
  const calls: Array<{ method: string; args: unknown[] }> = [];
  const probe: Record<string, unknown> = new Proxy(
    {},
    {
      get(_target, prop) {
        if (typeof prop === 'symbol') return undefined;
        return (...args: unknown[]) => {
          calls.push({ method: prop, args: args.map((a) => canonicalizeValue(a)) });
          return probe;
        };
      },
    },
  );
  fn(probe);
  return calls;
}

function canonicalizeValue(value: unknown): unknown {
  if (value === null) return null;
  if (value === undefined) return ['$undef'];
  if (typeof value === 'boolean' || typeof value === 'string') return value;
  if (typeof value === 'number') {
    if (Number.isNaN(value)) return ['$nan'];
    if (!Number.isFinite(value)) return value > 0 ? ['$inf'] : ['$-inf'];
    return Object.is(value, -0) ? 0 : value;
  }
  if (typeof value === 'function') return ['$fn'];
  if (isRecordedNode(value)) return canonicalizeNode(value);
  if (Array.isArray(value)) return value.map((item) => canonicalizeValue(item));
  if (isRecord(value)) {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value).sort()) {
      const prop = value[key];
      // Omit volatile functions on retained handles/inputs while preserving structural fields (e.g. placeholder)
      if (typeof prop === 'function') continue;
      out[key] = canonicalizeValue(prop);
    }
    return out;
  }
  return String(value);
}

function canonicalizeCall(call: { method: string; args: unknown[] }): {
  method: string;
  args: unknown[];
} {
  if (
    STYLE_CALLBACK_METHODS.has(call.method) &&
    call.args.length === 1 &&
    typeof call.args[0] === 'function'
  ) {
    return {
      method: call.method,
      args: [captureStyleCallback(call.args[0] as (el: unknown) => unknown)],
    };
  }
  return {
    method: call.method,
    args: call.args.map((a) => canonicalizeValue(a)),
  };
}

function canonicalizeNode(node: RecordedNode): Record<string, unknown> {
  return {
    kind: node.kind,
    srcPath: node.srcPath,
    paintPathArg: node.paintPathArg,
    paintColor: canonicalizeValue(node.paintColor),
    idName: node.idName,
    keyContext: node.keyContext,
    itemKeys: node.itemKeys,
    isAbsolute: node.isAbsolute,
    texts: node.texts,
    tooltipText: node.tooltipText,
    handlers: {
      onClick: node.onClick !== null,
      onItemClick: node.onItemClick !== null,
      onSizeChange: node.onSizeChange !== null,
      onKeyDown: node.onKeyDown !== null,
      onKeyUp: node.onKeyUp !== null,
      scrollWheel: node.scrollWheel !== null,
      onActions: [...node.onActions.keys()].sort(),
      mouseDown: [...node.mouseDown.keys()].sort(),
      mouseUp: [...node.mouseUp.keys()].sort(),
    },
    calls: node.calls.map(canonicalizeCall),
    childNodes: node.childNodes.map(canonicalizeNode),
  };
}

function hashRecordedTree(root: unknown): string {
  const canonical = JSON.stringify(canonicalizeValue(root));
  return createHash('sha256').update(canonical).digest('hex');
}

const GOLDEN_HASHES: ReadonlyMap<string, string> = new Map<string, string>([
  [
    'Live narrow Universe workspace (870x535)',
    'b489bf96e8546e800285ea1edadcb23e4702c0e5d7c1a6f56175636273e0213e',
  ],
  [
    'Live narrow Galaxy workspace (870x535)',
    'faff1de4975bce54627d332a5528dd42336b1e76563f0a66ede59fa0a8894339',
  ],
  [
    'Live narrow System workspace (870x535)',
    '92c20bbe13b3dce8a9d9e4b02b1e6a29be756e61458a790a0751afc0581d4ccc',
  ],
  [
    'System workspace under Context scan (870x535)',
    'df1aa438350776454e07fe5276fcbb19593ed4369d2da285443e1e2027223813',
  ],
  [
    'Zoomed Planet workspace (870x535)',
    '9aa7ddbb1cfe833b76235e3ca4b5071caf55068f4ac2a57c2e8b33e729fef081',
  ],
  [
    'Zoomed Moon workspace (870x535, jump to parent)',
    '3668f5d6f2068e0bf5eb6ab55ed8ee63f67bc9fe2737973ca2d6a42415cfe286',
  ],
  [
    'Demo dock open (System dock + Exchange & Workstation inspectors)',
    '7c0f843171abce4dc04bd02af03b1f7a4cd74039e3daac41b474156d378f1d1f',
  ],
  [
    'Routed Factory canvas (415 cards, wide 1368px)',
    'ad02b53be3f880c9a65a459acf6654b7599aad6787b1955270c41afcc7a4a5af',
  ],
  [
    'Narrow stacked Factory canvas (415 cards, 674px)',
    '00caa0c19b2714cba1d79874e38e493ffe9639b418dadffd8f5fab5491b146f3',
  ],
  [
    'Factory board settings form (870x535)',
    '0e525927006ac3589084f5be2b029828a7dc1d17f18c93aa2f9b5d5d7640de99',
  ],
  ['Shell action notice bar', 'fca32579f2d1c788e652d005a8347ba8e58af841faebc1b3e01c9077b35395c1'],
  [
    'Shell bottom bar while viewing history (return to live)',
    '7b1d48ad6062c6361e3c69e94d69fc1f19009a66d6609d173745141b0c4ca7e9',
  ],
  [
    'Shell bottom bar with About button (live)',
    'a476989989a78b98f1b531c14c43145d52f61f999fe3b0a4cc0d322eb45b0b8a',
  ],
  [
    'About modal open (650x535)',
    'f19437d7dbbe71f7deff8af1a51cdb1b967320cc0a620375f72f1b50fab8faf7',
  ],
  [
    'About modal open (1280x800)',
    '47f972e98bff52c74bb17b5aa0a2f21b3bd44b1f2c2c8f294515d6537bdc8ff5',
  ],
  [
    'Left rail Factory card (wide)',
    '4054fc1fcf51ced1fd425251dca727fcf9409fc846fbd99324e5b6874ed7938f',
  ],
  [
    'Station inspector lane (172 cards)',
    '7d6a12c0d40a20feea215165414eb26bf920c9a430117b7a66dba45dd74b8bd2',
  ],
  [
    'Station inspector lane with missing metrics (172 cards)',
    'a0dfb44c113d99d74eabb44b2e44e99af34ad1c569eb270085d424847fbcc3e3',
  ],
  [
    'Needs you inspector (30 queued requests)',
    'f230511e241d680ee6fa1fd436602dba76f3ff6978a8816d8fbda96bf6396808',
  ],
  [
    'Agent inspector (blocked planet with 3 moons)',
    '67496a5f2c122f5eb62439ae1825cb7d17ecf2800fa28233f717361b1172e928',
  ],
  [
    'Agent inspector (moon with parent link)',
    'f8c667faba4e03c7988faec7e89eda9d8c7af82c8157f3891ad62fd656256875',
  ],
  [
    'Machine inspector (local machine with 3 systems)',
    'dc8ddb09fceb66469b2f01955eec56cbbcea56bbd92971c2672501fe331a12a0',
  ],
  [
    'Machine inspector (remote host with hosted-elsewhere helper row)',
    '44567fe9067b098a65b240d1fdcf44a64cfa500530cf01f77381716c562067b1',
  ],
  [
    'System inspector (Space 0 with 3 planets + moons)',
    '4045541ed792206d7ac293dc607154631fab1a78ab945dc31e3014dae9ceb2ec',
  ],
  [
    'Card inspector (Demo issue card)',
    '39b36a87d986171d220081be56d1b433da537f07e52fa4af7ca60318b88fda54',
  ],
  [
    'Card inspector (card with parent link and blocker row)',
    '4bbf9f7f4e4f8e01ca2743fb9d8a0fe68651cc3ba56820ee85de067a2d1db6ee',
  ],
  [
    'Decisions inspector (Demo factory decisions)',
    'c0a55daae4cad180b0e72bfae5f0fc3f911b97f14b7a262c605724a0705aba1b',
  ],
  [
    'Event inspector (reported event)',
    '43ddb6632b0dae2e16cda9d4778f26c30997ab6caf559b25c98a5689a65772b8',
  ],
  [
    'Agents tab wide (1280px, 48 rows)',
    '92d444591a06521f8ee228deec9f191ed9ce54a1b7c72019d0b7a504d5ffb434',
  ],
  [
    'Agents tab compact (760px, 48 rows)',
    '6738b443e2168e049001d93ce081291f44bb0df1e4522468eff9ea59ca8add94',
  ],
  [
    'Events tab wide (1280px, 50 rows)',
    '8e1098eb561279dafec69f919d3ef85d10096c0db39794867eea233e4db461ce',
  ],
  [
    'Events tab compact (650px, 50 rows)',
    'a4255bf8f70f4eefb153eb57b69551969b15fd3b7550ca83ab8a4b74ac9d1d1f',
  ],
  [
    'Debug screen: SVG planet (256/96/32 px, 1280px)',
    'f8d4b3bd73711007bad7ec05f425e40813b7aa4e7eb1243f5b55fba7e05ce8e3',
  ],
  [
    'Debug screen: Motion & Orbits (6 moons, 1280px)',
    '0b0911b646441222afb354451222f11507b73ea27f3e7d3871e2cc45b683eab6',
  ],
  [
    'Debug screen: Stress 20 bodies (1280px)',
    'cb2ab64ce2421c8df5f1afde8eb3261680d8fa7485216ce02e9a5b103f000fe9',
  ],
  [
    'Debug screen: Live sphere (256 px, 1280px)',
    '2a3a6cec9673ce4db0baab9a2d6a1c5e7fcf19e7d8b907ef0f182ba4f383309b',
  ],
  [
    'Gallery: generatedBody variants',
    '9ca19beaeecb144b83a4f43d49e82c7cfd171fa6718494aeb6a7d04331673ad3',
  ],
]);

describe('golden element-tree hashes (all 37 budget scenes)', () => {
  test('every budget scene has a recorded golden hash', () => {
    expect(GOLDEN_HASHES.size).toBe(ALL_BUDGET_SCENES.length);
  });
  test('serializer detects text, style, hover callback, id, and wrapper changes deterministically', () => {
    const base = () => div().id('sample').tooltip('tip').child(div().child('hello'));
    const h1 = hashRecordedTree(measureRender(base).result);
    const h2 = hashRecordedTree(measureRender(base).result);
    expect(h1).toBe(h2);

    const diffText = hashRecordedTree(
      measureRender(() => div().id('sample').tooltip('tip').child(div().child('world'))).result,
    );
    const diffId = hashRecordedTree(
      measureRender(() => div().id('sample-2').tooltip('tip').child(div().child('hello'))).result,
    );
    const unwrapped = hashRecordedTree(
      measureRender(() => div().id('sample').tooltip('tip').child('hello')).result,
    );
    const hoverA = hashRecordedTree(
      measureRender(() =>
        (
          div() as unknown as {
            hover: (fn: (s: { bg: (c: string) => unknown }) => unknown) => unknown;
          }
        ).hover((s) => s.bg('#111111')),
      ).result,
    );
    const hoverB = hashRecordedTree(
      measureRender(() =>
        (
          div() as unknown as {
            hover: (fn: (s: { bg: (c: string) => unknown }) => unknown) => unknown;
          }
        ).hover((s) => s.bg('#222222')),
      ).result,
    );

    expect(diffText).not.toBe(h1);
    expect(diffId).not.toBe(h1);
    expect(unwrapped).not.toBe(h1);
    expect(hoverA).not.toBe(hoverB);
  });

  for (const row of ALL_BUDGET_SCENES) {
    test(`golden: ${row.name}`, () => {
      const measured = measureRender(row.render, {
        virtualViewport: row.virtualViewport,
      });
      const actual = hashRecordedTree(measured.result);
      const expected = GOLDEN_HASHES.get(row.name);
      expect(actual, `Golden hash mismatch for "${row.name}"`).toBe(expected ?? '');
    });
  }
});
