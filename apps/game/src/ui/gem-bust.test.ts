/** The Gem / Bust column of both lists, the drawn gem and bust marks (Ruling N.15), the bust mark of the panel, the colours and the star sizes, the one-line Comp. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { DraftBoardView, ProspectPanelView, ProspectRow } from '../protocol';
import { draftPage } from './draft';
import { prospectPanel } from './prospect-panel';
import { compShort, forgetSelections, prospectsPage } from './prospects';
import { staffPage } from './staff';
import { click, heads, open, page, rows, saves } from './test-rig';

let midSeason = '';
beforeAll(() => { midSeason = saves().midSeason; }, 120000);
beforeEach(() => forgetSelections());

const css = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8');
const kindOf = (tr: HTMLElement): 'gem' | 'bust' | 'none' => (tr.querySelector('td.c-call svg.mark-gem') !== null ? 'gem' : tr.querySelector('td.c-call svg.mark-bust') !== null ? 'bust' : 'none');
/** The text a cell draws: its text nodes, not an SVG's title. */
const drawn = (el: Element): string => [...el.childNodes].map((n) => (n.nodeType === 3 ? n.textContent : n instanceof SVGElement ? '' : drawn(n as Element))).join('');
const KINDS = ['Boom or bust', 'Ready early', 'Sleeper', 'Late bloomer'];
const rule = (sel: string): string => { const m = css.match(new RegExp(`^${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`, 'm')); expect(m, sel).not.toBeNull(); return m![1]!; };
const sortCall = (root: HTMLElement) => click(root.querySelector('th[data-key="call"] button.sort')!);

