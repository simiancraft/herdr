import { describe, expect, test } from 'bun:test';
import {
  charsPerLine,
  cutToLines,
} from '../../../../../src/mods/simian-space/model/format/lines.ts';

describe('model/format/lines', () => {
  test('counts the characters that a line surely holds', () => {
    expect(charsPerLine(182, 13)).toBe(23);
    expect(charsPerLine(0, 13)).toBe(1);
  });

  test('leaves a text that fits as it is, and ends a longer one with an ellipsis', () => {
    expect(cutToLines('Verify the catalogue', 10, 2)).toBe('Verify the catalogue');
    expect(cutToLines('Verify the corrected catalogue', 12, 2)).toBe('Verify the corrected…');
    // The ellipsis needs a place of its own on the last line.
    expect(cutToLines('Verify the corrections again', 11, 2)).toBe('Verify the correction…');
  });

  test('puts no comma, period, or space before the ellipsis', () => {
    expect(cutToLines('Verify the survey, then report', 11, 2)).toBe('Verify the survey…');
    expect(cutToLines('Verify the survey. Then report', 11, 2)).toBe('Verify the survey…');
  });

  test('breaks a word that is longer than a line, and loses none of a text that fits', () => {
    expect(cutToLines('abcdefghij', 5, 2)).toBe('abcdefghij');
    expect(cutToLines('abcdefghijk', 5, 2)).toBe('abcdefghi…');
    expect(cutToLines('', 5, 2)).toBe('');
    // A line break of the text would take a line of its own.
    expect(cutToLines('one\ntwo\nsix', 20, 2)).toBe('one two six');
  });
});
