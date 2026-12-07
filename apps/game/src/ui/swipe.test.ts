import { describe, expect, it } from 'vitest';
import { swipeOf } from './swipe';

const at = (x: number, y: number, t: number) => ({ x, y, t });
describe('swipeOf', () => {
  it('80px right in 200 ms is right, 80px left is left', () => {
    expect(swipeOf(at(10, 10, 0), at(90, 10, 200))).toBe('right');
    expect(swipeOf(at(90, 10, 0), at(10, 10, 200))).toBe('left');
  });
  it('a short move, a mostly vertical move and a slow one are not swipes', () => {
    expect(swipeOf(at(10, 10, 0), at(50, 10, 100))).toBeNull();
    expect(swipeOf(at(10, 10, 0), at(90, 70, 200))).toBeNull();
    expect(swipeOf(at(10, 10, 0), at(90, 10, 600))).toBeNull();
  });
  it('the edges: 60px exactly, twice the vertical exactly, 399 ms', () => {
    expect(swipeOf(at(0, 0, 0), at(60, 30, 399))).toBe('right');
    expect(swipeOf(at(0, 0, 0), at(60, 31, 399))).toBeNull();
    expect(swipeOf(at(0, 0, 0), at(59, 0, 100))).toBeNull();
    expect(swipeOf(at(0, 0, 0), at(80, 0, 400))).toBeNull();
  });
});
