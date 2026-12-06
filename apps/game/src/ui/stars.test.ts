import { describe, expect, it } from 'vitest';
import { stars } from './dom';

describe('stars()', () => {
  it('draws five places: full, half and empty, with a label', () => {
    const el = stars(3.5);
    expect(el.getAttribute('role')).toBe('img');
    expect(el.getAttribute('aria-label')).toBe('3.5 stars');
    const kinds = [...el.querySelectorAll('.st')].map((s) => s.className.replace('st ', ''));
    expect(kinds).toEqual(['full', 'full', 'full', 'half', 'empty']);
    expect(el.textContent).toBe('★'.repeat(5));
    expect(stars(4).getAttribute('aria-label')).toBe('4 stars');
    expect([...stars(0.5).querySelectorAll('.st')].map((s) => s.className)).toEqual(['st half', 'st empty', 'st empty', 'st empty', 'st empty']);
  });
});
