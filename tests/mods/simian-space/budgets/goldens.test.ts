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
    'd578875996888a0474a694020218d12175b1399829fcd587071c6c9add67ef0f',
  ],
  [
    'Live narrow Universe workspace (870x535)',
    '08d8b5ce17b705934dbbda620f27b011c786ff0a79800f50003488cafbe685a4',
  ],
  [
    'Live narrow Galaxy workspace (870x535)',
    'd270def933268573479f9e105a44df55cc9af39eec442aa24214c0a42b0f4aec',
  ],
  [
    'Live narrow System workspace (870x535)',
    'dab47703e109b929e067d457b4dc73e3cc109a8f7ebc2e5b64e6d052395f1f4b',
  ],
  [
    'System workspace under Context scan (870x535)',
    'bc7e1f0fe2ff3309b2aa502bb322ff72301971f496d247f203f5928bb4f9b199',
  ],
  [
    'Zoomed Planet workspace (870x535)',
    'f96d7cc5d0975b5511a5ceb7fce4b90412ea1ea78da736bc2b7578cd3fe75abf',
  ],
  [
    'Zoomed Moon workspace (870x535, jump to parent)',
    '90ed99bf796d44f4c42ac4a96bf9f4e1aa49e2c99ce5fce521e6bc35c028ea8e',
  ],
  [
    'Demo dock open (System dock + Exchange & Workstation inspectors)',
    '86f362dde193d231be9b7f592533d17a2df4516cff99833c71dadcc6bd8226a9',
  ],
  [
    'Routed Factory canvas (415 cards, wide 1368px)',
    'd5b58439066fd61181aa7745d352eede75f813fa1fc5b040fe909dcaf3ea6ca2',
  ],
  [
    'Narrow stacked Factory canvas (415 cards, 674px)',
    '60417f36014fb469712befd946438ce1c1f61c8519c44c46157b14c6efa8d240',
  ],
  [
    'Factory board settings form (870x535)',
    '7b53cddc3b301e0b8c54b7c2b6e674bc022f9c299cb1453bed301cd427e0a699',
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
    'Settings About page (650x535)',
    '0e4597c603e4adf0a6b00506f48c7b5d8397cb3ed6156ef4e66d017e2eceb3f8',
  ],
  [
    'Settings About page (1280x800)',
    'f7c1bf8219a1e00ee1cfb6547a56c09583c8605e373bdd555ade186874cf3136',
  ],
  [
    'Left rail Factory card (wide)',
    '094e1b0f9d11c4ea53d535889c8cccb6de7407bbeb00d115f3f2900625c13b75',
  ],
  [
    'Station inspector lane (172 cards)',
    'f22db850de9a51dc9bab09b9c8f5c096cf5ae99aac48cb3db9ce7f60ab67db3b',
  ],
  [
    'Station inspector lane with missing metrics (172 cards)',
    '96e8baaef81580b71f08f2fc5aeecc2310a21b443dcbe5faefe6df1938ef6974',
  ],
  [
    'Needs you inspector (30 queued requests)',
    '1f06ce271d30d8114d2f74504f46181193caaaec98e1cd6dbb4f44dbe2050ed6',
  ],
  [
    'Agent inspector (blocked planet with 3 moons)',
    'bb5015e1150a765baa5f28b8b7cdb937883aca04e7512c942da97071e361e947',
  ],
  [
    'Agent inspector (moon with parent link)',
    'dc8975afa2063757c465676d8fac02f804cf43732dd545a71a3cae6835916b18',
  ],
  [
    'Machine inspector (local machine with 3 systems)',
    'c9ad4c334cef216d4ee483fbda180cd3de3057cb972b8a506c294cf69cb8ada0',
  ],
  [
    'Machine inspector (remote host with hosted-elsewhere helper row)',
    'a5182e3d88fc838963ca241e9c6c7dabc9e644d20455a4d5ea338894131cd3f4',
  ],
  [
    'System inspector (Space 0 with 3 planets + moons)',
    '64cd967cfacac3416f1e78c8758f99c4c9bb4281ffc75974dbc983581b832b56',
  ],
  [
    'Card inspector (Demo issue card)',
    'a84a553c4971191982dca81e6ae3022e182bf2cb14336cf08f8dce32ccf90bf0',
  ],
  [
    'Card inspector (card with parent link and blocker row)',
    '6d6b30ec56235f5184028c78861e3d7205bf39c733e0b8dca61b7646ac8058e7',
  ],
  [
    'Decisions inspector (Demo factory decisions)',
    '6edc818df6cbda8c7988f095aaa2a82c8b69eb7c4ce6fa861372b79b5792cfcb',
  ],
  [
    'Event inspector (reported event)',
    '66b659af64ba1eb5ed3bebf8af84fa80ceede77f510bc6e2be87af10047066ee',
  ],
  [
    'Agents tab wide (1280px, 48 rows)',
    'ba5ad2815aed6ede9f3cf0209852ed88e5e6218fdc8d975bf996eda4b2e65bf9',
  ],
  [
    'Agents tab compact (760px, 48 rows)',
    'ef0b1ed25d686eff1f9354f2941ff292993a4e3fc276a944156719bee152685c',
  ],
  [
    'Agents tab tiles (1280px, 48 rows)',
    '04f39556bffc9dedb18b0def8eeb6bdaacc8b57a01983b8dc0fdd46390a5197b',
  ],
  [
    'Agents tab combined (1280px, 48 rows)',
    '556a7fdb398f881e8d8481deabdb98f4b6c6f667d71a0e2f757c717983de6cd1',
  ],
  [
    'Events tab wide (1280px, 50 rows)',
    '9e9c5a1a9badcf4d07e2089cc2288b8379a5ffda26bd4aeba1b5a57c23c0d4f2',
  ],
  [
    'Events tab compact (650px, 50 rows)',
    '1f5f0a482f94aa4988fa374b0f3b73d56dde9a183fffe2a56271f8245e6c0445',
  ],
  [
    'Debug screen: SVG planet (256/96/32 px, 1280px)',
    'b264ea450b9263abd75fd641e74a579e4e46241ed5788b7517cd520edbd1362f',
  ],
  [
    'Debug screen: Motion & Orbits (6 moons, 1280px)',
    '6e2c8b0ab12ebaf182609fd46e47833881297fe94573cde604ffb64dcdf9bec8',
  ],
  [
    'Debug screen: Stress 20 bodies (1280px)',
    '7f29d3b8a69539a0525c42719d2115b3a5964b35c5f5661a44e664f477d48fb3',
  ],
  [
    'Debug screen: Live sphere (256 px, 1280px)',
    'c9eca58a99b61531cba4a505655f3a8881930a99ff7b26939ed3cae9705d9bbc',
  ],
  [
    'Debug screen: Turning (256/96/32 px, 1280px)',
    'f6aae4b08ebaeb2aa753c877b13a6bc710164ecfd58d8929bbc7d9f1e9770efb',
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
