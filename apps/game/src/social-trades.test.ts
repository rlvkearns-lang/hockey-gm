import { expect, it } from 'vitest';
import type { LeagueState, NewsItem, TradeRecord } from '@hockey/league';
import { socialPosts } from './social';

const deal: TradeRecord = {
  id: 17, day: 2, date: '2026-10-03', season: '2026-27', stamp: 2, step: 'season',
  from: 'TOR', to: 'VAN', gives: [{ kind: 'player', id: 'a', text: 'Sam Hall', keep: 0.25 }],
  gets: [{ kind: 'pick', text: '2028 3rd (OTT)' }],
};
const news: NewsItem = {
  day: deal.day, date: deal.date, stamp: deal.stamp, step: deal.step, kind: 'trade', club: 'VAN',
  text: 'Toronto Maple Leafs trade Sam Hall (25% kept) to Vancouver Canucks for 2028 3rd',
};

function state(done: TradeRecord[] = [deal], items: NewsItem[] = [news]): LeagueState {
  return {
    start: '2026-10-01', day: 3, season: deal.season, seed: 7, userClub: 'VAN',
    clubs: [{ id: 'TOR', name: 'Toronto Maple Leafs' }, { id: 'VAN', name: 'Vancouver Canucks' },
      { id: 'OTT', name: 'Ottawa Senators' }].map(c => ({ ...c, players: [] })),
    schedule: [], results: {}, offseason: null, news: items,
    trade: { done, offers: [{ id: 18, from: 'TOR', text: 'Private offer' }] },
    talk: { messages: [{ text: 'Private interview' }, { text: 'Private report' }] },
  } as unknown as LeagueState;
}

it('reacts once per public trade across seeded voices using only the announced sides and salary', () => {
  const st = state([deal], [news, { ...news }]);
  const voices = new Set<string>();
  for (let seed = 0; seed < 16; seed++) {
    const posts = socialPosts({ ...st, seed }, 10);
    expect(posts).toEqual(socialPosts({ ...st, seed }, 10));
    expect(posts).toHaveLength(1);
    const p = posts[0]!;
    expect(p).toMatchObject({ id: 'trade:17', mine: true, date: deal.date });
    voices.add(p.handle);
    for (const fact of ['Maple Leafs', 'Canucks', 'Sam Hall (25% kept)', '2028 3rd']) expect(p.text).toContain(fact);
    expect(p.text).not.toMatch(/Private|OTT|undefined|[{}]/);
    expect(p.text.length).toBeLessThanOrEqual(120);
  }
  expect(voices.size).toBeGreaterThan(1);
});

it('omits private, incomplete, mismatched and ambiguous announcements', () => {
  expect(socialPosts(state([], [news]), 5)).toEqual([]);
  expect(socialPosts(state([deal], []), 5)).toEqual([]);
  const mismatches: Partial<NewsItem>[] = [
    { day: 1 }, { date: '2026-10-04' }, { stamp: 3 }, { step: 'draft' }, { club: 'TOR' },
    { text: news.text.replace('25%', '50%') }, { text: news.text.replace('3rd', '2nd') },
    { text: news.text.replace('Vancouver Canucks', 'Ottawa Senators') },
  ];
  for (const change of mismatches) expect(socialPosts(state([deal], [{ ...news, ...change }]), 5)).toEqual([]);
  expect(socialPosts(state([{ ...deal, season: '2025-26' }]), 5)).toEqual([]);
  expect(socialPosts(state([{ ...deal, step: undefined }], [{ ...news, step: undefined }]), 5)).toEqual([]);
  const other: TradeRecord = { ...deal, id: 18, gets: [{ kind: 'pick', text: '2028 3rd (VAN)' }] };
  expect(socialPosts(state([deal, other]), 5)).toEqual([]);
});

it('allows future considerations and distinguishes summer steps sharing a date', () => {
  const draft: TradeRecord = { ...deal, gets: [], step: 'draft' };
  const summer: TradeRecord = { ...draft, id: 21, step: 'fa', stamp: 9 };
  const item: NewsItem = { ...news, text: news.text.replace('2028 3rd', 'future considerations'), step: 'fa', stamp: 9 };
  const posts = socialPosts(state([draft, summer], [item]), 5);
  expect(posts.map(p => p.id)).toEqual(['trade:21']);
  expect(posts[0]!.text).toContain('future considerations');
});

it('counts a deal between other teams against the existing rival quota', () => {
  const rival: TradeRecord = { ...deal, to: 'OTT' };
  const item: NewsItem = { ...news, club: 'TOR', text: news.text.replace('Vancouver Canucks', 'Ottawa Senators') };
  expect(socialPosts(state([rival], [item]), 5)).toEqual([]);
  const mine: NewsItem = { day: 3, date: '2026-10-04', kind: 'clinch', club: 'VAN', text: '' };
  const posts = socialPosts(state([rival], [mine, { ...mine, kind: 'streak', text: 'Vancouver Canucks have won 4 straight' }, item]), 5);
  expect(posts[2]).toMatchObject({ id: 'trade:17', mine: false });
  expect(posts[2]!.text).toContain('Senators');
});
