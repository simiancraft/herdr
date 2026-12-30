import { describe, expect, test } from 'bun:test';
import { chooseHomes, commandFor, parseArgs, parseHomes } from './homes.ts';

describe('parseHomes', () => {
  test('reads each home by name', () => {
    expect(
      parseHomes('{"here": {}, "desk": {"on": "desk-wsl", "home": "/h", "app": "/a"}}'),
    ).toEqual([{ name: 'here' }, { name: 'desk', on: 'desk-wsl', home: '/h', app: '/a' }]);
  });

  test('refuses a misspelled field, an empty value, and the wrong shape', () => {
    expect(() => parseHomes('{"desk": {"machine": "x"}}')).toThrow("unknown field 'machine'");
    expect(() => parseHomes('{"desk": {"on": ""}}')).toThrow('desk.on');
    expect(() => parseHomes('{"desk": "x"}')).toThrow("'desk' must be an object");
    expect(() => parseHomes('[]')).toThrow('expected an object');
  });
});

describe('parseArgs', () => {
  test('takes out --to and passes the rest on in order, including --prune and --dry-run', () => {
    expect(
      parseArgs(['alpha', '--to', 'desk', '--check', '--prune', '--dry-run', '--to', 'here']),
    ).toEqual({
      to: ['desk', 'here'],
      rest: ['alpha', '--check', '--prune', '--dry-run'],
    });
  });

  test('--to without a name is an error, not every home', () => {
    expect(() => parseArgs(['--to'])).toThrow('--to needs');
    expect(() => parseArgs(['--to', '--check'])).toThrow('--to needs');
    expect(() => parseArgs(['--to', '--prune'])).toThrow('--to needs');
  });
});

describe('chooseHomes', () => {
  const homes = [{ name: 'here' }, { name: 'desk' }];

  test('is every home unless some are named', () => {
    expect(chooseHomes(homes, [])).toEqual(homes);
    expect(chooseHomes(homes, ['desk'])).toEqual([{ name: 'desk' }]);
  });

  test('refuses a name it does not know', () => {
    expect(() => chooseHomes(homes, ['laptop'])).toThrow('no home named laptop');
  });
});

describe('commandFor', () => {
  test('passes paths to another machine as arguments, never inside the script', () => {
    const home = { name: 'desk', on: 'desk-wsl', home: '/a b/$(x)', app: '/c.exe' };
    const command = commandFor(home, ['alpha', '--check']);
    expect(command.slice(0, 2)).toEqual(['hc', 'exec']);
    expect(command.slice(-5)).toEqual(['sync', '/a b/$(x)', '/c.exe', 'alpha', '--check']);
    expect(command.filter((part) => part.includes('$(x)'))).toHaveLength(1);
  });

  test('runs sync.ts directly for this computer and forwards --prune and --dry-run', () => {
    expect(commandFor({ name: 'here' }, ['alpha', '--prune', '--dry-run']).slice(1)).toEqual([
      'scripts/sync.ts',
      'alpha',
      '--prune',
      '--dry-run',
    ]);
    const remote = commandFor({ name: 'desk', on: 'desk-wsl' }, ['alpha', '--prune', '--dry-run']);
    expect(remote.slice(-3)).toEqual(['alpha', '--prune', '--dry-run']);
  });
});
