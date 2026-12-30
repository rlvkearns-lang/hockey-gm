/**
 * Task 11: the player card that shows when a name is hovered. The view-model (built in the worker from the player page's
 * own helpers) and the show / hide rules (jsdom, fake timers; no layout, so the placing is a pure function tested apart).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { skaterTotals, goalieTotals, type LeagueFile } from '@hockey/league';
import leagueJson from '@hockey/data/league.json';
import type { FromWorker, LinesView, PlayerCard, PlayerView, ProspectPanelView, Request, StatsView } from '../protocol';
import { createHandler } from '../worker';
import { h, playerLink } from './dom';
import { cardPlace, playerCards, type PlayerCards } from './player-card';

const FILE = leagueJson as unknown as LeagueFile;

function setup() {
  const handler = createHandler(undefined, FILE);
  let id = 0;
  const call = <T,>(msg: Request): T => {
    let reply: FromWorker | undefined;
    handler.handle({ ...msg, id: ++id } as never, (m) => { if (m.type === 'reply') reply = m; });
    if (reply === undefined || reply.type !== 'reply') throw new Error('no reply');
    if (!reply.ok) throw new Error(reply.error);
    return reply.data as T;
  };
  const get = <T,>(view: unknown) => call<T>({ type: 'get', view } as never);
  return { handler, call, get };
}

describe('the card view-model', () => {
  const { handler, call, get } = setup();
  call({ type: 'new', club: 'VAN', seed: 7 });
  call({ type: 'sim', stop: 'week' });
  call({ type: 'sim', stop: 'week' });
  const st = handler.state()!;
  const lines = get<LinesView>({ kind: 'lines' });

  it('shoots on every Lineup option and card equals the league player\'s (a goalie\'s catches)', () => {
    const club = st.clubs.find((c) => c.id === 'VAN')!;
    for (const o of [...lines.skaters, ...lines.goalies]) {
      const p = club.players.find((x) => x.id === o.id)!;
      const hand = p.position === 'G' ? (p.catches ?? 'L') : p.shoots;
      expect(o.shoots).toBe(hand);
      expect(get<PlayerCard>({ kind: 'playerCard', id: o.id }).shoots).toBe(hand);
    }
    expect(lines.skaters.some((o) => o.shoots === 'R')).toBe(true);
  });

  it("a skater's card has the player page's potential, the Lines option's contract and the Stats season line", () => {
    const o = lines.skaters.find((x) => x.gp > 0 && x.g + x.a > 0 && x.contract !== null && x.potential !== null && !x.potential.locked)!;
    const c = get<PlayerCard>({ kind: 'playerCard', id: o.id });
    const pv = get<PlayerView>({ kind: 'player', id: o.id });
    expect(c).toMatchObject({ id: o.id, name: o.name, position: o.position, age: o.age, club: 'VAN', overall: o.overall, number: pv.number, retired: false, trend: pv.trend });
    expect(c.potential).toEqual(pv.potential);
    expect(c.potential).toEqual(o.potential);
    expect(c.contract).toEqual(o.contract);
    const t = skaterTotals(st, { club: 'VAN' }).find((x) => x.id === o.id)!;
    expect(c.season).toEqual({ gp: t.gp, g: t.g, a: t.a, p: t.p });
    const stats = get<StatsView>({ kind: 'stats', query: { who: 'skaters', playoffs: false, club: 'VAN', sort: 'p', desc: true, page: 0 } });
    const row = stats.rows.find((r) => r.id === o.id)!;
    expect(c.season).toMatchObject({ gp: row.gp, g: (row as { g: number }).g, a: (row as { a: number }).a });
  });

  it("its categories are what the player page draws for the same man, in the page's order", async () => {
    const { playerPage } = await import('./player');
    for (const o of [lines.skaters[0]!, lines.skaters[5]!, lines.goalies[0]!]) {
      const c = get<PlayerCard>({ kind: 'playerCard', id: o.id });
      const root = document.createElement('div');
      const app = { client: { get: async (v: unknown) => get(v) } } as never;
      await playerPage(app, root, [o.id]);
      const drawn = [...root.querySelectorAll('.rgroup h2')].map((e) => [e.querySelector('.rname')!.textContent!, Number(e.querySelector('.rhead .num')!.textContent)]);
      expect(c.categories).toEqual(drawn);
      const pv = get<PlayerView>({ kind: 'player', id: o.id });
      expect(c.categories).toEqual(pv.ratings.map((g) => [g.group, g.average]));
    }
    expect(get<PlayerCard>({ kind: 'playerCard', id: lines.skaters[0]!.id }).categories.map(([l]) => l)).toEqual(['Shooting', 'Playmaking', 'Skating', 'Physical', 'Defence', 'Mental']);
  });

  it("a goalie's card has games, wins, save percentage and goals against, as the Stats table counts them", () => {
    const g = lines.goalies.find((x) => x.gp > 0)!;
    const c = get<PlayerCard>({ kind: 'playerCard', id: g.id });
    const t = goalieTotals(st, { club: 'VAN' }).find((x) => x.id === g.id)!;
    expect(c.season).toEqual({ gp: t.gp, w: t.w, svPct: g.svPct, gaa: t.gaa.toFixed(2) });
    expect(c.season).toMatchObject({ w: g.wins });
    expect(c.contract).toEqual(g.contract);
  });

  it('a man who has not played has no season line; no contract on file is null', () => {
    const none = lines.skaters.find((x) => x.gp === 0);
    if (none !== undefined) expect(get<PlayerCard>({ kind: 'playerCard', id: none.id }).season).toBeNull();
    const fresh = setup();
    fresh.call({ type: 'new', club: 'VAN', seed: 7 });
    const l = fresh.get<LinesView>({ kind: 'lines' });
    expect(fresh.get<PlayerCard>({ kind: 'playerCard', id: l.skaters[0]!.id }).season).toBeNull();
  });

  it('a man who retired this summer has retired: true and nothing else to show', () => {
    const s = setup();
    s.call({ type: 'new', club: 'TOR', seed: 4 });
    s.call({ type: 'sim', stop: 'end' });
    const gone = s.handler.state()!.offseason!.retired[0]!;
    const c = s.get<PlayerCard>({ kind: 'playerCard', id: gone.id });
    expect(c).toMatchObject({ id: gone.id, name: gone.name, retired: true, potential: null, contract: null, season: null, categories: [] });
  });

});

describe('where the card goes', () => {
  const win = { w: 1280, h: 800 };
  const size = { w: 280, h: 300 };
  it('below the name by default, its left edge at the name', () => {
    expect(cardPlace({ left: 400, right: 480, top: 100, bottom: 118 }, size, win)).toEqual({ left: 400, top: 124, width: 280 });
  });
  it('above when there is no room below', () => {
    const p = cardPlace({ left: 400, right: 480, top: 700, bottom: 718 }, size, win);
    expect(p.top).toBe(700 - 6 - 300);
  });
  it('shifted left so it never leaves the window', () => {
    const p = cardPlace({ left: 1200, right: 1270, top: 100, bottom: 118 }, size, win);
    expect(p.left + p.width).toBeLessThanOrEqual(1280 - 8);
    expect(p.left).toBeGreaterThanOrEqual(8);
  });
  it('at 390 wide it is at most the window less 16px each side', () => {
    const p = cardPlace({ left: 300, right: 380, top: 100, bottom: 118 }, size, { w: 390, h: 800 });
    expect(p.width).toBeLessThanOrEqual(358);
    expect(p.left).toBeGreaterThanOrEqual(16);
    expect(p.left + p.width).toBeLessThanOrEqual(390 - 16);
  });
  it('when neither side has room it takes the side with more and stays inside the window', () => {
    const p = cardPlace({ left: 10, right: 60, top: 150, bottom: 168 }, { w: 280, h: 400 }, { w: 1280, h: 330 });
    expect(p.top).toBeGreaterThanOrEqual(8);
    expect(p.top + 400).toBeLessThanOrEqual(330 + 400);
  });
});

/** A card the fake worker answers with. */
const fixture = (id: string): PlayerCard => ({
  id, name: `Player ${id}`, number: 40, position: 'C', shoots: 'L', age: 24, club: 'VAN', overall: 79, trend: 'up', retired: false,
  potential: { stars: 4, tier: 'Top-line', sure: 'medium', range: [80, 88], locked: false },
  contract: { capHit: 7_500_000, yearsLeft: 3, expiry: 'UFA' },
  season: { gp: 12, g: 4, a: 7, p: 11 },
  categories: [['Shooting', 80], ['Skating', 75]],
});

