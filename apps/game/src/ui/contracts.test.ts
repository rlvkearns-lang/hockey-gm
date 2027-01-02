import { describe, expect, it } from 'vitest';
import { contractsPage } from './contracts';
import { capM, termsText } from '../format';
import { click, page, pick } from './test-rig';
import { market } from './market-rig';
import type { ExpiringRow } from '../protocol';
import { needOf, preferredYears } from '@hockey/league';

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
    for (let i = 0; i < 4; i++) r.call({ type: 'marketNext' });
    const root = await page(contractsPage, r.app);
    await click(sel(root, 'button[data-act="open-fa"]'));
    expect(r.sent).toEqual([{ type: 'marketNext' }]);
    expect(r.went).toEqual(['#/free-agents']);
  });

  it('keeps payroll details and both sort orders when a re-signing action redraws the page', async () => {
    const r = market('resign');
    const root = await page(contractsPage, r.app);
    await click(sel(root, '.pay-heading button'));
    await click(sel(root, 'table.contracts [data-key="s3"] button'));
    await click(sel(root, 'table.expiring [data-key="age"] button'));
    await click(sel(root, 'button[data-act="auto"]'));
    expect(sel(root, '.pay-heading button').getAttribute('aria-pressed')).toBe('true');
    expect(sel(root, 'table.contracts [aria-sort]').dataset.key).toBe('s3');
    expect(sel(root, 'table.expiring [aria-sort]').dataset.key).toBe('age');
    expect(root.querySelectorAll('table.contracts thead .pay-year')).toHaveLength(5);
    expect(root.querySelectorAll('table.contracts thead .pay-detail')).toHaveLength(4);
    expect(r.sent).toEqual([{ type: 'autoContracts', on: true }]);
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

const open0 = (r: ReturnType<typeof market>) => r.contracts().expiring.filter((x) => x.signed === null);
const all = (root: ParentNode, q: string) => [...root.querySelectorAll<HTMLButtonElement>(q)];

describe('the re-signing days and the talk on the Contracts page', () => {
  it('the step button is Next day until the last day, then Open free agency', async () => {
    const r = market('resign');
    const root = await page(contractsPage, r.app);
    for (let day = 1; day <= 4; day++) {
      expect(sel(root, '.draft-bar').textContent).toContain(`Re-signing · Day ${day} of 5`);
      expect(root.querySelector('button[data-act="open-fa"]')).toBeNull();
      const b = sel(root, 'button[data-act="resign-next"]');
      expect(b.textContent).toBe('Next day');
      await click(b);
      expect(r.sent.at(-1)).toEqual({ type: 'marketNext' });
      expect(r.went).toEqual([]);
    }
    expect(sel(root, '.draft-bar').textContent).toContain('Re-signing · Day 5 of 5');
    expect(root.querySelector('button[data-act="resign-next"]')).toBeNull();
    const last = sel(root, 'button[data-act="open-fa"]');
    expect(last.textContent).toBe('Open free agency');
    await click(last);
    expect(r.went).toEqual(['#/free-agents']);
    expect(r.sum().summer).toBe('fa');
  });

  it('a row shows his mood as one word, "?" for the wants before he is asked, and no sentences', async () => {
    const r = market('resign');
    const e = open0(r)[0]!;
    const root = await page(contractsPage, r.app);
    const tr = rowOf(root, e.id);
    expect(sel(tr, '.mood').textContent).toBe(e.mood);
    expect(sel(tr, '.wants').textContent).toBe('?');
    expect(root.textContent).not.toMatch(/\bclubs?\b/i);
    expect(root.querySelector('form')).toBeNull();
    // Cold and cool use the low colour class, warm and keen the high one, open neither.
    for (const x of open0(r)) {
      const m = sel(rowOf(root, x.id), '.mood');
      expect(m.classList.contains('mood-low')).toBe(x.mood === 'Cold' || x.mood === 'Cool');
      expect(m.classList.contains('mood-high')).toBe(x.mood === 'Warm' || x.mood === 'Keen');
    }
  });

  it('the talk control lists what can be said and greys what was said', async () => {
    const r = market('resign');
    const e = open0(r)[0]!;
    const root = await page(contractsPage, r.app);
    let tr = rowOf(root, e.id);
    expect(root.querySelector('button[data-act="say-wants"]')).toBeNull();
    await click(sel(tr, 'button[data-act="talk"]'));
    const panel = sel(root, 'tr.talk-row');
    expect(all(panel, 'button').map((b) => [b.dataset.act, b.textContent, b.disabled])).toEqual([
      ['say-wants', 'What matters', false], ['say-direction', 'Our direction', false], ['say-stay', 'Stay for less', false], ['say-last', 'Last offer', true]]);
    await click(sel(panel, 'button[data-act="say-wants"]'));
    expect(r.sent.at(-1)).toEqual({ type: 'talkResign', player: e.id, say: 'wants' });
    // The row is drawn again from the reply: his wants show, what was said is grey, and nothing more can be said today.
    tr = rowOf(root, e.id);
    const after = r.contracts().expiring.find((x) => x.id === e.id)!;
    expect([...tr.querySelectorAll('.wants .chip-want')].map((c) => c.textContent)).toEqual([...after.wants!, `${after.prefer} yrs`].map((x) => x.replace(/^1 yrs$/, '1 yr')));
    const panel2 = sel(root, 'tr.talk-row');
    expect(all(panel2, 'button').every((b) => b.disabled)).toBe(true);
  });

  it('the offer form stays in the row; Talk only shows or hides the panel under the man, and a sort keeps it open', async () => {
    const r = market('resign');
    const e = open0(r)[0]!;
    const root = await page(contractsPage, r.app);
    expect(sel(rowOf(root, e.id), '.offer-wrap').hidden).toBe(false);
    await click(sel(rowOf(root, e.id), 'button[data-act="talk"]'));
    expect(sel(rowOf(root, e.id), '.offer-wrap').hidden).toBe(false);
    expect(rowOf(root, e.id).nextElementSibling!.classList.contains('talk-row')).toBe(true);
    // Sorting rebuilds the rows: the panel is still under his row, the form still there.
    const head = [...root.querySelectorAll<HTMLElement>('table.expiring thead button')].find((b) => b.textContent === 'Age')!;
    await click(head);
    expect(root.querySelectorAll('tr.talk-row')).toHaveLength(1);
    expect(rowOf(root, e.id).nextElementSibling!.classList.contains('talk-row')).toBe(true);
    expect(sel(rowOf(root, e.id), '.offer-wrap').hidden).toBe(false);
    await click(sel(rowOf(root, e.id), 'button[data-act="talk"]'));
    expect(root.querySelector('tr.talk-row')).toBeNull();
  });

  it('the clause choice lists only what the man may be offered, and is absent for a young man', async () => {
    const r = market('resign');
    // A man too cold to talk about a deal has no form at all.
    const rows = open0(r).filter((x) => x.closed === null);
    const root = await page(contractsPage, r.app);
    for (const e of rows) {
      const c = rowOf(root, e.id).querySelector<HTMLSelectElement>('select[aria-label="Clause"]');
      if (e.clauses.length === 0) expect(c).toBeNull();
      else expect([...c!.options].map((o) => o.textContent)).toEqual(['No clause', ...[5, 8, 10, 12, 15, 20].map((n) => `${n}-team list`), 'No-trade', 'No-move']);
    }
    expect(rows.some((e) => e.clauses.length > 0)).toBe(true);
    expect(rows.some((e) => e.clauses.length === 0)).toBe(true);
  });

  it('an offer with a clause sends the clause and signs him with it', async () => {
    const r = market('resign');
    const e = open0(r).find((x) => x.clauses.includes('NTC') && x.status === 'UFA')!;
    const root = await page(contractsPage, r.app);
    const tr = rowOf(root, e.id);
    const c = sel<HTMLSelectElement>(tr, 'select[aria-label="Clause"]');
    pick(c, 'NTC');
    await click(sel(tr, 'button[data-act="offer"]'));
    expect(r.sent.at(-1)).toEqual({ type: 'offerResign', player: e.id, terms: e.ask, clause: { kind: 'NTC' } });
    expect(rowOf(root, e.id).textContent).toContain('Signed');
    // The clause is a box in the signed answer, not plain text.
    expect(sel(rowOf(root, e.id), '.answer.signed .bx.bx-ntc').textContent).toBe('NTC');
    expect(sel(rowOf(root, e.id), '.answer.signed').textContent).not.toContain('· NTC');
    const st = r.handler.state()!;
    expect(st.clubs.find((x) => x.id === st.userClub)!.players.find((p) => p.id === e.id)!.contract!.clause).toBe('NTC');
  });

  it('a list for part of the deal goes out as chosen; the seasons follow the length of the deal', async () => {
    const r = market('resign');
    const e = open0(r).find((x) => x.clauses.includes('M-NTC') && x.status === 'UFA')!;
    const root = await page(contractsPage, r.app);
    const tr = rowOf(root, e.id), clause = sel<HTMLSelectElement>(tr, 'select[aria-label="Clause"]'), cover = sel<HTMLSelectElement>(tr, 'select[aria-label="Seasons with the clause"]');
    expect(cover.classList.contains('off')).toBe(true);
    pick(clause, 'M-NTC:12');
    expect(cover.classList.contains('off')).toBe(false);
    pick(sel<HTMLSelectElement>(tr, 'select[aria-label="Years"]'), '4');
    expect([...cover.options].map((o) => o.textContent)).toEqual(['All 4 years', 'First 3 years', 'First 2 years', 'First year']);
    pick(cover, '3');
    pick(sel<HTMLSelectElement>(tr, 'select[aria-label="Years"]'), '2');
    expect(cover.value).toBe('');
    pick(sel<HTMLSelectElement>(tr, 'select[aria-label="Years"]'), '4');
    pick(cover, '2');
    await click(sel(tr, 'button[data-act="offer"]'));
    expect(r.sent.at(-1)).toMatchObject({ type: 'offerResign', player: e.id, clause: { kind: 'M-NTC', list: 12, years: 2 } });
  });

  it('a thinking offer with a clause shows the clause as a box', async () => {
    const r = market('resign');
    const st = r.handler.state()!;
    const e = open0(r).find((x) => x.clauses.includes('NTC') && x.status === 'UFA')!;
    const man = st.clubs.find((c) => c.id === st.userClub)!.players.find((p) => p.id === e.id)!;
    const terms = { years: preferredYears(man, st), capHit: Math.floor((needOf(st, man, 'NTC') * 0.97) / 25_000) * 25_000 };
    r.call({ type: 'offerResign', player: e.id, terms, clause: 'NTC' } as never);
    const root = await page(contractsPage, r.app);
    const ans = sel(rowOf(root, e.id), '.answer.thinking');
    expect(ans.textContent).toContain('Thinking');
    expect(sel(ans, '.bx.bx-ntc').textContent).toBe('NTC');
    expect(ans.textContent).not.toContain('· NTC');
  });

  it('a thinking row shows the terms and cannot be offered again today', async () => {
    const r = market('resign');
    const st = r.handler.state()!;
    const e = open0(r)[0]!;
    const man = st.clubs.find((c) => c.id === st.userClub)!.players.find((p) => p.id === e.id)!;
    const terms = { years: preferredYears(man, st), capHit: Math.floor((needOf(st, man) * 0.97) / 25_000) * 25_000 };
    r.call({ type: 'offerResign', player: e.id, terms } as never);
    const root = await page(contractsPage, r.app);
    const tr = rowOf(root, e.id);
    expect(sel(tr, '.answer').textContent).toContain('Thinking');
    expect(sel(tr, '.answer').textContent).toContain(termsText(terms));
    expect(sel<HTMLButtonElement>(tr, 'button[data-act="offer"]').disabled).toBe(true);
    expect(tr.querySelector('.counter')).toBeNull();
  });

  it('a man who broke off reads Will not talk with no terms; one who needs a day reads Will not talk today', async () => {
    const r = market('resign');
    const [a] = open0(r);
    r.call({ type: 'offerResign', player: a!.id, terms: { years: a!.ask.years, capHit: Math.floor((a!.ask.capHit * 0.8) / 25_000) * 25_000 } } as never);
    r.call({ type: 'marketNext' });
    r.call({ type: 'talkResign', player: a!.id, say: 'last' } as never);
    const v = r.contracts();
    expect(v.expiring.find((x) => x.id === a!.id)!.closed).toBe('fa');
    const root = await page(contractsPage, r.app);
    const tr = rowOf(root, a!.id);
    expect(sel(tr, '.answer').textContent).toBe('Will not talk');
    expect(tr.querySelector('button[data-act="offer"]')).toBeNull();
    expect(tr.querySelector('.counter')).toBeNull();
    expect(sel<HTMLButtonElement>(tr, 'button[data-act="talk"]').disabled).toBe(true);
  });

  it('a man who wants money and was asked to stay for less reads Will not talk today, with no terms and no controls', async () => {
    const r = market('resign');
    for (const e of open0(r)) r.call({ type: 'talkResign', player: e.id, say: 'stay' } as never);
    r.call({ type: 'marketNext' });
    const today = open0(r).filter((x) => x.closed === 'today');
    expect(today.length).toBeGreaterThan(0);
    const root = await page(contractsPage, r.app);
    const tr = rowOf(root, today[0]!.id);
    expect(sel(tr, '.answer').textContent).toBe('Will not talk today');
    expect(tr.querySelector('button[data-act="offer"]')).toBeNull();
    expect(tr.querySelector('.counter')).toBeNull();
  });

  it('Signed around the league lists other teams\' re-signings with their day, hidden when empty', async () => {
    const r = market('resign');
    let root = await page(contractsPage, r.app);
    expect(root.textContent).not.toContain('Signed around the league');
    for (let i = 0; i < 3; i++) r.call({ type: 'marketNext' });
    root = await page(contractsPage, r.app);
    const sec = [...root.querySelectorAll('section.panel')].find((x) => x.querySelector('h2')!.textContent!.startsWith('Signed around the league'))!;
    const list = r.contracts().signedLeague;
    expect(list.length).toBeGreaterThan(0);
    const rowsOf = [...sec.querySelectorAll('tbody tr')];
    expect(rowsOf).toHaveLength(Math.min(30, list.length));
    expect(rowsOf[0]!.textContent).toContain(list[0]!.name);
    expect(rowsOf[0]!.textContent).toContain(`${list[0]!.day}`);
    expect(rowsOf[0]!.querySelector('.chip')).not.toBeNull();
  });

  it('with Auto contracts on, the Talk and offer controls are disabled', async () => {
    const r = market('resign');
    const e = open0(r)[0]!;
    r.call({ type: 'autoContracts', on: true });
    const root = await page(contractsPage, r.app);
    const tr = rowOf(root, e.id);
    expect(sel<HTMLButtonElement>(tr, 'button[data-act="talk"]').disabled).toBe(true);
    expect(sel<HTMLButtonElement>(tr, 'button[data-act="offer"]').disabled).toBe(true);
  });

  it('in free agency a kept man has no Talk control, no mood and no wants', async () => {
    const r = market('fa');
    const root = await page(contractsPage, r.app);
    expect(root.querySelector('button[data-act="talk"]')).toBeNull();
    expect(root.querySelector('.mood')).toBeNull();
    expect(root.querySelector('.wants')).toBeNull();
    expect(root.textContent).not.toContain('Signed around the league');
  });
});

it('measures cap usage from available space and keeps the overage visible', async () => {
  const { capMeter } = await import('./cap-meter');
  const normal = capMeter(100_000_000, 6_500_000);
  expect(normal.querySelector('[role=meter]')!.getAttribute('aria-valuenow')).toBe('93.5');
  expect(normal.textContent).toContain('$6.5M free');
  const over = capMeter(100_000_000, -1_500_000);
  expect(over.querySelector<HTMLElement>('.cap-track span')!.style.width).toBe('100%');
  expect(over.textContent).toContain('$1.5M over');
  expect(capMeter(100_000_000, 0).textContent).toContain('At limit');
});
