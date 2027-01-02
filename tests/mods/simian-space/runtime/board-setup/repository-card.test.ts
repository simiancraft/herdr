import { beforeEach, expect, test } from 'bun:test';
import {
  collectText,
  findById,
  importMod,
  installKitStandin,
  type RecordedNode,
  resetHerdrMock,
} from '../../kit-standin.ts';

await installKitStandin();
const { buildDemoSnapshot } = await importMod<{
  buildDemoSnapshot: (now: number) => Record<string, unknown>;
}>('model/demo.ts');
const { describeProvisionStop, PROVISION_LOCK_TTL_MS } =
  await importMod<typeof import('../../../../../src/mods/simian-space/model/provisioning.ts')>(
    'model/provisioning.ts',
  );
const { RepoProvisioning } = await importMod<
  typeof import('../../../../../src/mods/simian-space/runtime/repo-provisioning.ts')
>('runtime/repo-provisioning.ts');
const { renderRepositoryCard } = await importMod<{
  renderRepositoryCard: (params: unknown) => RecordedNode;
}>('runtime/board-setup/repository-card.ts');
const { uiTokens } = await importMod<{ uiTokens: () => unknown }>('ui/tokens.ts');

const NOW = 1_760_000_000_000;
const ENTRY = {
  id: 'r-1',
  repository: 'example/aurora',
  machine: null,
  folder: '/work/aurora',
  phase: 'creating',
  lockedAtMs: null,
};

function draw(entry: object, provisioning = new RepoProvisioning()) {
  return renderRepositoryCard({
    t: uiTokens(),
    state: { provisioning, busy: false },
    snapshot: buildDemoSnapshot(NOW),
    entry: { ...ENTRY, ...entry },
    machineLabel: 'This machine',
    now: NOW,
  });
}
const stopText = (card: RecordedNode) => {
  const stop = findById(card, 'registration-repo-stop-r-1');
  return stop && collectText(stop).join(' ');
};

beforeEach(resetHerdrMock);

test('after a restart the card tells from the saved entry alone why the setup stands still', () => {
  const running = draw({ lockedAtMs: NOW - 1_000 });
  expect(stopText(running)).toBeNull();
  expect(findById(running, 'registration-check-repo-r-1')).not.toBeNull();

  expect(stopText(draw({}))).toContain('Board creation stopped before finishing');

  // Nobody saw the script time out, so the card does not claim that it did.
  const expired = stopText(draw({ lockedAtMs: NOW - PROVISION_LOCK_TTL_MS }));
  expect(expired).toContain('It is unknown whether the board was created.');
  expect(expired).not.toContain('timed out');

  const lanes = draw({ phase: 'lanes-missing' });
  expect(stopText(lanes)).toContain('writing its lanes did not finish');
  expect(findById(lanes, 'registration-finish-repo-r-1')).not.toBeNull();

  expect(stopText(draw({ phase: 'added' }))).toBeNull();
});

test('a search for the checkout no longer counts as the reason once a folder is chosen', () => {
  const provisioning = new RepoProvisioning();
  for (const kind of ['no-checkout', 'checkout-search-timeout', 'multiple-checkouts'] as const) {
    provisioning.stopByRepo.set('r-1', describeProvisionStop(kind));
    expect(stopText(draw({ phase: 'added', folder: null }, provisioning))).not.toBeNull();
    expect(stopText(draw({ phase: 'added' }, provisioning))).toBeNull();
  }
  provisioning.stopByRepo.set('r-1', describeProvisionStop('no-skill'));
  expect(stopText(draw({ phase: 'added' }, provisioning))).toContain('skill folder');
});

test.each(['checkout', 'skill'] as const)(
  'the %s path on another machine cannot be saved while a setup or its check runs',
  (kind) => {
    const provisioning = new RepoProvisioning();
    provisioning.editingPathByRepo.set('r-1', kind);
    const canSave = (entry = {}) => {
      const card = draw({ machine: 'edge', phase: 'added', ...entry }, provisioning);
      return typeof findById(card, `registration-save-remote-${kind}-r-1`)?.onClick === 'function';
    };
    expect(canSave()).toBe(true);
    expect(canSave({ lockedAtMs: NOW - 1_000 })).toBe(false);
    provisioning.preparing.add('r-1');
    expect(canSave()).toBe(false);
  },
);
