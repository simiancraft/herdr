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
    '0b831c09ce30c83ce9c161c9995c2f5303704188d2b20d502ecdfcc622d1f284',
  ],
  [
    'Live narrow Galaxy workspace (870x535)',
    'b38d471f570860a39759efcae21e6d0a71ea75a044b27cf3e8f8a37182ac38ac',
  ],
  [
    'Live narrow System workspace (870x535)',
    '1cfb7fc742d440bdc5738736e0c1ef143c4c303950c9625a282f1bafb11b4e66',
  ],
  [
    'System workspace under Context scan (870x535)',
    'd386f3f62998edb8409a8a42d9549ab6503dec240dd42f4919b6f5b06665c8e5',
  ],
  [
    'Zoomed Planet workspace (870x535)',
    'bef9684822b65024182c2e28817d77f7e859bfc873262e96c3601535ea292e8b',
  ],
  [
    'Zoomed Moon workspace (870x535, jump to parent)',
    '50775bb91129c846b1753c007fc95c74bb9a0d6a9bc1125abd0a6a64494c9400',
  ],
  [
    'Demo dock open (System dock + Exchange & Workstation inspectors)',
    '5cc9f35177c4dca8da25ae1107a0e16748a66a86e4c1eb125325e8b5842b72d9',
  ],
  [
    'Routed Factory canvas (415 cards, wide 1368px)',
    'ded93b226568c9aedf6e0433b8439b0b45ed307c4b9f1588b6be26cad9af757e',
  ],
  [
    'Narrow stacked Factory canvas (415 cards, 674px)',
    '64177f13babd1c0f034abec9f11913ccd416d82efe74e61e139674b5c122ca31',
  ],
  [
    'Factory board settings form (870x535)',
    '102e818902e5fa7a63fa8b9e3243e87f620fb6c48ef53ca58350cadd6dd16e48',
  ],
  ['Shell action notice bar', 'fca32579f2d1c788e652d005a8347ba8e58af841faebc1b3e01c9077b35395c1'],
  [
    'Shell bottom bar while viewing history (return to live)',
    '5437f1a94e970f122ac2ac70ba25923513c8382777f0cafa1a37d32792cfbc8c',
  ],
  [
    'Left rail Factory card (wide)',
    'bb2b4cc9b6016fccef50968551c557d9dd1c0c8c3ce69a255204c46c69f765f5',
  ],
  [
    'Station inspector lane (172 cards)',
    'c2fdf1947961189e1ed53e5c8f8305e77ef8184ad6fbb3c6ece3032484ba27ad',
  ],
  [
    'Station inspector lane with missing metrics (172 cards)',
    '1a7adaee355f7788d9070b75b6ce26b8588f37faad047b4725165427e792e951',
  ],
  [
    'Needs you inspector (30 queued requests)',
    '1c10f4b0558479835df9352df12dc4d3a12ebbe06778b6cc8e96740f16389083',
  ],
  [
    'Agent inspector (blocked planet with 3 moons)',
    '5a35a5ab85accd2947fff6553669e627e3c05fccecc1c56074dc09816ce5cc78',
  ],
  [
    'Agent inspector (moon with parent link)',
    '1d9759385dab9425ae47bf74697d6e7c8b425224bd1ed298625a52fc2e032b32',
  ],
  [
    'Machine inspector (local machine with 3 systems)',
    '9a0b520c450424dcbacde172520912161d8aa39326d3e6750922964eecd44d4e',
  ],
  [
    'Machine inspector (remote host with hosted-elsewhere helper row)',
    '75a1249af59626681ea76cc624f5b91d50237e37ed0c828ca31731e5bb4974f3',
  ],
  [
    'System inspector (Space 0 with 3 planets + moons)',
    '156a96a270a578f44ca8a0027068eeb8a4cc6f73932277412a76d3ac5a6e454b',
  ],
  [
    'Card inspector (Demo issue card)',
    'f9926985b7540d57cee95cba620146b62a36234921b06446c9e0accf3359dcb8',
  ],
  [
    'Card inspector (card with parent link and blocker row)',
    '6ad0d4a5cf53d938e895237ad5029b33d96c61b5bfb77a23bd9cd727b4c868de',
  ],
  [
    'Decisions inspector (Demo factory decisions)',
    '4427d1f6c113c498cb9a43c0dd52c308647b922714381b98a07ea60f04375cb3',
  ],
  [
    'Event inspector (reported event)',
    'd001bf268f9204e91b9c16fa6b14136760eeaf16a586a5e82f78ff36c8eeb819',
  ],
  [
    'Agents tab wide (1280px, 48 rows)',
    '8f29ba466b0f37bcb18248f20b71eda1bdb851da6e56d856b50338e88fe4bd1b',
  ],
  [
    'Agents tab compact (760px, 48 rows)',
    '901f528656852010be8da5b24aaa88cab98019207f710b5023b75e52ae6433ba',
  ],
  [
    'Events tab wide (1280px, 50 rows)',
    '1caff4a739dee5339bf2d0442c1fa54a4fcb7b4dae23dd0fe1143d91eba53053',
  ],
  [
    'Events tab compact (650px, 50 rows)',
    '5fef7845d181013719863ac7dafe989d312ec36627457325a12ea15f567e9e18',
  ],
  [
    'Debug screen: Bodies & Not Reported (1280px)',
    '5cbe9209c3d710c01c91fa3c8cfc8ad6fd39fcab6bb6b9108bb3dd56525e29f0',
  ],
  [
    'Debug screen: Motion & Orbits (6 moons, 1280px)',
    '85405a3613fb5d6131ce48962840319a86609e0c230ba6b29992ccf277d813c0',
  ],
  [
    'Debug screen: Stress 20 bodies (1280px)',
    '8c3987ee76db44b3c0446e3f05c27b5776118ceab28ac14ab9d34bbb2046c806',
  ],
  [
    'Debug screen: Onion (16 frames, 3 moons, 1280px)',
    '93e7db90cea9a26282edb0dea39b784fe99659ef7ccc1ad828465bef4ea3410b',
  ],
  [
    'Gallery: generatedBody variants',
    '9ca19beaeecb144b83a4f43d49e82c7cfd171fa6718494aeb6a7d04331673ad3',
  ],
]);

describe('golden element-tree hashes (all 34 budget scenes)', () => {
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
