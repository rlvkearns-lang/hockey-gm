/**
 * The roster tables: game stats right after identity and rating, and a Regular season / Playoffs switch that
 * re-points every stat column (and its sort) at the playoff numbers.
 */
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { goalieTotals, newLeague, simUntil, skaterTotals, type LeagueFile, type LeagueState } from '@hockey/league';
import { simulateQuick } from '@hockey/sim';
import leagueJson from '@hockey/data/league.json';
import type { RosterView } from './protocol';
import { linesView, rosterView } from './views-club';
import { rosterPage } from './ui/roster';
import type { App } from './ui/app';

const FILE = leagueJson as unknown as LeagueFile;
// The owner's order (2026-12-15): G, A, P, the contract, then the other stats. GP leads as in every other stat line.
const SKATER_SCORING = ['GP', 'G', 'A', 'P'];
const SKATER_STATS = ['+/−', 'S', 'S%', 'HIT', 'BLK', 'TOI/GP', 'PP/GP', 'SH/GP', 'PPG', 'PPP', 'SHG', 'GWG', 'FO%', 'TK', 'GV', 'PIM', 'FGT'];
const GOALIE_GAMES = ['GP', 'GS', 'W', 'L', 'OT'];
const GOALIE_STATS = ['SA', 'SV', 'SV%', 'GAA', 'SO'];

let october: LeagueState, playoffs: LeagueState;
beforeAll(() => {
  october = newLeague(FILE, 'TOR', 5, { growth: true });
  playoffs = simUntil(simUntil(newLeague(FILE, 'TOR', 5, { growth: true }), simulateQuick, 'seasonEnd'), simulateQuick, 'roundEnd');
}, 120_000);
beforeEach(() => { document.body.replaceChildren(); try { localStorage.clear(); } catch { /* none */ } });

async function draw(v: RosterView, route: 'roster' | 'club' = 'roster'): Promise<HTMLElement> {
  const root = document.createElement('div');
  document.body.append(root);
  // A team's page also asks for its lines: an empty set here (club-lines.test.ts covers them).
  const noLines = { club: v.club, skaters: [], goalies: [], groups: [], goalie: { own: null, starter: '', backup: null, backupEvery: 0 }, notes: [] };
  const app = { client: { get: async (q: { kind: string }) => (q.kind === 'lines' ? noLines : v) }, setSummary() {}, status() {}, refresh() {} } as unknown as App;
  await rosterPage(app, root, route === 'club' ? ['TOR'] : [], route);
  return root;
}
const heads = (t: Element) => [...t.querySelectorAll('thead th')].map((th) => th.textContent);
const tables = (root: HTMLElement) => [...root.querySelectorAll('table')];
const noPot = (v: RosterView): RosterView => ({ ...v, rows: v.rows.map((r) => ({ ...r, potential: null })) });
const col = (t: Element, label: string) => [...t.querySelectorAll('thead th')].findIndex((th) => th.textContent === label);
const cells = (t: Element, label: string) => { const i = col(t, label); return [...t.querySelectorAll('tbody tr:not(.group)')].map((tr) => tr.children[i]!.textContent); };
const btn = (root: HTMLElement, label: string) => [...root.querySelectorAll('button')].find((b) => b.textContent === label) as HTMLButtonElement | undefined;
const sortBtn = (t: Element, label: string) => t.querySelectorAll('thead th button')[col(t, label)] as HTMLButtonElement;

describe('column order', () => {
  it('skaters and goalies: identity and rating, then G A P and the contract, then the other stats; with and without POT; no Dress column', async () => {
    const v = rosterView(october);
    for (const [view, route] of [[v, 'roster'], [noPot(v), 'roster'], [v, 'club'], [noPot(v), 'club']] as const) {
      const root = await draw(view, route);
      const pot = view === v ? ['POT'] : [];
      const [sk, gk] = tables(root);
      expect(heads(sk!)).toEqual(['#', 'Player', 'Pos', 'OVR', ...pot, 'Age', 'Next game', ...SKATER_SCORING, 'CAP', 'UNTIL', ...SKATER_STATS, 'Style', 'Badges']);
      expect(heads(gk!)).toEqual(['#', 'Player', 'Pos', 'OVR', ...pot, 'Age', 'Next game', ...GOALIE_GAMES, 'CAP', 'UNTIL', ...GOALIE_STATS]);
      expect(root.querySelector('button[data-scratch]')).toBeNull();
      expect(sk!.querySelector('th[data-key=gp]')!.classList.contains('sep')).toBe(true);
      expect(sk!.querySelector('th[data-key=status]')!.classList.contains('sep')).toBe(true);
      expect(gk!.querySelector('th[data-key=status]')!.classList.contains('sep')).toBe(true);
    }
  });
});

