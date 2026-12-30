/**
 * The Staff page's views, built in the worker: each scout with this season's viewings and his trips for next month, the season's totals, and (by scout) the men a trip
 * can be sent to. Made from the league's public reads only (`publicScout`, `staffView`, `report`, `publicRank`): a scout's `ability`, `leaning` and `sure` never reach a view.
 */
import { TUNING, callsOf, isRealProspect, publicRank, publicScout, report, staffView, tripGames, tripScout, type CompPlayer, type Focus, type LeagueState, type Prospect, type Region } from '@hockey/league';
import type { StaffCall, StaffPageView, StaffPickerView } from './protocol';
import { retiredOf } from './views';
import { classYear, ofOlderClass, sendMenu, stepLeft } from './views-prospects';

/** The words a person reads for a scout's region. */
export const REGION_WORD: Record<Region, string> = {
  west: 'Western Canada', ontario: 'Ontario', quebec: 'Quebec and Maritimes', usa: 'United States', nordic: 'Sweden and Finland', east: 'Russia and central Europe', any: 'Head scout',
};
/** The men a scout's picker lists: the undrafted class of his region, then our own prospects of his region with a part left to learn (the league accepts a trip on them). Sent men are left out. */
function pickable(st: LeagueState, scoutId: string, past?: readonly CompPlayer[], any = false): { p: Prospect; own: boolean }[] {
  const year = classYear(st), sent = new Set(st.sent ?? []);
  const out: { p: Prospect; own: boolean }[] = [];
  const pool = (st.prospects ?? []).filter((p) => !sent.has(p.id) && tripScout(st, p.id) === scoutId);
  for (const p of pool) if (p.club === null && p.year === year) { out.push({ p, own: false }); if (any) return out; }
  for (const p of pool) {
    if (p.club !== st.userClub) continue;
    const real = isRealProspect(p), v = staffView(st, p);
    if (sendMenu(real, v.scouted && !real ? report(st, p, past) : null).length > 1) { out.push({ p, own: true }); if (any) return out; }
  }
  return out;
}

/**
 * One of a scout's calls as the page shows it: where he went as text ("2027 R1 #14 TOR"), what he is now as numbers. A man on a roster has his games and his team; a prospect a team still holds has
 * only `nowTeam` (`now` null); a man who is gone has neither.
 */
function callView(st: LeagueState, prospects: ReadonlyMap<string, Prospect>, { call, now, mark }: ReturnType<typeof callsOf>[number]): StaffCall {
  const on = now !== null && now.overall !== null ? now : null;
  const row: StaffCall = {
    name: call.name, feeling: call.feeling, pick: `${call.pick.year} R${call.pick.round} #${call.pick.overall} ${call.pick.team}`,
    now: on === null ? null : `${on.gp} GP, ${on.w === undefined ? `${on.pts} PTS` : `${on.w} W`}, ${Math.round(on.overall!)}`, nowTeam: now?.team ?? null, mark,
  };
  if (!call.said) return row;
  row.said = call.said;
  const date = new Date(call.date + 'T00:00:00Z');
  if (Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === call.date) row.letterDate = call.date;
  // callsOf identifies roster players. The player page also opens free agents and alumni.
  const id = call.prospect;
  if (on || st.freeAgents?.some(f => f.player.id === id) || retiredOf(st, id)) row.profile = { kind: 'player', id };
  else if (prospects.has(id)) row.profile = { kind: 'prospect', id };
  return row;
}

/** The Staff page. */
export function staffPageView(st: LeagueState, past?: readonly CompPlayer[]): StaffPageView {
  const scouts = st.scouts ?? [];
  const year = classYear(st);
  const members = (st.prospects ?? []).filter((p) => p.year === year);
  const byId = new Map((st.prospects ?? []).map((p) => [p.id, p] as const));
  const seenBy = scouts.map(() => 0), playersBy = scouts.map(() => 0);
  let views = 0, players = 0, gems = 0;
  for (const p of members) {
    const v = st.viewings?.[p.id] ?? [];
    let any = false;
    scouts.forEach((_, i) => { const n = v[i] ?? 0; if (n > 0) { seenBy[i]! += n; playersBy[i]!++; views += n; any = true; } });
    if (any) players++;
    if (!isRealProspect(p)) { const s = staffView(st, p); if (s.scouted && s.gem !== null) gems++; }
  }
  const trips = scouts.map(() => [] as { id: string; name: string; focus: Focus | null }[]);
  for (const id of st.sent ?? []) {
    const p = byId.get(id), who = tripScout(st, id);
    if (p === undefined || who === null) continue;
    const i = scouts.findIndex((x) => x.id === who);
    if (i >= 0) trips[i]!.push({ id, name: p.name, focus: st.sentFor?.[id] ?? null });
  }
  return {
    scouts: scouts.map((s, i) => ({ ...publicScout(s), region: REGION_WORD[s.region], views: seenBy[i]!, players: playersBy[i]!, trips: trips[i]!,
      owed: trips[i]!.reduce((a, t) => a + tripGames(t.focus), 0), month: TUNING.scouting.perMonth, canPick: pickable(st, s.id, past, true).length > 0,
      calls: callsOf(st, s.id).map(entry => callView(st, byId, entry)).reverse() })),
    auto: st.autoScout !== false, canSend: stepLeft(st),
    season: { views, players, gems },
  };
}

/** The men a scout can be sent to: the undrafted class of his region (not already sent), our staff's order first, then the consensus order; then our own prospects of his region with a part left to learn. */
export function staffPickerView(st: LeagueState, scoutId: string, past?: readonly CompPlayer[]): StaffPickerView {
  const index = (st.scouts ?? []).findIndex((s) => s.id === scoutId);
  if (index < 0) throw new Error(`no scout ${scoutId}`);
  const year = classYear(st);
  const rank = new Map(publicRank(st, year).map((id, i) => [id, i + 1] as const));
  const made = pickable(st, scoutId, past).map(({ p, own }) => {
    const v = staffView(st, p);
    const r = v.scouted && !isRealProspect(p) ? report(st, p, past) : null;
    const k = r?.known;
    const known: Focus[] = k === undefined ? [] : [...(k.type ? ['type' as const] : []), ...(k.likes && k.worries ? ['game' as const] : []), ...(k.comp ? ['comp' as const] : []), ...(k.character ? ['character' as const] : [])];
    return { own, row: { id: p.id, name: p.name, position: p.position, rank: rank.get(p.id) ?? 0, ourRank: v.scouted && !ofOlderClass(st, p) ? v.ourRank : null, known, menu: sendMenu(isRealProspect(p), r) } };
  });
  const byOrder = (a: StaffPickerView['rows'][number], b: StaffPickerView['rows'][number]): number => (a.ourRank === null ? 1 : 0) - (b.ourRank === null ? 1 : 0) || (a.ourRank ?? 0) - (b.ourRank ?? 0) || a.rank - b.rank || a.name.localeCompare(b.name);
  const rows = [...made.filter((m) => !m.own), ...made.filter((m) => m.own)].map((m) => m.row);
  const nClass = made.filter((m) => !m.own).length;
  rows.splice(0, nClass, ...rows.slice(0, nClass).sort(byOrder));
  rows.splice(nClass, rows.length, ...rows.slice(nClass).sort(byOrder));
  return { scout: scoutId, rows };
}
