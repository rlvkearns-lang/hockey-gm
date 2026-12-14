/** The Gem / Bust column of both lists, the BUST box of the panel, the colours and the star sizes. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { DraftBoardView, ProspectPanelView, ProspectRow } from '../protocol';
import { draftPage } from './draft';
import { prospectPanel } from './prospect-panel';
import { forgetSelections, prospectsPage } from './prospects';
import { staffPage } from './staff';
import { click, heads, open, page, rows, saves } from './test-rig';

let midSeason = '';
beforeAll(() => { midSeason = saves().midSeason; }, 120000);
beforeEach(() => forgetSelections());

const css = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8');
const kindOf = (tr: HTMLElement): 'gem' | 'bust' | 'none' => (tr.querySelector('td.c-call .box-gem') !== null ? 'gem' : tr.querySelector('td.c-call .box-bust') !== null ? 'bust' : 'none');
const sortCall = (root: HTMLElement) => click(root.querySelector('th[data-key="call"] button.sort')!);

describe('the Gem / Bust column', () => {
  it('sits after Ceiling in the scouting columns of the Draft page: a green GEM box with its kind, a red BUST box, a dash, and no diamond by a name', async () => {
    const o = open(midSeason);
    const root = await page(draftPage, o.app);
    const h = heads(root);
    expect(h[h.indexOf('Ceiling') + 1]).toBe('Gem / Bust');
    const all = rows(root);
    const gems = all.filter((r) => kindOf(r) === 'gem'), busts = all.filter((r) => kindOf(r) === 'bust'), none = all.filter((r) => kindOf(r) === 'none');
    expect(gems.length).toBeGreaterThan(0); expect(busts.length).toBeGreaterThan(0); expect(none.length).toBeGreaterThan(0);
    for (const g of gems) {
      const b = g.querySelector('.box-gem')!;
      expect(b.textContent).toBe('GEM');
      expect(['Boom or bust', 'Ready early', 'Sleeper', 'Late bloomer']).toContain(b.getAttribute('title'));
    }
    for (const b of busts) expect(b.querySelector('.box-bust')!.textContent).toBe('BUST');
    expect(none[0]!.querySelector('td.c-call')!.textContent).toBe('—');
    expect(root.textContent).not.toContain('◆');
    expect(root.querySelector('.m-gem')).toBeNull();
  });
  it('the first click puts gems on top (the furthest above the lists first), the second busts (the furthest below first); men with neither stay last both times', async () => {
    const o = open(midSeason);
    const board = o.call<DraftBoardView>({ type: 'get', view: { kind: 'draftBoard' } }).rows;
    const call = new Map(board.map((r: ProspectRow) => [r.id, r.call] as const));
    const root = await page(draftPage, o.app);
    const order = (): { kinds: string[]; calls: number[] } => {
      const rs = rows(root);
      return { kinds: rs.map(kindOf), calls: rs.map((r) => call.get(r.dataset.id!)).filter((c): c is number => c !== null && c !== undefined) };
    };
    await sortCall(root);
    const a = order();
    const nGem = a.kinds.filter((k) => k === 'gem').length, nBust = a.kinds.filter((k) => k === 'bust').length;
    expect(a.kinds.slice(0, nGem).every((k) => k === 'gem')).toBe(true);
    expect(a.kinds.slice(nGem, nGem + nBust).every((k) => k === 'bust')).toBe(true);
    expect(a.kinds.slice(nGem + nBust).every((k) => k === 'none')).toBe(true);
    expect(a.calls.slice(0, nGem)).toEqual([...a.calls.slice(0, nGem)].sort((x, y) => y - x));
    await sortCall(root);
    const b = order();
    expect(b.kinds.slice(0, nBust).every((k) => k === 'bust')).toBe(true);
    expect(b.kinds.slice(nBust, nBust + nGem).every((k) => k === 'gem')).toBe(true);
    expect(b.kinds.slice(nBust + nGem).every((k) => k === 'none')).toBe(true);
    expect(b.calls.slice(0, nBust)).toEqual([...b.calls.slice(0, nBust)].sort((x, y) => x - y));
    expect(b.calls[0]!).toBeLessThan(0);
  });
  it('the Prospects page has the column too', async () => {
    const o = open(midSeason);
    const root = await page(prospectsPage, o.app, ['VAN']);
    const h = heads(root);
    expect(h[h.indexOf('Ceiling') + 1]).toBe('Gem / Bust');
  });
  it('Show Busts keeps the busts, and only those', async () => {
    const o = open(midSeason);
    const root = await page(draftPage, o.app);
    const s = root.querySelector('select[aria-label="Show"]') as HTMLSelectElement;
    s.value = 'busts'; s.dispatchEvent(new Event('change'));
    expect(rows(root).length).toBeGreaterThan(0);
    expect(rows(root).every((r) => kindOf(r) === 'bust')).toBe(true);
  });
});

describe('the panel', () => {
  const base = async (): Promise<ProspectPanelView> => {
    const o = open(midSeason);
    const board = o.call<DraftBoardView>({ type: 'get', view: { kind: 'draftBoard' } }).rows;
    const id = board.find((r) => r.bust)!.id;
    return o.call<ProspectPanelView>({ type: 'get', view: { kind: 'prospectPanel', id } });
  };
  it('a bust has a red BUST box beside his name and no OVERRATED; a man who is not has none', async () => {
    const v = await base();
    expect(v.report!.bust).toBe(true);
    const el = prospectPanel(v, { onStar: async () => {}, onSend: async () => {} });
    expect(el.querySelector('.pp-title .box.box-bust')!.textContent).toBe('BUST');
    expect(el.textContent).not.toContain('OVERRATED');
    const o = open(midSeason);
    const other = o.call<DraftBoardView>({ type: 'get', view: { kind: 'draftBoard' } }).rows.find((r) => r.scouted && !r.bust)!.id;
    const w = o.call<ProspectPanelView>({ type: 'get', view: { kind: 'prospectPanel', id: other } });
    expect(prospectPanel(w, { onStar: async () => {}, onSend: async () => {} }).querySelector('.box-bust')).toBeNull();
  });
});

describe('colours and sizes', () => {
  const rule = (sel: string): string => { const m = css.match(new RegExp(`^${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`, 'm')); expect(m, sel).not.toBeNull(); return m![1]!; };
  it('a gem is green everywhere and the boxes are red and green', () => {
    expect(rule('.pp-head.gem')).toContain('var(--win)');
    expect(rule('.box-gem')).toContain('var(--win)');
    expect(rule('.box-bust')).toContain('var(--loss)');
    expect(rule('.staff-nums .pp-num.gems b')).toContain('var(--win)');
    expect(css).not.toMatch(/\.m-gem/);
  });
  it('the stars are 18px in the lists, 24px in the panel head, 16px in its scout rows and 18px on the card', () => {
    expect(rule('table.prospects .stars.pot')).toContain('font-size: 18px');
    expect(rule('.pp-stars .stars')).toContain('font-size: 24px');
    expect(rule('.pp-scout .stars')).toContain('font-size: 16px');
    expect(rule('.pc-card .stars.pc-stars')).toContain('font-size: 18px');
  });
});

describe('the Staff page', () => {
  it('colours the gem count', async () => {
    const o = open(midSeason);
    const root = await page(staffPage, o.app);
    expect(root.querySelector('.pp-num.gems i')!.textContent).toBe('GEMS');
  });
});