describe('the contract columns', () => {
  it('the end of the contract reads as years left ("1 YR", "5 YR"), in both tables', async () => {
    const v = rosterView(october);
    const root = await draw(v);
    for (const t of tables(root)) {
      const c = cells(t, 'UNTIL');
      expect(c.length).toBeGreaterThan(0);
      for (const x of c) expect(x).toMatch(/^(\d+ YR|—)$/);
    }
    // The brief's example: a man with five seasons on his contract shows 5 YR.
    const five = october.clubs.flatMap((c) => c.players.filter((p) => p.contract?.years.length === 5).map((p) => ({ club: c.id, id: p.id })))[0]!;
    const view = rosterView(october, five.club);
    const row = view.rows.find((r) => r.id === five.id)!;
    expect(row.yearsLeft).toBe(5);
    const root5 = await draw(view, 'club');
    const t5 = tables(root5)[row.position === 'G' ? 1 : 0]!;
    const tr = [...t5.querySelectorAll('tbody tr:not(.group)')].find((x) => x.textContent!.includes(row.name))!;
    expect(tr.children[col(t5, 'UNTIL')]!.textContent).toBe('5 YR');
    const p = v.rows.find((r) => r.yearsLeft !== null)!;
    expect(p.yearsLeft).toBeGreaterThanOrEqual(1);
    expect(cells(tables(root)[0]!, 'UNTIL').some((x) => /^\d+ YR$/.test(x ?? ''))).toBe(true);
  });
});

describe('playoff numbers in the view', () => {
  it('hasPlayoffs is false in October and rows carry no playoff line; the page has no switch', async () => {
    const v = rosterView(october);
    expect(v.hasPlayoffs).toBe(false);
    expect(v.rows.every((r) => r.playoffs === null)).toBe(true);
    const root = await draw(v);
    expect(root.querySelector('.phase-switch')).toBeNull();
  });
  it('in the playoffs a row\'s playoffs equal the league totals; a man with no playoff game has null', () => {
    const clubs = [...new Set(skaterTotals(playoffs, { playoffs: true }).map((s) => s.club))];
    expect(clubs.length).toBeGreaterThan(0);
    const v = rosterView(playoffs, clubs[0]);
    expect(v.hasPlayoffs).toBe(true);
    const sk = new Map(skaterTotals(playoffs, { playoffs: true, club: clubs[0] }).map((x) => [x.id, x]));
    const gk = new Map(goalieTotals(playoffs, { playoffs: true, club: clubs[0] }).map((x) => [x.id, x]));
    let some = 0, none = 0;
    for (const r of v.rows) {
      const s = sk.get(r.id), g = gk.get(r.id);
      if (s === undefined && g === undefined) { expect(r.playoffs).toBeNull(); none++; continue; }
      some++;
      if (s !== undefined) expect([r.playoffs!.gp, r.playoffs!.g, r.playoffs!.a, r.playoffs!.p, r.playoffs!.plusMinus, r.playoffs!.shots]).toEqual([s.gp, s.g, s.a, s.p, s.plusMinus, s.shots]);
      if (g !== undefined) expect([r.playoffs!.gp, r.playoffs!.w, r.playoffs!.saves, r.playoffs!.shotsAgainst, r.playoffs!.shutouts]).toEqual([g.gp, g.w, g.saves, g.sa, g.shutouts]);
    }
    expect(some).toBeGreaterThan(0);
    expect(none).toBeGreaterThan(0);
  });
});

