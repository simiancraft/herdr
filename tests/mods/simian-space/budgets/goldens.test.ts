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
    'bd995ad5c9f8bdc1472b5574d4c36f8addc2640ec64e7ba4038a4a1d48e54f55',
  ],
  [
    'Live narrow Galaxy workspace (870x535)',
    '3f08af7b2d7d7ac613fa765040c7bb43b4e031d0783611b22acfe97063461758',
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
    'a0eb150556aa545fb3465b96c99b7e044c1d604703a859469920e29b0934b299',
  ],
  [
    'Routed Factory canvas (415 cards, wide 1368px)',
    '5a5726a069fd9eeafd42d51a072cea9e316db74bdf9aa510ee4abecb52bd173f',
  ],
  [
    'Narrow stacked Factory canvas (415 cards, 674px)',
    'f3307431254d2bbea249d384ee5affe80c6033fac6c8360faa034d3786e5a37a',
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
    '7f23cc2fb906df3541548f65d11dff188509c7419d517a6d6b7b3df4bffe3ce2',
  ],
  [
    'Settings About page (1280x800)',
    'b0c7036faee5c771862b43565012e5de647ee178e76fcc47caa7b8d23d0f453b',
  ],
  [
    'Left rail Factory card (wide)',
    '6d60875402fd7fbdb40472a0a76e98ae0ec0ae737e47f5eea1d38a943f1fe451',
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
    '5512de9699bf989a69b9d4f93125f65d48942e42f955af5815f5e0c9e13c05be',
  ],
  [
    'Agent inspector (blocked planet with 3 moons)',
    '5463dec36a0f508b087763df486660a6c6af0a5d49fe33c264721889582c68b7',
  ],
  [
    'Agent inspector (moon with parent link)',
    'cf51485696c3f6268c829b3e0467f1dafd5b6aa11cc5bb30836c812d8a703786',
  ],
  [
    'Machine inspector (local machine with 3 systems)',
    '07d9e841f9302cb57bdc9e93144e6e480467b57f33c968c365f81bd74b06c83b',
  ],
  [
    'Machine inspector (remote host with hosted-elsewhere helper row)',
    '49848b72748ce47bd74e227253785a73eaca414e657fa1f456a5b44225eadf98',
  ],
  [
    'System inspector (Space 0 with 3 planets + moons)',
    'f827a9730f73e3a34d3eedcb20a9f66af5a6ac0d9759b3823ab2bfde66a6ba81',
  ],
  [
    'Card inspector (Demo issue card)',
    'c09c4db343e320717dd5395cbe4c55de1fe7b46e1303cffe622975c5f71ae364',
  ],
  [
    'Card inspector (card with parent link and blocker row)',
    'f1b376ee521ff93fe52c7b3b55fc8681f64e6ea73a7634a91d15edb2efb7066c',
  ],
  [
    'Decisions inspector (Demo factory decisions)',
    '339b30e1e7b2d8d8414b2517ee8e4c65cb6e0a5daeb3926980b85ba4cb003b43',
  ],
  [
    'Event inspector (reported event)',
    'ff917a02327bd98e95654ffa82819f60fff8c7561ae449fcdfdedc1496b6f22f',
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
    'ed28f0bdada5149001e15dd8dee00dae81d5b58723b3a3fce2eeb881e3225667',
  ],
  [
    'Events tab compact (650px, 50 rows)',
    '7dab1ee6898edc73adf8e9a7f7183867925c654a86cf389f16d76a757bb7f887',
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
