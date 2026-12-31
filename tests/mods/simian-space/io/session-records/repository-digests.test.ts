import { describe, expect, test } from 'bun:test';
import {
  newSalt,
  repositoriesArgument,
  repositoryDigest,
} from '../../../../../src/mods/simian-space/io/session-records/repository-digests.ts';

const SALT = '00112233445566778899aabbccddeeff';
const NAMES = [
  'acme/site',
  'Acme/Site',
  'acme/site ',
  'acme\n/site',
  'a\u0000b',
  'caf\u00e9/\u00c9T\u00c9',
  '\u0130stanbul/\u212aelvin',
  '\u{1f680}/%s{0}"\\',
  'x'.repeat(5000),
];

describe('the digest that stands for a repository', () => {
  test('is the same in Python, for any name', () => {
    const python = `
import hashlib, json, sys
salt, names = json.load(sys.stdin)
print(json.dumps([hashlib.sha256(salt.encode() + b"\\n" + n.encode("utf-8", "surrogatepass").lower()).hexdigest()[:16] for n in names]))
`;
    const run = Bun.spawnSync(['python3', '-c', python], {
      stdin: Buffer.from(JSON.stringify([SALT, NAMES])),
    });
    expect(run.stderr.toString()).toBe('');
    expect(NAMES.map((name) => repositoryDigest(SALT, name))).toEqual(
      JSON.parse(run.stdout.toString()),
    );
  });

  test('does not change between versions, ignores the case of A to Z, and needs the salt', () => {
    // printf '%s\nacme/site' 00112233445566778899aabbccddeeff | sha256sum
    expect(repositoryDigest(SALT, 'acme/site')).toBe('d81dba33e119d562');
    expect(repositoryDigest(SALT, 'ACME/Site')).toBe('d81dba33e119d562');
    expect(repositoryDigest(newSalt(), 'acme/site')).not.toBe('d81dba33e119d562');
    expect(new Set(NAMES.map((name) => repositoryDigest(SALT, name))).size).toBe(NAMES.length - 1);
  });

  test('stands at the place of its name, behind a salt that is another one every time', () => {
    expect(repositoriesArgument(SALT, ['a/b', 'acme/site']).split(',')).toEqual([
      'r',
      SALT,
      repositoryDigest(SALT, 'a/b'),
      'd81dba33e119d562',
    ]);
    expect(newSalt()).toMatch(/^[0-9a-f]{32}$/);
    expect(newSalt()).not.toBe(newSalt());
  });
});
