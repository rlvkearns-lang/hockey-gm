import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { clauseBadge, endBadge } from './badges';
import { contractsPage } from './contracts';
import { freeAgentsPage } from './free-agents';
import { playerPage } from './player';
import { capM } from '../format';
import { page } from './test-rig';
import { market } from './market-rig';
import type { ContractRow, ContractsView, PlayerView } from '../protocol';

const css = (): string => readFileSync(resolve('index.html'), 'utf8');
const texts = (els: Iterable<Element>): string[] => [...els].map((e) => e.textContent ?? '');

/** The Contracts page over a view with made-up rows, dead money and totals. */
async function stub(mutate: (v: ContractsView) => ContractsView) {
  const r = market('resign');
  const real = r.contracts();
  const v = mutate(real);
  (r.app.client as unknown as { get: (x: unknown) => Promise<unknown> }).get = async (view) => ((view as { kind: string }).kind === 'contracts' ? v : r.call({ type: 'get', view } as never));
  const root = await page(contractsPage, r.app);
  return { r, v, root };
}
const rowEl = (root: HTMLElement, id: string) => root.querySelector(`table.contracts tr[data-id="${id}"]`) as HTMLElement;

describe('the boxes', () => {
  it('a UFA box is red and an RFA box amber', () => {
    const u = endBadge('UFA');
    const f = endBadge('RFA');
    expect(u.className).toBe('bx bx-ufa');
    expect(u.textContent).toBe('UFA');
    expect(f.className).toBe('bx bx-rfa');
    expect(f.textContent).toBe('RFA');
    const c = css();
    expect(c).toMatch(/\.bx-ufa \{[^}]*var\(--loss\)/);
    expect(c).toMatch(/\.bx-rfa \{[^}]*var\(--accent\)/);
    expect(c).toMatch(/\.bx \{[^}]*border-radius: 3px/);
  });

  it('clause badges by kind, none for no clause', () => {
    expect(clauseBadge(null)).toBeNull();
    expect(clauseBadge('NMC')!.className).toBe('bx bx-nmc');
    expect(clauseBadge('NTC')!.className).toBe('bx bx-ntc');
    expect(clauseBadge('M-NTC')!.className).toBe('bx bx-mod');
    expect(clauseBadge('M-NMC')!.className).toBe('bx bx-mod');
    expect(clauseBadge('M-NTC')!.textContent).toBe('M-NTC');
    const c = css();
    expect(c).toMatch(/\.bx-nmc \{[^}]*var\(--loss\)/);
    expect(c).toMatch(/\.bx-ntc \{[^}]*var\(--accent\)/);
    expect(c).toMatch(/\.bx-mod \{[^}]*var\(--win\)/);
  });
});

