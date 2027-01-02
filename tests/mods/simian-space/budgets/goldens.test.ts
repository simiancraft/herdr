/**
 * Golden full-tree hashes for every render-budget scene.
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
    '93c5c5459939068138ef5482ec97765e85a564001052b96d7c30b16b546bd3e4',
  ],
  [
    'Live narrow Galaxy workspace (870x535)',
    'e155d85a78fc3323887a4104fa826b69011143b917119d3efdb7434fb05d6fd9',
  ],
  [
    'Live narrow System workspace (870x535)',
    '7b43a66cfc7a4741ea5f12dbca63e9679c3ec25f7a7fade586333cfedf92d2bb',
  ],
  [
    'System workspace under Context scan (870x535)',
    '7621257ee833da81bed1eb27e668263681ddfa6007d13d18dab15a73a56ae065',
  ],
  [
    'Zoomed Planet workspace (870x535)',
    'baa2e6a49498463fdfb4bffd4cd8f66fe33e56f9c474e19d09c21fd96c77217a',
  ],
  [
    'Zoomed Moon workspace (870x535, jump to parent)',
    'a13abe9b682b8685f6b6705bad4ee06c96fe848c024321830f53a0a0ec730295',
  ],
  [
    'Demo dock open (System dock + Exchange & Workstation inspectors)',
    '75bfad45807905056d8ac105b775f93db9daa30d917657b17b6928eef2246af4',
  ],
  [
    'Routed Factory canvas (415 cards, wide 1368px)',
    '91e270c1517de5d8885f1d09287b3f4bfa3f66cdb57e15ee291c40e26a9e09b4',
  ],
  [
    'Narrow stacked Factory canvas (415 cards, 674px)',
    'd13669f7aa50008fae910ed625c75207c42f30542b301eb7f1e3d63dcd71f59d',
  ],
  ['Shell action notice bar', 'ab281577ca3da37a30391007d8074e7da7164b8c5178e739ef4232ec8b5a4598'],
  [
    'Shell bottom bar while viewing history (return to live)',
    'ac1a73f83aa4be89b3ccac98937ca6cebab7270640d25249c2e6f120a1751d31',
  ],
  [
    'Shell bottom bar with About button (live)',
    '80c691344e79cbcf8912ade7048c26efc5af3490711ba78cdc062ef7a7a0ba1b',
  ],
  [
    'Settings About page (650x535)',
    '93135a55ddda465c7fa75f324b3a7ada5d60e26831ff6fa1044d491b70b2df97',
  ],
  [
    'Settings About page (1280x800)',
    '84aafc84d96dadf0754d8c443ba1d33d5ae7539f5c8f80473a23a0f7e88287f7',
  ],
  [
    'Left rail Factory card (wide)',
    '491e2e249bc45f11c88ad22500a6cfc87e3c5fc069c9d89a0a2b0ff037bbb30a',
  ],
  [
    'Station inspector lane (172 cards)',
    'd05dc2cb066b7f39d91d235f3612167bbe228a428203c520478d8f5698247e03',
  ],
  [
    'Station inspector lane with missing metrics (172 cards)',
    '790715406a2eedceef77b53760930617d004ea0db4dd43ad02462fe5175246b6',
  ],
  [
    'Needs you inspector (30 queued requests)',
    'eb521b238333cf0db21038288a2d95af2ee32d5dbd5e1e2f52377147b461791e',
  ],
  [
    'Agent inspector (blocked planet with 3 moons)',
    '6276869f3f55aab7d052a0a0d5dfca4b10d755be9b7b55ee5ba68a22b9c4c5d9',
  ],
  [
    'Agent inspector (moon with parent link)',
    'a5418462c100cb59c268a9538814af3a036152fc2f6a69f1e18cb0ffff66a66b',
  ],
  [
    'Machine inspector (local machine with 3 systems)',
    'cc6424ce0c71d8fa5006bebe0470e634c6a5541202626f253c4a9d9cc67677c5',
  ],
  [
    'Machine inspector (remote host with hosted-elsewhere helper row)',
    '7cb24fa28e23ded7ad63e1f396b0a060b1872ec0fa9d0d9c18ab04f8854b8945',
  ],
  [
    'System inspector (Space 0 with 3 planets + moons)',
    '919b8cb9a760d888b57a5afa02a7ce3f3053339e66d7bac1fb6557ae8849803b',
  ],
  [
    'Card inspector (Demo issue card)',
    '33ffa823bc2991373003e7806f03bbd8e9c8cc8ee7ab15e726cf76ca2e62ebc8',
  ],
  [
    'Card inspector (card with parent link and blocker row)',
    '689883c40be268b00d4d65b33ecfe87bfed69260a230f0ea6dff4353d7fcd99d',
  ],
  [
    'Decisions inspector (Demo factory decisions)',
    '85e049bc64c71509f171ddc79159b29e832485912d93ac2e2f695d9b92e889bf',
  ],
  [
    'Event inspector (reported event)',
    '1c6f5aec363b50a3613418993903c54fb3dc5fcde22a085be0809c987bea7a1b',
  ],
  [
    'Agents tab wide (1280px, 48 rows)',
    '3c3f6becbadae5dc15224dc94087df22363c5b80462e79f06ecb4bda0ca1ea63',
  ],
  [
    'Agents tab compact (760px, 48 rows)',
    '94e0e4f7f4624a0e08cc8e52d996e1322285114ac6ebe8c119e4fe96853ff760',
  ],
  [
    'Agents tab tiles (1280px, 48 rows)',
    '752d2fa89cd0018f2ebc3bf60bf5a28870d16c26145c25b9a8d8053a2d23d88b',
  ],
  [
    'Agents tab combined (1280px, 48 rows)',
    '28960f02a7140203e15640c24cb0328316443be90506f1c7f5b7a4d5df8ae1db',
  ],
  [
    'Events tab wide (1280px, 50 rows)',
    'ce57eb71d7fd893a9cd982daa81613bbdc4bcf3a944f7a7ae9cd854f9bb011d5',
  ],
  [
    'Events tab compact (650px, 50 rows)',
    '6db5f0f219f4880ddb89165fc699e6df81ce2ed60ca6e79fa1c602e4cfc984f5',
  ],
  [
    'Activity wide (1100px, 45 agents, 14 days)',
    '0e7080255c510e4864ddb9f0e35e7619c93d57f57f9cc04959ee9843273bdaf9',
  ],
  [
    'Activity with every lane open (1100px, 45 agents, 14 days)',
    'fb976d6f0928aa9bbaaef0451edba487eee78fb2c2fedebee73befb7e589a576',
  ],
  [
    'Activity compact (380px, 45 agents, 14 days)',
    '5b8730ed4eb4874fe00343288bd97f9b37306f793c61ae84226e1f5b720d245a',
  ],
]);

describe('golden element-tree hashes (all budget scenes)', () => {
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
