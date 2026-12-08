/** The summer goes step by step: the summary's `summer`, the worker's refusal, the top bar, the off-season page and the Draft page's band. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import prospectsJson from '@hockey/data/prospects.json';
import type { LeagueFile, ProspectsFile } from '@hockey/league';
import type { FromWorker, Request, Summary } from '../protocol';
import { summary } from '../views';
import { createHandler } from '../worker';
import type { App } from './app';
import { setClubTags } from './dom';
import { draftPage } from './draft';
import { topBar } from './nav';
import { offseasonPage } from './offseason';

const FILE = leagueJson as unknown as LeagueFile;
const PROS = prospectsJson as unknown as ProspectsFile;
let closed = '';
let midSeason: Summary;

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
  r.call({ type: 'new', club: 'VAN', seed: 7 });
  r.call({ type: 'sim', stop: 'seasonEnd' });
  midSeason = r.call<Summary>({ type: 'get', view: { kind: 'summary' } });
  r.call({ type: 'sim', stop: 'end' });
  closed = r.call<string>({ type: 'get', view: { kind: 'save' } });
}, 120000);

function open() {
  const r = rig();
  r.call({ type: 'load', json: closed });
  setClubTags(r.call({ type: 'get', view: { kind: 'clubs' } }));
  const started: number[] = [];
  const app = {
    client: {
      get: async (view: unknown) => r.call({ type: 'get', view } as never),
      draftPick: async (prospect: string) => r.call({ type: 'draftPick', prospect } as never),
      draftSim: async (until: string) => r.call({ type: 'draftSim', until } as never),
      draftAuto: async (on: boolean) => r.call({ type: 'draftAuto', on } as never),
      lotteryReveal: async (all = false) => r.call({ type: 'lotteryReveal', ...(all ? { all } : {}) } as never),
    },
    from: null, setSummary() {}, status() {}, refresh() {}, startSeason: async () => { started.push(1); },
  } as unknown as App;
  const sum = () => r.call<Summary>({ type: 'get', view: { kind: 'summary' } });
  Object.defineProperty(app, 'summary', { get: sum });
  return { ...r, app, sum, started };
}
const flush = async () => { for (let i = 0; i < 6; i++) await new Promise((res) => setTimeout(res, 0)); };
const page = async (fn: (a: App, r: HTMLElement, args: string[]) => Promise<void> | void, app: App): Promise<HTMLElement> => {
  const root = document.createElement('div');
  document.body.append(root);
  await fn(app, root, []);
  return root;
};

describe('the summary says where the summer stands', () => {
  it('null while the season is played; "lottery" after the final; "draft" once every place is turned over; "ready" after the draft', () => {
    expect(midSeason.summer).toBeNull();
    const r = open();
    expect(r.sum().summer).toBe('lottery');
    r.call({ type: 'lotteryReveal' });
    expect(r.sum().summer).toBe('lottery');
    r.call({ type: 'lotteryReveal', all: true });
    expect(r.sum().summer).toBe('draft');
    r.call({ type: 'draftSim', until: 'end' });
    expect(r.sum().summer).toBe('resign');
    r.call({ type: 'marketSim' });
    expect(r.sum().summer).toBe('ready');
  });
  it('null in the playoffs; "ready" for an off-season with no draft', () => {
    const r = rig();
    r.call({ type: 'new', club: 'VAN', seed: 3 });
    expect(r.call<Summary>({ type: 'get', view: { kind: 'summary' } }).summer).toBeNull();
    const o = open();
    const st = { ...o.handler.state()!, draft: undefined };
    expect(summary(st).summer).toBe('ready');
    expect(summary({ ...st, phase: 'playoffs', offseason: null }).summer).toBeNull();
  });
});

describe('the worker will not start the season with the draft open', () => {
  it('refuses in "lottery" and in "draft"; starts in "ready"', () => {
    const r = open();
    expect(() => r.call({ type: 'nextSeason' })).toThrow('the draft is not finished');
    r.call({ type: 'lotteryReveal', all: true });
    expect(() => r.call({ type: 'nextSeason' })).toThrow('the draft is not finished');
    expect(r.handler.state()!.offseason).not.toBeNull();
    r.call({ type: 'draftSim', until: 'end' });
    expect(() => r.call({ type: 'nextSeason' })).toThrow('the summer is not finished');
    r.call({ type: 'marketSim' });
    const s = r.call<Summary>({ type: 'nextSeason' });
    expect(s).toMatchObject({ phase: 'regular', summer: null });
  });
});

describe('a draft can always end', () => {
  it('with the GM on auto, "Sim to end" leaves the draft done and the summer ready', () => {
    const r = open();
    r.call({ type: 'lotteryReveal', all: true });
    r.call({ type: 'draftAuto', on: true });
    r.call({ type: 'draftSim', until: 'end' });
    r.call({ type: 'marketSim' });
    expect(r.handler.state()!.draft!.done).toBe(true);
    expect(r.sum().summer).toBe('ready');
  });
  it('with every pick of the GM made by hand, the last pick leaves the draft done and the summer ready', async () => {
    const r = open();
    r.call({ type: 'lotteryReveal', all: true });
    for (let i = 0; i < 40 && !r.handler.state()!.draft!.done; i++) {
      r.call({ type: 'draftSim', until: 'mine' });
      const d = r.handler.state()!.draft!;
      if (d.done) break;
      const board = r.call<{ rows: { id: string }[] }>({ type: 'get', view: { kind: 'draftBoard' } });
      r.call({ type: 'draftPick', prospect: board.rows[0]!.id });
    }
    r.call({ type: 'marketSim' });
    expect(r.handler.state()!.draft!.done).toBe(true);
    expect(r.sum().summer).toBe('ready');
  });
});

describe('the top bar', () => {
  it('marks the step link current on its own page (Draft lottery on #/lottery, Draft on #/draft) and dims it while busy', () => {
    const b = topBar(() => {}, () => {});
    b.update({ ...midSeason, phase: 'offseason', nextSeason: '2027-28', summer: 'lottery', stops: [] }, 'lottery');
    expect(b.el.querySelector('.sim a[data-step]')!.getAttribute('aria-current')).toBe('page');
    b.update({ ...midSeason, phase: 'offseason', nextSeason: '2027-28', summer: 'lottery', stops: [] }, 'draft');
    expect(b.el.querySelector('.sim a[data-step]')!.getAttribute('aria-current')).toBeNull();
    b.update({ ...midSeason, phase: 'offseason', nextSeason: '2027-28', summer: 'draft', stops: [] }, 'draft');
    const a = () => b.el.querySelector('.sim a[data-step]')!;
    expect(a().getAttribute('aria-current')).toBe('page');
    b.update({ ...midSeason, phase: 'offseason', nextSeason: '2027-28', summer: 'draft', stops: [] }, 'offseason');
    expect(a().getAttribute('aria-current')).toBeNull();
    const css = readFileSync(resolve('index.html'), 'utf8');
    expect(css).toMatch(/\.topbar\.busy \.sim (button, \.topbar\.busy \.sim \.btn|\.btn, \.topbar\.busy \.sim button)/);
    expect(css).toMatch(/button\.big, a\.btn\.big|a\.btn\.big, button\.big/);
  });
  const bar = (step: Summary['summer']) => {
    open();
    const starts: number[] = [];
    const b = topBar(() => {}, () => { starts.push(1); });
    b.update({ ...midSeason, phase: 'offseason', nextSeason: '2027-28', summer: step, stops: [] }, 'draft');
    return { el: b.el, starts };
  };
  it('"Draft lottery" goes to #/lottery and "Draft" to #/draft, with no start button; "Start 2027-28" starts', () => {
    for (const [step, label] of [['lottery', 'Draft lottery'], ['draft', 'Draft']] as const) {
      const { el } = bar(step);
      const btns = [...el.querySelectorAll('.sim button, .sim a')];
      expect(btns.map((b) => b.textContent)).toEqual([label]);
      expect(btns[0]!.classList.contains('primary')).toBe(true);
      expect(btns[0]!.getAttribute('data-step')).toBe(step);
      expect(btns[0]!.getAttribute('href')).toBe(step === 'lottery' ? '#/lottery' : '#/draft');
      expect(el.querySelector('[data-start]')).toBeNull();
    }
    const { el, starts } = bar('ready');
    const btn = el.querySelector<HTMLButtonElement>('.sim [data-start]')!;
    expect(btn.textContent).toBe('Start 2027-28');
    btn.click();
    expect(starts).toHaveLength(1);
  });
});

describe('the off-season page', () => {
  it('has no Lottery section; its foot button follows the step', async () => {
    const r = open();
    const foot = (root: HTMLElement) => [...root.querySelectorAll('.os-foot button, .os-foot a')];
    let root = await page(offseasonPage, r.app);
    expect([...root.querySelectorAll('h2')].map((e) => e.textContent)).not.toContain('Lottery');
    expect(root.querySelector('.lottery')).toBeNull();
    expect(foot(root).map((b) => b.textContent)).toEqual(['Draft lottery']);
    expect(foot(root)[0]!.getAttribute('href')).toBe('#/lottery');
    r.call({ type: 'lotteryReveal', all: true });
    root = await page(offseasonPage, r.app);
    expect(foot(root).map((b) => b.textContent)).toEqual(['Draft']);
    expect(foot(root)[0]!.getAttribute('href')).toBe('#/draft');
    r.call({ type: 'draftSim', until: 'end' });
    r.call({ type: 'marketSim' });
    root = await page(offseasonPage, r.app);
    expect(root.querySelector('.lottery')).toBeNull();
    expect(foot(root).map((b) => b.textContent)).toEqual(['Start 2027-28']);
    (foot(root)[0] as HTMLElement).click();
    expect(r.started).toHaveLength(1);
    expect(root.textContent).not.toMatch(/\bclubs?\b/i);
  });
});

describe('the Draft page band', () => {
  it('with the draft done it holds a filled "Start 2027-28" that starts the season', async () => {
    const r = open();
    r.call({ type: 'lotteryReveal', all: true });
    let root = await page(draftPage, r.app);
    expect(root.querySelector('.draft-bar [data-start]')).toBeNull();
    r.call({ type: 'draftSim', until: 'end' });
    root = await page(draftPage, r.app);
    const band = root.querySelector('.draft-bar')!;
    expect(band.textContent).toContain('Draft complete');
    const btn = band.querySelector<HTMLButtonElement>('button[data-start]')!;
    expect(btn.textContent).toBe('Start 2027-28');
    expect(btn.classList.contains('primary')).toBe(true);
    btn.click();
    expect(r.started).toHaveLength(1);
    expect(band.textContent).not.toMatch(/\bclubs?\b/i);
  });
});