describe('the Contracts table', () => {
  it('a row has a cell per season, the box in the season after the deal ends, and nothing after', async () => {
    const r = market('resign');
    const first = r.contracts().rows[0]!;
    const rows: ContractRow[] = [
      { ...first, id: 'a', hits: [3_000_000, 3_000_000, null, null, null], expiry: 'UFA', clause: 'NTC' },
      { ...first, id: 'b', hits: [1_000_000, null, null, null, null], expiry: 'RFA', clause: null },
      { ...first, id: 'c', hits: [4_000_000, 4_000_000, 4_000_000, 4_000_000, 4_000_000], expiry: 'UFA', clause: 'M-NMC' },
    ];
    const { v, root } = await stub((x) => ({ ...x, rows, totals: [0, 0, 0, 0, 0] }));
    const heads = texts(root.querySelectorAll('table.contracts thead th')).map((t) => t.trim());
    expect(heads.slice(0, 6)).toEqual(['POS', 'NAME', 'POT', 'OVR', 'AGE', 'CLAUSE']);
    expect(heads.slice(6, 11)).toEqual(v.seasons);
    const cells = (id: string) => [...rowEl(root, id).querySelectorAll('td')].slice(6, 11);
    const a = cells('a');
    expect(a).toHaveLength(5);
    expect(a[0]!.textContent).toBe('$3.0M');
    expect(a[1]!.textContent).toBe('$3.0M');
    expect(a[2]!.querySelector('.bx-ufa')).not.toBeNull();
    expect(a[3]!.textContent).toBe('');
    expect(a[4]!.textContent).toBe('');
    const b = cells('b');
    expect(b[1]!.querySelector('.bx-rfa')).not.toBeNull();
    expect(b.slice(2).every((c) => c.textContent === '')).toBe(true);
    // A deal that runs past the five seasons has no box.
    expect(rowEl(root, 'c').querySelector('.bx-ufa, .bx-rfa')).toBeNull();
    // The clause column.
    expect(rowEl(root, 'a').querySelector('td .bx-ntc')).not.toBeNull();
    expect(rowEl(root, 'b').querySelector('.bx-ntc, .bx-nmc, .bx-mod')).toBeNull();
    expect(rowEl(root, 'c').querySelector('td .bx-mod')!.textContent).toBe('M-NMC');
  });

  it('a row holds position, name, stars, overall and age', async () => {
    const r = market('resign');
    const row = r.contracts().rows[0]!;
    const { root } = await stub((x) => x);
    const tds = [...rowEl(root, row.id).querySelectorAll('td')];
    expect(tds[0]!.textContent).toBe(row.position);
    expect(tds[1]!.textContent).toBe(row.name);
    expect(tds[3]!.textContent).toBe(String(row.overall));
    expect(tds[4]!.textContent).toBe(String(row.age));
    if (row.potential !== null) expect(tds[2]!.querySelector('.stars')).not.toBeNull();
  });

  it('the total row sums each season with dead money in it', async () => {
    const { v, root } = await stub((x) => ({
      ...x, dead: [{ name: 'Gone Man', kept: false, hits: [500_000, 500_000, null, null, null] }, { name: 'Kept Man', kept: true, hits: [250_000, null, null, null, null] }],
      totals: x.seasons.map((_, i) => x.rows.reduce((a, q) => a + (q.hits[i] ?? 0), 0) + (i === 0 ? 750_000 : i === 1 ? 500_000 : 0)),
    }));
    const foot = [...root.querySelectorAll('table.contracts tfoot td')].map((t) => t.textContent);
    expect(root.querySelector('table.contracts tfoot th')!.textContent).toBe('Total');
    // The figures are the rows' hits plus the dead and kept hits written out here (500,000 + 250,000 and 500,000), not read back from the stub's totals.
    const rowsIn = (i: number) => v.rows.reduce((a, q) => a + (q.hits[i] ?? 0), 0);
    expect(foot).toContain(capM(rowsIn(0) + 750_000, 1));
    expect(foot).toContain(capM(rowsIn(1) + 500_000, 1));
  });

  it('the view totals include dead money', () => {
    const r = market('resign');
    const row = r.contracts().rows[0]!;
    r.call({ type: 'buyOut', player: row.id } as never);
    const v = r.contracts();
    expect(v.dead).toHaveLength(1);
    expect(v.dead[0]!.kept).toBe(false);
    expect(v.dead[0]!.name).toBe(row.name);
    v.seasons.forEach((_, i) => expect(v.totals[i]).toBe(v.rows.reduce((a, q) => a + (q.hits[i] ?? 0), 0) + v.dead.reduce((a, d) => a + (d.hits[i] ?? 0), 0)));
    expect(v.dead[0]!.hits[0]).not.toBeNull();
  });

  it('dead money and kept salary rows are labelled', async () => {
    const { root } = await stub((x) => ({
      ...x, dead: [{ name: 'Gone Man', kept: false, hits: [500_000, 500_000, null, null, null] }, { name: 'Kept Man', kept: true, hits: [250_000, null, null, null, null] }],
    }));
    const dead = [...root.querySelectorAll('table.contracts tr.dead-row')] as HTMLElement[];
    expect(dead).toHaveLength(2);
    expect(dead[0]!.querySelector('td')!.textContent).toBe('Buy-out');
    expect(dead[1]!.querySelector('td')!.textContent).toBe('Kept');
    expect(dead[0]!.textContent).toContain('Gone Man');
    expect(dead[0]!.textContent).toContain('$0.5M');
    expect(dead[1]!.textContent).toContain('Kept Man');
    // Dead money rows sit after the players and before the total.
    const all = [...root.querySelectorAll('table.contracts tr')];
    expect(all.indexOf(dead[0]!)).toBeGreaterThan(all.map((t) => t.hasAttribute("data-id")).lastIndexOf(true));
    expect(all.indexOf(dead[1]!)).toBeLessThan(all.indexOf(root.querySelector('table.contracts tr.total-row')!));
    expect(root.querySelector('table.dead-tbl')).toBeNull();
  });

  it('the Buy out button stays on a player row', async () => {
    const { root, v } = await stub((x) => x);
    expect(rowEl(root, v.rows[0]!.id).querySelector('button[data-act="buyout"]')).not.toBeNull();
  });
});

