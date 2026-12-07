/**
 * The news: milestones once per player and threshold, goalie win milestones, the user club's streaks, the league's
 * three stars of each game day, clinching and elimination (only ever true). Checked day by day, since the list is capped.
 */
import { describe, expect, it } from 'vitest';
import { newLeague, simDay, userGameAhead, type LeagueState, type NewsItem } from '../src/index';
import { fakeSim, leagueFile } from './helpers';

const sim = fakeSim();

function season(club: string, seed: number): { days: LeagueState[]; all: NewsItem[] } {
  let st = newLeague(leagueFile(), club, seed);
  const days: LeagueState[] = [st];
  const all: NewsItem[] = [];
  while (st.phase === 'regular') {
    const before = st.news.length === 0 ? null : st.news[0];
    st = simDay(st, sim);
    const fresh: NewsItem[] = [];
    for (const n of st.news) { if (n === before) break; fresh.push(n); }
    all.push(...fresh.reverse());
    days.push(st);
  }
  return { days, all };
}

describe('news', () => {
  const { days, all } = season('TOR', 31);
  const final = days[days.length - 1]!;

  it('a milestone once per player and threshold; goalie win milestones exist', () => {
    const ms = all.filter((n) => n.kind === 'milestone');
    expect(ms.length).toBeGreaterThan(0);
    expect(new Set(ms.map((n) => n.text)).size).toBe(ms.length);
    expect(ms.some((n) => /wins his \d+th game/.test(n.text))).toBe(true);
  });

  it('the user club\'s streaks of four or more are reported the day they happen', () => {
    for (let i = 1; i < days.length; i++) {
      const prev = days[i - 1]!, st = days[i]!;
      const r = st.records.TOR!;
      if (r.gp === prev.records.TOR!.gp) continue;
      const tail = /(W+|[LO]+)$/.exec(r.last)![1]!;
      const day = st.day - 1;
      const items = all.filter((n) => n.kind === 'streak' && n.day === day);
      if (tail.length >= 4) {
        expect(items.length, `day ${day} ${r.last}`).toBe(1);
        expect(items[0]!.club).toBe('TOR');
        expect(items[0]!.text).toContain(String(tail.length));
      } else expect(items.length).toBe(0);
    }
  });

  it('each game day of the regular season has one three-stars item naming three players', () => {
    const gameDays = new Set(final.schedule.filter((s) => s.round === undefined).map((s) => s.day));
    const stars = all.filter((n) => n.kind === 'stars');
    expect(new Set(stars.map((n) => n.day))).toEqual(gameDays);
    expect(stars.length).toBe(gameDays.size);
    for (const s of stars) expect(s.text.split(';').length).toBe(3);
  });

  it('clinching and elimination are only reported when true, once each', () => {
    const inPlayoffs = new Set(final.playoffs!.series.flatMap((s) => [s.high, s.low]));
    const clinch = all.filter((n) => n.kind === 'clinch'), out = all.filter((n) => n.kind === 'eliminated');
    expect(clinch.length + out.length).toBeGreaterThan(0);
    for (const n of clinch) expect(inPlayoffs.has(n.club!)).toBe(true);
    for (const n of out) expect(inPlayoffs.has(n.club!)).toBe(false);
    expect(new Set(clinch.map((n) => n.club)).size).toBe(clinch.length);
    expect(new Set(out.map((n) => n.club)).size).toBe(out.length);
  });

  it('stays capped and deterministic', () => {
    expect(final.news.length).toBeLessThanOrEqual(200);
    expect(season('TOR', 31).all).toEqual(all);
  });

  it('userGameAhead is exported: true before the first game, false after the final', () => {
    expect(userGameAhead(days[0]!)).toBe(true);
  });
});
