import { appHome, checking, readTextFile } from 'herdr';
// biome-ignore lint/style/useNodejsImportProtocol: Herdr supplies the bare path module.
import { join } from 'path';
import { type AgentIdentity, parseAgentRoster } from '../model/body/agent-worlds.ts';

/** Optional local supplement. Never enumerate installed models or read tool configuration. */
export async function readAgentRoster(): Promise<readonly AgentIdentity[]> {
  if (checking()) return [];
  const raw = await readTextFile(join(appHome(), 'data', 'simian-space', 'agent-worlds.json'));
  return raw ? parseAgentRoster(JSON.parse(raw)) : [];
}
