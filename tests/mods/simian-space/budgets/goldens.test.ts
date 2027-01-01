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
    'b5d6a18d988e14ceca57afd77f33dc5a3da457d1b19ad7a37db56592141f99ac',
  ],
  [
    'Live narrow Galaxy workspace (870x535)',
    '9a0db7dc4e11f6d0b488540b4218ce8dbc60c05ab47f08c56d5567725768b8a4',
  ],
  [
    'Live narrow System workspace (870x535)',
    '22a30d8f503ccffa24402858330e75e69bf319735c5199c84ebb55d096ac123c',
  ],
  [
    'System workspace under Context scan (870x535)',
    'dc83dd280b9afe5a539299336990e6142a291ed120c6c30a2ebdd959f2bef948',
  ],
  [
    'Zoomed Planet workspace (870x535)',
    '14ff660a0350c4cbf519b9e0de39411e7a83c5efab29bc03cf1cfc0638ddb985',
  ],
  [
    'Zoomed Moon workspace (870x535, jump to parent)',
    '1cc873dc51a1691d5bd34780beeffa8881e994551c81a951105adcf92011e89a',
  ],
  [
    'Demo dock open (System dock + Exchange & Workstation inspectors)',
    'd609705f81e95e9b29a5f6deb0ed53209022096fc772a7aa0375a37af8284c52',
  ],
  [
    'Routed Factory canvas (415 cards, wide 1368px)',
    '915ebef8d30bf13620feca2190bc00911ec3653a7ee6733e5b4d3d81314fba6a',
  ],
  [
    'Narrow stacked Factory canvas (415 cards, 674px)',
    '002b43dc46c2c252c09b5995fb10ef1c55e7a8b492a9ce000dff6a4879ad2fbb',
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
    'f6d0a84fd24a4409ef96b3048426c7d2939d103987dfd1dee5b6d3ed0b5b27bd',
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
    'e9f5251a6415f3e84f6de948f22b6048f259b6cc5a42c043e9fa640df39c9309',
  ],
  [
    'Agent inspector (moon with parent link)',
    '87bbaf15c0406b0d442c9421d704722a079b54226270471b602f6f9d5349bc85',
  ],
  [
    'Machine inspector (local machine with 3 systems)',
    '720a45a6e1ae6a6bd7da04fe8d1c07486d2bce15e91c4bcc39ca72df47f95d70',
  ],
  [
    'Machine inspector (remote host with hosted-elsewhere helper row)',
    'b42b807533e9df88aac21abc19a220b009edea5a42346f1d085d1963bf425e4b',
  ],
  [
    'System inspector (Space 0 with 3 planets + moons)',
    '919b8cb9a760d888b57a5afa02a7ce3f3053339e66d7bac1fb6557ae8849803b',
  ],
  [
    'Card inspector (Demo issue card)',
    'ee45bf5a7f7490c3ed1635f3d87a35a9b67e07c59761b43b9fe40d317caf1956',
  ],
  [
    'Card inspector (card with parent link and blocker row)',
    '963a456cdc5560f3c54b57c0baaabbf32d6628f5a5f446cbe5ede6607132f267',
  ],
  [
    'Decisions inspector (Demo factory decisions)',
    'e50cbf765f9bb63a4617e59fc1480b2d3da49b21f4620f0c5f6259610d27c7b2',
  ],
  [
    'Event inspector (reported event)',
    '1c6f5aec363b50a3613418993903c54fb3dc5fcde22a085be0809c987bea7a1b',
  ],
  [
    'Agents tab wide (1280px, 48 rows)',
    '7bffb6b4e8e7cc4de3ac708b9913ddf835d14c3cad2b7d7c18e937934f094153',
  ],
  [
    'Agents tab compact (760px, 48 rows)',
    '740c3bdf59dfafd54896b9728f0715ea0fc19f4ddfcdcf4f7e84bc4f8e44e93e',
  ],
  [
    'Agents tab tiles (1280px, 48 rows)',
    '91db6b7135ebebd48ef9f85871647e7fd63d733fce3f79c0e823d3fdcec124bc',
  ],
  [
    'Agents tab combined (1280px, 48 rows)',
    'c9d701c7f130838992b4aea122102889907f32d8ca2ff45c0d58c5a79be0dff3',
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
    '99810296db742261e07b5f23acecc32f93e00d58c3578bf6c806ef85f4c17a56',
  ],
  [
    'Activity with every lane open (1100px, 45 agents, 14 days)',
    '6098886721cffa9fda09d8ccdcc73b33129adcd1ad9a776ca0de34d107fba48f',
  ],
  [
    'Activity compact (380px, 45 agents, 14 days)',
    '69c6813977a1e6dba1bf0c8ca94acb90fc1ccf52a64aab2afe726621515fa1c7',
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
