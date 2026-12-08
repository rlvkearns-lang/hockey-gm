/** The Lineup chips in the playoffs: the last row shows playoff numbers, with a switch back to the regular season. */
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { goalieTotals, newLeague, simUntil, skaterTotals, type LeagueFile, type LeagueState } from '@hockey/league';
import { simulateQuick } from '@hockey/sim';
import leagueJson from '@hockey/data/league.json';
import type { LinesView } from './protocol';
import { linesView } from './views-club';
import { linesPage } from './ui/lines';
import type { App } from './ui/app';

const FILE = leagueJson as unknown as LeagueFile;
let october: LeagueState, playoffs: LeagueState, club = '';
beforeAll(() => {
  october = newLeague(FILE, 'TOR', 5, { growth: true });
  const po = simUntil(simUntil(newLeague(FILE, 'TOR', 5, { growth: true }), simulateQuick, 'seasonEnd'), simulateQuick, 'roundEnd');
  // The owner's team is one that is playing in them.
  club = skaterTotals(po, { playoffs: true })[0]!.club;
  playoffs = { ...po, userClub: club };
}, 120_000);
beforeEach(() => { document.body.replaceChildren(); try { localStorage.clear(); } catch { /* none */ } });

async function draw(v: LinesView): Promise<HTMLElement> {
  const root = document.createElement('div');
  document.body.append(root);
  const app = { client: { get: async () => v }, setSummary() {}, status() {}, refresh() {} } as unknown as App;
  await linesPage(app, root);
  return root;
}
const last = (root: HTMLElement, id: string) => root.querySelector(`.chip[data-player="${id}"] .chip-last`)!.textContent;
const phaseBtns = (root: HTMLElement) => [...root.querySelectorAll<HTMLButtonElement>('.chips-phase button')];

describe('the lines view', () => {
  it('before any playoff game: no playoff line on any man, and the view says so', () => {
    const v = linesView(october);
    expect(v.hasPlayoffs).toBe(false);
    expect(v.inPlayoffs).toBe(false);
    expect([...v.skaters, ...v.goalies].every((o) => o.playoffs === null)).toBe(true);
  });
  it('in the playoffs: each man who has played in them carries his playoff games, goals and assists (a goalie his wins and save %)', () => {
    const v = linesView(playoffs);
    expect(v.hasPlayoffs).toBe(true);
    expect(v.inPlayoffs).toBe(true);
    const sk = new Map(skaterTotals(playoffs, { club, playoffs: true }).map((x) => [x.id, x]));
    const gk = new Map(goalieTotals(playoffs, { club, playoffs: true }).map((x) => [x.id, x]));
    const played = v.skaters.filter((o) => o.playoffs !== null);
    expect(played.length).toBeGreaterThan(10);
    for (const o of v.skaters) {
      const s = sk.get(o.id);
      if (s === undefined || s.gp === 0) expect(o.playoffs).toBeNull();
      else expect(o.playoffs).toEqual({ gp: s.gp, g: s.g, a: s.a, wins: 0, svPct: '' });
    }
    const g = v.goalies.find((o) => o.playoffs !== null)!;
    expect(g.playoffs!.gp).toBe(gk.get(g.id)!.gp);
    expect(g.playoffs!.wins).toBe(gk.get(g.id)!.w);
    expect(g.playoffs!.svPct).toMatch(/^\.\d{3}$/);
    // The regular-season numbers are still there.
    expect(played[0]!.gp).toBeGreaterThan(played[0]!.playoffs!.gp);
  });
});

describe('the Lineup page', () => {
  it('in the playoffs the chips show playoff numbers first; the switch shows the regular season and back', async () => {
    const v = linesView(playoffs);
    const o = v.skaters.find((x) => x.playoffs !== null && root0(v).has(x.id))!;
    const root = await draw(v);
    const btns = phaseBtns(root);
    expect(btns.map((b) => b.textContent)).toEqual(['Playoffs', 'Regular season']);
    expect(btns.map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false']);
    const po = `${o.playoffs!.gp} GP · ${o.playoffs!.g} G · ${o.playoffs!.a} A · ${o.playoffs!.g + o.playoffs!.a} P`;
    const reg = `${o.gp} GP · ${o.g} G · ${o.a} A · ${o.g + o.a} P`;
    expect(last(root, o.id)).toBe(po);
    btns[1]!.click();
    expect(last(root, o.id)).toBe(reg);
    expect(phaseBtns(root).map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'true']);
    phaseBtns(root)[0]!.click();
    expect(last(root, o.id)).toBe(po);
  });
  it('a man with no playoff game shows a dash under Playoffs; Contract hides the switch', async () => {
    const v = linesView(playoffs);
    const idle = { ...v.skaters.find((x) => root0(v).has(x.id))!, playoffs: null };
    const root = await draw({ ...v, skaters: v.skaters.map((x) => (x.id === idle.id ? idle : x)) });
    expect(last(root, idle.id)).toBe('—');
    const contract = [...root.querySelectorAll<HTMLButtonElement>('.chips-switch button')].find((b) => b.textContent === 'Contract')!;
    contract.click();
    expect(root.querySelector<HTMLElement>('.chips-phase')!.hidden).toBe(true);
  });
  it('with no playoff game played there is no switch and the chips show the season', async () => {
    const root = await draw(linesView(october));
    expect(root.querySelector('.chips-phase')).toBeNull();
  });
});

/** The men on a forward line or a pair (they have a chip with `data-player`). */
function root0(v: LinesView): Set<string> {
  return new Set(v.groups.filter((g) => g.key === 'forwards' || g.key === 'defence').flatMap((g) => g.units.flatMap((u) => u.slots.map((s) => s.playing))));
}
