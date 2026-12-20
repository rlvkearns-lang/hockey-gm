/** The Picks list: a scrolling box that runs down the page, newest first, a heading where a round begins, the GM's own marked. */
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { DraftBoardView, ProspectPanelView } from '../protocol';
import { draftOrderPanel, draftPage, keepPicksScroll } from './draft';
import { playerCards } from './player-card';
import { click, open, page, saves } from './test-rig';

let closed = '';
beforeAll(() => { closed = saves().closed; }, 120000);
afterEach(() => { vi.useRealTimers(); });
const btn = (root: HTMLElement, act: string) => root.querySelector<HTMLButtonElement>(`[data-act="${act}"]`);

describe('the draft order', () => {
  it('shows the full order only after the lottery, marks ownership and the current pick, and keeps the order as picks are made', async () => {
    const o = open(closed);
    const before = o.call<DraftBoardView>({ type: 'get', view: { kind: 'draftBoard' } });
    expect(draftOrderPanel(before.day!)).toBeNull();
    await o.app.client.lotteryReveal(true);
    const board = o.call<DraftBoardView>({ type: 'get', view: { kind: 'draftBoard' } });
    const d = board.day!;
    const root = await page(draftPage, o.app);
    const rows = [...root.querySelectorAll('.draft-order li')];
    expect(rows.map((r) => Number(r.getAttribute('data-overall')))).toEqual(d.picks.map((p) => p.overall));
    expect(rows).toHaveLength(224);
    expect(root.querySelectorAll('.draft-order .pk-round-h')).toHaveLength(7);
    expect(rows.filter((r) => r.classList.contains('mine')).map((r) => Number(r.getAttribute('data-overall')))).toEqual(d.picks.filter((p) => p.mine).map((p) => p.overall));
    expect(root.querySelector('.draft-order .on-clock')?.getAttribute('data-overall')).toBe(String(d.onClock!.overall));
    const traded = { ...d, picks: d.picks.map((p, i) => i === 0 ? { ...p, from: p.club === 'VAN' ? 'BOS' : 'VAN' } : p) };
    expect(draftOrderPanel(traded)!.querySelector('.order-origin')!.textContent).toBe(`from ${traded.picks[0]!.from}`);
    expect(root.querySelector('.picks-panel')).toBeNull();
    const details = root.querySelector<HTMLDetailsElement>('.draft-order-panel')!;
    details.open = false;
    await click(btn(root, 'next')!);
    expect(root.querySelector<HTMLDetailsElement>('.draft-order-panel')!.open).toBe(false);
    expect(root.querySelectorAll('.draft-order li')).toHaveLength(224);
    expect(root.querySelector('.draft-order li[data-overall="1"] .order-status')?.textContent).toBe('Picked');
    expect(root.querySelector('.draft-order .on-clock')?.getAttribute('data-overall')).toBe('2');
  });
});

