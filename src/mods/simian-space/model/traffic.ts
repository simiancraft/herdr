import type { ExchangeItem } from './types.ts';

const WINDOW_MS = 10 * 60_000;
export function recentRoutes(messages: readonly ExchangeItem[], now: number) {
  const routes = new Map<string, { weight: number; items: ExchangeItem[] }>();
  for (const message of messages) {
    const age = now - message.atMs;
    if (!(age >= 0 && age < WINDOW_MS) || message.fromId === message.toId) continue;
    const key = JSON.stringify([message.fromId, message.toId].sort());
    const route = routes.get(key) ?? { weight: 0, items: [] };
    route.items.push(message);
    route.weight += 1 - age / WINDOW_MS;
    routes.set(key, route);
  }
  return Array.from(routes.values(), (route) => ({
    strength: Math.min(1, route.weight / 4),
    items: route.items.sort((a, b) => b.atMs - a.atMs),
  })).sort((a, b) => b.strength - a.strength);
}
