/**
 * The History page's own views: the finished seasons of the save, every draft it can tell (the men and what became of them),
 * and the GM's own trades. Champions, awards and records stay in views-records.ts.
 */
import { pastDrafts, seasonLines, type AwardPick, type CareersFile, type GoalieLine, type LeagueState, type MovedAsset, type SkaterLine } from '@hockey/league';
import { wholeRating } from './views';
import { AWARD_KEYS, awardLabel } from './award-words';
import type { HistoryView, PastPick, PastSeason, PastTrade } from './protocol';

export function historyView(st: LeagueState, real?: CareersFile): HistoryView {
  const user = st.userClub;
  const roster = new Map(st.clubs.flatMap((c) => c.players.map((p) => [p.id, { p, club: c.id as string | null }] as const)));
  for (const f of st.freeAgents ?? []) roster.set(f.player.id, { p: f.player, club: null });
  for (const [club, men] of Object.entries(st.health?.reserves ?? {})) for (const p of men) if (!roster.has(p.id)) roster.set(p.id, { p, club });
  const prospects = new Map((st.prospects ?? []).map((p) => [p.id, p] as const));
  const alumni = st.alumni ?? {};
  const open = (id: string | undefined): string | null => (id !== undefined && (roster.has(id) || prospects.has(id) || alumni[id] !== undefined) ? id : null);

  const piece = (a: MovedAsset): { text: string; id: string | null } => ({ text: a.kind === 'player' && a.keep !== undefined ? `${a.text} (${Math.round(a.keep * 100)}% kept)` : a.text, id: a.kind === 'pick' ? null : open(a.id) });
  const trade = (t: { date: string; from: string; to: string; gives: MovedAsset[]; gets: MovedAsset[] }): PastTrade => ({ date: t.date, from: t.from, to: t.to, gives: t.gives.map(piece), gets: t.gets.map(piece) });
  const award = (p: AwardPick) => ({ id: open(p.id), name: p.name, club: p.club, line: p.line, position: p.position });

  const seasons = st.history.map((e): PastSeason => {
    const at = e.clubs.findIndex((c) => c.id === user), row = e.clubs[at];
    const series = e.series ?? [], last = Math.max(0, ...series.map((s) => s[0]));
    const mine = series.filter((s) => s[1] === user || s[2] === user), out = Math.max(0, ...mine.map((s) => s[0]));
    const finish = e.champion === user ? 'Champions' : e.finalist === user ? 'Lost the final' : series.length === 0 ? '' : mine.length === 0 ? 'Missed the playoffs' : `Out in round ${out}`;
    const y = (st.awards ?? []).find((a) => a.season === e.season);
    return {
      season: e.season, champion: e.champion, finalist: e.finalist,
      mine: row === undefined ? null : { club: user, w: row.w, l: row.l, otl: row.otl, pts: row.pts, place: at + 1, finish },
      clubs: e.clubs.map((c) => ({ club: c.id, w: c.w, l: c.l, otl: c.otl, pts: c.pts })),
      scorers: e.scorers.map((s) => ({ ...s, id: s.id })),
      rounds: Array.from({ length: last }, (_, r) => series.filter((s) => s[0] === r + 1).map((s) => ({ high: s[1], low: s[2], winsHigh: s[3], winsLow: s[4] }))),
      awards: y === undefined ? [] : AWARD_KEYS.map((k) => ({ label: awardLabel(k), winners: (k === 'jennings' ? y.awards[k] : y.awards[k].slice(0, 1)).map(award) })).filter((a) => a.winners.length > 0),
      allStars: y === undefined ? null : { first: y.allStar.first.map(award), second: y.allStar.second.map(award) },
      trades: (e.moves?.trades ?? []).map(trade),
      signings: (e.moves?.signings ?? []).map((s) => ({ id: open(s.id), name: s.name, position: s.position, from: s.from, to: s.to, years: s.years, capHit: s.capHit, kind: s.kind })),
    };
  }).reverse();

  // Career lines: the real seasons, the save's, and the one being played.
  const now = st.offseason === null ? seasonLines(st) : {};
  const career = (id: string, goalie: boolean): Pick<PastPick, 'gp' | 'g' | 'a' | 'p' | 'w'> => {
    const lines = [...(real?.players[id]?.r ?? []), ...(st.careers?.[id]?.r ?? []), ...(now[id]?.r ?? [])];
    const t = (i: number) => lines.reduce((s, l) => s + ((l as SkaterLine | GoalieLine)[i] as number), 0);
    return goalie ? { gp: t(2), g: 0, a: 0, p: 0, w: t(3) } : { gp: t(2), g: t(3), a: t(4), p: t(3) + t(4), w: null };
  };
  const drafts = pastDrafts(st).map((d) => ({
    year: d.year, whole: d.whole,
    picks: d.picks.map(([overall, round, club, id, name, position, from]): PastPick => {
      const man = roster.get(id), kid = prospects.get(id), gone = alumni[id];
      return {
        overall, round, club, from: from === '' ? null : from, id: open(id), name, position: man?.p.position ?? position, mine: club === user,
        at: man !== undefined ? 'nhl' : kid !== undefined ? 'prospect' : gone !== undefined && (gone.left === undefined || gone.left === 'released' || gone.left === 'unsigned') ? 'retired' : 'gone',
        now: man !== undefined ? man.club : kid !== undefined ? kid.club : null, age: man?.p.age ?? null,
        // A prospect's own ability is not known to the GM: only a man in the league shows a number.
        overallNow: man === undefined ? null : wholeRating(man.p.overall), ...career(id, position === 'G'),
      };
    }),
  }));

  const own: HistoryView['trades'] = [];
  const running = (st.trade?.done ?? []).filter((t) => t.season === st.season && (t.from === user || t.to === user));
  if (running.length > 0) own.push({ season: st.season, trades: running.map(trade).reverse() });
  for (const e of st.history.slice().reverse()) if (e.season !== st.season && (e.mine?.length ?? 0) > 0) own.push({ season: e.season, trades: e.mine!.map(trade).reverse() });
  return { user, seasons, drafts, trades: own };
}
