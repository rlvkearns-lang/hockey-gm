import { describe, expect, it } from 'vitest';
import { freeAgentsPage } from './free-agents';
import { capM, termsText } from '../format';
import { click, page, pick } from './test-rig';
import { market } from './market-rig';
import type { FreeAgentRow, FreeAgentsView } from '../protocol';

const sel = <T extends Element = HTMLElement>(root: HTMLElement, q: string) => root.querySelector(q) as T;
const rowOf = (root: HTMLElement, id: string) => root.querySelector(`tr[data-id="${id}"]`) as HTMLElement;
const trs = (root: HTMLElement) => [...root.querySelectorAll('table.fa tbody tr')] as HTMLElement[];

/** The page over a made-up pool (the second row does not fit, the third has the GM's offer, the fourth was lost). */
function stub(over: Partial<FreeAgentsView> = {}) {
  const base = market('fa');
  const real = base.pool();
  const mk = (i: number, extra: Partial<FreeAgentRow>): FreeAgentRow => ({ ...real.rows[i]!, offers: 0, mine: null, lost: null, fits: true, barred: false, ...extra });
  const v: FreeAgentsView = {
    ...real,
    rows: [mk(0, {}), mk(1, { fits: false }), mk(2, { mine: { terms: { years: 3, capHit: 2_000_000 }, clause: null, stand: 'leading' }, offers: 2 }),
      mk(3, { lost: { to: 'EDM', terms: { years: 4, capHit: 6_500_000 }, reason: 'money' }, ask: { years: 4, capHit: 6_500_000 }, fits: false })],
    ...over,
  };
  (base.app.client as unknown as { get: (x: unknown) => Promise<unknown> }).get = async (view) => ((view as { kind: string }).kind === 'freeAgents' ? v : base.call({ type: 'get', view } as never));
  return { ...base, v };
}

describe('the Free agents page', () => {
  it('lists the pool: name, age, position, type in three letters, overall, From, Asks', async () => {
    const r = market('fa');
    const v = r.pool();
    const root = await page(freeAgentsPage, r.app);
    expect(trs(root).length).toBe(v.rows.length);
    const first = v.rows[0]!;
    const tr = rowOf(root, first.id);
    expect(tr.textContent).toContain(first.name);
    expect(tr.textContent).toContain(termsText(first.ask));
    expect(tr.querySelector('a.plink')!.getAttribute('href')).toContain(encodeURIComponent(first.id));
    expect(root.textContent).not.toMatch(/\bclubs?\b/i);
  });

  it('the band: Day n of N, Next day, Sim to the end, Auto contracts, space', async () => {
    const r = market('fa');
    const v = r.pool();
    const root = await page(freeAgentsPage, r.app);
    const band = sel(root, '.draft-bar').textContent!;
    expect(band).toContain(`Day ${v.day} of ${v.days}`);
    expect(band).toContain('Space');
    expect(root.querySelector('button[data-act="next-day"]')).not.toBeNull();
    expect(root.querySelector('button[data-act="sim-end"]')).not.toBeNull();
    expect(root.querySelector('button[data-act="auto"]')).not.toBeNull();
  });

  it('"Next day" sends marketNext and stays; "Sim to the end" sends marketSim and goes to the off-season', async () => {
    const r = market('fa');
    const root = await page(freeAgentsPage, r.app);
    await click(sel(root, 'button[data-act="next-day"]'));
    expect(r.sent).toEqual([{ type: 'marketNext' }]);
    expect(r.went).toEqual([]);
    await click(sel(root, 'button[data-act="sim-end"]'));
    expect(r.sent.at(-1)).toEqual({ type: 'marketSim' });
    expect(r.went).toEqual(['#/offseason']);
  });

  it('"Fits my cap" hides the men whose fits is false', async () => {
    const r = stub();
    const root = await page(freeAgentsPage, r.app);
    expect(trs(root).length).toBe(4);
    await click(sel(root, 'input[data-act="fits"]'));
    expect(trs(root).length).toBe(2);
    expect(rowOf(root, r.v.rows[1]!.id)).toBeNull();
  });

  it('the position filter narrows the table', async () => {
    const r = stub();
    const root = await page(freeAgentsPage, r.app);
    pick(sel<HTMLSelectElement>(root, 'select[aria-label="Position"]'), 'G');
    expect(trs(root).every((t) => /\bG\b/.test(t.querySelector('td.c-pos')!.textContent!))).toBe(true);
  });

  it('Mine shows the terms and the stand word; a lost offer shows the team, terms and the reason', async () => {
    const r = stub();
    const root = await page(freeAgentsPage, r.app);
    expect(rowOf(root, r.v.rows[2]!.id).textContent).toContain('3 yrs · $2.0M');
    expect(rowOf(root, r.v.rows[2]!.id).textContent).toContain('Leading');
    const lost = rowOf(root, r.v.rows[3]!.id).textContent!;
    expect(lost).toContain('EDM');
    expect(lost).toContain('4 yrs · $6.5M');
    expect(lost).toContain('More money');
  });

  it('a row opens the offer form; "Offer" sends bid; "Withdraw" sends withdrawBid', async () => {
    const r = market('fa');
    const man = r.pool().rows.find((x) => x.fits && !x.barred)!;
    const root = await page(freeAgentsPage, r.app);
    await click(rowOf(root, man.id).querySelector('a.plink')!.parentElement!.parentElement!);
    const form = sel(root, '.offer-form');
    expect(form.textContent).toContain(man.name);
    expect(sel<HTMLSelectElement>(form, 'select[aria-label="Years"]').options.length).toBeGreaterThanOrEqual(6);
    sel<HTMLInputElement>(form, 'input[aria-label="Cap hit in millions"]').value = String(man.ask.capHit / 1e6);
    await click(sel(form, 'button[data-act="offer"]'));
    expect(r.sent).toEqual([{ type: 'bid', player: man.id, terms: { years: Number(sel<HTMLSelectElement>(root, '.offer-form select[aria-label="Years"]').value), capHit: man.ask.capHit } }]);
    expect(r.pool().rows.find((x) => x.id === man.id)!.mine).not.toBeNull();
    await click(sel(root, '.offer-form button[data-act="withdraw"]'));
    expect(r.sent.at(-1)).toEqual({ type: 'withdrawBid', player: man.id });
    expect(r.pool().rows.find((x) => x.id === man.id)!.mine).toBeNull();
  });

  it('the form says what the cap leaves after his offer: his room less the cap hit in the form', async () => {
    const r = market('fa');
    const band = (root: HTMLElement) => sel(root, '.draft-bar').textContent!;
    const man = r.pool().rows.find((x) => x.fits && !x.barred)!;
    const root = await page(freeAgentsPage, r.app);
    expect(band(root)).toContain('Held');
    expect(band(root)).toContain(capM(r.pool().cap.held, 1));
    await click(rowOf(root, man.id).querySelector('a.plink')!.parentElement!.parentElement!);
    const form = sel(root, '.offer-form');
    const hit = sel<HTMLInputElement>(form, 'input[aria-label="Cap hit in millions"]');
    hit.value = '1';
    hit.dispatchEvent(new Event('input'));
    expect(sel(form, '.offer-left').textContent).toBe(`Space after ${capM(man.room - 1_000_000, 1)}`);
    hit.value = String((man.room + 1_000_000) / 1e6);
    hit.dispatchEvent(new Event('input'));
    expect(sel(form, '.offer-left').textContent).toBe(`Space after ${capM(-1_000_000, 1)}`);
    expect(sel(form, '.offer-left').classList.contains('neg')).toBe(true);
  });

  it('in the season a row has "Sign" (one year at the ask) in place of the form', async () => {
    const r = stub({ step: 'done', canBid: false, canSign: true, day: 0 });
    const root = await page(freeAgentsPage, r.app);
    expect(root.querySelector('button[data-act="next-day"]')).toBeNull();
    const man = r.v.rows[0]!;
    await click(sel(rowOf(root, man.id), 'button[data-act="sign"]'));
    expect(r.sent).toEqual([{ type: 'signFreeAgent', player: man.id }]);
  });
});

