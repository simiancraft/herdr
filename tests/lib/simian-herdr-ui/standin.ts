/**
 * Test stand-in bridge for `tests/lib/simian-herdr-ui/`.
 *
 * Uses type-only imports at module load so any test file can run standalone
 * (`bun test <file>`) or first in a randomized multi-seed suite without
 * resolving `gpui-kit`, `gpui-base`, or `herdr` prior to `installKitStandin()`.
 */

import { afterEach } from 'bun:test';
import type { KitRenderContext } from '../../../src/lib/simian-herdr-ui/adapter/render-part.ts';
import type {
  MountedTreeDriver,
  TreeDriverOptions,
} from '../../../src/lib/simian-herdr-ui/testing/tree.ts';
import {
  inputMock,
  installKitStandin,
  makeFakeContext,
  makeFakeInputState,
  makeFakeTextareaState,
  resetHerdrMock,
  runInHostRender,
  textareaMock,
} from '../../mods/simian-space/kit-standin.ts';

type CreateTreeDriverFn = (
  renderFn: (ctx: KitRenderContext) => unknown,
  options?: TreeDriverOptions,
) => MountedTreeDriver;

let loadedCreateTreeDriver: CreateTreeDriverFn | null = null;

export async function setupKitTestEnv(): Promise<void> {
  await installKitStandin();
  resetHerdrMock();
  afterEach(() => {
    resetHerdrMock();
  });
  if (loadedCreateTreeDriver === null) {
    const metaMod = await import('../../../src/lib/simian-herdr-ui/adapter/meta.ts');
    metaMod.enablePartMetaTracking(true);
    const mod = await import('../../../src/lib/simian-herdr-ui/testing/tree.ts');
    loadedCreateTreeDriver = mod.createTreeDriver;
  }
}

export function mountKit(
  renderFn: (ctx: KitRenderContext) => unknown,
  options?: TreeDriverOptions,
): MountedTreeDriver {
  if (loadedCreateTreeDriver === null) {
    throw new Error('Call `await setupKitTestEnv()` before `mountKit(...)`.');
  }
  return loadedCreateTreeDriver((ctx) => runInHostRender(() => renderFn(ctx)), options);
}

export {
  inputMock,
  makeFakeContext,
  makeFakeInputState,
  makeFakeTextareaState,
  runInHostRender,
  textareaMock,
};
