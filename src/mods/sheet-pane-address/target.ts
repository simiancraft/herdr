// The text a click copies: one line that tells an agent which terminal is meant, on any machine.

/** A machine this computer can reach: `name` is this computer's word for it, `host` its own. */
type Machine = { name: string; host: string | null };

type CoreNames = {
  /** The name this computer's core answers to, or null when it could not be asked. */
  self: string | null;
  machines: Machine[];
};

type Target = Partial<CoreNames> & {
  /** The address as this window names it: `t7` here, `machine/t7` elsewhere. */
  terminal: string;
  title: string | null;
};

/** The part of Herdr's `hc` this needs. */
type Hc = (args: string[]) => Promise<{ code: number; stdout: string }>;

/** A title is whatever the program set, and a newline in it would submit the prompt it is pasted into. */
function oneLine(text: string, max = 60): string {
  const clean = text
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, ' ')
    .replaceAll('"', "'")
    .replace(/\s+/g, ' ')
    .trim();
  const chars = [...clean];
  return chars.length > max ? `${chars.slice(0, max - 1).join('')}…` : clean;
}

/**
 * A bare `t7` means a different terminal on every machine, so it gets `self`, the name this core
 * answers to. A machine's alias is only this computer's word for it, so its own name follows when
 * the two differ.
 */
export function targetText({ terminal, title, self = null, machines = [] }: Target): string {
  const slash = terminal.indexOf('/');
  const alias = slash === -1 ? null : terminal.slice(0, slash);
  const host = alias ? machines.find((m) => m.name === alias)?.host : null;
  const address = alias || !self ? terminal : `${self}/${terminal}`;
  const label = oneLine(title ?? '');
  const notes: string[] = [];
  if (label && label !== terminal) notes.push(`"${label}"`);
  if (host && host !== alias) notes.push(`host ${host}`);
  return `hc terminal ${address}${notes.length > 0 ? ` (${notes.join('; ')})` : ''}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A field of something parsed from JSON, which can be any shape. */
function field(value: unknown, key: string): unknown {
  return isRecord(value) ? value[key] : undefined;
}

const textOrNull = (value: unknown): string | null =>
  typeof value === 'string' && value !== '' ? value : null;

/** What the cores call themselves, asked of `hc`. An answer it can't give is left out. */
export async function coreNames(hc: Hc): Promise<CoreNames> {
  const ask = async (args: string[]): Promise<unknown> => {
    try {
      const result = await hc(args);
      return result.code === 0 ? JSON.parse(result.stdout) : null;
    } catch {
      return null;
    }
  };
  const [status, list] = await Promise.all([ask(['server', 'status']), ask(['machine', 'ls'])]);
  const listed = field(list, 'machines');
  return {
    self: textOrNull(field(field(status, 'core'), 'name')),
    machines: (Array.isArray(listed) ? listed : []).flatMap((machine: unknown) => {
      const name = textOrNull(field(machine, 'name'));
      return name ? [{ name, host: textOrNull(field(machine, 'host')) }] : [];
    }),
  };
}