describe('the Free agents page by keyboard and after a command', () => {
  it('keeps unsubmitted terms with their player across sorting and filtering, then resets them for a different player', async () => {
    const r = stub();
    const root = await page(freeAgentsPage, r.app);
    const [first, hidden, other, lost] = r.v.rows;
    await click(sel(rowOf(root, first!.id), '.fa-terms'));
    const hit = () => sel<HTMLInputElement>(root, '.fa-offer input');
    hit().value = '4.125';
    hit().dispatchEvent(new Event('input'));
    pick(sel(root, '.fa-offer select'), '2');
    await click(sel(root, 'th[data-key="age"] button'));
    await click(sel(root, '[data-act="fits"]'));
    expect(rowOf(root, hidden!.id)).toBeNull();
    expect(sel(root, 'th[aria-sort]').dataset.key).toBe('age');
    expect(sel(root, '.offer-form').dataset.man).toBe(first!.id);
    expect(sel<HTMLSelectElement>(root, '.fa-offer select').value).toBe('2');
    expect(hit().value).toBe('4.125');
    expect(sel(root, '.offer-left').textContent).toBe(`Space after ${capM(first!.room - 4_125_000, 1)}`);
    await click(sel(rowOf(root, other!.id), '.fa-terms'));
    expect(sel(root, '.offer-form').dataset.man).toBe(other!.id);
    expect(Number(hit().value)).toBe(2);
    await click(sel(root, '[data-act="fits"]'));
    await click(rowOf(root, lost!.id));
    expect(sel(root, '.offer-form').dataset.man).toBe(other!.id);
    expect(r.sent).toEqual([]);
  });

  it('a focused row opens its form with Enter or Space, and says it is selected', async () => {
    const r = market('fa');
    const man = r.pool().rows.find((x) => x.fits && !x.barred)!;
    const root = await page(freeAgentsPage, r.app);
    const tr = rowOf(root, man.id);
    expect(tr.getAttribute('tabindex')).toBe('0');
    tr.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(sel(root, '.offer-form').textContent).toContain(man.name);
    expect(rowOf(root, man.id).getAttribute('aria-selected')).toBe('true');
    // Space on another row moves the form there.
    const other = r.pool().rows.find((x) => x.id !== man.id && x.fits && !x.barred)!;
    rowOf(root, other.id).dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    expect(root.querySelectorAll('.offer-form').length).toBe(1);
    expect(sel(root, '.offer-form').textContent).toContain(other.name);
    expect(rowOf(root, man.id).getAttribute('aria-selected')).toBe('false');
  });

  it('a selected man who is gone from the pool after a command leaves no form behind', async () => {
    const r = stub();
    const man = r.v.rows[0]!;
    const root = await page(freeAgentsPage, r.app);
    await click(rowOf(root, man.id).querySelector('td.c-pos')!);
    expect(root.querySelector('.offer-form')).not.toBeNull();
    const rest = { ...r.v, rows: r.v.rows.filter((x) => x.id !== man.id) };
    (r.app.client as unknown as { marketNext: () => Promise<unknown> }).marketNext = async () => ({ summary: r.sum(), contracts: r.contracts(), freeAgents: rest });
    await click(sel(root, 'button[data-act="next-day"]'));
    expect(rowOf(root, man.id)).toBeNull();
    expect(root.querySelector('.offer-form')).toBeNull();
  });
});
