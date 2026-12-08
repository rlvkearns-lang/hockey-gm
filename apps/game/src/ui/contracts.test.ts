import { describe, expect, it } from 'vitest';
import { contractsPage } from './contracts';
import { capM, termsText } from '../format';
import { click, page, pick } from './test-rig';
import { market } from './market-rig';
import type { ExpiringRow } from '../protocol';

const sel = <T extends Element = HTMLElement>(root: HTMLElement, q: string) => root.querySelector(q) as T;
const rowOf = (root: HTMLElement, id: string) => root.querySelector(`tr[data-id="${id}"]`) as HTMLElement;
const noTalks = (e: ExpiringRow[]) => e.filter((x) => x.signed === null && x.refused === 0);

describe('money and terms in words', () => {
  it('capM and termsText', () => {
    expect(capM(6_500_000)).toBe('$6.5M');
    expect(capM(950_000)).toBe('$0.95M');
    expect(capM(775_000)).toBe('$0.775M');
    expect(capM(6_525_000)).toBe('$6.525M');
    expect(termsText({ years: 4, capHit: 6_500_000 })).toBe('4 yrs · $6.5M');
    expect(termsText({ years: 1, capHit: 1_000_000 })).toBe('1 yr · $1.0M');
  });
});

describe('the Contracts page in the re-signing window', () => {
  it('the band shows the cap numbers and the counts; the problems show as labels', async () => {
    const r = market('resign');
    const v = r.contracts();
    const root = await page(contractsPage, r.app);
    const band = sel(root, '.draft-bar').textContent!;
    expect(band).toContain('Cap hit');
    expect(band).toContain(capM(v.cap.hit, 1));
    expect(band).toContain('Dead money');
    expect(band).toContain('Space');
    expect(band).toContain(capM(v.cap.space, 1));
    expect(band).toContain('Upper limit');
    expect(band).toContain(capM(v.cap.upper, 1));
    expect(band).toContain(`F ${v.counts.F}`);
    expect(band).toContain(`D ${v.counts.D}`);
    expect(band).toContain(`G ${v.counts.G}`);
    expect(root.querySelectorAll('.problem').length).toBe(0);
    expect(root.textContent).not.toMatch(/\bclubs?\b/i);
  });

  it('the band holds Held between Dead money and Space, with the league\'s figure', async () => {
    const r = market('resign');
    const v = r.contracts();
    const root = await page(contractsPage, r.app);
    const band = sel(root, '.draft-bar .clock').textContent!;
    expect(v.cap.held).toBeGreaterThan(0);
    expect(band).toContain(`Held${capM(v.cap.held, 1)}`);
    expect(band.indexOf('Dead money')).toBeLessThan(band.indexOf('Held'));
    expect(band.indexOf('Held')).toBeLessThan(band.indexOf('Space'));
  });

  it('an expiring row shows his ask; "Offer" sends offerResign with the form (prefilled with the ask)', async () => {
    const r = market('resign');
    const e = noTalks(r.contracts().expiring)[0]!;
    const root = await page(contractsPage, r.app);
    const tr = rowOf(root, e.id);
    expect(tr.textContent).toContain(termsText(e.ask));
    expect(tr.textContent).toContain(e.status);
    expect(sel<HTMLSelectElement>(tr, 'select[aria-label="Years"]').value).toBe(String(e.ask.years));
    expect(Number(sel<HTMLInputElement>(tr, 'input[aria-label="Cap hit in millions"]').value) * 1e6).toBe(e.ask.capHit);
    await click(sel(tr, 'button[data-act="offer"]'));
    expect(r.sent).toEqual([{ type: 'offerResign', player: e.id, terms: { years: e.ask.years, capHit: e.ask.capHit } }]);
    // His answer: signed with the terms, or a counter; either way the row says so.
    const after = r.contracts().expiring.find((x) => x.id === e.id)!;
    const tr2 = rowOf(root, e.id);
    if (after.signed !== null) expect(tr2.textContent).toContain('Signed');
    else expect(tr2.textContent).toContain(termsText(after.counter!));
  });

  it('the cap hit goes out in whole multiples of 25,000', async () => {
    const r = market('resign');
    const e = noTalks(r.contracts().expiring)[0]!;
    const root = await page(contractsPage, r.app);
    const tr = rowOf(root, e.id);
    pick(sel<HTMLSelectElement>(tr, 'select[aria-label="Years"]'), '2');
    const input = sel<HTMLInputElement>(tr, 'input[aria-label="Cap hit in millions"]');
    expect(input.getAttribute('step')).toBe('0.025');
    input.value = '0.8';
    await click(sel(tr, 'button[data-act="offer"]'));
    expect(r.sent[0]).toEqual({ type: 'offerResign', player: e.id, terms: { years: 2, capHit: 800_000 } });
  });

  it('a low offer is answered with a counter, shown as terms and the short word; its button fills the form', async () => {
    const r = market('resign');
    const e = noTalks(r.contracts().expiring)[0]!;
    const root = await page(contractsPage, r.app);
    let tr = rowOf(root, e.id);
    sel<HTMLInputElement>(tr, 'input[aria-label="Cap hit in millions"]').value = String(Math.max(0.8, Math.round((e.ask.capHit / 2e6) * 40) / 40));
    await click(sel(tr, 'button[data-act="offer"]'));
    const after = r.contracts().expiring.find((x) => x.id === e.id)!;
    expect(after.counter).not.toBeNull();
    tr = rowOf(root, e.id);
    const label = sel(tr, '.counter');
    expect(label.textContent).toContain(termsText(after.counter!));
    expect(label.textContent).toMatch(/More money|Longer term|Shorter term/);
    await click(sel(tr, 'button[data-act="take-counter"]'));
    tr = rowOf(root, e.id);
    expect(Number(sel<HTMLInputElement>(tr, 'input[aria-label="Cap hit in millions"]').value) * 1e6).toBe(after.counter!.capHit);
    expect(sel<HTMLSelectElement>(tr, 'select[aria-label="Years"]').value).toBe(String(after.counter!.years));
  });

  it('a restricted man has a Qualify switch that sends qualify', async () => {
    const r = market('resign');
    const e = r.contracts().expiring.find((x) => x.status === 'RFA' && x.signed === null && x.qualified !== null);
    expect(e).toBeDefined();
    const root = await page(contractsPage, r.app);
    const sw = sel<HTMLButtonElement>(rowOf(root, e!.id), 'button[data-act="qualify"]');
    expect(sw.getAttribute('aria-pressed')).toBe(String(e!.qualified));
    await click(sw);
    expect(r.sent).toEqual([{ type: 'qualify', player: e!.id, on: !e!.qualified }]);
    expect(r.contracts().expiring.find((x) => x.id === e!.id)!.qualified).toBe(!e!.qualified);
  });

  it.each([['', 'empty'], ['-1', 'negative'], ['abc', 'not a number']])('a cap hit that is %j (%s) is not sent: the label says so', async (value) => {
    const r = market('resign');
    const e = noTalks(r.contracts().expiring)[0]!;
    const root = await page(contractsPage, r.app);
    const tr = rowOf(root, e.id);
    sel<HTMLInputElement>(tr, 'input[aria-label="Cap hit in millions"]').value = value;
    await click(sel(tr, 'button[data-act="offer"]'));
    expect(r.sent).toEqual([]);
    const warn = sel(tr, '.offer-warn');
    expect(warn.hidden).toBe(false);
    expect(warn.textContent).toBe('Enter a cap hit');
  });

  it('more decimals than the step round to the nearest $25,000', async () => {
    const r = market('resign');
    const e = noTalks(r.contracts().expiring)[0]!;
    const root = await page(contractsPage, r.app);
    const tr = rowOf(root, e.id);
    sel<HTMLInputElement>(tr, 'input[aria-label="Cap hit in millions"]').value = '6.5123';
    await click(sel(tr, 'button[data-act="offer"]'));
    expect((r.sent[0] as { terms: { capHit: number } }).terms.capHit).toBe(6_500_000);
    expect(rowOf(root, e.id).querySelector('.offer-warn')?.hasAttribute('hidden') ?? true).toBe(true);
  });

  it('"Buy out" shows the cost; only "Confirm" sends buyOut; "Cancel" leaves it', async () => {
    const r = market('resign');
    const row = r.contracts().rows[0]!;
    const root = await page(contractsPage, r.app);
    const tr = rowOf(root, row.id);
    await click(sel(tr, 'button[data-act="buyout"]'));
    const box = sel(root, '.buyout');
    expect(box.textContent).toMatch(/\$[\d.]+M a season through \d{4}-\d\d/);
    expect(r.sent).toEqual([]);
    await click(sel(box, 'button[data-act="cancel"]'));
    expect(root.querySelector('.buyout')).toBeNull();
    expect(r.sent).toEqual([]);
    await click(sel(rowOf(root, row.id), 'button[data-act="buyout"]'));
    await click(sel(root, '.buyout button[data-act="confirm"]'));
    expect(r.sent).toEqual([{ type: 'buyOut', player: row.id }]);
    expect(root.textContent).toContain('Dead money');
    expect(r.contracts().dead.length).toBe(1);
  });

  it('"Auto contracts" sends autoContracts', async () => {
    const r = market('resign');
    const root = await page(contractsPage, r.app);
    const sw = sel<HTMLButtonElement>(root, 'button[data-act="auto"]');
    expect(sw.getAttribute('aria-pressed')).toBe('false');
    await click(sw);
    expect(r.sent).toEqual([{ type: 'autoContracts', on: true }]);
  });

  it('"Open free agency" sends marketNext and goes to the Free agents page', async () => {
    const r = market('resign');
    const root = await page(contractsPage, r.app);
    await click(sel(root, 'button[data-act="open-fa"]'));
    expect(r.sent).toEqual([{ type: 'marketNext' }]);
    expect(r.went).toEqual(['#/free-agents']);
  });

  it('the contracts table has the five seasons and a foot row of totals', async () => {
    const r = market('resign');
    const v = r.contracts();
    const root = await page(contractsPage, r.app);
    const heads = [...root.querySelectorAll('table.contracts thead th')].map((t) => t.textContent);
    for (const s of v.seasons) expect(heads.join('|')).toContain(s);
    expect(sel(root, 'table.contracts tfoot').textContent).toContain(capM(v.totals[0]!, 1));
  });
});

