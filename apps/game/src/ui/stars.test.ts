import { describe, expect, it } from 'vitest';
import { stars } from './dom';

describe('stars()', () => {
  it('draws five places: full, half and empty, with a label', () => {
    const el = stars(3.5);
    expect(el.getAttribute('role')).toBe('img');
    expect(el.getAttribute('aria-label')).toBe('3.5 stars');
    expect(el.querySelectorAll('.st')).toHaveLength(5);
    const kinds = [...el.querySelectorAll('.st')].map((s) => s.querySelector('.on')?.className.replace('on ', '') ?? 'empty');
    expect(kinds).toEqual(['full', 'full', 'full', 'half', 'empty']);
    expect(stars(4).getAttribute('aria-label')).toBe('4 stars');
    expect([0.5, 1, 1.5, 2.5, 5].map((n) => stars(n).getAttribute('aria-label'))).toEqual(['0.5 stars', '1 star', '1.5 stars', '2.5 stars', '5 stars']);
    expect([...stars(0.5).querySelectorAll('.st')].map((s) => s.querySelector('.on')?.className ?? 'empty')).toEqual(['on half', 'empty', 'empty', 'empty', 'empty']);
  });
});
