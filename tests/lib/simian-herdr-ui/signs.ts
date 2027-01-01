import type { InspectableNode } from '../../../src/lib/simian-herdr-ui/testing/tree.ts';
import type { RecordedNode } from '../../mods/simian-space/kit-standin.ts';
import { setupKitTestEnv } from './standin.ts';

await setupKitTestEnv();

const { SIGN_LINES } = await import('../../../src/lib/simian-herdr-ui/adapter/sign.ts');

/** What a tree shows, in order: its texts, and the names of the kit's signs by their lines. */
export function textAndSigns(node: InspectableNode): string[] {
  return [...node.texts, ...signOf(node as RecordedNode), ...node.childNodes.flatMap(textAndSigns)];
}

function signOf({ calls, paintPathArg }: RecordedNode): string[] {
  const painted = paintPathArg?.lines;
  if (painted === undefined) return [];
  const scale = Number(calls.find(({ method }) => method === 'size')?.args[0]) / 24;
  const drawn = JSON.stringify(painted);
  return Object.entries(SIGN_LINES).flatMap(([name, lines]) =>
    JSON.stringify(lines.map((line) => line.map(([x, y]) => [x * scale, y * scale]))) === drawn
      ? [name]
      : [],
  );
}
