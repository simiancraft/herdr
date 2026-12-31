/**
 * Golden full-tree hashes for every render-budget scene (all 41 scenes).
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
    'Debug screen: Identities (10 pairs, 1280px)',
    '3cdf5633d116be922e47c7aea00ea6fc0e91a0de177fd8c1bd16ca93d82d178e',
  ],
  [
    'Live narrow Universe workspace (870x535)',
    '08dadcf5f778c1d2a5b30a9ddd08069900b06d8a3a34b65b2ca54477442f07d9',
  ],
  [
    'Live narrow Galaxy workspace (870x535)',
    '8c32be5c6c65e95c75109b257797985ee85a57c6234ba88e01a9ef21578b8070',
  ],
  [
    'Live narrow System workspace (870x535)',
    'a6859f9f94c39e6cb765e0fff52085c800f96bc82bba2cb4e3cabb92ecca599e',
  ],
  [
    'System workspace under Context scan (870x535)',
    '49edd8326a03aa4030d2381c1daa9096a0443f66642cc42f865c85b0ee5608a7',
  ],
  [
    'Zoomed Planet workspace (870x535)',
    'fdbe32f5576f622f486411acabdb52203eb26cc11a8cf9fe10e5ce782afda19a',
  ],
  [
    'Zoomed Moon workspace (870x535, jump to parent)',
    '6d1932b560871840dde39e3417d940df1425ab93c21901dcae74bf3df8dac768',
  ],
  [
    'Demo dock open (System dock + Exchange & Workstation inspectors)',
    '4bcca3d6200e2d3814549521a834510c4587de11d066493a57f10d98a5be2178',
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
    '85d5e5f91aaf379b993bb03b6b67ddecd23bb35d0ce8cc94ac8455719ed51a1c',
  ],
  [
    'Settings About page (1280x800)',
    '1773e7a629bb8f3c248181d293d7638dba49d3bd29d0803bc539fd5f1c7c020b',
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
    '077478e089c9afd3bb60ec01cef9267ac6b73f1fb4277941ee62916fb3c68a6a',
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
    'ac28b20e5f0929eca832d507053c4367416d273463db7ff67e68bd0c806e9dec',
  ],
  [
    'Agents tab compact (760px, 48 rows)',
    '9fde2ee020acc34ac08ee16d21bf5a3a7075b89246887415596b46e8cce49892',
  ],
  [
    'Agents tab tiles (1280px, 48 rows)',
    '43121881a16849ef778880d88d0648ca4befb07cce6c376c92f069414116d4db',
  ],
  [
    'Agents tab combined (1280px, 48 rows)',
    '676cb36f464f0194bb21060afc99499ea29ca59029655ba11895ddaddd991065',
  ],
  [
    'Events tab wide (1280px, 50 rows)',
    '1f915e8a5c192abeed2311c6fbbb4e48f0a783f5d5d1d9036185d22fb9365968',
  ],
  [
    'Events tab compact (650px, 50 rows)',
    'ba77bf488fb490a7ca60a18cc72c6c8898cbb81694ce6e519bab43b9f32477db',
  ],
  [
    'Debug screen: SVG planet (256/96/32 px, 1280px)',
    '82d6a5fa7b2dcbe767b523e8e4e6abc333e9abfbf90505d0bebfd6ecbe9fe03b',
  ],
  [
    'Debug screen: Motion & Orbits (6 moons, 1280px)',
    'ccb829450f5a2774b39aa38854cd4a0774c3f03c39e3c89729161039092db106',
  ],
  [
    'Debug screen: Stress 20 bodies (1280px)',
    'df6df4bca3ca7f30d08cfa48f873db5c4aef77b7edfc94096a114bc0da17afee',
  ],
  [
    'Debug screen: Live sphere (256 px, 1280px)',
    'a51d74bf78e9ac8cf0a6ca61a2440d7f6628a257f146d1d61d2973811befbf31',
  ],
  [
    'Debug screen: Turning (256/96/32 px, 1280px)',
    'db7b596ad5e1f4512e0de6df6215f4d85c3c46bac21f25aca4337a8ab98a70a9',
  ],
  [
    'Gallery: generatedBody variants',
    '9ca19beaeecb144b83a4f43d49e82c7cfd171fa6718494aeb6a7d04331673ad3',
  ],
]);

describe('golden element-tree hashes (all 41 budget scenes)', () => {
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
