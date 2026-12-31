/** Draft day's trades on the page and the lottery that draws itself: the real worker, jsdom. */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import picksJson from '@hockey/data/picks.json';
import prospectsJson from '@hockey/data/prospects.json';
import { offersNow, onClock, saveToJson, type LeagueFile, type PicksFile, type ProspectsFile } from '@hockey/league';
import type { DraftBoardView, DraftReply, FromWorker, Request, Summary, TickersView, TradeReply } from '../protocol';
import { clearClock } from '../draft-clock';
import { createHandler } from '../worker';
import type { App } from './app';
import { setClubTags } from './dom';
import { draftPage } from './draft';
import { resetDraftClockUi } from './draft-clock';
import { drawWait, lotteryPage } from './lottery';
import { closePickSheet } from './pick-trade';
import { forgetSelections } from './prospects';

const FILE = leagueJson as unknown as LeagueFile;
function rig(json?: string) {
  const handler = createHandler(undefined, FILE, undefined, undefined, prospectsJson as unknown as ProspectsFile, undefined, picksJson as unknown as PicksFile);
  let n = 0;
  const call = <T,>(msg: Request): T => {
    let reply: FromWorker | undefined;
    handler.handle({ ...msg, id: ++n } as never, (m) => { if (m.type === 'reply') reply = m; });
    if (reply === undefined || reply.type !== 'reply' || !reply.ok) throw new Error(reply?.type === 'reply' && !reply.ok ? reply.error : 'no reply');
    return reply.data as T;
  };
  if (json !== undefined) call({ type: 'load', json });
  return { handler, call };
}
const json = { closed: '', open: '', called: '' };
beforeAll(() => {
  const r = rig();
  r.call({ type: 'new', club: 'VAN', seed: 7 });
  r.call({ type: 'sim', stop: 'end' });
  json.closed = r.call<string>({ type: 'get', view: { kind: 'save' } });
  r.call({ type: 'lotteryReveal', all: true });
  r.call({ type: 'startDraft' });
  json.open = r.call<string>({ type: 'get', view: { kind: 'save' } });
  // On through the draft until a team calls him about a pick.
  for (let i = 0; i < 224 && json.called === ''; i++) {
    const st = r.handler.state()!;
    if (offersNow(st).some((o) => o.pick !== undefined)) { json.called = saveToJson(st); break; }
    if (onClock(st)?.club === 'VAN') r.call({ type: 'draftStaffPick' }); else r.call({ type: 'draftSim', until: 'next' });
  }
}, 120000);

function open(save: string) {
  clearClock(); resetDraftClockUi(); forgetSelections(); closePickSheet();
  const r = rig(save), go: string[] = [], said: string[] = [];
  setClubTags(r.call({ type: 'get', view: { kind: 'clubs' } }));
  const app = {
    client: {
      get: async (view: unknown) => r.call({ type: 'get', view } as never),
      draftPick: async (prospect: string) => r.call({ type: 'draftPick', prospect }),
      draftSim: async (until: 'mine' | 'end' | 'next') => r.call({ type: 'draftSim', until }),
      draftAuto: async (on: boolean) => r.call({ type: 'draftAuto', on }),
      startDraft: async () => r.call({ type: 'startDraft' }),
      lotteryReveal: async (all = false) => r.call({ type: 'lotteryReveal', ...(all ? { all } : {}) } as never),
      talkHeard: async (ids: number[]) => r.call({ type: 'talkHeard', ids }),
      pickDeals: async (pick: never) => r.call({ type: 'pickDeals', pick }),
      proposeTrade: async (deal: never) => r.call({ type: 'proposeTrade', deal }),
      answerOffer: async (offer: number, accept: boolean) => r.call({ type: 'answerOffer', offer, accept }),
    },
    summary: r.call<Summary>({ type: 'get', view: { kind: 'summary' } }), from: null,
    setSummary(s: Summary) { app.summary = s; }, status: (t: string) => { said.push(t); }, refresh() {}, go: (h: string) => { go.push(h); },
  } as unknown as App;
  const board = () => r.call<DraftBoardView>({ type: 'get', view: { kind: 'draftBoard' } });
  return { ...r, app, go, said, board };
}
const flush = async () => { for (let i = 0; i < 8; i++) await new Promise((res) => setTimeout(res, 0)); };
const page = async (fn: (a: App, r: HTMLElement, args: string[]) => Promise<void> | void, app: App, args: string[] = []): Promise<HTMLElement> => {
  const root = document.createElement('div');
  document.body.replaceChildren(root);
  await fn(app, root, args);
  return root;
};
const btn = (root: ParentNode, act: string) => root.querySelector<HTMLButtonElement>(`button[data-act="${act}"]`);

