import { describe, expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import { newLeague, simUntil, type LeagueFile, type LeagueState } from '@hockey/league';
import { simulateQuick } from '@hockey/sim';
import { home, summary, tickersView } from '../views';
import { topBar } from './nav';
import type { App } from './app';
import { homePage } from './home';

const fresh = () => newLeague(leagueJson as unknown as LeagueFile, 'VAN', 7);
async function rates(st: LeagueState, section: 'summary' | '.rate-detail' = 'summary') {
  const root = document.createElement('div');
  await homePage({ client: { get: async () => home(st) } } as unknown as App, root);
  return [...root.querySelectorAll(`.club-rates ${section} strong`)].map(n => n.textContent);
}

describe('Home regular-season rates', () => {
  it('leaves rates blank before the first game', async () => {
    expect(await rates(fresh())).toEqual(['0', '—', '—', '—']);
    expect(await rates(fresh(), '.rate-detail')).toEqual(['0', '—', '—', '—']);
  });

  it('weights opportunities on both sides of the rink and ignores playoff games', async () => {
    const st = simUntil(fresh(), simulateQuick, 'week');
    let count = 0;
    for (const game of st.schedule) {
      if (game.home !== 'VAN' && game.away !== 'VAN') continue;
      const rec = st.results[game.id];
      if (!rec || rec.trimmed) continue;
      const t = rec.result.team;
      // Force one home and one road box with unequal opportunity counts.
      if ((game.home === 'VAN') !== (count === 0)) [game.home, game.away] = [game.away, game.home];
      const [us, them] = game.home === 'VAN' ? [t.home, t.away] : [t.away, t.home];
      us.ppGoals = count === 0 ? 1 : 0;
      us.ppOpportunities = count === 0 ? 1 : count === 1 ? 3 : 0;
      them.ppGoals = count === 1 ? 1 : 0;
      them.ppOpportunities = count === 0 ? 3 : count === 1 ? 2 : 0;
      count++;
    }
    expect(count).toBeGreaterThanOrEqual(2);
    const slot = st.schedule.find(g => (g.home === 'VAN' || g.away === 'VAN') && st.results[g.id])!;
    const first = st.results[slot.id]!;
    st.schedule.push({ ...slot, id: 'R1-G1', round: 1 });
    st.results['R1-G1'] = { ...first, id: 'R1-G1' };
    expect((await rates(st)).slice(2)).toEqual(['25.0%', '80.0%']);
    const team = home(st).division.find(t => t.club === 'VAN')!;
    expect(await rates(st, '.rate-detail')).toEqual([String(team.diff), (team.ga / team.gp).toFixed(2), '1/4', '1/5']);
    st.results[slot.id] = { id: slot.id, trimmed: true, result: first.result };
    expect((await rates(st)).slice(2)).toEqual(['—', '—']);
    expect((await rates(st, '.rate-detail')).slice(2)).toEqual(['—', '—']);
  });
});

it('keeps one social band and its current post across Home and other pages', () => {
  const st = simUntil(fresh(), simulateQuick, 'week');
  const bar = topBar(() => {}, () => {});
  const jumps = document.createElement('div');
  try {
    bar.update(summary(st), 'home');
    bar.setTickers(tickersView(st));
    bar.placeSocial(jumps);
    const band = jumps.querySelector<HTMLElement>('.tkr-social')!;
    const chips = jumps.querySelector<HTMLElement>('.tkr-chips')!;
    expect(chips).toBeTruthy();
    const dot = band.querySelectorAll<HTMLButtonElement>('.tkr-dot')[1]!;
    dot.click();
    bar.placeSocial(null);
    expect(bar.el.querySelector('.tkr-social')).toBe(band);
    expect(dot.getAttribute('aria-current')).toBe('true');
    const toggle = bar.el.querySelector<HTMLButtonElement>('.ticker-toggle')!;
    toggle.click();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(bar.el.querySelector('#ticker-panel.expanded .tkr-social')).toBe(band);
    expect(bar.el.querySelector('#ticker-panel.expanded .tkr-chips')).toBe(chips);
    bar.placeSocial(jumps);
    expect(bar.el.querySelector('.tkr-social')).toBeNull();
    expect(jumps.firstChild).toBe(band);
    expect(jumps.querySelector('.tkr-chips')).toBe(chips);
  } finally {
    bar.stop();
  }
});
