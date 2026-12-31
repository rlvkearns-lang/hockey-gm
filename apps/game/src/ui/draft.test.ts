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
    client: { get: async (view: unknown) => call({ type: 'get', view } as never), star: async (id: string) => call({ type: 'star', prospect: id } as never), sendScout: async (id: string, focus?: string) => call({ type: 'sendScout', prospect: id, ...(focus === undefined ? {} : { focus }) } as never) },
    summary: null, from: null, setSummary() {}, status() {}, refresh() {},
  } as unknown as App;
  return { call, app, handler };
}
const draftIds = async (app: App) => (await app.client.get({ kind: 'draftBoard' } as never) as { rows: { id: string; position: string }[] }).rows;
const page = async (fn: (a: App, r: HTMLElement, args: string[]) => Promise<void> | void, app: App, args: string[] = []): Promise<HTMLElement> => {
  const root = document.createElement('div');
  await fn(app, root, args);
  return root;
};
const rows = (root: HTMLElement) => [...root.querySelectorAll('tbody tr')] as HTMLElement[];
const names = (root: HTMLElement) => rows(root).map((r) => r.querySelector('a[href^="#/prospect/"]')!.textContent);
const select = (root: HTMLElement, label: string) => root.querySelector(`select[aria-label="${label}"]`) as HTMLSelectElement;
const flush = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); };
const pick = (s: HTMLSelectElement, v: string) => { s.value = v; s.dispatchEvent(new Event('change')); };

