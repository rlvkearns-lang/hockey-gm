/** The Scouting table: RK, OUR, PLAYER, POS, TYPE, CEILING, RANGE, SEEN, COMP; stars coloured by how sure; the type in three letters; sorting by our scouts' rank. */
import { beforeAll, describe, expect, it } from 'vitest';
import type { DraftBoardView, ProspectPanelView } from '../protocol';
import { typeAbbr } from '../type-abbr';
import { draftPage } from './draft';
import { compShort, forgetSelections } from './prospects';
import { rosterPage } from './roster';
import { click, open, page, pick, rows, saves, select } from './test-rig';

let midSeason = '', closed = '';
beforeAll(() => { ({ midSeason, closed } = saves()); }, 120000);

const idOf = (tr: HTMLElement): string => tr.dataset.id!;
const ids = (root: HTMLElement): string[] => rows(root).map(idOf);
const sortBy = (root: HTMLElement, key: string) => (root.querySelector(`th[data-key="${key}"] button`) as HTMLButtonElement).click();
const board = (o: ReturnType<typeof open>) => o.call<DraftBoardView>({ type: 'get', view: { kind: 'draftBoard' } });

describe('the Scouting table', () => {
  it('has RK, OUR, PLAYER, POS, TYPE, CEILING, RANGE, SEEN, COMP; the Stats view keeps its columns and shows the league\'s name beside its grade', async () => {
    const o = open(midSeason);
    const root = await page(draftPage, o.app);
    expect([...root.querySelectorAll('thead th')].map((t) => t.querySelector('button.sort')?.getAttribute('aria-label') ?? t.textContent)).toEqual(['Rk', 'Our', 'Player', 'Pos', 'Type', 'Ceiling', 'Gem / Bust', 'Range', 'Seen', 'Comp']);
    await click(root.querySelector('button[data-view="stats"]')!);
    expect([...root.querySelectorAll('thead th')].map((t) => t.textContent)).toEqual(['Rk', 'Player', 'Pos', 'Type', 'Lg', 'Level', 'GP', 'G', 'A', 'P', 'S', '+/−', 'PIM', 'P/GP', 'SV%']);
    const tr = rows(root)[0]!;
    expect(tr.querySelector('td.c-lg')!.nextElementSibling!.classList.contains('c-gr')).toBe(true);
    expect(tr.querySelector('td.c-lg')!.textContent).toBe(board(o).rows[0]!.league);
    // The League filter stays above the table for both views.
    expect(select(root, 'League')).not.toBeNull();
    await click(root.querySelector('button[data-view="scouting"]')!);
  });
  it('a scouted man with enough viewings has his comp in the row and the cell; an unscouted man has null and a dash', async () => {
    const o = open(midSeason);
    const withComp = board(o).rows.filter((r) => r.comp !== null);
    expect(withComp.length).toBeGreaterThan(0);
    const root = await page(draftPage, o.app);
    const cellOf = (id: string) => rows(root).find((r) => r.dataset.id === id)!.querySelector('td.c-comp')!;
    for (const r of withComp.slice(0, 10)) {
      expect(r.scouted).toBe(true);
      // The list writes the short name; the cell's title has the whole one.
      expect(cellOf(r.id).textContent).toBe(compShort(r.comp!));
      expect(cellOf(r.id).getAttribute('title')).toBe(r.comp);
      // The name from his report: plain text.
      expect(o.call<ProspectPanelView>({ type: 'get', view: { kind: 'prospectPanel', id: r.id } }).report!.comp!.name).toBe(r.comp);
    }
    const none = board(o).rows.filter((r) => !r.scouted);
    expect(none.length).toBeGreaterThan(0);
    for (const r of none.slice(0, 5)) { expect(r.comp).toBeNull(); expect(cellOf(r.id).textContent).toBe('—'); }
    // A man with too few viewings for a comp has none yet.
    const few = board(o).rows.filter((r) => r.scouted && r.comp === null);
    for (const r of few.slice(0, 5)) expect(cellOf(r.id).textContent).toBe('—');
  });
  it('the stars carry the class of their sureness, the range bar the same one, and the numbers sit beside the bar', async () => {
    const o = open(midSeason);
    const root = await page(draftPage, o.app);
    const seen = new Set<string>();
    for (const r of board(o).rows.filter((x) => x.scouted)) {
      const tr = rows(root).find((x) => x.dataset.id === r.id)!;
      expect(tr.querySelector('td.c-st .stars')!.classList.contains(`pot-${r.sure}`), r.id).toBe(true);
      expect(tr.querySelector('td.c-range .rbar i')!.classList.contains(`fill-${r.sure}`), r.id).toBe(true);
      expect(tr.querySelector('td.c-range .rtxt')!.textContent).toBe(`${r.range![0]}–${r.range![1]}`);
      seen.add(r.sure!);
    }
    expect(seen.size).toBeGreaterThan(1);
    const un = rows(root).find((x) => x.querySelector('.rbar.unknown') !== null)!;
    expect(un.querySelector('td.c-st .stars')).toBeNull();
    expect(un.querySelector('td.c-st')!.textContent).toBe('?');
  });
  it('the type is three letters with the whole word as the title; the panel keeps the whole word', async () => {
    const o = open(midSeason);
    const root = await page(draftPage, o.app);
    let n = 0;
    for (const r of board(o).rows.filter((x) => x.type !== null && x.position !== 'G').slice(0, 20)) {
      const cell = rows(root).find((x) => x.dataset.id === r.id)!.querySelector('td.c-type span')!;
      expect(cell.textContent).toBe(typeAbbr(r.type!));
      expect(cell.getAttribute('title')).toBe(r.type);
      n++;
    }
    expect(n).toBeGreaterThan(5);
    const one = board(o).rows.find((x) => x.type !== null && x.position !== 'G')!;
    await click(rows(root).find((x) => x.dataset.id === one.id)!.querySelector('a.plink')!);
    expect(root.querySelector('.pp-bio')!.textContent).toContain(one.type!);
  });
});

