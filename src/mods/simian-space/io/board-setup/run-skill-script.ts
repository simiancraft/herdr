/** How the skill's own `board.ts` and `lanes.ts` are started: through `sh`, with Bun on the PATH. */

import type { ExecFn } from '../github.ts';

const CLEAN_BUN_SH =
  'PATH="$HOME/.bun/bin:$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"; export PATH; unset GIT_DIR GIT_INDEX_FILE GIT_WORK_TREE GIT_PREFIX GIT_COMMON_DIR; command -v bun >/dev/null 2>&1 || { echo "command not found: bun" >&2; exit 127; }; exec bun "$@"';

/** Runs `bun <bunArgs>` with a cleaned Git environment. */
export function runBun(bunArgs: readonly string[], options: Parameters<ExecFn>[2], run: ExecFn) {
  return run('sh', ['-c', CLEAN_BUN_SH, 'bun', ...bunArgs], options);
}
