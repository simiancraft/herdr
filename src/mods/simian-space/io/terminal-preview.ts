import * as host from 'herdr';

const TAIL_ROWS = 64;

/** Read cells from an attached view. Never attach a terminal, change its grid, or send keys.
 * A wide character occupies both columns in the host, which omits the spacer cell. */
export function terminalTail(
  address: string,
  read: typeof host.terminalRows = host.terminalRows,
): string | null {
  try {
    const total = read(address, 0, 0)?.total;
    if (total === undefined || !Number.isSafeInteger(total) || total < 0) return null;
    const tail = read(address, Math.max(0, total - TAIL_ROWS), TAIL_ROWS);
    if (!tail) return null;
    const rows = tail.rows.map((row) =>
      row.cells
        .map((cell) => cell.text || ' ')
        .join('')
        .trimEnd(),
    );
    return rows.join('\n').trimEnd();
  } catch {
    // A view may disappear between reading its extent and asking for its cells.
    return null;
  }
}