describe('the switch', () => {
  const clubIn = () => skaterTotals(playoffs, { playoffs: true })[0]!.club;
  const pcells = (t: Element, label: string) => cells(t, label);

  it('Playoffs re-points the stat cells; sorting by P orders by playoff points with blanks last; Regular season keeps the sort', async () => {
    const v = rosterView(playoffs, clubIn());
    const root = await draw(v, 'club');
    const sw = root.querySelector('.phase-switch')!;
    expect(sw.querySelectorAll('button')).toHaveLength(2);
    expect(btn(root, 'Regular season')!.getAttribute('aria-pressed')).toBe('true');
    const sk = () => tables(root)[0]!;
    const reg = pcells(sk(), 'P');
    btn(root, 'Playoffs')!.click();
    expect(btn(root, 'Playoffs')!.getAttribute('aria-pressed')).toBe('true');
    expect(localStorage.getItem('hockey-gm.rosterPhase')).toBe('playoffs');
    expect(pcells(sk(), 'P')).not.toEqual(reg);
    // Rows sort inside each group (forwards, defence): per group, numbers in order then the blanks.
    const groups = (): string[][] => {
      const out: string[][] = [];
      const i = col(sk(), 'P');
      for (const tr of sk().querySelectorAll('tbody tr')) { if (tr.classList.contains('group')) out.push([]); else out[out.length - 1]!.push(tr.children[i]!.textContent ?? ''); }
      return out;
    };
    expect(new Set(pcells(sk(), 'GP')).size).toBeGreaterThan(1);
    sortBtn(sk(), 'P').click(); // numbers high first
    let blanks = 0;
    for (const g of groups()) {
      const nums = g.filter((x) => x !== '');
      blanks += g.length - nums.length;
      expect(g.slice(nums.length).every((x) => x === '')).toBe(true);
      expect([...nums.map(Number)].sort((a, b) => b - a)).toEqual(nums.map(Number));
    }
    expect(blanks).toBeGreaterThan(0);
    const shown = pcells(sk(), 'P');
    sortBtn(sk(), 'P').click(); // ascending: blanks still last
    for (const g of groups()) {
      const nums = g.filter((x) => x !== '');
      expect(g.slice(nums.length).every((x) => x === '')).toBe(true);
      expect(nums.map(Number)).toEqual([...nums.map(Number)].sort((a, b) => a - b));
    }
    btn(root, 'Regular season')!.click();
    expect(pcells(sk(), 'P')).not.toEqual(shown);
    expect(sk().querySelector('th[data-key=p]')!.getAttribute('aria-sort')).toBe('ascending');
    for (const g of groups()) expect(g.map(Number)).toEqual([...g.map(Number)].sort((a, b) => a - b));
  });

  it('a remembered Playoffs with no playoff numbers shows the regular season and no switch', async () => {
    localStorage.setItem('hockey-gm.rosterPhase', 'playoffs');
    const v = rosterView(october);
    const root = await draw(v);
    expect(root.querySelector('.phase-switch')).toBeNull();
    expect(cells(tables(root)[0]!, 'GP')).toEqual(v.rows.filter((r) => r.position !== 'G').map((r) => String(r.gp)).sort(() => 0));
  });

  it('a remembered Playoffs shows the playoffs when the page has them', async () => {
    localStorage.setItem('hockey-gm.rosterPhase', 'playoffs');
    const root = await draw(rosterView(playoffs, clubIn()), 'club');
    expect(btn(root, 'Playoffs')!.getAttribute('aria-pressed')).toBe('true');
  });
});

describe('opponent lineup cards', () => {
  it('keeps the active unit and reads the same season as the roster tables', async () => {
    const team = skaterTotals(playoffs, { playoffs: true })[0]!.club;
    const roster = rosterView(playoffs, team);
    const lines = linesView(playoffs, team);
    const app = { client: { get: async (q: { kind: string }) => q.kind === 'lines' ? lines : roster } } as unknown as App;
    const root = document.createElement('div');
    await rosterPage(app, root, [team, 'powerPlay'], 'club');
    const values = (group: string) => [...root.querySelectorAll(`.cl-${group} .cl-man .cl-stats strong`)].map(el => el.textContent);
    const id = lines.groups.find(g => g.key === 'powerPlay')!.units[0]!.slots[0]!.playing;
    const player = lines.skaters.find(p => p.id === id)!;
    const starter = lines.goalies.find(p => p.id === lines.goalie.starter)!;
    for (const phase of ['Playoffs', 'Regular season']) {
      btn(root, phase)!.click();
      expect(root.querySelector('.cl-nav [aria-current]')!.textContent).toBe('Power play');
      expect(root.querySelector('.cl-powerPlay')!.hasAttribute('hidden')).toBe(false);
      expect(root.querySelector('.cl-forwards')!.hasAttribute('hidden')).toBe(true);
      const s = phase === 'Playoffs' ? player.playoffs : player;
      const g = phase === 'Playoffs' ? starter.playoffs : starter;
      expect(values('powerPlay').slice(0, 3)).toEqual(s ? [String(s.g), String(s.a), String(s.g + s.a)] : ['—', '—', '—']);
      expect(values('goalies').slice(0, 3)).toEqual([String(g?.gp ?? '—'), g?.svPct || '—', g?.gaa || '—']);
    }
    expect(root.querySelector('.cl-nav [aria-current]')!.getAttribute('href')).toBe(`#/club/${team}/powerPlay`);
  });
});
