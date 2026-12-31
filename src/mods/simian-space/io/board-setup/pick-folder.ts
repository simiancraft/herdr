import { checking, pickFolder } from 'herdr';

/** Opens the host system's folder picker on this machine. */
export function pickLocalFolder(prompt: string): Promise<string | null> {
  if (checking()) return Promise.resolve(null);
  return pickFolder({ prompt });
}