describe('the problems labels', () => {
  it('show only once the summer is done, one for each problem', async () => {
    const r = market('fa');
    r.call({ type: 'marketSim' });
    const v = r.contracts();
    expect(v.step).toBe('done');
    const root = await page(contractsPage, r.app);
    expect(root.querySelectorAll('.problem').length).toBe(v.problems.length);
  });
});

describe('the Contracts page outside the window', () => {
  it('in free agency there are no offer forms but on kept restricted men, and no Open free agency', async () => {
    const r = market('fa');
    const root = await page(contractsPage, r.app);
    expect(root.querySelectorAll('button[data-act="offer"]').length).toBe(r.contracts().expiring.filter((e) => e.signed === null).length);
    expect(root.querySelector('button[data-act="open-fa"]')).toBeNull();
  });
  it('a kept restricted man has the Offer control in free agency, sends offerResign, and has no Qualify switch', async () => {
    const r = market('fa');
    const kept = r.contracts().expiring.filter((e) => e.signed === null);
    expect(kept.length).toBeGreaterThan(0);
    expect(kept.every((e) => e.status === 'RFA')).toBe(true);
    const root = await page(contractsPage, r.app);
    expect(root.querySelectorAll('button[data-act="offer"]').length).toBe(kept.length);
    expect(root.querySelector('button[data-act="qualify"]')).toBeNull();
    const e = kept[0]!;
    await click(sel(rowOf(root, e.id), 'button[data-act="offer"]'));
    expect(r.sent.at(-1)).toMatchObject({ type: 'offerResign', player: e.id });
  });
  it('a re-signed man\'s Last cell is a dash, not the new deal', async () => {
    const r = market('resign');
    const e = noTalks(r.contracts().expiring).find((x) => x.status === 'UFA')!;
    const root = await page(contractsPage, r.app);
    await click(sel(rowOf(root, e.id), 'button[data-act="offer"]'));
    const after = r.contracts().expiring.find((x) => x.id === e.id)!;
    expect(after.signed).not.toBeNull();
    expect(after.lastHit).toBeNull();
    const cells = [...rowOf(root, e.id).querySelectorAll('td')].map((td) => td.textContent);
    expect(cells).toContain('—');
    expect(cells).not.toContain(capM(after.signed!.capHit));
  });
  it('a refusal shows as a label in the page and clears on the next action', async () => {
    const r = market('resign');
    const root = await page(contractsPage, r.app);
    // Qualify nobody, offer a man more than the cap allows: any refused command shows its words.
    const e = noTalks(r.contracts().expiring)[0]!;
    const tr = rowOf(root, e.id);
    sel<HTMLInputElement>(tr, 'input[aria-label="Cap hit in millions"]').value = '99';
    await click(sel(tr, 'button[data-act="offer"]'));
    const note = sel(root, '.refusal');
    expect(note).not.toBeNull();
    expect(note.textContent!.length).toBeGreaterThan(0);
    await click(sel(root, 'button[data-act="auto"]'));
    expect(root.querySelector('.refusal')).toBeNull();
  });
});
