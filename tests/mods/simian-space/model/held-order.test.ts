import { describe, expect, test } from 'bun:test';
import { firstOnes, holdOrder } from '../../../../src/mods/simian-space/model/held-order.ts';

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
});
