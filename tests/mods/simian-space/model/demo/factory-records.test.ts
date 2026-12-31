import { describe, expect, test } from 'bun:test';
import { demoRecordState } from '../../../../../src/mods/simian-space/model/demo/factory-records.ts';
import {
  createLifeScoreReader,
  keptOf,
  type LifeSubject,
} from '../../../../../src/mods/simian-space/model/factory/life.ts';

const NOW = new Date(2026, 4, 20, 12).getTime();
const IDS = ['fac-nebula', 'ember-kiln', 'tidal-archive', 'zephyr-foundry', 'solstice-array'];

describe('model/demo/factory-records', () => {
  const subjects: LifeSubject[] = IDS.map((id) => ({
    id,
    name: id,
    repositories: [`example/${id}`],
    state: demoRecordState(id, `example/${id}`, NOW),
  }));

  test('the same within an hour, each call', () => {
    expect(demoRecordState('fac-nebula', 'example/fac-nebula', NOW + 1000)).toEqual(
      subjects[0]?.state as never,
    );
  });

  test('different ages, one young, one paused, and an overtaking', () => {
    const score = createLifeScoreReader()(subjects, 'fac-nebula', 'merged', 'age');
    const ages = score.lines.map((line) => Math.round((line.readAtMs - line.birthMs) / 86_400_000));
    expect(new Set(ages).size).toBe(ages.length);
    expect(Math.min(...ages)).toBeLessThanOrEqual(15);
    expect(subjects.map((s) => s.state.kind)).toContain('paused');
    expect(subjects.every((s) => keptOf(s.state) !== null)).toBe(true);
    expect(score.flags.length).toBeGreaterThan(0);
  });
});
