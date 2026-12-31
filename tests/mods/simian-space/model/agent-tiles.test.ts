import { expect, test } from 'bun:test';
import {
  clampOffset,
  drawnRows,
  fullRows,
  revealedOffset,
  rowToReveal,
  type TileRows,
  tileGrid,
  tileHeight,
} from '../../../../src/mods/simian-space/model/agent-tiles.ts';

const rows: TileRows = { count: 12, stride: 316, gap: 8, view: 840 };

test('as many columns as fit, and a page of full rows for Page Up and Page Down', () => {
  expect(tileGrid(280, 874)).toEqual({ columns: 1, page: 2 });
  expect(tileGrid(571, 874).columns).toBe(1);
  expect(tileGrid(572, 874).columns).toBe(2);
  expect(tileGrid(1571, 1084)).toEqual({ columns: 5, page: 10 });
  expect(tileGrid(3000, 1084).columns).toBe(11);
  expect(tileGrid(1571, 100).page).toBe(5);
});

test('the height follows from the window and the settings, never from an agent', () => {
  expect(tileHeight({ width: 1571, usageOff: false, flow: 55 })).toBe(308);
  expect(tileHeight({ width: 1571, usageOff: false, flow: 0 })).toBe(253);
  expect(tileHeight({ width: 1571, usageOff: true, flow: 55 })).toBe(256);
  expect(tileHeight({ width: 280, usageOff: false, flow: 55 })).toBe(275);
  expect(tileHeight({ width: 280, usageOff: true, flow: 55 })).toBe(246);
});

test('draws the rows on screen with one above and one below', () => {
  expect(drawnRows(rows, 0)).toEqual({ start: 0, end: 4 });
  expect(drawnRows(rows, 316)).toEqual({ start: 0, end: 5 });
  expect(drawnRows(rows, 1000)).toEqual({ start: 2, end: 7 });
  expect(drawnRows(rows, clampOffset(rows, 99999))).toEqual({ start: 8, end: 12 });
  expect(clampOffset({ ...rows, count: 1 }, 50)).toBe(0);
});

test('reveals a row by the smallest movement', () => {
  expect(revealedOffset(rows, 0, 1)).toBe(0);
  expect(revealedOffset(rows, 0, 5)).toBe(5 * 316 + 308 - 840);
  expect(revealedOffset(rows, 2000, 1)).toBe(316);
  expect(revealedOffset({ ...rows, view: 200 }, 0, 3)).toBe(948);
  expect(fullRows(rows)).toBe(2);
  expect(rowToReveal(rows, 1000, 1)).toBe(1);
  expect(rowToReveal(rows, 0, 5)).toBe(6);
  expect(rowToReveal(rows, 0, 11)).toBe(11);
});
