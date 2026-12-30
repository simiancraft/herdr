#!/usr/bin/env bun
/**
 * Refresh `types/` from the installed Herdr, which writes its own type declarations into its home
 * on every start. The copies are committed because CI has no Herdr. Run it after a Herdr update
 * and commit the difference: a type error that appears then is an API that changed.
 *
 *   bun run types
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { defaultHome } from './sync.ts';

const FILES = ['herdr.d.ts', 'gpui-kit.d.ts'];

const version = Bun.spawnSync(['herdr-app', '--version']).stdout.toString().trim();
if (!/^herdr-app \d/.test(version)) {
  throw new Error(`herdr-app --version said '${version}'; is Herdr installed and on the PATH?`);
}

for (const name of FILES) {
  const source = join(defaultHome(), name);
  if (!existsSync(source)) throw new Error(`${source} is missing; start Herdr once to write it`);
  const text = readFileSync(source, 'utf8').replaceAll('\r\n', '\n');
  const header = `// Copied from ${version} by \`bun run types\`; do not edit. Apache-2.0: see NOTICE.md.\n`;
  writeFileSync(resolve(import.meta.dir, '..', 'types', name), header + text);
  console.log(`types/${name} from ${version}`);
}
