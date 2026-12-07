/** The Draft board, the Prospects page and the prospect card as pages: filters, stars, the card, and no word "club". */
import { describe, expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import prospectsJson from '@hockey/data/prospects.json';
import type { LeagueFile, ProspectsFile } from '@hockey/league';
import type { FromWorker, Request } from '../protocol';
import { createHandler } from '../worker';
import type { App } from './app';
import { draftPage } from './draft';
import { prospectsPage } from './prospects';
import { prospectPage } from './prospect';
import { rosterPage } from './roster';

const FILE = leagueJson as unknown as LeagueFile;
const PROS = prospectsJson as unknown as ProspectsFile;

function rig(withFile = true) {
  const handler = createHandler(undefined, FILE, undefined, undefined, withFile ? PROS : undefined);
  let n = 0;
  const call = <T,>(msg: Request): T => {
    let reply: FromWorker | undefined;
    handler.handle({ ...msg, id: ++n } as never, (m) => { if (m.type === 'reply') reply = m; });
    if (reply === undefined || reply.type !== 'reply' || !reply.ok) throw new Error(reply?.type === 'reply' && !reply.ok ? reply.error : 'no reply');
    return reply.data as T;
  };
  call({ type: 'new', club: 'VAN', seed: 1 } as never);
  if (!withFile) (handler.state() as { prospects?: unknown }).prospects = undefined;
  const app = {
    client: { get: async (view: unknown) => call({ type: 'get', view } as never), star: async (id: string) => call({ type: 'star', prospect: id } as never) },
    summary: null, from: null, setSummary() {}, status() {}, refresh() {},
  } as unknown as App;
  return { call, app, handler };
}
const page = async (fn: (a: App, r: HTMLElement, args: string[]) => Promise<void> | void, app: App, args: string[] = []): Promise<HTMLElement> => {
  const root = document.createElement('div');
  await fn(app, root, args);
  return root;
};
const rows = (root: HTMLElement) => [...root.querySelectorAll('tbody tr')] as HTMLElement[];
const names = (root: HTMLElement) => rows(root).map((r) => r.querySelector('a[href^="#/prospect/"]')!.textContent);
const select = (root: HTMLElement, label: string) => root.querySelector(`select[aria-label="${label}"]`) as HTMLSelectElement;
const pick = (s: HTMLSelectElement, v: string) => { s.value = v; s.dispatchEvent(new Event('change')); };

describe('the Draft board', () => {
  it('draws the class in public rank order with the columns of the brief', async () => {
    const { app } = rig();
    const root = await page(draftPage, app);
    expect(rows(root)).toHaveLength(300);
    expect(root.querySelector('h1')!.textContent).toBe('Draft');
    const heads = [...root.querySelectorAll('thead th')].map((t) => t.textContent);
    expect(heads).toEqual(['', '#', 'Name', 'Pos', 'Age', 'League', 'GP', 'P', 'Role', 'Potential', 'Range', 'Confidence']);
    expect(rows(root)[0]!.querySelector('td:nth-child(2)')!.textContent).toBe('1');
  });
  it('confidence reads as stars with a label and a colour class', async () => {
    const { app } = rig();
    const root = await page(draftPage, app);
    const c = rows(root)[0]!.querySelector('.conf')!;
    expect(c.getAttribute('aria-label')).toMatch(/^Confidence [1-5] of 5$/);
    expect(c.className).toMatch(/conf-[1-5]/);
    expect(c.textContent!.replace(/\s/g, '')).toMatch(/^★+$/);
  });
  it('a goalie shows save percentage where skaters show P, a man with no line a dash', async () => {
    const { app } = rig();
    const root = await page(draftPage, app);
    expect(rows(root)[0]!.querySelector('td:nth-child(8)')!.textContent).toBe('—');
  });
  it('filters by position, by league and by Saved, and keeps them while the game is open', async () => {
    const { app } = rig();
    let root = await page(draftPage, app);
    pick(select(root, 'Position'), 'G');
    const goalies = rows(root);
    expect(goalies.length).toBeGreaterThan(5);
    expect(goalies.length).toBeLessThan(60);
    expect(goalies.every((r) => r.querySelector('td:nth-child(4)')!.textContent === 'G')).toBe(true);
    pick(select(root, 'Position'), 'D');
    expect(rows(root).every((r) => ['LD', 'RD'].includes(r.querySelector('td:nth-child(4)')!.textContent!))).toBe(true);
    pick(select(root, 'Position'), 'All');
    const lg = [...select(root, 'League').options].map((o) => o.value).filter((v) => v !== 'All')[0]!;
    pick(select(root, 'League'), lg);
    expect(rows(root).every((r) => r.querySelector('td:nth-child(6)')!.textContent!.startsWith(lg))).toBe(true);
    pick(select(root, 'League'), 'All');
    // Two stars, then Saved.
    const btns = () => [...root.querySelectorAll('button.star-btn')] as HTMLButtonElement[];
    const wanted = [names(root)[2]!, names(root)[7]!];
    btns()[2]!.click(); await new Promise((r) => setTimeout(r, 0));
    btns()[7]!.click(); await new Promise((r) => setTimeout(r, 0));
    expect(btns()[2]!.getAttribute('aria-pressed')).toBe('true');
    pick(select(root, 'Saved'), 'saved');
    expect(names(root)).toEqual(wanted);
    // Opened again later: the filter is still there.
    root = await page(draftPage, app);
    expect(select(root, 'Saved').value).toBe('saved');
    expect(names(root)).toEqual(wanted);
    pick(select(root, 'Saved'), 'all');
    expect(rows(root)).toHaveLength(300);
  });
  it('sorting by a header keeps across a redraw', async () => {
    const { app } = rig();
    let root = await page(draftPage, app);
    (root.querySelector('th[data-key="name"] button') as HTMLButtonElement).click();
    const sorted = names(root);
    expect([...sorted].sort((a, b) => a!.localeCompare(b!))).toEqual(sorted);
    root = await page(draftPage, app);
    expect(names(root)).toEqual(sorted);
    (root.querySelector('th[data-key="rank"] button') as HTMLButtonElement).click();
  });
  it('names stay links to the card; no row carries a face', async () => {
    const { app } = rig();
    const root = await page(draftPage, app);
    expect(root.querySelectorAll('img, svg, canvas')).toHaveLength(0);
    expect(rows(root)[0]!.querySelector('a')!.getAttribute('href')).toMatch(/^#\/prospect\//);
  });
  it('a league with no prospects draws an empty table, no error', async () => {
    const { app } = rig(false);
    const root = await page(draftPage, app);
    expect(rows(root)).toHaveLength(0);
    expect(root.querySelector('table, .empty')).not.toBeNull();
  });
});

describe('the Prospects page', () => {
  it('shows only the team\'s prospects with the pick in place of rank, and a team picker', async () => {
    const { app } = rig();
    const root = await page(prospectsPage, app, ['TOR']);
    expect(rows(root).length).toBeGreaterThan(3);
    const heads = [...root.querySelectorAll('thead th')].map((t) => t.textContent);
    expect(heads[1]).toBe('Pick');
    expect(rows(root)[0]!.querySelector('td:nth-child(2)')!.textContent).toMatch(/^\d{4} · R\d · \d+$/);
    const picker = select(root, 'Team');
    expect(picker.value).toBe('TOR');
    expect(picker.options.length).toBe(32);
  });
  it('with no team named it shows the user\'s team', async () => {
    const { app } = rig();
    const root = await page(prospectsPage, app, []);
    expect(select(root, 'Team').value).toBe('VAN');
  });
  it('the roster page of a team links to its prospects', async () => {
    const { app } = rig();
    const root = await page(rosterPage, app, []);
    const a = [...root.querySelectorAll('a')].find((x) => x.textContent === 'Prospects')!;
    expect(a.getAttribute('href')).toBe('#/prospects/VAN');
    const other = await page((a2, r, args) => rosterPage(a2, r, args, 'club'), app, ['TOR']);
    expect([...other.querySelectorAll('a')].find((x) => x.textContent === 'Prospects')!.getAttribute('href')).toBe('#/prospects/TOR');
  });
});

describe('the prospect card', () => {
  it('shows the real man\'s facts, his pick and the estimate; no season line on a new save', async () => {
    const { app } = rig();
    const rp = PROS.players[0]!;
    const root = await page(prospectPage, app, [String(rp.nhlId)]);
    const text = root.textContent!;
    expect(root.querySelector('h1')!.textContent).toBe(rp.name);
    expect(text).toContain(rp.birthplace);
    expect(text).toContain(rp.born);
    expect(text).toContain(`${rp.year} · Round ${rp.round} · Pick ${rp.pick}`);
    expect(root.querySelector('.conf')!.getAttribute('aria-label')).toMatch(/^Confidence/);
    expect(root.querySelector('table.lines')).toBeNull();
    expect(root.querySelector('p.back a')).not.toBeNull();
  });
  it('the back link returns where he was opened from', async () => {
    const { app } = rig();
    (app as { from: unknown }).from = { hash: '#/draft', label: 'Draft' };
    const id = String(PROS.players[0]!.nhlId);
    const root = await page(prospectPage, app, [id]);
    const a = root.querySelector('p.back a')!;
    expect(a.getAttribute('href')).toBe('#/draft');
    expect(a.textContent).toBe('‹ Draft');
  });
});

describe('words', () => {
  it('no screen says club', async () => {
    const { app } = rig();
    const id = String(PROS.players[0]!.nhlId);
    const all = [await page(draftPage, app), await page(prospectsPage, app, ['TOR']), await page(prospectPage, app, [id]), await page(prospectPage, app, [(await app.client.get({ kind: 'draftBoard' } as never) as { rows: { id: string }[] }).rows[0]!.id])];
    for (const r of all) {
      expect(r.textContent).not.toMatch(/club/i);
      for (const el of r.querySelectorAll('[aria-label], [title]')) expect((el.getAttribute('aria-label') ?? '') + (el.getAttribute('title') ?? '')).not.toMatch(/club/i);
    }
  });
});
