/** The home news box: the club's results of the week always show; a streak shows only while it is still true. */
import type { LeagueState, NewsItem } from '@hockey/league';
import { describe, expect, it } from 'vitest';
import { rankNews } from './views';

const item = (day: number, kind: NewsItem['kind'], club: string, game?: string, text?: string): NewsItem => ({ day, date: `2026-10-${10 + day}`, kind, text: text ?? `${kind} ${day} ${game ?? ''}`, club, ...(game ? { game } : {}) });
type Played = { id: string; day: number; home: string; away: string };
const league = (news: NewsItem[], played: Played[] = []): LeagueState =>
  ({ userClub: 'VAN', news, schedule: played, results: Object.fromEntries(played.map((g) => [g.id, {}])) }) as unknown as LeagueState;

describe('rankNews: the club week of results', () => {
  // Eight league items crowd the list, so the club gets six places: a week of four results plus four other club items.
  const crowd = Array.from({ length: 8 }, (_, i) => item(9, 'hatTrick', 'TOR', undefined, `crowd ${i}`));
  const mine = [
    item(9, 'stars', 'VAN'), item(9, 'lineup', 'VAN'), item(9, 'result', 'VAN', 'g9'), item(8, 'hatTrick', 'VAN'), item(8, 'shutout', 'VAN'),
    item(8, 'result', 'VAN', 'g8'), item(7, 'result', 'VAN', 'g7'), item(6, 'result', 'VAN', 'g6'),
  ];
  it('shows every result of the week once the last game (the headline) is taken out, even when the list is crowded', () => {
    const out = rankNews(league([...mine, ...crowd]), 12, new Set(['g9']));
    expect(out.filter((x) => x.kind === 'result').map((x) => x.game)).toEqual(['g8', 'g7', 'g6']);
    expect(out).toHaveLength(12);
  });
  it('without an omission all four results show', () => {
    expect(rankNews(league([...mine, ...crowd]), 12).filter((x) => x.kind === 'result').map((x) => x.game)).toEqual(['g9', 'g8', 'g7', 'g6']);
  });
});

describe('rankNews: a streak shows only while it is true', () => {
  const lose = item(4, 'streak', 'VAN', undefined, 'Vancouver Canucks are winless in 4');
  const played = (day: number, id = `g${day}`): Played => ({ id, day, home: 'VAN', away: 'CGY' });
  it('is kept when the club has not played since', () => {
    expect(rankNews(league([lose], [played(3), played(4)]), 12)).toEqual([lose]);
  });
  it('is dropped once the club has played a later game', () => {
    expect(rankNews(league([lose], [played(4), played(8)]), 12)).toEqual([]);
  });
  it("only the club's own games count (another club's game does not end it)", () => {
    expect(rankNews(league([lose], [played(4), { id: 'x', day: 8, home: 'TOR', away: 'CGY' }]), 12)).toEqual([lose]);
  });
  it('a later streak item of the club replaces an earlier one', () => {
    const older = item(2, 'streak', 'VAN', undefined, 'won 3'), newer = item(4, 'streak', 'VAN', undefined, 'lost 2');
    expect(rankNews(league([newer, older], [played(4)]), 12)).toEqual([newer]);
  });
  it('applies to the league clubs too', () => {
    const s = item(9, 'streak', 'TOR', undefined, 'Toronto won 5');
    expect(rankNews(league([s], [{ id: 't', day: 10, home: 'TOR', away: 'CGY' }]), 12)).toEqual([]);
  });
});

describe('rankNews: lineup holes', () => {
  const hole = (i: number) => item(0, 'lineup', 'VAN', undefined, `Line ${i} C: Name ${i} retired`);
  const crowd = Array.from({ length: 12 }, (_, i) => item(0, 'hatTrick', 'TOR', undefined, `crowd ${i}`));
  it('more than three become one item that links to the Lines page', () => {
    const out = rankNews(league([...Array.from({ length: 14 }, (_, i) => hole(i)), ...crowd]), 12);
    const lineup = out.filter((x) => x.kind === 'lineup');
    expect(lineup).toHaveLength(1);
    expect(lineup[0]).toMatchObject({ text: 'Lineup: 14 slots to the coach', href: '#/lines' });
    expect(out.filter((x) => x.kind === 'hatTrick').length).toBe(11);
  });
  it('three or fewer show as they are', () => {
    const out = rankNews(league([hole(1), hole(2), hole(3)]), 12);
    expect(out.map((x) => x.text)).toEqual(['Line 1 C: Name 1 retired', 'Line 2 C: Name 2 retired', 'Line 3 C: Name 3 retired']);
    expect(out.every((x) => (x as { href?: string }).href === undefined)).toBe(true);
  });
  it('in-season "Lines:" coach notes never fold, however many there are', () => {
    const notes = Array.from({ length: 5 }, (_, i) => ({ ...item(i + 1, 'lineup', 'VAN', `g${i}`, `Lines: note ${i}`) }));
    const out = rankNews(league(notes.reverse()), 12);
    expect(out.map((x) => x.text)).not.toContain('Lineup: 5 slots to the coach');
    expect(out.filter((x) => x.kind === 'lineup')).toHaveLength(5);
  });
  it('holes from long ago are not counted, nor other teams\' items', () => {
    const old = Array.from({ length: 5 }, (_, i) => hole(i));
    const later = item(30, 'hatTrick', 'TOR', undefined, 'later');
    const out = rankNews(league([later, ...old]), 12);
    expect(out.filter((x) => x.text.startsWith('Lineup:'))).toHaveLength(0);
    const other = Array.from({ length: 5 }, (_, i) => item(0, 'lineup', 'TOR', undefined, `Line ${i}: retired`));
    expect(rankNews(league(other), 12).filter((x) => x.text.startsWith('Lineup:'))).toHaveLength(0);
  });
  it('counts only the roll-over holes when notes are mixed in', () => {
    const notes = Array.from({ length: 4 }, (_, i) => item(0, 'lineup', 'VAN', `g${i}`, `Lines: note ${i}`));
    const out = rankNews(league([...notes, hole(1), hole(2), hole(3), hole(4)]), 12);
    expect(out.map((x) => x.text)).toContain('Lineup: 4 slots to the coach');
    expect(out.filter((x) => x.text.startsWith('Lines:'))).toHaveLength(4);
  });
});
