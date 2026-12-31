import { describe, expect, test } from 'bun:test';
import {
  firstOnes,
  holdOrder,
  keepPlaces,
  outOfDate,
  visitStart,
} from '../../../../src/mods/simian-space/model/held-order.ts';

const none = (): boolean => false;

describe('model/held-order', () => {
  test('starts with the first ones, and otherwise in the given order', () => {
    const order = holdOrder(null, 'a', ['1', '2', '3', '4'], (id) => id === '2' || id === '4');
    expect(order.ids).toEqual(['2', '4', '1', '3']);
    expect(firstOnes([1, 2, 3], (n) => n === 3)).toEqual([3, 1, 2]);
  });

  test('keeps every place when another id would now come first', () => {
    const order = holdOrder(null, 'a', ['1', '2', '3'], none);
    expect(holdOrder(order, 'a', ['3', '2', '1'], (id) => id === '3')).toBe(order);
  });

  test('puts new ids at the end, also ones that come first, and drops those that are gone', () => {
    const order = holdOrder(null, 'a', ['1', '2', '3'], none);
    const next = holdOrder(order, 'a', ['4', '1', '3'], (id) => id === '4');
    expect(next.ids).toEqual(['1', '3', '4']);
  });

  test('orders anew for another scope, after a visit ends, and once there is something', () => {
    const urgent = (id: string): boolean => id === '2';
    const order = holdOrder(null, 'a', ['1', '2'], none);
    expect(holdOrder(order, 'b', ['1', '2'], urgent).ids).toEqual(['2', '1']);
    expect(holdOrder(null, 'a', ['1', '2'], urgent).ids).toEqual(['2', '1']);
    expect(holdOrder(holdOrder(null, 'a', [], none), 'a', ['1', '2'], urgent).ids).toEqual([
      '2',
      '1',
    ]);
  });

  test('keepPlaces moves nothing, holds the place of what is gone, and adds new ids at the end', () => {
    const order = holdOrder(null, 'a', ['1', '2', '3'], none);
    expect(keepPlaces(order, ['3', '2', '1'])).toBe(order);
    expect(keepPlaces(order, ['3'])).toBe(order);
    const next = keepPlaces(order, ['5', '3', '4', '1']);
    expect(next.ids).toEqual(['1', '2', '3', '5', '4']);
    expect(keepPlaces(next, ['2'])).toBe(next);
  });

  test('an order is out of date when ordering anew would move, add, or take out a place', () => {
    const order = holdOrder(null, 'a', ['1', '2', '3'], none);
    expect(outOfDate(order, ['1', '2', '3'])).toBe(false);
    expect(outOfDate(order, ['2', '1', '3'])).toBe(true);
    expect(outOfDate(order, ['1', '2'])).toBe(true);
    expect(outOfDate(order, ['1', '2', '3', '4'])).toBe(true);
  });

  test('an area starts at the selected one or the top only when a new visit brought another order', () => {
    const before = { visit: 1, ids: ['1', '2', '3'] };
    const other = { visit: 2, ids: ['3', '1', '2'] };
    expect(visitStart(before, other, '2')).toBe(2);
    expect(visitStart(before, other, null)).toBe(0);
    expect(visitStart(before, other, 'gone')).toBe(0);
    expect(visitStart(before, { visit: 2, ids: ['1', '2', '3'] }, '2')).toBeNull();
    expect(visitStart(before, { visit: 1, ids: ['1', '2', '3', '4'] }, '2')).toBeNull();
    expect(visitStart(null, before, '2')).toBe(1);
    expect(visitStart(null, before, null)).toBeNull();
  });
});