describe('the lottery', () => {
  it('shows who is in it and the odds before anything is drawn, then draws itself to the first pick on one press', async () => {
    const { app, handler } = open(json.closed);
    const root = await page(lotteryPage, app);
    const odds = [...root.querySelectorAll('.lot-odds li')];
    expect(odds).toHaveLength(16);
    const pct = odds.map((o) => Number.parseFloat(o.querySelector('.lot-pct')!.textContent!));
    expect(pct).toEqual([...pct].sort((a, b) => b - a));
    expect(pct.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 5);
    expect(root.querySelectorAll('.lottery .lot-hidden')).toHaveLength(16);
    vi.useFakeTimers();
    try {
      btn(root, 'reveal')!.click();
      await vi.advanceTimersByTimeAsync(0);
      expect(handler.state()!.draft!.shown).toBe(1);
      for (let place = 15; place >= 1; place--) await vi.advanceTimersByTimeAsync(drawWait(place));
      expect(handler.state()!.draft!.shown).toBe(16);
      expect(root.querySelectorAll('.lottery .lot-hidden')).toHaveLength(0);
    } finally { vi.useRealTimers(); }
  });
  it('stops drawing when he leaves the page', async () => {
    const { app, handler } = open(json.closed);
    const root = await page(lotteryPage, app);
    vi.useFakeTimers();
    try {
      btn(root, 'reveal')!.click();
      await vi.advanceTimersByTimeAsync(0);
      root.remove();
      await vi.advanceTimersByTimeAsync(60000);
      expect(handler.state()!.draft!.shown).toBe(1);
    } finally { vi.useRealTimers(); }
  });
  it('goes on to the combine, and the combine opens the draft', async () => {
    const { app, go, call } = open(json.closed);
    const root = await page(lotteryPage, app);
    btn(root, 'reveal-all')!.click();
    await flush();
    expect(call<Summary>({ type: 'get', view: { kind: 'summary' } }).combine).toBe(true);
    btn(root, 'to-combine')!.click();
    expect(go).toEqual(['#/draft/interviews']);
    const combine = await page(draftPage, app, ['interviews']);
    expect(combine.querySelector('h1')!.textContent).toBe('Combine');
    // The order is there to look at while he interviews: every pick as it stands after the lottery, his own marked.
    combine.querySelector<HTMLButtonElement>('button[data-tab="order"]')!.click();
    const picks = combine.querySelectorAll('.order-panel li');
    expect(picks.length).toBeGreaterThanOrEqual(200);
    expect(picks[0]!.querySelector('.pk-n')!.textContent).toBe('1');
    expect(combine.querySelectorAll('.order-panel li.mine').length).toBeGreaterThan(0);
    expect(combine.querySelector<HTMLElement>('[data-part="order"]')!.classList.contains('on')).toBe(true);
    combine.querySelector<HTMLAnchorElement>('.pre-draft-link')!.click();
    await flush();
    expect(go.at(-1)).toBe('#/draft');
    const s = call<Summary>({ type: 'get', view: { kind: 'summary' } });
    expect(s.combine).toBeUndefined();
    expect(s.summer).toBe('draft');
  });
});

