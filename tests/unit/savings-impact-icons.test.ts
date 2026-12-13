import { describe, expect, it } from 'vitest';
import { categoryIcon } from '../../src/components/finance/SavingsImpactPlanner';

describe('Savings impact category icons', () => {
  it.each([
    ['Mirrorless Camera', 'camera'], ['Living Room Soundbar', 'speaker'],
    ['Gaming Headset', 'headphones'], ['Wireless Earbuds', 'headphones'],
    ['Wi-Fi Deco', 'wifi'], ['Mesh Router', 'wifi'],
    ['New Running Shoes', 'shopping'], ['Car loan', 'car'],
  ])('maps %s to %s', (name, expected) => expect(categoryIcon(name)).toBe(expected));
  it('allows commitment categories to use their own fallback', () => expect(categoryIcon('Gym membership', 'receipt')).toBe('receipt'));
});