describe('the Draft board', () => {
  it('draws the class in public rank order with the columns of the brief', async () => {
    const { app } = rig();
    const root = await page(draftPage, app);
    expect(rows(root)).toHaveLength(300);
    expect(root.querySelector('h1')!.textContent).toBe('Draft');
    // A drawn head (the Gem / Bust marks) reads by its sort button's name.
    const heads = [...root.querySelectorAll('thead th')].map((t) => t.querySelector('button.sort')?.getAttribute('aria-label') ?? t.textContent);
    expect(heads).toEqual(['Rk', 'Our', 'Player', 'Pos', 'Type', 'Ceiling', 'Gem / Bust', 'Range', 'Seen', 'Comp']);
    expect(rows(root)[0]!.querySelector('td:nth-child(1)')!.textContent).toBe('1');
  });
  it('a man nobody has watched shows ?, a full faint bar and a dash for our rank, type, seen and comp', async () => {
    const { app } = rig();
    const root = await page(draftPage, app);
    const r = rows(root)[0]!;
    expect(r.querySelector('td.c-st')!.textContent).toBe('?');
    expect(r.querySelector('td.c-range .rbar.unknown')).not.toBeNull();
    expect(r.querySelector('td.c-range .rtxt')).toBeNull();
    for (const c of ['c-seen', 'c-type', 'c-comp', 'c-our']) expect(r.querySelector(`td.${c}`)!.textContent, c).toBe('—');
  });
  it('a man with no line this season shows a dash in GP and P', async () => {
    const { app } = rig();
    const root = await page(draftPage, app);
    (root.querySelector('button[data-view="stats"]') as HTMLButtonElement).click();
    expect(rows(root)[0]!.querySelector('td:nth-child(7)')!.textContent).toBe('—');
    expect(rows(root)[0]!.querySelector('td:nth-child(10)')!.textContent).toBe('—');
  });
  it('a goalie shows his save percentage in a column of its own, and that column sorts goalies by it', async () => {
    const { app, handler } = rig();
    const st = handler.state()!;
    const ids = draftIds(app);
    const gs = (await ids).filter((r) => r.position === 'G').slice(0, 3), sk = (await ids).find((r) => r.position !== 'G')!;
    const line = (id: string, l: [number, string, number, number, number]) => { const i = st.prospects!.findIndex((p) => p.id === id); st.prospects![i] = { ...st.prospects![i]!, lines: [l] }; };
    line(gs[0]!.id, [2026, 'OHL', 20, 905, 0]); line(gs[1]!.id, [2026, 'OHL', 20, 931, 0]); line(gs[2]!.id, [2026, 'OHL', 20, 912, 0]); line(sk.id, [2026, 'OHL', 20, 5, 7]);
    const root = await page(draftPage, app);
    (root.querySelector('button[data-view="stats"]') as HTMLButtonElement).click();
    const cell = (id: string, n = 15) => rows(root).find((r) => r.querySelector(`a[href="#/prospect/${id}"]`) !== null)!.querySelector(`td:nth-child(${n})`)!.textContent;
    expect(cell(gs[0]!.id)).toBe('.905');
    expect(cell(gs[1]!.id)).toBe('.931');
    expect(cell(sk.id, 10)).toBe('12');
    expect(cell(sk.id)).toBe('—');
    expect(cell(gs[0]!.id, 10)).toBe('—');
    pick(select(root, 'Position'), 'G');
    (root.querySelector('th[data-key="sv"] button') as HTMLButtonElement).click();
    const got = rows(root).slice(0, 3).map((r) => r.lastElementChild!.textContent);
    expect(got).toEqual(['.931', '.912', '.905']);
    pick(select(root, 'Position'), 'All');
    (root.querySelector('th[data-key="rank"] button') as HTMLButtonElement).click();
    (root.querySelector('button[data-view="scouting"]') as HTMLButtonElement).click();
  });
  it('filters by position, by league and by Show, and keeps them while the game is open', async () => {
    const { app } = rig();
    let root = await page(draftPage, app);
    pick(select(root, 'Position'), 'G');
    const goalies = rows(root);
    expect(goalies.length).toBeGreaterThan(5);
    expect(goalies.length).toBeLessThan(60);
    expect(goalies.every((r) => r.querySelector('td.c-pos')!.textContent === 'G')).toBe(true);
    pick(select(root, 'Position'), 'D');
    expect(rows(root).every((r) => ['LD', 'RD'].includes(r.querySelector('td.c-pos')!.textContent!))).toBe(true);
    pick(select(root, 'Position'), 'All');
    const lg = [...select(root, 'League').options].map((o) => o.value).filter((v) => v !== 'All')[0]!;
    pick(select(root, 'League'), lg);
    (root.querySelector('button[data-view="stats"]') as HTMLButtonElement).click();
    expect(rows(root).every((r) => r.querySelector('td.c-lg')!.textContent!.startsWith(lg))).toBe(true);
    (root.querySelector('button[data-view="scouting"]') as HTMLButtonElement).click();
    pick(select(root, 'League'), 'All');
    // Two stars (from the panel), then Show: Saved.
    const wanted = [names(root)[2]!, names(root)[7]!];
    for (const i of [2, 7]) {
      (rows(root)[i]!.querySelector('a.plink') as HTMLElement).click();
      await flush();
      (root.querySelector('button.star-toggle') as HTMLButtonElement).click();
      await flush();
    }
    expect(root.querySelectorAll('.m-star')).toHaveLength(2);
    pick(select(root, 'Show'), 'saved');
    expect(names(root)).toEqual(wanted);
    // Opened again later: the filter is still there.
    root = await page(draftPage, app);
    expect(select(root, 'Show').value).toBe('saved');
    expect(names(root)).toEqual(wanted);
    pick(select(root, 'Show'), 'all');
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
    expect(rows(root).map((r) => r.querySelector('td:nth-child(1)')!.textContent)).toEqual(rows(root).map((_, i) => String(i + 1)));
  });
  it('names stay links to the card; no row carries a face', async () => {
    const { app } = rig();
    const root = await page(draftPage, app);
    // The only drawings are the gem and bust marks (the column head's among them): no picture of a man.
    expect(root.querySelectorAll('img, svg:not(.mark), canvas')).toHaveLength(0);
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
    expect(heads[0]).toBe('Pick');
    expect(rows(root)[0]!.querySelector('td:nth-child(1)')!.textContent).toMatch(/^\d{4}R\d · \d+$/);
    const picker = select(root, 'Team');
    expect(picker.value).toBe('TOR');
    expect(picker.options.length).toBe(32);
  });
  it('draws the rows in the view\'s order (best estimate first) when no column was clicked', async () => {
    const { app } = rig();
    const v = await app.client.get({ kind: 'prospects', club: 'TOR' } as never) as { rows: { id: string }[] };
    const root = await page(prospectsPage, app, ['TOR']);
    const got = rows(root).map((r) => decodeURIComponent(r.querySelector('a[href^="#/prospect/"]')!.getAttribute('href')!.slice('#/prospect/'.length)));
    expect(got).toEqual(v.rows.map((r) => r.id));
  });
  it('an unknown team shows the user\'s own team\'s prospects', async () => {
    const { app } = rig();
    const root = await page(prospectsPage, app, ['XXX']);
    expect(select(root, 'Team').value).toBe('VAN');
    expect(rows(root).length).toBeGreaterThan(0);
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
    expect(root.querySelector('.pp .pp-unscouted')!.textContent).toBe('Not scouted');
    // A rival's man cannot be sent for.
    expect(root.querySelector('.pp [data-act="send"]')).toBeNull();
    const keys = [...root.querySelectorAll('.kv > span')].map((e) => e.textContent);
    expect(keys).toContain('Plays for');
    expect(keys).toContain('Rights');
    expect(keys).not.toContain('Team');
    expect(root.querySelector('table.lines')).toBeNull();
    expect(root.querySelector('p.back a')).not.toBeNull();
  });
  it('a class member\'s card has the same panel, with Send a scout that turns into Scout sent', async () => {
    const { app } = rig();
    const id = (await draftIds(app))[0]!.id;
    const root = await page(prospectPage, app, [id]);
    expect(root.querySelector('.pp.card .pp-head')!.textContent).toBe('NOT SCOUTED');
    (root.querySelector('.pp [data-act="send"]') as HTMLButtonElement).click();
    (root.querySelector('.pp-menu [data-focus="potential"]') as HTMLButtonElement).click();
    await flush();
    expect(root.querySelector('.pp [data-act="send"]')).toBeNull();
    expect(root.querySelector('.pp [data-act="sent"]')!.textContent).toBe('Scout sent · Potential');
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

describe('the star reaches the save', () => {
  it('after the star command the text the game would autosave loads back with the id in starred', async () => {
    const { call } = rig();
    const id = (call<{ rows: { id: string }[] }>({ type: 'get', view: { kind: 'draftBoard' } } as never)).rows[4]!.id;
    expect(call<{ starred: boolean }>({ type: 'star', prospect: id } as never).starred).toBe(true);
    const json = call<string>({ type: 'get', view: { kind: 'save' } } as never);
    const h2 = createHandler(undefined, FILE, undefined, undefined, PROS);
    let reply: FromWorker | undefined;
    h2.handle({ type: 'load', json, id: 1 } as never, (m) => { if (m.type === 'reply') reply = m; });
    expect(reply).toMatchObject({ ok: true });
    expect(h2.state()!.starred).toContain(id);
    let b: FromWorker | undefined;
    h2.handle({ type: 'get', view: { kind: 'draftBoard' }, id: 2 } as never, (m) => { if (m.type === 'reply') b = m; });
    const row = ((b as { data: { rows: { id: string; starred: boolean }[] } }).data.rows).find((r) => r.id === id)!;
    expect(row.starred).toBe(true);
  });
});
