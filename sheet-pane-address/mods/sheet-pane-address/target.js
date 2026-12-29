// The text a click copies: one line that tells an agent which terminal is meant, on any machine.

/** A title is whatever the program set, and a newline in it would submit the prompt it is pasted into. */
function oneLine(text, max = 60) {
  const clean = (text ?? '')
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, ' ')
    .replaceAll('"', "'")
    .replace(/\s+/g, ' ')
    .trim();
  const chars = [...clean];
  return chars.length > max ? `${chars.slice(0, max - 1).join('')}…` : clean;
}

/**
 * `terminal` is the address as this window names it: `t7` here, `machine/t7` elsewhere.
 * A bare `t7` means a different terminal on every machine, so it gets `self`, the name this core
 * answers to. A machine's alias is only this computer's word for it, so its own name follows when
 * the two differ.
 */
export function targetText({ terminal, title, self, machines = [] }) {
  const slash = terminal.indexOf('/');
  const alias = slash === -1 ? null : terminal.slice(0, slash);
  const host = alias ? machines.find((m) => m.name === alias)?.host : null;
  const address = alias || !self ? terminal : `${self}/${terminal}`;
  const label = oneLine(title);
  const notes = [];
  if (label && label !== terminal) notes.push(`"${label}"`);
  if (host && host !== alias) notes.push(`host ${host}`);
  return `hc terminal ${address}${notes.length ? ` (${notes.join('; ')})` : ''}`;
}

/** What the cores call themselves, asked of `hc`. An answer it can't give is left out. */
export async function coreNames(hc) {
  const ask = async (args) => {
    try {
      const result = await hc(args);
      return result.code === 0 ? JSON.parse(result.stdout) : null;
    } catch {
      return null;
    }
  };
  const [status, list] = await Promise.all([ask(['server', 'status']), ask(['machine', 'ls'])]);
  return { self: status?.core?.name ?? null, machines: list?.machines ?? [] };
}