describe('the Picks list', () => {
  it('runs down in a box of its own: newest first, a heading where a round begins, one line a pick, his own marked', async () => {
    const o = open(closed);
    o.call({ type: 'lotteryReveal', all: true });
    for (let i = 0; i < 40; i++) {
      const d = o.handler.state()!.draft!;
      if (d.picks[d.at]!.club === 'VAN') o.call({ type: 'draftPick', prospect: o.call<DraftBoardView>({ type: 'get', view: { kind: 'draftBoard' } }).rows[0]!.id });
      else o.call({ type: 'draftSim', until: 'next' });
    }
    const made = o.handler.state()!.draft!.at;
    const root = await page(draftPage, o.app);
    const box = root.querySelector('.picks-panel .picks')!;
    const lines = [...box.querySelectorAll('li')];
    expect(made).toBe(40);
    expect(lines).toHaveLength(40);
    const nums = lines.map((l) => Number(l.querySelector('.pk-n')!.textContent));
    expect(nums).toEqual(Array.from({ length: 40 }, (_, i) => 40 - i));
    // One line: number, team chip, the man as a prospect link, his position.
    const first = lines[0]!;
    // A pick a team got by trade also carries a small "from" mark (after the league's trade work such a pick can be the first line): the line is the same four parts.
    expect([...first.children].map((c) => c.className.split(' ')[0]).filter((c) => c !== 'pk-from')).toEqual(['pk-n', 'chip', 'pk-man', 'pk-pos']);
    expect(first.querySelector('a.plink')!.getAttribute('href')).toMatch(/^#\/prospect\//);
    // Round headings: one where a round begins.
    const heads = [...box.querySelectorAll('.pk-round-h')].map((x) => x.textContent);
    expect(heads).toEqual(['Round 2', 'Round 1']);
    expect(box.querySelector('.pk-round-h + ol')).not.toBeNull();
    expect(box.firstElementChild!.querySelector('li .pk-n')!.textContent).toBe('40');
    // His own picks are marked.
    const mine = o.handler.state()!.draft!.picks.slice(0, 40).filter((p) => p.club === 'VAN').map((p) => p.overall);
    expect([...box.querySelectorAll('li.mine .pk-n')].map((x) => Number(x.textContent)).sort((a, b) => a - b)).toEqual(mine);
    // A scrolling box of its own, tall about six lines at 1280 and four at 390.
    const css = (await import('node:fs')).readFileSync('index.html', 'utf8');
    expect(css).toMatch(/\.picks \{ height: 206px; overflow-y: auto;/);
    expect(css).toMatch(/@media \(max-width: 760px\)[^]*\.picks \{ height: 140px; \}/);
  });
  it('a pick made while he is scrolled down does not move what he reads', () => {
    const el = (top: number, height: number) => ({ scrollTop: top, scrollHeight: height }) as unknown as HTMLElement;
    const fresh = el(0, 1000);
    keepPicksScroll(el(300, 800), fresh);
    expect(fresh.scrollTop).toBe(500);
    const atTop = el(0, 1000);
    keepPicksScroll(el(0, 800), atTop);
    expect(atTop.scrollTop).toBe(0);
    keepPicksScroll(null, atTop);
    expect(atTop.scrollTop).toBe(0);
  });
  it('after the draft the whole list stays', async () => {
    const o = open(closed);
    await o.app.client.lotteryReveal(true);
    const root = await page(draftPage, o.app);
    await click(btn(root, 'auto')!);
    await click(btn(root, 'sim-end')!);
    expect(root.querySelector('.draft-bar')!.textContent).toBe('Draft complete');
    expect(root.querySelectorAll('.picks li').length).toBeGreaterThan(150);
    expect(root.querySelectorAll('.picks .pk-round-h').length).toBeGreaterThan(3);
  });
  it('hovering a name in the Picks list opens a card: scouted, stars and range; unscouted, "Not scouted"; nothing hidden', async () => {
    const o = open(closed);
    await o.app.client.lotteryReveal(true);
    const root = await page(draftPage, o.app);
    for (let i = 0; i < 6; i++) await click(btn(root, 'next')!);
    document.body.append(root);
    vi.useFakeTimers();
    const pc = playerCards({ ask: () => Promise.reject(new Error('no')), askProspect: (id) => Promise.resolve(o.call<ProspectPanelView>({ type: 'get', view: { kind: 'prospectPanel', id } })) });
    const links = [...root.querySelectorAll<HTMLElement>('.picks a.plink')];
    const board = o.call<DraftBoardView>({ type: 'get', view: { kind: 'draftBoard' } });
    expect(board.rows.length).toBeGreaterThan(0);
    for (const a of links.slice(0, 3)) {
      a.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
      await vi.advanceTimersByTimeAsync(350); await vi.advanceTimersByTimeAsync(0);
      const c = document.querySelector('.pc-card')!;
      expect(c.querySelector('.pc-name-link')!.textContent).toBe(a.textContent);
      if (c.textContent!.includes('Not scouted')) expect(c.querySelector('.stars')).toBeNull();
      else { expect(c.querySelector('.stars')).not.toBeNull(); expect(c.querySelector('.pc-range')!.textContent).toMatch(/^\d+–\d+$/); }
      expect(c.textContent).not.toMatch(/club|\blevel\b|\bceil\b/i);
      a.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }));
      await vi.advanceTimersByTimeAsync(600);
    }
    pc.stop();
  });
});