describe('trading a pick from the Draft page', () => {
  it('lists every pick to come in order; another team’s shows what it would take, and one press makes the trade', async () => {
    const { app, board } = open(json.open);
    const root = await page(draftPage, app);
    const day = board().day!;
    const order = [...root.querySelectorAll<HTMLButtonElement>('.order button[data-act="trade-pick"]')];
    expect(order.map((b) => Number(b.dataset.overall))).toEqual(day.picks.slice(day.at).map((p) => p.overall));
    // A pick of a later round some team holds: there is a price for it.
    let sheet: Element | null = null, pick = 0;
    for (const p of day.picks.filter((x) => !x.mine && x.round === 3).slice(0, 8)) {
      order.find((b) => b.dataset.overall === String(p.overall))!.click();
      await flush();
      sheet = document.querySelector('.pick-sheet');
      expect(sheet!.querySelector('h2')!.textContent).toBe(`Trade for pick ${p.overall}`);
      if (btn(sheet!, 'make') !== null) { pick = p.overall; break; }
    }
    expect(pick).toBeGreaterThan(0);
    btn(sheet!, 'make')!.click();
    await flush();
    expect(document.querySelector('.pick-sheet')).toBeNull();
    expect(board().day!.picks.find((p) => p.overall === pick)!.mine).toBe(true);
    expect(root.querySelector(`.order button[data-overall="${pick}"]`)!.closest('li')!.classList.contains('mine')).toBe(true);
  });
  it('his own pick shows what the teams would give, each a deal the other side takes', async () => {
    const { app, board, call } = open(json.open);
    const root = await page(draftPage, app);
    const mine = board().day!.mineNext!;
    root.querySelector<HTMLButtonElement>(`.order button[data-overall="${mine.overall}"]`)!.click();
    await flush();
    const sheet = document.querySelector('.pick-sheet')!;
    expect(sheet.querySelector('h2')!.textContent).toBe(`Offers for pick ${mine.overall}`);
    const k = board().day!.picks.find((p) => p.overall === mine.overall)!;
    const deals = call<TradeReply>({ type: 'pickDeals', pick: { year: board().year, round: k.round, original: k.from ?? k.club } }).packages!;
    expect(deals.length).toBeGreaterThan(1);
    expect(sheet.querySelectorAll('li [data-act="make"]')).toHaveLength(deals.length);
    expect(deals.every((d) => d.gives[0]!.startsWith(`Pick ${mine.overall} `))).toBe(true);
    btn(sheet, 'make')!.click();
    await flush();
    expect(board().day!.picks.find((p) => p.overall === mine.overall)!.mine).toBe(false);
  });
  it('Escape closes the sheet and nothing changes', async () => {
    const { app, handler } = open(json.open);
    const root = await page(draftPage, app);
    const before = handler.state();
    root.querySelector<HTMLButtonElement>('.order button')!.click();
    await flush();
    const sheet = document.querySelector('.pick-sheet')!;
    sheet.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(document.querySelector('.pick-sheet')).toBeNull();
    expect(handler.state()).toBe(before);
  });
});

describe('a team calls about a pick', () => {
  it('the call shows with the deal; taking it moves the pick, and the trade stands in the picks', async () => {
    expect(json.called).not.toBe('');
    const { app, board } = open(json.called);
    const root = await page(draftPage, app);
    const o = board().day!.calls[0]!;
    const box = root.querySelector(`[data-offer-id="${o.id}"]`)!;
    expect(box.querySelector('.pick-call-who b')!.textContent).toBe(o.gm);
    const at = board().day!.onClock!;
    btn(box, 'accept')!.click();
    await flush();
    expect(root.querySelector(`[data-offer-id="${o.id}"]`)).toBeNull();
    expect(board().day!.picks.find((p) => p.overall === at.overall)!.mine).toBe(!at.mine);
    expect(board().day!.trades.at(-1)).toMatchObject({ pick: at.overall });
    expect(root.querySelector('.stage-swap')).not.toBeNull();
  });
  it('no is an answer too: the call goes and the pick stays', async () => {
    const { app, board } = open(json.called);
    const root = await page(draftPage, app);
    const o = board().day!.calls[0]!, at = board().day!.onClock!;
    btn(root.querySelector(`[data-offer-id="${o.id}"]`)!, 'decline')!.click();
    await flush();
    expect(board().day!.calls.some((x) => x.id === o.id)).toBe(false);
    expect(board().day!.onClock).toEqual(at);
  });
});

it('the draft’s trades stand between the picks and reach the feed on the draft’s date', () => {
  const { call, board, handler } = open(json.open);
  call<DraftReply>({ type: 'draftAuto', on: true });
  for (let i = 0; i < 64; i++) call<DraftReply>({ type: 'draftSim', until: 'next' });
  const day = board().day!;
  expect(day.trades.length).toBeGreaterThan(0);
  for (const t of day.trades) expect(day.picks[t.pick - 1]!.overall).toBe(t.pick);
  const date = handler.state()!.trade!.done.at(-1)!.date;
  expect(date >= '2027-06-18' && date <= '2027-06-19').toBe(true);
  const posts = call<TickersView>({ type: 'get', view: { kind: 'tickers' } }).posts;
  expect(posts.some((p) => p.id.startsWith('trade:'))).toBe(true);
});
