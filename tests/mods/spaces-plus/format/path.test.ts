import { describe, expect, test } from 'bun:test';
import {
  formatPathBasename,
  formatPathEnd,
  formatRequestDirectory,
  pathCharBudget,
} from '../../../../src/mods/spaces-plus/model/format/path.ts';

describe('Polish P1: formatPathBasename, pathCharBudget, and formatPathEnd', () => {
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

  test('pathCharBudget derives a safe character budget from column pixel width and font size', () => {
    // Compact 650 dock column text area (117px at 11.5px font) -> 14 chars so .truncate() never clips the end
    expect(pathCharBudget(117, 11.5)).toBe(14);
    // Wide 1600 dock column text area (415px at 11.5px font) -> 51 chars
    expect(pathCharBudget(415, 11.5)).toBe(51);
    // Inspector Directory value area (251px at 12px font) -> 29 chars
    expect(pathCharBudget(251, 12)).toBe(29);
    // Galaxy system card (242px at 12px font) -> 28 chars
    expect(pathCharBudget(242, 12)).toBe(28);
    // Working directories narrowest 244px card (222px text area at 13px font) -> 24 chars
    expect(pathCharBudget(222, 13)).toBe(24);
    // Very narrow or invalid widths clamp safely
    expect(pathCharBudget(20, 12)).toBe(8);
    expect(pathCharBudget(Number.NaN, 12)).toBe(12);
    expect(pathCharBudget(200, 0)).toBe(12);
  });

  test('formatPathEnd keeps short paths intact and keeps the trailing end when shortening long paths', () => {
    expect(formatPathEnd('/work/alpha')).toBe('/work/alpha');
    expect(formatPathEnd('/home/me/workspace/organization/service-alpha')).toBe(
      '…/organization/service-alpha',
    );
    expect(formatPathEnd('/home/me/workspace/organization/service-beta/')).toBe(
      '…/organization/service-beta',
    );
    expect(formatPathEnd('C:\\work\\workspace\\organization\\service-alpha')).toBe(
      '…\\organization\\service-alpha',
    );
    // Codex 650 compact dock repro: R:\Projects\...\review-ledger-build-2026 at 14-char budget keeps the distinguishing end
    expect(
      formatPathEnd('R:\\Projects\\Navigation\\shared\\worktrees\\review-ledger-build-2026', 14),
    ).toBe('…er-build-2026');
    // Single final segment longer than maxChars keeps the distinguishing tail
    const longTail = formatPathEnd('/work/extremely-long-repository-directory-name-alpha', 24);
    expect(longTail).toBe('…ry-directory-name-alpha');
    expect(longTail?.length).toBe(24);
    // Exact boundary: 32-char path stays untouched; 33-char path keeps its end
    expect(formatPathEnd('/work/dev/org/repo-alpha-0123456', 32)).toBe(
      '/work/dev/org/repo-alpha-0123456',
    );
    expect(formatPathEnd('/work/dev/org/repo-alpha-01234567', 32)).toBe(
      '…/dev/org/repo-alpha-01234567',
    );
    expect(formatPathEnd('/////', 4)).toBe('////');
    expect(formatPathEnd(null)).toBeNull();
    expect(formatPathEnd('   ')).toBeNull();
  });

  test('formatRequestDirectory extracts final component and keeps its end when a single component exceeds row budget', () => {
    expect(formatRequestDirectory('/home/me/workspace/organization/service-alpha/', 39)).toBe(
      'service-alpha',
    );
    const longSingle = '/work/review-project-shared-infrastructure-2026-maintenance-branch-042';
    const shortened36 = formatRequestDirectory(longSingle, 36);
    expect(shortened36).toBe('…ructure-2026-maintenance-branch-042');
    expect(shortened36?.length).toBe(36);
    const shortened39 = formatRequestDirectory(longSingle, 39);
    expect(shortened39).toBe('…astructure-2026-maintenance-branch-042');
    expect(shortened39?.length).toBe(39);
    expect(formatRequestDirectory(null, 39)).toBeNull();
    expect(formatRequestDirectory('   ', 39)).toBeNull();
  });
});