function fire(el: Element | Window | Document, type: string, init: Record<string, unknown> = {}): Event {
  const e = type.startsWith('mouse') || type === 'click' ? new MouseEvent(type, { bubbles: true, cancelable: true, ...init }) : type.startsWith('key') ? new KeyboardEvent(type, { bubbles: true, cancelable: true, ...init }) : new Event(type, { bubbles: true, cancelable: true });
  el.dispatchEvent(e);
  return e;
}
function touch(el: Element, type: 'touchstart' | 'touchmove' | 'touchend', x = 50, y = 50): Event {
  const e = new Event(type, { bubbles: true, cancelable: true }) as Event & { touches: unknown[]; changedTouches: unknown[] };
  const t = { clientX: x, clientY: y, identifier: 1, target: el };
  e.changedTouches = [t];
  e.touches = type === 'touchend' ? [] : [t];
  el.dispatchEvent(e);
  return e;
}

describe('the card on the page', () => {
  let pc: PlayerCards;
  let ask: ReturnType<typeof vi.fn<(id: string) => Promise<PlayerCard>>>;
  let a: HTMLElement, b: HTMLElement, chip: HTMLButtonElement;
  const cards = () => [...document.querySelectorAll('.pc-card')];
  const at = (ms: number) => vi.advanceTimersByTimeAsync(ms);
  const link = (el: HTMLElement) => el.querySelector('a.plink') ?? el;

  beforeEach(async () => {
    // A hashchange from an earlier test's address is delivered before the card is installed.
    location.hash = '';
    await new Promise((r) => setTimeout(r, 5));
    vi.useFakeTimers();
    document.body.replaceChildren();
    ask = vi.fn((id: string) => Promise.resolve(fixture(id)));
    pc = playerCards({ ask });
    a = playerLink('1', 'Player 1');
    b = playerLink('2', 'Player 2', 'C');
    chip = h('button', { type: 'button', class: 'chip', 'data-player': '3' }, 'Player 3') as HTMLButtonElement;
    document.body.append(h('main', null, a, ' ', b, ' ', chip));
  });
  afterEach(() => { pc.stop(); vi.useRealTimers(); document.body.replaceChildren(); });

  it('labels the current rights holder separately from the original draft slot after a trade', async () => {
    const { call, get, handler } = setup();
    call({ type: 'new', club: 'VAN', seed: 7 });
    const held = handler.state()!.prospects!.find(p => p.club === 'VAN' && p.picked !== null)!;
    const panel = get<ProspectPanelView>({ kind: 'prospectPanel', id: held.id });
    const pick = panel.row.picked!;
    pc.stop();
    pc = playerCards({ ask, askProspect: async () => ({ ...panel, row: { ...panel.row, club: 'TOR', mine: false } }) });
    const name = h('a', { href: '#/prospect/' + encodeURIComponent(held.id), class: 'plink' }, held.name);
    document.body.append(name);
    fire(name, 'mouseover');
    await at(350);
    const sections = [...cards()[0]!.querySelectorAll('.pc-pick .pc-sec')];
    const section = (label: string) => sections.find(s => s.querySelector('.pc-h')?.textContent === label)!;
    expect(section('Rights').querySelector('.chip')?.textContent).toBe('TOR');
    expect(section('Drafted').querySelector('.chip')).toBeNull();
    expect(section('Drafted').querySelector('.pc-val')?.textContent).toBe(`R${pick.round} · ${pick.overall} · ${pick.year}`);
  });

  it('shows one card after the pointer rests 350 ms, and not before', async () => {
    fire(a, 'mouseover');
    await at(349);
    expect(cards()).toHaveLength(0);
    await at(1);
    await at(0);
    expect(cards()).toHaveLength(1);
    expect(cards()[0]!.textContent).toContain('Player 1');
    expect(cards()[0]!.getAttribute('role')).toBe('tooltip');
    expect(a.getAttribute('aria-describedby')).toBe(cards()[0]!.id);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(ask).toHaveBeenCalledWith('1');
  });

  it('a goalie\'s card says Catches right', async () => {
    ask.mockImplementationOnce(() => Promise.resolve({ ...fixture('7'), position: 'G', shoots: 'R' }));
    fire(a, 'mouseover');
    await at(350);
    const hand = cards()[0]!.querySelector('.pc-meta .hand')!;
    expect(hand.textContent).toBe('R');
    expect(hand.getAttribute('title')).toBe('Catches right');
    expect(cards()[0]!.textContent).toContain('G · R · 24y');
  });

  it('draws the sections: team, potential, contract, season, categories', async () => {
    fire(a, 'mouseover');
    await at(350);
    const t = cards()[0]!.textContent!;
    expect(t).toContain('VAN');
    expect(t).toContain('C · L · 24y · #40');
    expect(cards()[0]!.querySelector('.pc-meta .hand')!.getAttribute('title')).toBe('Shoots left');
    expect(t).toContain('79');
    expect(cards()[0]!.querySelector('.trend.up')).not.toBeNull();
    expect(t).toContain('Top-line');
    expect(t).toContain('MEDIUM');
    expect(t).toContain('80–88');
    expect(cards()[0]!.querySelector('.stars.pot-medium')).not.toBeNull();
    expect(t).toContain('$7.5M · 3 yrs · UFA');
    expect(t).toContain('12 GP · 4 G · 7 A · 11 P');
    expect(t).toContain('Shooting');
    expect(t).not.toMatch(/club/i);
  });

  it('a goalie\'s season reads GP · W · SV% · GAA, a retired man shows his name and Retired only', async () => {
    ask.mockImplementationOnce(() => Promise.resolve({ ...fixture('1'), position: 'G', season: { gp: 9, w: 6, svPct: '.917', gaa: '2.41' } }));
    fire(a, 'mouseover');
    await at(350);
    expect(cards()[0]!.textContent).toContain('9 GP · 6 W · .917 · 2.41');
    fire(a, 'mouseout', { relatedTarget: document.body });
    await at(150);
    ask.mockImplementationOnce(() => Promise.resolve({ ...fixture('2'), retired: true, potential: null, contract: null, season: null, categories: [] }));
    fire(b.querySelector('a')!, 'mouseover');
    await at(350);
    expect(cards()[0]!.textContent).toBe('Player 2Retired');
  });

  it('a released man shows his name and Released only', async () => {
    ask.mockImplementationOnce(() => Promise.resolve({ ...fixture('2'), retired: true, released: true, potential: null, contract: null, season: null, categories: [] }));
    fire(b.querySelector('a')!, 'mouseover');
    await at(350);
    expect(cards()[0]!.textContent).toBe('Player 2Released');
  });

  it('leaving the name hides it after 150 ms', async () => {
    fire(a, 'mouseover');
    await at(350);
    fire(a, 'mouseout', { relatedTarget: document.body });
    await at(149);
    expect(cards()).toHaveLength(1);
    await at(1);
    expect(cards()).toHaveLength(0);
    expect(a.hasAttribute('aria-describedby')).toBe(false);
  });

  it('moving from the name onto the card keeps it; leaving the card hides it', async () => {
    fire(a, 'mouseover');
    await at(350);
    const card = cards()[0]!;
    fire(a, 'mouseout', { relatedTarget: card });
    fire(card, 'mouseover');
    await at(1000);
    expect(cards()).toHaveLength(1);
    fire(card, 'mouseout', { relatedTarget: document.body });
    await at(150);
    expect(cards()).toHaveLength(0);
  });

  it('a second name replaces the first: still one card', async () => {
    fire(a, 'mouseover');
    await at(350);
    fire(b.querySelector('a')!, 'mouseover');
    await at(350);
    expect(cards()).toHaveLength(1);
    expect(cards()[0]!.textContent).toContain('Player 2');
    expect(a.hasAttribute('aria-describedby')).toBe(false);
  });

  it('keyboard focus shows it at once and Escape hides it', async () => {
    const anchor = link(a) as HTMLElement;
    anchor.focus();
    fire(anchor, 'focusin');
    await at(0);
    expect(cards()).toHaveLength(1);
    const e = fire(document, 'keydown', { key: 'Escape' });
    expect(cards()).toHaveLength(0);
    expect(e.defaultPrevented).toBe(false);
  });

  it('blur hides it', async () => {
    const anchor = link(a) as HTMLElement;
    anchor.focus();
    fire(anchor, 'focusin');
    await at(0);
    fire(anchor, 'focusout');
    expect(cards()).toHaveLength(0);
  });

  it('a mouse button held down shows nothing, and a press hides a card that is up', async () => {
    fire(a, 'mousedown', { buttons: 1 });
    fire(a, 'mouseover', { buttons: 1 });
    await at(1000);
    expect(cards()).toHaveLength(0);
    fire(a, 'mouseup');
    fire(a, 'mouseover');
    await at(350);
    expect(cards()).toHaveLength(1);
    fire(a, 'mousedown');
    expect(cards()).toHaveLength(0);
  });

  it('a Lineup chip shows the card, but not while one is picked up or dragged, or while the bar is busy', async () => {
    fire(chip, 'mouseover');
    await at(350);
    expect(cards()[0]!.textContent).toContain('Player 3');
    fire(chip, 'mouseout', { relatedTarget: document.body });
    await at(150);
    chip.classList.add('picked');
    fire(chip, 'mouseover');
    await at(1000);
    expect(cards()).toHaveLength(0);
    chip.classList.remove('picked');
    document.body.classList.add('chip-dragging');
    fire(a, 'mouseover');
    await at(1000);
    expect(cards()).toHaveLength(0);
    document.body.classList.remove('chip-dragging');
    document.body.prepend(h('div', { class: 'topbar busy' }));
    fire(a, 'mouseover');
    await at(1000);
    expect(cards()).toHaveLength(0);
  });

  it('a card that is up goes when hide() is called or the page scrolls', async () => {
    fire(a, 'mouseover');
    await at(350);
    pc.hide();
    expect(cards()).toHaveLength(0);
    fire(a, 'mouseover');
    await at(350);
    fire(window, 'scroll');
    expect(cards()).toHaveLength(0);
  });

  it('Escape with a chip picked is left to the page: the card does not eat it', async () => {
    chip.classList.add('picked');
    const seen = vi.fn();
    document.addEventListener('keydown', seen);
    fire(document, 'keydown', { key: 'Escape' });
    expect(seen).toHaveBeenCalledTimes(1);
    document.removeEventListener('keydown', seen);
  });

  it('a 500 ms touch hold shows it and the click that follows is swallowed; a short tap is not', async () => {
    const anchor = link(a) as HTMLElement;
    touch(anchor, 'touchstart');
    await at(499);
    expect(cards()).toHaveLength(0);
    await at(1);
    expect(cards()).toHaveLength(1);
    touch(anchor, 'touchend');
    const c = fire(anchor, 'click', { button: 0 });
    expect(c.defaultPrevented).toBe(true);
    expect(cards()).toHaveLength(0);

    touch(anchor, 'touchstart');
    await at(200);
    touch(anchor, 'touchend');
    await at(600);
    expect(cards()).toHaveLength(0);
    const tap = fire(anchor, 'click', { button: 0 });
    expect(tap.defaultPrevented).toBe(false);
  });

  it('a touch anywhere else hides the card; a Lineup chip does not show it on touch', async () => {
    const anchor = link(a) as HTMLElement;
    touch(anchor, 'touchstart');
    await at(500);
    expect(cards()).toHaveLength(1);
    touch(anchor, 'touchend');
    touch(document.body, 'touchstart');
    expect(cards()).toHaveLength(0);
    touch(document.body, 'touchend');
    touch(chip, 'touchstart');
    await at(1000);
    expect(cards()).toHaveLength(0);
  });

  it('the mouse events a touch makes after it do not show the card', async () => {
    const anchor = link(a) as HTMLElement;
    touch(anchor, 'touchstart');
    touch(anchor, 'touchend');
    fire(anchor, 'mouseover');
    await at(1000);
    expect(cards()).toHaveLength(0);
  });

  it('a click on the name hides the card; the link is still followed', async () => {
    fire(a, 'mouseover');
    await at(350);
    const e = fire(link(a), 'click', { button: 0 });
    expect(cards()).toHaveLength(0);
    expect(e.defaultPrevented).toBe(false);
  });

  it('a route change hides it', async () => {
    fire(a, 'mouseover');
    await at(350);
    fire(window, 'hashchange');
    expect(cards()).toHaveLength(0);
  });

  it('answers are cached by id until the summary changes', async () => {
    fire(a, 'mouseover');
    await at(350);
    fire(a, 'mouseout', { relatedTarget: document.body });
    await at(150);
    fire(a, 'mouseover');
    await at(350);
    expect(ask).toHaveBeenCalledTimes(1);
    pc.invalidate();
    expect(cards()).toHaveLength(0);
    fire(a, 'mouseover');
    await at(350);
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it('no timer is left once it is hidden', async () => {
    fire(a, 'mouseover');
    await at(350);
    fire(a, 'mouseout', { relatedTarget: document.body });
    await at(150);
    expect(vi.getTimerCount()).toBe(0);
    touch(link(a) as HTMLElement, 'touchstart');
    expect(vi.getTimerCount()).toBe(1);
    touch(link(a) as HTMLElement, 'touchend');
    expect(vi.getTimerCount()).toBe(0);
    fire(a, 'mouseover');
    await at(100);
    pc.hide();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('a card is not hidden by a scroll inside itself, a ticker strip or a table that does not hold the name; the page, or a scroller holding the name, hides it', async () => {
    const strip = h('div', { class: 'tkr-days' }), wrap = h('div', { class: 'table-wrap' }, h('table'));
    const holder = h('div', { class: 'table-wrap' }, h('span', null, 'x'));
    document.body.append(strip, wrap, holder);
    fire(a, 'mouseover');
    await at(351);
    fire(cards()[0]!, 'scroll');
    fire(strip, 'scroll');
    fire(wrap, 'scroll');
    expect(cards()).toHaveLength(1);
    fire(document, 'scroll');
    expect(cards()).toHaveLength(0);
    holder.append(a);
    fire(a, 'mouseover');
    await at(351);
    expect(cards()).toHaveLength(1);
    fire(holder, 'scroll');
    expect(cards()).toHaveLength(0);
  });

  it('a resize that changes only the height (a phone toolbar) keeps the card; a new width hides it', async () => {
    fire(a, 'mouseover');
    await at(351);
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: window.innerHeight - 60 });
    fire(window, 'resize');
    expect(cards()).toHaveLength(1);
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: window.innerWidth - 100 });
    fire(window, 'resize');
    expect(cards()).toHaveLength(0);
  });

  it('a button released outside the window does not leave the card blocked: blur, the pointer leaving the document, or a mouseover with no button clears it', async () => {
    for (const reset of [() => fire(window, 'blur'), () => fire(document.documentElement, 'mouseleave'), () => fire(a, 'mouseover', { buttons: 0 })]) {
      fire(a, 'mousedown');
      reset();
      fire(a, 'mouseover', { buttons: 0 });
      await at(351);
      expect(cards()).toHaveLength(1);
      pc.hide();
    }
  });

  it('Escape is taken only when it hid a card', async () => {
    const seen = vi.fn();
    document.addEventListener('keydown', seen);
    fire(document, 'keydown', { key: 'Escape' });
    expect(seen).toHaveBeenCalledTimes(1);
    fire(a, 'mouseover');
    await at(351);
    fire(document, 'keydown', { key: 'Escape' });
    expect(seen).toHaveBeenCalledTimes(1);
    expect(cards()).toHaveLength(0);
    document.removeEventListener('keydown', seen);
  });

  it('a held touch whose answer fails does not swallow the next tap', async () => {
    ask.mockImplementationOnce(() => Promise.reject(new Error('no player')));
    const anchor = link(a) as HTMLElement;
    touch(anchor, 'touchstart');
    await at(500);
    expect(cards()).toHaveLength(0);
    const end = touch(anchor, 'touchend');
    expect(end.defaultPrevented).toBe(false);
    expect(fire(anchor, 'click', { button: 0 }).defaultPrevented).toBe(false);
  });

  it('a touch that moves more than the slop is a scroll: no hold', async () => {
    const anchor = link(a) as HTMLElement;
    touch(anchor, 'touchstart', 50, 50);
    touch(anchor, 'touchmove', 50, 70);
    await at(1000);
    expect(cards()).toHaveLength(0);
    expect(ask).not.toHaveBeenCalled();
    touch(anchor, 'touchstart', 50, 50);
    touch(anchor, 'touchmove', 52, 53);
    await at(500);
    expect(cards()).toHaveLength(1);
  });

  it('the click after a hold is swallowed within 800 ms of the lift and not after', async () => {
    const anchor = link(a) as HTMLElement;
    const stamp = (e: Event, t: number) => Object.defineProperty(e, 'timeStamp', { value: t });
    const lift = () => { const e = new Event('touchend', { bubbles: true, cancelable: true }) as Event & { touches: unknown[]; changedTouches: unknown[] }; e.touches = []; e.changedTouches = []; stamp(e, 10_000); anchor.dispatchEvent(e); };
    touch(anchor, 'touchstart');
    await at(500);
    lift();
    const late = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    stamp(late, 10_000 + 801);
    anchor.dispatchEvent(late);
    expect(late.defaultPrevented).toBe(false);
    // The unswallowed click followed the link: let its hashchange arrive before the next press.
    await at(5);
    touch(anchor, 'touchstart');
    await at(500);
    lift();
    const soon = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    stamp(soon, 10_000 + 799);
    anchor.dispatchEvent(soon);
    expect(soon.defaultPrevented).toBe(true);
  });

  it('an answer asked before the summary changed draws nothing', async () => {
    let answer: (c: PlayerCard) => void = () => {};
    ask.mockImplementationOnce(() => new Promise<PlayerCard>((r) => { answer = r; }));
    fire(a, 'mouseover');
    await at(350);
    pc.invalidate();
    fire(a, 'mouseover');
    answer(fixture('1'));
    await at(0);
    expect(cards()).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(1);
  });

  it('an answer that comes after a sim began draws nothing', async () => {
    let answer: (c: PlayerCard) => void = () => {};
    ask.mockImplementationOnce(() => new Promise<PlayerCard>((r) => { answer = r; }));
    fire(a, 'mouseover');
    await at(350);
    document.body.prepend(h('div', { class: 'topbar busy' }));
    answer(fixture('1'));
    await at(0);
    expect(cards()).toHaveLength(0);
  });

  it("the card's name is a link to his page that is not itself a name the card opens for", async () => {
    fire(a, 'mouseover');
    await at(351);
    const l = cards()[0]!.querySelector<HTMLAnchorElement>('a.pc-name-link')!;
    expect(l.getAttribute('href')).toBe('#/player/1');
    expect(l.textContent).toBe('Player 1');
    expect(l.classList.contains('plink')).toBe(false);
    expect(cards()[0]!.querySelector('.plink')).toBeNull();
    fire(a, 'mouseout', { relatedTarget: l });
    fire(l, 'mouseover');
    await at(1000);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(cards()).toHaveLength(1);
    ask.mockImplementationOnce(() => Promise.resolve({ ...fixture('2'), retired: true, potential: null, contract: null, season: null, categories: [] }));
    pc.hide();
    fire(b.querySelector('a')!, 'mouseover');
    await at(351);
    expect(cards()[0]!.querySelector('a.pc-name-link')!.getAttribute('href')).toBe('#/player/2');
  });

  it('a click on the card\'s name opens his page and the card goes away', async () => {
    fire(a, 'mouseover');
    await at(351);
    const l = cards()[0]!.querySelector('a.pc-name-link')!;
    const e = fire(l, 'click', { button: 0 });
    expect(e.defaultPrevented).toBe(false);
    expect(cards()).toHaveLength(0);
    await at(5);
    expect(location.hash).toBe('#/player/1');
  });

  it.each(['free-agents', 'contracts'])('a hold preview on %s visits through the original name so the offer can be restored', async page => {
    a.closest('main')!.classList.add('page-' + page);
    const visit = vi.fn((e: MouseEvent) => e.preventDefault());
    a.addEventListener('click', visit);
    touch(a, 'touchstart');
    await at(500);
    touch(a, 'touchend');
    const preview = cards()[0]!.querySelector('.pc-name-link')!;
    touch(preview, 'touchstart');
    touch(preview, 'touchend');
    expect(fire(preview, 'click').defaultPrevented).toBe(true);
    expect(visit).toHaveBeenCalledTimes(1);
    expect(cards()).toHaveLength(0);
  });

  it('opening a market preview in another tab leaves the original name alone', async () => {
    a.closest('main')!.classList.add('page-contracts');
    const visit = vi.fn();
    a.addEventListener('click', visit);
    fire(a, 'mouseover');
    await at(351);
    const preview = cards()[0]!.querySelector('.pc-name-link')!;
    expect(fire(preview, 'click', { ctrlKey: true }).defaultPrevented).toBe(false);
    expect(visit).not.toHaveBeenCalled();
  });

  it('keyboard: Tab reaches the card\'s link, which keeps the card up; Escape closes it and gives focus back', async () => {
    const anchor = link(a) as HTMLAnchorElement;
    anchor.focus();
    fire(anchor, 'focusin');
    await at(0);
    expect(cards()).toHaveLength(1);
    const l = cards()[0]!.querySelector<HTMLAnchorElement>('a.pc-name-link')!;
    const tab = fire(document, 'keydown', { key: 'Tab' });
    expect(tab.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(l);
    anchor.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: l }));
    expect(cards()).toHaveLength(1);
    fire(document, 'keydown', { key: 'Escape' });
    expect(cards()).toHaveLength(0);
    expect(document.activeElement).toBe(anchor);
    await at(0);
    expect(cards()).toHaveLength(0);
  });

  it('keyboard: Tab from the card\'s link puts focus back on the name and closes the card', async () => {
    const anchor = link(a) as HTMLAnchorElement;
    anchor.focus();
    fire(anchor, 'focusin');
    await at(0);
    fire(document, 'keydown', { key: 'Tab' });
    const tab = fire(document, 'keydown', { key: 'Tab' });
    expect(tab.defaultPrevented).toBe(true);
    expect(cards()).toHaveLength(0);
    expect(document.activeElement).toBe(anchor);
  });

  it('touch: after a hold shows the card, a tap on its name opens the page', async () => {
    const anchor = link(a) as HTMLElement;
    touch(anchor, 'touchstart');
    await at(500);
    touch(anchor, 'touchend');
    const l = cards()[0]!.querySelector('a.pc-name-link')!;
    touch(l, 'touchstart');
    touch(l, 'touchend');
    const e = fire(l, 'click', { button: 0 });
    expect(e.defaultPrevented).toBe(false);
    expect(cards()).toHaveLength(0);
  });

  it('a stale answer, the pointer already gone, draws nothing', async () => {
    let answer: (c: PlayerCard) => void = () => {};
    ask.mockImplementationOnce(() => new Promise<PlayerCard>((r) => { answer = r; }));
    fire(a, 'mouseover');
    await at(350);
    fire(a, 'mouseout', { relatedTarget: document.body });
    await at(150);
    answer(fixture('1'));
    await at(0);
    expect(cards()).toHaveLength(0);
  });

  it('a stale answer for the first name does not replace the second', async () => {
    let first: (c: PlayerCard) => void = () => {};
    ask.mockImplementationOnce(() => new Promise<PlayerCard>((r) => { first = r; }));
    fire(a, 'mouseover');
    await at(350);
    fire(a, 'mouseout', { relatedTarget: document.body });
    fire(b.querySelector('a')!, 'mouseover');
    await at(350);
    first(fixture('1'));
    await at(0);
    expect(cards()).toHaveLength(1);
    expect(cards()[0]!.textContent).toContain('Player 2');
  });

  it('a card whose name left the page (a redraw) is hidden by the next pointer event', async () => {
    fire(a, 'mouseover');
    await at(350);
    a.remove();
    fire(document.body, 'mouseover');
    expect(cards()).toHaveLength(0);
  });

  it('stop() takes every listener and the card away', async () => {
    fire(a, 'mouseover');
    await at(350);
    pc.stop();
    expect(cards()).toHaveLength(0);
    fire(a, 'mouseover');
    await at(1000);
    expect(cards()).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('the card in the booted page', () => {
  const $ = <E extends Element = HTMLElement>(sel: string) => document.querySelector<E>(sel);
  async function until<T>(f: () => T | null | undefined | false, ms = 20_000): Promise<T> {
    const t0 = Date.now();
    for (;;) {
      const v = f();
      if (v) return v;
      if (Date.now() - t0 > ms) throw new Error('timed out waiting for the page');
      await new Promise((r) => setTimeout(r, 10));
    }
  }
  let stop: (() => void) | null = null;
  afterEach(() => { stop?.(); stop = null; });

  it('a name on the page shows the card, a sim and a new page hide it, and the next hover asks again', async () => {
    const { boot } = await import('../boot');
    const { client } = await import('../client');
    window.scrollTo = () => {};
    Object.defineProperty(window, 'indexedDB', { configurable: true, get() { throw new Error('storage blocked'); } });
    document.body.replaceChildren();
    location.hash = '';
    stop = await boot({ file: FILE, makeWorker: () => { throw new Error('Worker is blocked'); } });
    await until(() => $('#start'));
    $<HTMLInputElement>('input[name=club][value=VAN]')!.click();
    $<HTMLButtonElement>('#start')!.click();
    await until(() => $('.home-grid'));
    await client().sim('week');
    location.hash = '#/roster';
    const name = await until(() => $<HTMLAnchorElement>('main a.plink'));
    const spy = vi.spyOn(client(), 'get');
    fire(name, 'mouseover');
    const card = await until(() => $('.pc-card'));
    expect(card.textContent).toContain(name.textContent!);
    expect(spy.mock.calls.filter(([v]) => v.kind === 'playerCard')).toHaveLength(1);
    // The sim button: the card goes at once and the bar is busy.
    $<HTMLButtonElement>('.sim button[data-stop="day"]')!.click();
    expect($('.pc-card')).toBeNull();
    await until(() => !$('.topbar')!.classList.contains('busy') && !name.isConnected);
    const again = await until(() => $<HTMLAnchorElement>('main a.plink'));
    fire(again, 'mouseover');
    await until(() => $('.pc-card'));
    expect(spy.mock.calls.filter(([v]) => v.kind === 'playerCard')).toHaveLength(2);
    // A change on the Lines page goes through the summary too: the card is asked for again.
    location.hash = '#/lines';
    const c1 = await until(() => $<HTMLButtonElement>('.lines .chip[data-slot="0"][data-group="forwards"][data-unit="0"]'));
    fire(c1, 'mouseover');
    await until(() => $('.pc-card'));
    const n1 = spy.mock.calls.filter(([v]) => v.kind === 'playerCard').length;
    fire(c1, 'mousedown'); fire(c1, 'mouseup');
    c1.click();
    $<HTMLButtonElement>('.lines .chip[data-group="forwards"][data-unit="1"][data-slot="0"]')!.click();
    await until(() => /Locked|Line/.test($('.status')?.textContent ?? ''));
    expect($('.pc-card')).toBeNull();
    const c2 = await until(() => $<HTMLButtonElement>('.lines .chip[data-group="forwards"][data-unit="0"][data-slot="0"]:not(.picked)'));
    fire(c2, 'mouseover');
    await until(() => $('.pc-card'));
    expect(spy.mock.calls.filter(([v]) => v.kind === 'playerCard').length).toBe(n1 + 1);
    // From a chip the card's name is the way to his page: no chip is picked up and no drag starts.
    const nameLink = $<HTMLAnchorElement>('.pc-card a.pc-name-link')!;
    expect(nameLink.getAttribute('href')).toMatch(/^#\/player\//);
    fire(nameLink, 'mousedown', { buttons: 1 }); fire(nameLink, 'mouseup');
    expect($('.chip.picked')).toBeNull();
    nameLink.click();
    await until(() => $('.pl-id'));
    expect($('.pc-card')).toBeNull();
    location.hash = '#/lines';
    await until(() => $('.lines .chip'));
    expect($('.chip.picked')).toBeNull();
    // A click on the name opens his page and the card is gone.
    location.hash = '#/roster';
    const again2 = await until(() => $<HTMLAnchorElement>('main a.plink'));
    again.isConnected;
    again2.click();
    await until(() => $('.pl-id'));
    expect($('.pc-card')).toBeNull();
    spy.mockRestore();
  }, 60_000);
});
