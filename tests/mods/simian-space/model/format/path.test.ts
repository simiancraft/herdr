import { describe, expect, test } from 'bun:test';
import {
  formatPathBasename,
  formatRequestDirectory,
} from '../../../../../src/mods/simian-space/model/format/path.ts';

describe('Polish P1 & P10: formatPathBasename and formatRequestDirectory', () => {
  test('formatPathBasename returns final directory component or null when absent', () => {
    expect(formatPathBasename('/home/me/workspace/organization/service-alpha')).toBe(
      'service-alpha',
    );
    expect(formatPathBasename('/home/me/workspace/organization/service-beta/')).toBe(
      'service-beta',
    );
    expect(formatPathBasename('  /work/alpha  ')).toBe('alpha');
    expect(formatPathBasename('C:\\work\\repo-gamma\\')).toBe('repo-gamma');
    expect(formatPathBasename('solo-dir')).toBe('solo-dir');
    expect(formatPathBasename('/')).toBe('/');
    expect(formatPathBasename('\\')).toBe('\\');
    expect(formatPathBasename(null)).toBeNull();
    expect(formatPathBasename(undefined)).toBeNull();
    expect(formatPathBasename('')).toBeNull();
    expect(formatPathBasename('   ')).toBeNull();
  });

  test('formatRequestDirectory returns the full final folder name unshortened (GPUI tailLine clips at draw time)', () => {
    expect(formatRequestDirectory('/home/me/workspace/organization/service-alpha/')).toBe(
      'service-alpha',
    );
    const longSingle = '/work/review-project-shared-infrastructure-2026-maintenance-branch-042';
    expect(formatRequestDirectory(longSingle)).toBe(
      'review-project-shared-infrastructure-2026-maintenance-branch-042',
    );
    expect(formatRequestDirectory(null)).toBeNull();
    expect(formatRequestDirectory('   ')).toBeNull();
  });
});
