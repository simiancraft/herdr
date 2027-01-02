import { afterEach, expect, test } from 'bun:test';
import {
  herdrMock,
  importMod,
  installKitStandin,
  makeFakeContext,
  resetHerdrMock,
} from '../kit-standin.ts';
import { seedLiveLead } from '../live-lead.ts';
import { until } from '../settle.ts';

await installKitStandin();

const { default: SimianSpace } = await importMod<{
  default: new () => {
    init(props: unknown, cx: unknown): void;
    render(): unknown;
    close(cx: unknown): void;
  };
}>('main.ts');

afterEach(resetHerdrMock);

test('asks for no machine ID while the window is hidden, and once at the first look after it', async () => {
  seedLiveLead();
  const host = { visible: true, others: ['comet'] };
  const asked: string[] = [];
  Object.assign(herdrMock, {
    window: () => ({ visible: host.visible }),
    machines: () => [null, ...host.others].map((name) => ({ name, layout: 'ready' })),
    readTextFile: (path: string) =>
      Promise.resolve(path.endsWith('/agent-usage.json') ? '{"version":1,"enabled":true}' : null),
    writeTextFile: () => new Promise(() => {}),
    exec: () => new Promise(() => {}),
    hc: (args: string[]) => {
      asked.push(args.join(' '));
      const answer =
        args[0] === 'machine'
          ? { machines: host.others.map((name) => ({ id: name.padEnd(32, '0'), name })) }
          : { core: { id: 'here'.padEnd(32, '0') } };
      return Promise.resolve({ code: 0, stdout: JSON.stringify(answer), stderr: '' });
    },
  });
  const idQuestions = () => asked.filter((call) => /^(server|machine) /.test(call));
  const once = ['server status --json', 'machine ls --json'];
  const timers: Array<{ readonly ms: number; readonly run: (cx: unknown) => void }> = [];
  const cx = {
    ...makeFakeContext(),
    timer: {
      every: (ms: number, run: (cx: unknown) => void) => {
        timers.push({ ms, run });
        return { cancel: () => {} };
      },
      after: () => ({ cancel: () => {} }),
    },
  };
  /** Every timer once. */
  const look = async () => {
    for (const { run } of timers) run(cx);
    await new Promise((resolve) => setTimeout(resolve, 0));
  };
  const view = new SimianSpace();
  view.init({}, cx);
  try {
    view.render();
    await until(() => {
      for (const { run } of timers) run(cx);
      return idQuestions().length > 0;
    }, 'the IDs are asked with the window shown');
    await look();
    expect(idQuestions()).toEqual(once);

    const before = asked.length;
    host.visible = false;
    for (const others of [['comet', 'harbor'], ['harbor'], ['harbor', 'quay']]) {
      host.others = others;
      await look();
    }
    expect(asked.slice(before)).toEqual([]);

    // Nothing was drawn since, so only Herdr itself knows of the new list.
    host.visible = true;
    await look();
    expect(idQuestions()).toEqual([...once, ...once]);
    view.render();
    await look();
    await look();
    expect(idQuestions()).toHaveLength(4);
  } finally {
    view.close(cx);
  }
});
