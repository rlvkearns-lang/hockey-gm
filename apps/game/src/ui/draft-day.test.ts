/** The Draft page and the off-season page on draft day, as DOM: the clock band, the buttons, the picks list, the lottery list. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import prospectsJson from '@hockey/data/prospects.json';
import type { LeagueFile, ProspectsFile } from '@hockey/league';
import type { FromWorker, Request } from '../protocol';
import { createHandler } from '../worker';
import type { App } from './app';
import { setClubTags } from './dom';
import { draftPage } from './draft';
import { lotteryPage } from './lottery';

const FILE = leagueJson as unknown as LeagueFile;
const PROS = prospectsJson as unknown as ProspectsFile;
let closed = '';

function rig() {
  const handler = createHandler(undefined, FILE, undefined, undefined, PROS);
  let n = 0;
  const call = <T,>(msg: Request): T => {
    let reply: FromWorker | undefined;
    handler.handle({ ...msg, id: ++n } as never, (m) => { if (m.type === 'reply') reply = m; });
    if (reply === undefined || reply.type !== 'reply' || !reply.ok) throw new Error(reply?.type === 'reply' && !reply.ok ? reply.error : 'no reply');
    return reply.data as T;
  };
  return { call, handler };
}
beforeAll(() => {
  const r = rig();
  r.call({ type: 'new', club: 'VAN', seed: 14 });
  r.call({ type: 'sim', stop: 'end' });
  closed = r.call<string>({ type: 'get', view: { kind: 'save' } });
}, 120000);

function open() {
  const r = rig();
  r.call({ type: 'load', json: closed });
  setClubTags(r.call({ type: 'get', view: { kind: 'clubs' } }));
  const statuses: string[] = [];
  const app = {
    client: {
      get: async (view: unknown) => r.call({ type: 'get', view } as never),
      star: async (id: string) => r.call({ type: 'star', prospect: id } as never),
      draftPick: async (prospect: string) => r.call({ type: 'draftPick', prospect } as never),
      draftSim: async (until: string) => r.call({ type: 'draftSim', until } as never),
      draftAuto: async (on: boolean) => r.call({ type: 'draftAuto', on } as never),
      lotteryReveal: async (all = false) => r.call({ type: 'lotteryReveal', ...(all ? { all } : {}) } as never),
    },
    summary: null, from: null, setSummary() {}, status: (t: string) => { statuses.push(t); }, refresh() {},
  } as unknown as App;
  return { ...r, app, statuses };
}
const flush = async () => { for (let i = 0; i < 6; i++) await new Promise((res) => setTimeout(res, 0)); };
const page = async (fn: (a: App, r: HTMLElement, args: string[]) => Promise<void> | void, app: App): Promise<HTMLElement> => {
  const root = document.createElement('div');
  document.body.append(root);
  await fn(app, root, []);
  return root;
};
const btn = (root: HTMLElement, act: string) => root.querySelector<HTMLButtonElement>(`button[data-act="${act}"]`);
const rows = (root: HTMLElement) => [...root.querySelectorAll('.board tbody tr')];

describe('the lottery on its own page', () => {
  it('starts hidden: sixteen bare numbers; "Reveal" turns over one, "Reveal all" the rest, then "Combine" goes on to it; the list stays after the first pick', async () => {
    const { app, handler } = open();
    const go: string[] = [];
    (app as unknown as { go: (h: string) => void }).go = (h) => { go.push(h); };
    const root = await page(lotteryPage, app);
    expect(root.querySelector('h1')!.textContent).toBe('Draft lottery');
    expect(root.querySelector('.draft-year')!.textContent).toBe('2027');
    const list = () => [...root.querySelectorAll('.lottery li')];
    expect(list()).toHaveLength(16);
    expect(list().map((l) => l.querySelector('.lot-place')!.textContent)).toEqual(Array.from({ length: 16 }, (_, i) => String(16 - i)));
    expect(list().every((l) => l.classList.contains('lot-hidden'))).toBe(true);
    expect(list().every((l) => l.textContent === `${l.querySelector('.lot-place')!.textContent}—`)).toBe(true);
    expect(root.querySelector('[data-count]')!.textContent).toBe('0 of 16');
    // The way on is not there until every place is turned over.
    expect(btn(root, 'to-combine')).toBeNull();
    btn(root, 'reveal')!.click();
    await flush();
    expect(root.querySelector('[data-count]')!.textContent).toBe('1 of 16');
    expect(list().filter((l) => !l.classList.contains('lot-hidden'))).toHaveLength(1);
    expect(list()[0]!.classList.contains('lot-hidden')).toBe(false);
    expect(btn(root, 'to-combine')).toBeNull();
    btn(root, 'reveal-all')!.click();
    await flush();
    expect(list()).toHaveLength(16);
    expect(list().some((l) => l.classList.contains('lot-hidden'))).toBe(false);
    expect(btn(root, 'reveal')).toBeNull();
    expect(btn(root, 'reveal-all')).toBeNull();
    const draft = btn(root, 'to-combine')!;
    expect(draft.textContent).toBe('Combine');
    expect(draft.classList.contains('primary')).toBe(true);
    draft.click();
    expect(go).toEqual(['#/draft/interviews']);
    // A team that moved shows before and after with a mark; the GM's team is marked.
    const moved = root.querySelectorAll('.lot-move');
    expect(moved.length).toBeGreaterThan(0);
    expect([...moved].every((m) => /^[▲▼] \d+ → \d+$/.test(m.textContent!))).toBe(true);
    expect(root.querySelector('.lottery .mark.up')).not.toBeNull();
    const mineIn = handler.state()!.draft!.lottery.some((l) => l.club === handler.state()!.userClub);
    expect(root.querySelectorAll('.lottery li.mine').length).toBe(mineIn ? 1 : 0);
    expect(root.textContent).not.toMatch(/\bclubs?\b/i);
    // After the draft has begun the page still shows the lottery's result.
    await app.client.draftSim('next');
    expect(handler.state()!.draft!.at).toBe(1);
    const later = await page(lotteryPage, app);
    expect(later.querySelectorAll('.lottery li:not(.lot-hidden)')).toHaveLength(16);
    expect(btn(later, 'to-draft')).not.toBeNull();
  });
  it('the list does not widen the page at 390 px', () => {
    const css = readFileSync(resolve('index.html'), 'utf8');
    expect(css).toMatch(/@media \(max-width: 760px\)[^]*\.lottery \{ max-width: none; \}/);
    expect(css).toMatch(/\.lottery \.lot-name \{[^}]*overflow: hidden/);
    expect(css).toMatch(/\.lottery li \{[^}]*minmax\(0, 1fr\)/);
  });
  it('stays open on a later visit', async () => {
    const { app } = open();
    let root = await page(lotteryPage, app);
    btn(root, 'reveal-all')!.click();
    await flush();
    root = await page(lotteryPage, app);
    expect(btn(root, 'reveal-all')).toBeNull();
    expect(btn(root, 'to-combine')).not.toBeNull();
  });
});

describe('the Draft page on draft day', () => {
  it('before the lottery is turned over the Draft page has the board and a link to the lottery, and gives nothing away', async () => {
    const { app } = open();
    let root = await page(draftPage, app);
    expect(rows(root).length).toBeGreaterThan(100);
    expect(btn(root, 'reveal')).toBeNull();
    expect(btn(root, 'reveal-all')).toBeNull();
    expect(root.querySelector('.lottery')).toBeNull();
    const link = root.querySelector('.draft-bar a[data-act="to-lottery"]')!;
    expect(link.textContent).toBe('Draft lottery');
    expect(link.getAttribute('href')).toBe('#/lottery');
    expect(btn(root, 'next')).toBeNull();
    expect(root.querySelector('.picks-panel')).toBeNull();
    expect(root.querySelector('.clock-cell')).toBeNull();
    await app.client.lotteryReveal();
    root = await page(draftPage, app);
    expect(root.querySelector('a[data-act="to-lottery"]')).not.toBeNull();
    await app.client.lotteryReveal(true);
    root = await page(draftPage, app);
    expect(root.querySelector('a[data-act="to-lottery"]')).toBeNull();
    expect(root.querySelector('.clock-cell')!.textContent).toContain('On the clock');
    expect(root.querySelector('.clock-cell')!.textContent).toMatch(/Round 1 · Pick 1/);
    expect(btn(root, 'next')).not.toBeNull();
  });

  it('"Next pick" makes one pick and the Picks list shows it; the board loses the man', async () => {
    const { app, handler } = open();
    await app.client.lotteryReveal(true);
    const root = await page(draftPage, app);
    const before = rows(root).length;
    btn(root, 'next')!.click();
    await flush();
    expect(handler.state()!.draft!.at).toBe(1);
    expect(root.querySelectorAll('.picks li')).toHaveLength(1);
    expect(root.querySelector('.picks-panel h2')!.textContent).toContain('1');
    expect(rows(root)).toHaveLength(before - 1);
    expect(root.querySelector('.clock-cell')!.textContent).toMatch(/Pick 2/);
  });

  it('"Sim to my pick" stops with the GM on the clock: his next pick shows, each row has a "Draft" button and the buttons that would do nothing are off', async () => {
    const { app } = open();
    await app.client.lotteryReveal(true);
    const root = await page(draftPage, app);
    btn(root, 'sim-mine')!.click();
    await flush();
    expect(root.querySelector('.clock-cell.mine')!.textContent).toContain('On the clock');
    // The pick on the clock is his: the stage names it, and there is nothing to run on to.
    expect(root.querySelector('.stage.mine .clock-main')!.textContent).toMatch(/Round \d · Pick \d+/);
    expect(root.querySelectorAll('.board tbody tr button[data-act="draft"]')).toHaveLength(rows(root).length);
    expect(btn(root, 'sim-mine')!.disabled).toBe(true);
    expect(btn(root, 'next')!.disabled).toBe(true);
    expect(btn(root, 'auto')!.getAttribute('aria-pressed')).toBe('false');
  });

  it('"Draft" on a row makes his pick: the row leaves the board, his pick is marked in the list, the Draft buttons go', async () => {
    const { app, handler } = open();
    await app.client.lotteryReveal(true);
    const root = await page(draftPage, app);
    btn(root, 'sim-mine')!.click();
    await flush();
    const at = handler.state()!.draft!.at;
    const row = rows(root)[2]!;
    const name = row.querySelector('a.plink')!.textContent!;
    row.querySelector<HTMLButtonElement>('button[data-act="draft"]')!.click();
    await flush();
    expect(handler.state()!.draft!.at).toBe(at + 1);
    expect(rows(root).some((r) => r.querySelector('a.plink')!.textContent === name)).toBe(false);
    const mine = root.querySelector('.picks li.mine')!;
    expect(mine.textContent).toContain(name);
    expect(root.querySelectorAll('.board tbody tr button[data-act="draft"]')).toHaveLength(0);
    expect(btn(root, 'next')!.disabled).toBe(false);
  });

  it('"Auto draft" on, then "Sim to my pick" finishes: "Draft complete", no clock, the undrafted stay on the board', async () => {
    const { app } = open();
    await app.client.lotteryReveal(true);
    const root = await page(draftPage, app);
    btn(root, 'sim-mine')!.click();
    await flush();
    btn(root, 'auto')!.click();
    await flush();
    expect(btn(root, 'auto')!.getAttribute('aria-pressed')).toBe('true');
    expect(btn(root, 'sim-mine')).toBeNull();
    expect(btn(root, 'sim-end')!.textContent).toBe('Sim to end');
    btn(root, 'sim-end')!.click();
    await flush();
    expect(root.querySelector('.draft-bar')!.textContent).toBe('Draft complete');
    expect(rows(root).length).toBeGreaterThan(0);
    expect(root.querySelectorAll('.picks li').length).toBeGreaterThan(150);
    expect(root.querySelectorAll('.picks li.mine').length).toBe(7);
  });

  it('with no pick of his left, "Sim to my pick" reads "Sim to end" and runs the rest', async () => {
    const { app, handler } = open();
    const d = handler.state()!.draft!;
    // Dealt to Boston, in the draft and in the teams' books.
    d.picks = d.picks.map((p) => (p.club === 'VAN' ? { ...p, club: 'BOS', from: p.from ?? p.club } : p));
    const books = handler.state()!.trade!;
    books.picks = books.picks.map((p) => (p.owner === 'VAN' && p.year === d.year ? { ...p, owner: 'BOS' } : p));
    await app.client.lotteryReveal(true);
    const root = await page(draftPage, app);
    expect(btn(root, 'sim-mine')).toBeNull();
    expect(btn(root, 'sim-end')!.textContent).toBe('Sim to end');
    expect(root.textContent).not.toContain('Your next pick');
    btn(root, 'sim-end')!.click();
    await flush();
    expect(root.querySelector('.draft-bar')!.textContent).toBe('Draft complete');
  });

  it('a refused pick changes nothing and says so; the board is as it stands', async () => {
    const { app, handler } = open();
    await app.client.lotteryReveal(true);
    const root = await page(draftPage, app);
    btn(root, 'sim-mine')!.click();
    await flush();
    const first = rows(root)[0]!.querySelector<HTMLButtonElement>('button[data-act="draft"]')!;
    first.click();
    first.click();
    await flush();
    expect(handler.state()!.draft!.picks.filter((p) => p.club === 'VAN' && p.prospect !== null)).toHaveLength(1);
  });

  it('the words say "team", never "club"', async () => {
    const { app } = open();
    await app.client.lotteryReveal(true);
    const root = await page(draftPage, app);
    btn(root, 'sim-mine')!.click();
    await flush();
    expect(root.textContent).not.toMatch(/\bclubs?\b/i);
  });
});