describe('sorting by our scouts\' rank', () => {
  it('RK is the default; OUR orders by our staff\'s rank, the men without one after, in public order', async () => {
    forgetSelections();
    const o = open(midSeason);
    let root = await page(draftPage, o.app);
    const b = board(o).rows;
    expect(ids(root)).toEqual(b.map((r) => r.id));
    expect(root.querySelector('th[data-key="rank"]')!.getAttribute('aria-sort')).toBe('ascending');
    sortBy(root, 'our');
    const th = root.querySelector('th[data-key="our"]')!;
    expect(th.getAttribute('aria-sort')).toBe('ascending');
    expect(root.querySelector('th[data-key="rank"]')!.hasAttribute('aria-sort')).toBe(false);
    const ranked = b.filter((r) => r.ourRank !== null).sort((x, y) => x.ourRank! - y.ourRank!).map((r) => r.id);
    const rest = b.filter((r) => r.ourRank === null).map((r) => r.id);
    expect(rest.length).toBeGreaterThan(0);
    expect(ranked.length).toBeGreaterThan(20);
    expect(ids(root)).toEqual([...ranked, ...rest]);
    // The cell: his number, or a dash for a man not scouted.
    for (const tr of rows(root).slice(0, 5)) expect(tr.querySelector('td.c-our')!.textContent).toBe(String(b.find((r) => r.id === idOf(tr))!.ourRank));
    expect(rows(root).at(-1)!.querySelector('td.c-our')!.textContent).toBe('—');
    // Reversed: the ranked ones worst first, the unranked still last in public order.
    sortBy(root, 'our');
    expect(ids(root)).toEqual([...ranked.reverse(), ...rest]);
    // Kept while he moves around.
    root = await page(draftPage, o.app);
    expect(ids(root)).toEqual([...ranked, ...rest]);
    sortBy(root, 'rank');
    expect(ids(root)).toEqual(b.map((r) => r.id));
  });
  it('the Stats view follows the same sort; a new game puts it back to RK', async () => {
    forgetSelections();
    const o = open(midSeason);
    let root = await page(draftPage, o.app);
    const b = board(o).rows;
    sortBy(root, 'our');
    await click(root.querySelector('button[data-view="stats"]')!);
    const want = [...b.filter((r) => r.ourRank !== null).sort((x, y) => x.ourRank! - y.ourRank!), ...b.filter((r) => r.ourRank === null)].map((r) => r.id);
    expect(ids(root)).toEqual(want);
    expect(root.querySelector('thead th[data-key="our"]')).toBeNull();
    await click(root.querySelector('button[data-view="scouting"]')!);
    forgetSelections();
    root = await page(draftPage, o.app);
    expect(ids(root)).toEqual(b.map((r) => r.id));
    expect(root.querySelector('th[data-key="rank"]')!.getAttribute('aria-sort')).toBe('ascending');
    pick(select(root, 'Show'), 'all');
  });
  it('OUR does not move during the draft: it is his place in our board of the whole class', () => {
    const o = open(closed);
    o.call({ type: 'lotteryReveal', all: true });
    const before = new Map(board(o).rows.map((r) => [r.id, r.ourRank]));
    for (let i = 0; i < 3; i++) o.call({ type: 'draftSim', until: 'next' });
    expect(board(o).rows.length).toBe(before.size - 3);
    for (const r of board(o).rows) expect(r.ourRank).toBe(before.get(r.id));
  });
});

describe('a roster table that shows a type', () => {
  it('writes the Style column in three letters with the whole word as its title', async () => {
    const o = open(midSeason);
    const root = await page(rosterPage, o.app, []);
    const cells = [...root.querySelectorAll('tbody td:nth-last-child(2) span[title]')].filter((c) => c.textContent !== '');
    expect(cells.length).toBeGreaterThan(10);
    for (const c of cells) { expect(c.textContent).toMatch(/^[A-Z]{3}$/); expect(c.getAttribute('title')!.length).toBeGreaterThan(3); }
  });
});
