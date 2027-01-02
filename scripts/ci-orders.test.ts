import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { buildSeedList, FIXED_ORDER_SEEDS, namedOrder } from './test-order.ts';

interface Job {
  name?: string;
  needs: string | string[];
  env?: { ORDER: string };
  if?: string;
  steps: { run?: string; if?: string; env?: { ORDER_DAY: string } }[];
}
const expression = (path: string) => `\${{ ${path} }}`;
const file = new URL('../.github/workflows/ci.yml', import.meta.url);
const { jobs } = Bun.YAML.parse(readFileSync(file, 'utf8')) as { jobs: Record<string, Job> };

test('CI runs each local order exactly once with a common UTC day', () => {
  const day = '2026-12-31';
  const runs = Object.entries(jobs).filter(([, job]) => job.env?.ORDER !== undefined);
  expect(runs.map(([, job]) => namedOrder(job.env?.ORDER, day))).toEqual([
    null,
    ...buildSeedList(FIXED_ORDER_SEEDS, new Date(day)),
  ]);
  for (const [, job] of runs) {
    expect(job.needs).toBe('calendar');
    const checks = job.steps.filter((step) => step.run?.includes('knip'));
    expect(checks).toHaveLength(1);
    expect(checks[0]?.if).toBe("env.ORDER == 'plain'");
    const last = job.steps.at(-1);
    expect(last?.env?.ORDER_DAY).toBe(expression('needs.calendar.outputs.day'));
    expect(last?.run).toBe('bun scripts/test-order.ts --order "$ORDER" "$ORDER_DAY"');
  }
  expect(namedOrder('date', '2027-01-01')).toBe(20270101);
  expect(() => namedOrder('4', day)).toThrow();
  expect(() => namedOrder('date', '2027-02-29')).toThrow();
});

test('the required Tests check demands a success from every order outside drafts', () => {
  const gate = jobs.tests;
  const ids = Object.keys(jobs).filter((id) => jobs[id]?.env?.ORDER);
  expect(gate?.name).toBe('Tests');
  expect(gate?.needs).toEqual(ids);
  expect(gate?.if).toBe(`always() && (${jobs.check?.if})`);
  expect(jobs.calendar?.if).toBe(jobs.check?.if);
  const body = gate?.steps[0]?.run ?? '';
  const lines = ids.map((id) => `test "${expression(`needs.${id}.result`)}" = success`);
  expect(body.trim().split('\n')).toEqual(['set -e', ...lines]);
});
