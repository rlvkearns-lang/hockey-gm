import { describe, expect, it, vi } from 'vitest';
import type { DealView } from '../protocol';
import { clauseBadge, offeredBadge } from './badges';
import { dealForm } from './deal-form';

const deal = (over: Partial<DealView> = {}): DealView => ({
  status: 'UFA', now: 4_000_000, ask: { years: 4, capHit: 5_000_000 }, counter: null, counterClause: null, short: null, thinking: null, refused: 0, clauses: ['M-NTC', 'NTC', 'NMC'], room: 20_000_000, canOffer: true, maxYears: 7, ...over,
});
const at = <E extends HTMLElement = HTMLButtonElement>(el: HTMLElement, q: string): E => el.querySelector<E>(q)!;

describe('the offer in a talk', () => {
  it('a list: how many teams are on it and how much of the deal it covers', () => {
    const offer = vi.fn(), el = dealForm(deal(), '', offer), go = (): void => at(el, '[data-act="offer"]').click();
    expect([...el.querySelectorAll('.df-mini')].map((x) => x.classList.contains('off'))).toEqual([true, true]);
    go();
    expect(offer).toHaveBeenLastCalledWith({ years: 4, capHit: 5_000_000 }, undefined);
    at(el, '[data-clause="M-NTC"]').click();
    at(el, '[aria-label="More teams"]').click();
    at(el, '[aria-label="Fewer seasons covered"]').click();
    expect([...el.querySelectorAll('.df-mini output')].map((x) => x.textContent)).toEqual(['12 teams', 'First 3 years']);
    go();
    expect(offer).toHaveBeenLastCalledWith({ years: 4, capHit: 5_000_000 }, { kind: 'M-NTC', list: 12, years: 3 });
    // A full one has no size. A deal cut to the seasons it covers has it all the way.
    at(el, '[data-clause="NTC"]').click();
    expect([...el.querySelectorAll('.df-mini')].map((x) => x.classList.contains('off'))).toEqual([true, false]);
    at(el, '[aria-label="Fewer years"]').click();
    go();
    expect(offer).toHaveBeenLastCalledWith({ years: 3, capHit: 5_000_000 }, { kind: 'NTC' });
  });

  it('what he asked for goes in whole, his clause with it', () => {
    const offer = vi.fn(), el = dealForm(deal({ counter: { years: 3, capHit: 4_500_000 }, counterClause: { kind: 'M-NTC', list: 8 }, short: 'clause' }), '', offer);
    expect(at(el, '.df-ask .bx').textContent).toBe('M-NTC 8');
    at(el, '[data-act="take-ask"]').click();
    at(el, '[data-act="offer"]').click();
    expect(offer).toHaveBeenCalledWith({ years: 3, capHit: 4_500_000 }, { kind: 'M-NTC', list: 8 });
  });

  it('no clause for a man too young for one; the box says how many teams and seasons', () => {
    expect(dealForm(deal({ clauses: [] }), '', () => {}).querySelector('.df-seg, .df-mini')).toBeNull();
    expect(clauseBadge('M-NTC', 10)!.textContent).toBe('M-NTC 10');
    expect(offeredBadge({ kind: 'NMC', years: 3 })!.textContent).toBe('NMC · 3 yrs');
    expect(offeredBadge(null)).toBeNull();
  });
});