describe('the Gem / Bust column', () => {
  it('sits after Ceiling in the scouting columns of the Draft page: a drawn green stone titled with its kind, a cracked red one titled Bust, a dash; no word, no diamond by a name', async () => {
    const o = open(midSeason);
    const root = await page(draftPage, o.app);
    const h = heads(root);
    expect(h[h.indexOf('Ceiling') + 1]).toBe('Gem / Bust');
    // The head draws the two marks, 14 px, gem then bust; the sort button is named and titled "Gem / Bust"; no word in the head.
    const th = root.querySelector('th[data-key="call"]')!, btn = th.querySelector('button.sort')!;
    expect(btn.getAttribute('aria-label')).toBe('Gem / Bust'); expect(btn.getAttribute('title')).toBe('Gem / Bust');
    expect([...th.querySelectorAll('svg.mark')].map((m) => m.getAttribute('class'))).toEqual(['mark mark-gem', 'mark mark-bust']);
    for (const m of th.querySelectorAll('svg.mark')) expect(m.getAttribute('width')).toBe('14');
    expect(drawn(th).replace(/\//, '').trim()).toBe('');
    expect(rule('table.prospects th.c-call, table.prospects td.c-call')).toContain('width: 52px');
    const all = rows(root);
    const gems = all.filter((r) => kindOf(r) === 'gem'), busts = all.filter((r) => kindOf(r) === 'bust'), none = all.filter((r) => kindOf(r) === 'none');
    expect(gems.length).toBeGreaterThan(0); expect(busts.length).toBeGreaterThan(0); expect(none.length).toBeGreaterThan(0);
    for (const g of gems) {
      const td = g.querySelector('td.c-call')!;
      expect(td.querySelectorAll('svg.mark-gem')).toHaveLength(1);
      expect(td.querySelector('svg.mark-bust')).toBeNull();
      expect(drawn(td)).toBe('');
      const m = td.querySelector('svg.mark-gem')!;
      expect(m.getAttribute('class')).toBe('mark mark-gem');
      expect(m.getAttribute('role')).toBe('img');
      expect(KINDS).toContain(m.getAttribute('aria-label'));
      expect(m.querySelector('title')!.textContent).toBe(m.getAttribute('aria-label'));
      expect(m.getAttribute('width')).toBe('18'); expect(m.getAttribute('viewBox')).toBe('0 0 24 24');
      expect(m.querySelector('.crack')).toBeNull();
    }
    for (const b of busts) {
      const td = b.querySelector('td.c-call')!;
      expect(td.querySelectorAll('svg.mark-bust')).toHaveLength(1);
      expect(drawn(td)).toBe('');
      const m = td.querySelector('svg.mark-bust')!;
      expect(m.getAttribute('class')).toBe('mark mark-bust');
      expect(m.getAttribute('aria-label')).toBe('Bust'); expect(m.querySelector('title')!.textContent).toBe('Bust');
      expect(m.querySelector('.crack')).not.toBeNull();
    }
    expect(drawn(root)).not.toMatch(/\bGEM\b|\bBUST\b/);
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
  it('a bust has the cracked red stone beside his name, no BUST word and no OVERRATED; a man who is not has none', async () => {
    const v = await base();
    expect(v.report!.bust).toBe(true);
    const el = prospectPanel(v, { onStar: async () => {}, onSend: async () => {} });
    const m = el.querySelector('.pp-title svg.mark.mark-bust')!;
    expect(m.getAttribute('aria-label')).toBe('Bust'); expect(m.querySelector('title')!.textContent).toBe('Bust'); expect(m.getAttribute('width')).toBe('22');
    expect(drawn(el)).not.toContain('BUST');
    expect(el.textContent).not.toContain('OVERRATED');
    const o = open(midSeason);
    const other = o.call<DraftBoardView>({ type: 'get', view: { kind: 'draftBoard' } }).rows.find((r) => r.scouted && !r.bust)!.id;
    const w = o.call<ProspectPanelView>({ type: 'get', view: { kind: 'prospectPanel', id: other } });
    expect(prospectPanel(w, { onStar: async () => {}, onSend: async () => {} }).querySelector('.mark-bust')).toBeNull();
  });
  it('a gem\'s headline has the green stone, titled with his kind, in place of the diamond; the kind\'s word stays', async () => {
    const o = open(midSeason);
    const id = o.call<DraftBoardView>({ type: 'get', view: { kind: 'draftBoard' } }).rows.find((r) => r.gem)!.id;
    const v = o.call<ProspectPanelView>({ type: 'get', view: { kind: 'prospectPanel', id } });
    const el = prospectPanel(v, { onStar: async () => {}, onSend: async () => {} });
    const head = el.querySelector('.pp-head')!;
    const m = head.querySelector('svg.mark.mark-gem')!;
    expect(m.getAttribute('aria-label')).toBe(v.row.gemKind); expect(m.querySelector('title')!.textContent).toBe(v.row.gemKind);
    expect(drawn(head)).toMatch(/^(BOOM OR BUST|READY EARLY|SLEEPER|LATE BLOOMER) · \d+ SPOTS HIGHER · SEEN \d+×/);
    expect(drawn(el)).not.toContain('◆');
    expect(el.querySelector('.pp-title .mark')).toBeNull();
  });
});

describe('colours and sizes', () => {
  const rule = (sel: string): string => { const m = css.match(new RegExp(`^${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`, 'm')); expect(m, sel).not.toBeNull(); return m![1]!; };
  it('a gem is green everywhere and the boxes are red and green', () => {
    expect(rule('.pp-head.gem')).toContain('var(--win)');
    expect(rule('.mark-gem')).toContain('var(--win)');
    expect(rule('.mark-bust')).toContain('var(--loss)');
    expect(rule('.mark .crack')).toContain('var(--bg)');
    expect(css).not.toMatch(/\.box-(gem|bust)/);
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

describe('the Comp column (final fix C3)', () => {
  const rule = (sel: string): string => { const m = css.match(new RegExp(`^${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`, 'm')); expect(m, sel).not.toBeNull(); return m![1]!; };
  it('is one line: no wrapping, an ellipsis, the whole name in the cell\'s title', async () => {
    const r = rule('table.prospects td.c-comp');
    expect(r).toContain('white-space: nowrap'); expect(r).toContain('text-overflow: ellipsis'); expect(r).toContain('overflow: hidden');
    const o = open(midSeason);
    const root = await page(draftPage, o.app);
    const comps = rows(root).map((tr) => tr.querySelector('td.c-comp')!).filter((td) => td.textContent !== '—');
    expect(comps.length).toBeGreaterThan(0);
    // The short name in the cell ("D. Risebrough"), the whole name in its title.
    for (const td of comps) {
      const full = td.getAttribute('title')!, i = full.indexOf(' ');
      expect(td.textContent).toBe(i < 0 ? full : `${full.charAt(0)}. ${full.slice(i + 1)}`);
    }
    expect(compShort('Doug Risebrough')).toBe('D. Risebrough'); expect(compShort('Pelé')).toBe('Pelé');
    expect(css).toMatch(/\.pb-table \.rbar \{ width: 84px; \}/);
    expect(css).toMatch(/\.pb-table table\.prospects td\.c-range \{ width: 135px; \}/);
  });
});

describe('the Staff page', () => {
  it('colours the gem count', async () => {
    const o = open(midSeason);
    const root = await page(staffPage, o.app);
    // The count's label is the drawn stone (final fix wave, item 13).
    expect(root.querySelector('.pp-num.gems i svg.mark-gem')!.getAttribute('aria-label')).toBe('Liked');
  });
});
