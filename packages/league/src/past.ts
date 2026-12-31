/** What the save keeps of finished years for the History page: every draft, the playoffs series by series, the GM's own trades. */
import type { DraftState, LeagueState, PastDraft } from './types';

/** The picks made so far of a draft, as rows to keep. */
function rowsOf(st: LeagueState, d: DraftState): PastDraft {
  // A man picked this summer may already be on a team's list of players.
  const men = new Map<string, { id: string; name: string; position: string }>([...st.clubs.flatMap((c) => c.players), ...Object.values(st.health?.reserves ?? {}).flat(), ...(st.freeAgents ?? []).map((f) => f.player), ...(st.prospects ?? [])].map((p) => [p.id, p] as const));
  return { year: d.year, picks: d.picks.flatMap((k): PastDraft['picks'] => {
    const p = k.prospect === null ? undefined : men.get(k.prospect);
    return p === undefined ? [] : [[k.overall, k.round, k.club, p.id, p.name, p.position, k.from ?? '']];
  }) };
}

/** Before the summer's draft and the year's trade record are put away for the next season: both are kept for good. */
export function keepYear(st: LeagueState): Pick<LeagueState, 'drafts' | 'history'> {
  const d = st.draft;
  const kept = st.drafts ?? [];
  const mine = (st.trade?.done ?? []).filter((t) => t.season === st.season && (t.from === st.userClub || t.to === st.userClub))
    .map((t) => ({ date: t.date, from: t.from, to: t.to, gives: t.gives, gets: t.gets }));
  const last = st.history.at(-1);
  return {
    ...(d === undefined || d === null ? (st.drafts === undefined ? {} : { drafts: kept }) : { drafts: [...kept.filter((x) => x.year !== d.year), rowsOf(st, d)] }),
    history: last === undefined || last.season !== st.season || st.trade === undefined ? st.history : [...st.history.slice(0, -1), { ...last, mine }],
  };
}

/**
 * Every draft the save can still tell, newest first. The ones held in it are whole. Older ones (the NHL's own drafts, and a
 * save's drafts from before they were kept) are put together from the men still known, so they have gaps: `whole` false.
 */
export function pastDrafts(st: LeagueState): (PastDraft & { whole: boolean })[] {
  const out = new Map<number, PastDraft & { whole: boolean }>();
  for (const d of st.drafts ?? []) out.set(d.year, { ...d, whole: true });
  // This summer's own draft is history from its first pick on.
  if (st.draft && st.draft.picks.some((k) => k.prospect !== null)) out.set(st.draft.year, { ...rowsOf(st, st.draft), whole: st.draft.at >= st.draft.picks.length });
  const found = new Map<number, Map<number, PastDraft['picks'][number]>>();
  const add = (year: number, round: number, overall: number, club: string, id: string, name: string, position: string): void => {
    if (out.has(year) || overall <= 0) return;
    const rows = found.get(year) ?? found.set(year, new Map()).get(year)!;
    if (!rows.has(overall)) rows.set(overall, [overall, round, club, id, name, position, '']);
  };
  const men = [...st.clubs.flatMap((c) => c.players), ...(st.freeAgents ?? []).map((f) => f.player)];
  for (const p of men) if (p.drafted !== undefined) add(p.drafted[0], p.drafted[1], p.drafted[2], p.drafted[3], p.id, p.name, p.position);
  for (const [id, a] of Object.entries(st.alumni ?? {})) if (a.drafted !== undefined) add(a.drafted[0], a.drafted[1], a.drafted[2], a.drafted[3], id, a.name, a.position);
  for (const p of st.prospects ?? []) if (p.picked !== null && p.club !== null) add(p.year, p.picked[0], p.picked[1], p.club, p.id, p.name, p.position);
  for (const [year, rows] of found) out.set(year, { year, whole: false, picks: [...rows.values()].sort((a, b) => a[0] - b[0]) });
  return [...out.values()].sort((a, b) => b.year - a.year);
}
