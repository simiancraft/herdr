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
    '2941f87225fcbe7051720f08fd9f13e61381e1c1b297c5b60e60210fd8cec0cc',
  ],
  [
    'Live narrow Galaxy workspace (870x535)',
    'fae577a609fba19d106770973e9779d8badad493707b84a6d01573b36da546b5',
  ],
  [
    'Live narrow System workspace (870x535)',
    'f1db29850e8a4eebd00924fbad06413edc86daab0149bafb210815dea0dd5efa',
  ],
  [
    'System workspace under Context scan (870x535)',
    'fcdc695dcc8ef96584c2ac7e3a3689a6f2fafa0bc2d5a81ecb038dbab3eedd7a',
  ],
  [
    'Zoomed Planet workspace (870x535)',
    'b2471a14ff895f23a67fe86a5351c2a77cdbf4605ba59af4103aa13b42e52e3b',
  ],
  [
    'Zoomed Moon workspace (870x535, jump to parent)',
    '6897b02b06a07bac63919c38e164d844d244bae8f7ada24364a4279414d33a03',
  ],
  [
    'Demo dock open (System dock + Exchange & Workstation inspectors)',
    '4afadb739ecc28f78848bc47d1c18e9ef734662e6fe6b1769ce1fbdc4aa8db27',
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
    'e2449c6d5bb76c47c482b4a9ddbc8e4a7705cc3ff53d1ba6d57d4339118478c4',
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
    'b07ff4bb84e876d71ead3a1f42cb644d77c65d3e1f696ce130d6e231dec1b334',
  ],
  [
    'Agent inspector (blocked planet with 3 moons)',
    'a65c699f543f245b2f1c209f0d6d5d804d804506f23d06c76d1993b9ef40bcec',
  ],
  [
    'Agent inspector (moon with parent link)',
    '9bfb2d69780fe4571fd95d1d2331cf040d05731a0d94de953c4a0549d0263ef6',
  ],
  [
    'Machine inspector (local machine with 3 systems)',
    '07d9e841f9302cb57bdc9e93144e6e480467b57f33c968c365f81bd74b06c83b',
  ],
  [
    'Machine inspector (remote host with hosted-elsewhere helper row)',
    'b7c81bae47884e9d134f1c7594d2248961dcb8d979fffc51c37987c756b92983',
  ],
  [
    'System inspector (Space 0 with 3 planets + moons)',
    'a68bb8caad6cb6ec8396d641366933e1f22495582720b5645a1c41e97bc77e4c',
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
    'f8da71aa87288dd3e7e78a9673a7776884e0ff4e0864b8a49c20928149324e35',
  ],
  [
    'Agents tab compact (760px, 48 rows)',
    '58cda0411183d954684f0750459d54be49d09e6cb6c4bea5f44ff884087fc1dc',
  ],
  [
    'Agents tab tiles (1280px, 48 rows)',
    '91db6b7135ebebd48ef9f85871647e7fd63d733fce3f79c0e823d3fdcec124bc',
  ],
  [
    'Agents tab combined (1280px, 48 rows)',
    '355410317641c792216662fc6aa13c6ba4e439bc23308c3e8e2cf45eb6946f20',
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
    'Activity wide (1100px, 45 agents, 14 days)',
    '0e247ee9ff6c53ed3d682c335e9ba7fbf2a0b64554981e0be90cf6ce1628d171',
  ],
  [
    'Activity with every lane open (1100px, 45 agents, 14 days)',
    'c2d9586bb2c3cab9f173a01e136226e3b60dc5a87ea33b70c1a2bc62fee3bc34',
  ],
  [
    'Activity compact (380px, 45 agents, 14 days)',
    '58da7590679b0a68741b9ea2cb779f1209ca3f07da902d40badd06f8909af785',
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