describe('the boxes in the other lists', () => {
  it('the free-agent table and the expiring list use the boxes', async () => {
    const r = market('resign');
    const root = await page(contractsPage, r.app);
    const open = r.contracts().expiring;
    expect(open.length).toBeGreaterThan(0);
    for (const e of open) {
      const tr = root.querySelector(`table.expiring tr[data-id="${e.id}"]`)!;
      const box = tr.querySelector('.bx')!;
      expect(box.textContent).toBe(e.status);
      expect(box.classList.contains(e.status === 'UFA' ? 'bx-ufa' : 'bx-rfa')).toBe(true);
    }
    const f = market('fa');
    const pool = f.pool();
    const fa = await page(freeAgentsPage, f.app);
    const trs = [...fa.querySelectorAll('table.fa tbody tr')];
    expect(trs.length).toBe(pool.rows.length);
    expect(trs.every((t) => t.querySelector('.bx.bx-ufa') !== null)).toBe(true);
  });

  it('the player page\'s contract line ends with the boxes', async () => {
    const r = market('resign');
    const row = r.contracts().rows.find((x) => x.clause !== null) ?? r.contracts().rows[0]!;
    const view = r.call<PlayerView>({ type: 'get', view: { kind: 'player', id: row.id } } as never);
    const withClause: PlayerView = { ...view, contract: { ...view.contract!, clause: 'NTC', expiry: 'RFA' } };
    (r.app.client as unknown as { get: (x: unknown) => Promise<unknown> }).get = async () => withClause;
    const root = await page(playerPage, r.app, [row.id]);
    const line = root.querySelector('.contract .kvs')!;
    const last = [...line.children].slice(-1)[0] as HTMLElement;
    const boxes = [...last.querySelectorAll('.bx')];
    expect(boxes.map((b) => b.textContent)).toEqual(['RFA', 'NTC']);
    const none: PlayerView = { ...view, contract: { ...view.contract!, clause: null, expiry: 'UFA' } };
    (r.app.client as unknown as { get: (x: unknown) => Promise<unknown> }).get = async () => none;
    const root2 = await page(playerPage, r.app, [row.id]);
    const last2 = [...root2.querySelector('.contract .kvs')!.children].slice(-1)[0] as HTMLElement;
    expect([...last2.querySelectorAll('.bx')].map((b) => b.textContent)).toEqual(['UFA']);
  });
});

describe('at 390 wide', () => {
  it('the season columns scroll inside the table at 390', async () => {
    const r = market('resign');
    const root = await page(contractsPage, r.app);
    const table = root.querySelector('table.contracts')!;
    const wrap = table.closest('.table-wrap');
    expect(wrap).not.toBeNull();
    const c = css();
    expect(c).toMatch(/\.table-wrap \{[^}]*overflow-x: auto/);
    // The page itself never scrolls sideways, and POS and NAME stay put while the seasons scroll.
    expect(c).toMatch(/body \{[^}]*overflow-x: hidden/);
    expect(c).toMatch(/@media \(max-width: 900px\)[^]*table\.data \.stick\.stick-name \{ position: sticky/);
    expect(wrap!.querySelector('th.stick-name')).not.toBeNull();
    expect(wrap!.querySelectorAll('th.stick').length).toBe(2);
  });
});
