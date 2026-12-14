/** Every place a team itself is shown draws its logo; a team with no logo file still draws. */
import { beforeAll, describe, expect, it } from 'vitest';
import type { ClubTag, HomeView, TickersView } from '../protocol';
import { homePage } from './home';
import { setClubTags } from './dom';
import { draftPage } from './draft';
import { lotteryPage } from './lottery';
import { newGamePage } from './new-game';
import { playoffsPage } from './playoffs';
import { schedulePage } from './schedule';
import { tickers } from './tickers';
import { open, page, saves } from './test-rig';

let mid = '', closed = '';
beforeAll(() => { const s = saves(); mid = s.midSeason; closed = s.closed; }, 240_000);

/** The ids whose logo is drawn inside `root` (a logo is an img.logo; its team is the one whose data: URI it carries). */
const srcs = (root: ParentNode) => [...root.querySelectorAll('img.logo')].map((i) => (i as HTMLImageElement).getAttribute('src'));
const has = async (root: ParentNode, id: string) => { const { logoOf } = await import('./logos'); return srcs(root).includes(logoOf(id)); };

describe('logos on every page', () => {
  it('New game: each team in the list has a medium logo beside its name; a team with no file keeps its chip', async () => {
    const r = open(mid);
    const list = r.call<ClubTag[]>({ type: 'get', view: { kind: 'clubs' } });
    const extra: ClubTag = { ...list[0]!, id: 'XXX', name: 'Expansion Team' };
    const app = { ...r.app, client: { get: async () => [...list, extra] } } as never;
    setClubTags([...list, extra]);
    const root = await page(newGamePage, app);
    const labels = [...root.querySelectorAll('label.pick')];
    expect(labels).toHaveLength(33);
    expect(labels.filter((l) => l.querySelector('img.logo-m') !== null)).toHaveLength(32);
    const x = labels.find((l) => l.textContent?.includes('Expansion Team'))!;
    expect(x.querySelector('img')).toBeNull();
    expect(x.querySelector('.chip')?.textContent).toBe('XXX');
  });
  it('Home: the matchup shows both teams large, the week, division, last game and scores strip show small ones', async () => {
    const r = open(mid);
    const v = r.call<HomeView>({ type: 'get', view: { kind: 'home' } });
    const root = await page(homePage, r.app);
    const m = v.matchup!;
    const marks = root.querySelectorAll('.matchup-marks img.logo-l');
    expect(marks).toHaveLength(2);
    expect(await has(root.querySelector('.matchup-marks')!, m.game.away)).toBe(true);
    expect(await has(root.querySelector('.matchup-marks')!, m.game.home)).toBe(true);
    const opp = m.game.home === v.summary.userClub ? m.game.away : m.game.home;
    expect(await has(root.querySelector('.week')!, opp)).toBe(true);
    expect(root.querySelectorAll('.r-div .nm img.logo-s')).toHaveLength(v.division.length);
    expect(root.querySelectorAll('.last-game .lastline img.logo-s')).toHaveLength(2);
    // Each team, its logo and its score are one piece (CSS keeps a piece on one line): a wrap can only fall between the two teams.
    const pieces = [...root.querySelectorAll('.last-game .lastline .fin')];
    expect(pieces).toHaveLength(2);
    for (const f of pieces) {
      expect(f.querySelector('img.logo-s')).not.toBeNull();
      expect(f.textContent).toMatch(/^.+ \d+$/);
    }
    expect(root.querySelectorAll('.ticker .tk-game img.logo-s').length).toBeGreaterThanOrEqual(2);
  });
  it('the top bar day chips show the opponent small logo', async () => {
    const r = open(mid);
    const view = r.call<TickersView>({ type: 'get', view: { kind: 'tickers' } } as never);
    const t = tickers();
    t.setSummary(r.call({ type: 'get', view: { kind: 'summary' } }) as never);
    t.setView(view);
    const day = view.days.find((d) => d.game !== null)!;
    expect(await has(t.cal, day.game!.opp)).toBe(true);
    t.stop();
  });
  it('Calendar: the month cells and the day page show the logos', async () => {
    const r = open(mid);
    (r.app as { summary: unknown }).summary = r.call({ type: 'get', view: { kind: 'summary' } });
    const month = await page(schedulePage, r.app, []);
    expect(month.querySelectorAll('.cell .opp img.logo-s').length).toBeGreaterThan(5);
    expect(month.querySelectorAll('.cal-list .opp img.logo-s').length).toBeGreaterThan(5);
    const day = await page(schedulePage, r.app, ['day']);
    expect(day.querySelectorAll('.sb-team img.logo-s').length).toBeGreaterThanOrEqual(2);
  });
  it('Playoffs, Draft and Lottery: the series, the clock and the lists show the logos', async () => {
    const r = open(closed);
    const po = await page(playoffsPage, r.app, []);
    expect(po.querySelectorAll('img.logo-s').length).toBeGreaterThan(4);
    r.call({ type: 'lotteryReveal', all: true } as never);
    const lot = await page(lotteryPage, r.app);
    expect(lot.querySelectorAll('.lot-name img.logo-s').length).toBeGreaterThan(10);
    r.call({ type: 'draftAuto', on: false } as never);
    const dr = await page(draftPage, r.app);
    expect(dr.querySelectorAll('img.logo-s').length).toBeGreaterThan(0);
  });
});
