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
    '759ac93a713deaa942a485ca47d30bf167ff9107ffa65edd1f08ed4933008b00',
  ],
  [
    'Live narrow Galaxy workspace (870x535)',
    '85be2afa7bf61dffa278acf64ed8ae99c9f11d81d87acd39ac96a860ba8bf161',
  ],
  [
    'Live narrow System workspace (870x535)',
    '0c67ca86a701d7a7e8fdf358e91533b825e1043247f8942722f52dd88dfe8aa6',
  ],
  [
    'System workspace under Context scan (870x535)',
    '064c7d1033985339d22615c5e8f3da02a16c317123a0ee8faa8c42c14c682be8',
  ],
  [
    'Zoomed Planet workspace (870x535)',
    '4069283b5232640ee40016dcf2d9b016e5c40f5a16ce00fe4f477775ba5dd39f',
  ],
  [
    'Zoomed Moon workspace (870x535, jump to parent)',
    'fe3fddb352e759adda7cdbb3225082224f7a0e8c08ee38a4e5e3a80aef6d2fa3',
  ],
  [
    'Demo dock open (System dock + Exchange & Workstation inspectors)',
    'ed50647eadccecb499debf719c3c9f9d23a61bb428299ee69f1922fd31a5565b',
  ],
  [
    'Routed Factory canvas (415 cards, wide 1368px)',
    '2ead18f1cbd27b39c4c2c9dc8cdfd88763375ebe8e27c308ba6899ad053d19fb',
  ],
  [
    'Narrow stacked Factory canvas (415 cards, 674px)',
    '9c4813cb31a00b76e1298d494ea452206e89477a08628488c6ed4e40701f80ba',
  ],
  [
    'Factory board settings form (870x535)',
    '386c8c99899cd874938df4b85d0955456249522e615acf25a6dd9dd5fbe3deca',
  ],
  ['Shell action notice bar', 'fb292ac9b04a1f050d6f66d8b5b00d55841468afecca5a076fcec2362bd4f475'],
  [
    'Shell bottom bar while viewing history (return to live)',
    'd0f0e6dd72da9919075dcf2a51dbe5bbe759d62a21fa07a6dff7ac234bc71239',
  ],
  [
    'Shell bottom bar with About button (live)',
    'b411dd2ce66d46a00d8e5dd32455bfb9b9515339ab842c91fbde75ee988961ff',
  ],
  [
    'Settings About page (650x535)',
    '7f23cc2fb906df3541548f65d11dff188509c7419d517a6d6b7b3df4bffe3ce2',
  ],
  [
    'Settings About page (1280x800)',
    'b0c7036faee5c771862b43565012e5de647ee178e76fcc47caa7b8d23d0f453b',
  ],
  [
    'Left rail Factory card (wide)',
    'e154e38b50627a68afcab615d57a44ec463a1d212ea06237ce50fbfb9acb9e71',
  ],
  [
    'Station inspector lane (172 cards)',
    '020915ac054e8a69e457f0f2d75bde79e733e113e28411d18fc52ae335e05bff',
  ],
  [
    'Station inspector lane with missing metrics (172 cards)',
    '99046050fb756ab035bc74a7c6a9d898dfe36f133602e94bc71e8127b8b3dfec',
  ],
  [
    'Needs you inspector (30 queued requests)',
    'ff2248a7f5c786348725a4fc765f1f6db90e428429d81ff341e560b6c4c04ba1',
  ],
  [
    'Agent inspector (blocked planet with 3 moons)',
    'c23b8fa87bbcfa2774e012d6140a7866d70e61d993f5cecff420e2c53ffa017a',
  ],
  [
    'Agent inspector (moon with parent link)',
    '0cff833e5995fdbc07e3becc03f678e2b714a2cb5d2aeb15a5eb6006097a8fe0',
  ],
  [
    'Machine inspector (local machine with 3 systems)',
    '6e500d0cb4667947d4690fd3a49caf4456a2b202b7a6ee52a47afe8ffd621d23',
  ],
  [
    'Machine inspector (remote host with hosted-elsewhere helper row)',
    '123e8ff065c0f0dc44ad15972fac9a5bde8d85f8c7f5682d774cfef0b58233e7',
  ],
  [
    'System inspector (Space 0 with 3 planets + moons)',
    'e11d7121e1c025ce19aeb05c855c868c1dae5f2d467c035110b09654812e4e26',
  ],
  [
    'Card inspector (Demo issue card)',
    '585be30b279af3a0cf96b0c95a2a6c3a9affdf98ebc02ac347f34a3dc34fd571',
  ],
  [
    'Card inspector (card with parent link and blocker row)',
    'd75cf03ff001eef6aa1c0d3169ded8c3463f73a03c84c2e42d581d459d0724fa',
  ],
  [
    'Decisions inspector (Demo factory decisions)',
    '339b30e1e7b2d8d8414b2517ee8e4c65cb6e0a5daeb3926980b85ba4cb003b43',
  ],
  [
    'Event inspector (reported event)',
    'cb4660c84b3f4f7668e721b14c9664422842c170daf870d3ee3826f592dd739a',
  ],
  [
    'Agents tab wide (1280px, 48 rows)',
    'a0e2e9389d5a84c880282ca4a2c85c858d1ceb294d5ecaa48732faef6526f681',
  ],
  [
    'Agents tab compact (760px, 48 rows)',
    '6faede04c25f064c4e5d91f67d633d3dc3e9aeaced7c5bdbff29178ecb121757',
  ],
  [
    'Agents tab tiles (1280px, 48 rows)',
    '3acb5cadaf607f1829b41740a995ea79034a2aeb0a84da17ab059034a15d701f',
  ],
  [
    'Agents tab combined (1280px, 48 rows)',
    'd4cdfa0ab261a0ab20bfbc8b5261f5adbaf9623e29d22b8adcf1a4d2988dd165',
  ],
  [
    'Events tab wide (1280px, 50 rows)',
    '1f915e8a5c192abeed2311c6fbbb4e48f0a783f5d5d1d9036185d22fb9365968',
  ],
  [
    'Events tab compact (650px, 50 rows)',
    'ba77bf488fb490a7ca60a18cc72c6c8898cbb81694ce6e519bab43b9f32477db',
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
