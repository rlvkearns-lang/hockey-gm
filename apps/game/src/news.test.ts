/** The home news box keeps the club's results of the week, whatever else the club made news with. */
import type { LeagueState, NewsItem } from '@hockey/league';
import { describe, expect, it } from 'vitest';
import { rankNews } from './views';

const item = (day: number, kind: NewsItem['kind'], club: string, game?: string): NewsItem => ({ day, date: `2026-10-${10 + day}`, kind, text: `${kind} ${day} ${game ?? ''}`, club, ...(game ? { game } : {}) });

describe('rankNews', () => {
  it('shows all four results of a club week, with the last game left out when asked, before other club items', () => {
    const news = [
      item(9, 'result', 'VAN', 'g9'), item(9, 'stars', 'VAN'), item(8, 'hatTrick', 'VAN'), item(8, 'shutout', 'VAN'),
      item(7, 'result', 'VAN', 'g7'), item(7, 'streak', 'VAN'), item(6, 'milestone', 'VAN'), item(5, 'result', 'VAN', 'g5'),
      item(5, 'lineup', 'VAN'), item(4, 'result', 'VAN', 'g4'), item(9, 'result', 'TOR', 't9'),
    ];
    const st = { userClub: 'VAN', news } as unknown as LeagueState;
    const out = rankNews(st, 12, new Set(['g9']));
    const games = out.filter((x) => x.kind === 'result' && x.club === 'VAN').map((x) => x.game);
    expect(games).toEqual(['g7', 'g5', 'g4']);
    expect(out.some((x) => x.game === 'g9')).toBe(false);
    // Without the omission all four show, even though six other club items sit between them.
    expect(rankNews(st, 12).filter((x) => x.kind === 'result' && x.club === 'VAN').map((x) => x.game)).toEqual(['g9', 'g7', 'g5', 'g4']);
  });
  it('does not let the last-game filter cost a place: the older results still fit when other items crowd the list', () => {
    const news = [item(9, 'result', 'VAN', 'g9'), ...Array.from({ length: 6 }, (_, i) => item(9, 'stars', 'VAN', undefined) && { ...item(9, 'streak', 'VAN'), text: `s${i}` }), item(8, 'result', 'VAN', 'g8'), item(7, 'result', 'VAN', 'g7'), item(6, 'result', 'VAN', 'g6')];
    const out = rankNews({ userClub: 'VAN', news } as unknown as LeagueState, 12, new Set(['g9']));
    expect(out.filter((x) => x.kind === 'result').map((x) => x.game)).toEqual(['g8', 'g7', 'g6']);
  });
});
