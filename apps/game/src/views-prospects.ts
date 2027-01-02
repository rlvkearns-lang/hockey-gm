/**
 * The prospect views, built in the worker: the Draft board (this summer's undrafted class by public rank), one team's prospects, and a
 * prospect's card and panel. Everything here is made from `prospectFacts`, `staffView` / `report` (what the user's staff knows) and `publicRank`: a prospect's hidden
 * `level`, `ceil` and make-up, the staff's `value` and a scout's `ability`, `leaning` and `sure` never reach a view.
 */
import { checkOption, interviewFor, interviewView, isThinLine, draftYear, earlier, extraStats, personasOf, saidFor, saidKey, lastGames, leagueGrade, isRealProspect, monthSteps, prospectFacts, publicRank, report, scoutsWhoSaw, shownAge, staffView, type CompPlayer, type Focus, type LeagueState, type Message, type Prospect, type ProspectFacts, type Region } from '@hockey/league';
import { assetValue } from '@hockey/league';
import { lookOf } from './views-look';
import { promptFor } from './ai-voice';
import { latelyOf, promptOf } from './views-talk';
import { draftDayView } from './views-draft';
import type { DraftBoardView, ProspectPanelView, ProspectRow, ProspectsView, ProspectView } from './protocol';

/** The draft year of "the class": the draft in hand (set when the season closes, kept until the next season starts), else the one that ends this season. */
export const classYear = (st: LeagueState): number => st.draft?.year ?? draftYear(st);
/** A man held by a team whose class is not the current one (made up or real): the board of his class has moved on, so he has no rank, consensus, gem or flag. */
export const ofOlderClass = (st: LeagueState, p: Prospect): boolean => p.club !== null && p.year !== classYear(st);
const seasonYear = (st: LeagueState): number => Number(st.season.slice(0, 4));
const seasonLabel = (y: number): string => `${y}-${String((y + 1) % 100).padStart(2, '0')}`;

type Line = Pick<ProspectView['lines'][number], 'gp' | 'g' | 'a' | 'p' | 'savePct'>;
const lineOf = (p: ProspectFacts['lines'][number], goalie: boolean): Line =>
  goalie ? { gp: p[2], g: 0, a: 0, p: 0, savePct: p[3] / 1000 } : { gp: p[2], g: p[3], a: p[4], p: p[3] + p[4], savePct: null };

/** `past`: the worker's one past-players array (the comps file's `players`), passed to `report` as it is: with the state's own prospect object it is the report's cache key. */
function rowOf(st: LeagueState, p: Prospect, rank: number | null, past?: readonly CompPlayer[]): ProspectRow {
  const f = prospectFacts(p);
  const v = staffView(st, p);
  const old = ofOlderClass(st, p);
  const r = v.scouted ? report(st, p, past) : null;
  const x = extraStats(st, p);
  const gem = v.scouted && v.gem !== null && !isRealProspect(p) && !old;
  const bust = r !== null && r.bust && !isRealProspect(p) && !old;
  const now = f.lines.find((l) => l[0] === seasonYear(st));
  const line: Line = now === undefined ? { gp: 0, g: 0, a: 0, p: 0, savePct: null } : lineOf(now, f.position === 'G');
  return {
    ...(st.talk?.interviews && interviewFor(st, p.id)?.turns.length ? { interviewed: true as const } : {}),
    id: f.id, name: f.name, position: f.position, age: shownAge(p, st.season), country: f.country,
    team: f.team, league: f.league, grade: leagueGrade(f.league),
    ...line, s: x === null ? null : x.s, plusMinus: x === null ? null : x.plusMinus, pim: x === null ? null : x.pim,
    rank,
    type: r === null ? null : r.type,
    stars: v.scouted ? v.stars : null, range: v.scouted ? v.range : null, role: v.scouted ? v.role : null, now: v.scouted ? v.now : null, sure: v.scouted ? v.sure : null,
    seen: v.seen, scouted: v.scouted, gem, gemKind: gem ? GEM_KIND[v.gem!] : null, bust, call: !v.scouted ? null : gem || bust ? v.consensus - v.ourRank : null, word: r !== null && r.said !== null, sent: st.sent?.includes(f.id) === true,
    club: f.club, picked: f.picked === null ? null : { year: f.year, round: f.picked[0], overall: f.picked[1] },
    starred: st.starred?.includes(f.id) === true, mine: f.club === st.userClub, real: isRealProspect(p),
    comp: r === null || r.comp === null ? null : r.comp.name, ourRank: v.scouted && !old ? v.ourRank : null, sentFor: st.sentFor?.[f.id] ?? null,
  };
}

/** The class of this summer's draft, undrafted men only, in public rank order. */
export function draftBoardView(st: LeagueState, past?: readonly CompPlayer[]): DraftBoardView {
  const year = classYear(st);
  const byId = new Map((st.prospects ?? []).map((p) => [p.id, p] as const));
  // A man's rank is his place in the public order of the whole class, drafted men included: it does not move while the draft runs.
  const rows = publicRank(st, year).flatMap((id, i) => {
    const p = byId.get(id)!;
    return p.club === null ? [rowOf(st, p, i + 1, past)] : [];
  });
  const day = draftDayView(st, past);
  const picks = day === null ? [] : day.picks.filter((k) => k.mine && k.prospect === null).map((k) => k.overall);
  return { year, rows, leagues: [...new Set(rows.map((r) => r.league))].sort((a, b) => a.localeCompare(b)), picks, ...(day === null ? {} : { day }) };
}

/** One team's prospects (the rights it holds): the ones the staff has a read on, best first, then the rest newest pick first. */
export function prospectsView(st: LeagueState, club: string, past?: readonly CompPlayer[]): ProspectsView {
  // A team that does not exist (an old address) shows the user's own.
  const team = st.clubs.find((c) => c.id === club) ?? st.clubs.find((c) => c.id === st.userClub)!;
  club = team.id;
  const mid = (r: ProspectRow): number => (r.range === null ? 0 : r.range[0] + r.range[1]);
  const when = (r: ProspectRow): number => (r.picked === null ? 0 : r.picked.year * 1000 - r.picked.overall);
  const rows = (st.prospects ?? []).filter((p) => p.club === club).map((p) => rowOf(st, p, null, past))
    .sort((a, b) => Number(b.scouted) - Number(a.scouted) || (b.stars ?? 0) - (a.stars ?? 0) || mid(b) - mid(a) || when(b) - when(a) || a.name.localeCompare(b.name));
  return { club, name: team.name, rows };
}

/** A monthly scouting step is still to come before the draft: in the regular season, a first of the month from November to April after the last step that ran (the league's own steps; nothing of the staff's is read). */
export const stepLeft = (st: LeagueState): boolean => st.offseason === null && st.phase === 'regular' && monthSteps(st.start, st.trend?.day ?? -1, 300) > 0;

/** His place in the public order of his whole class (the draft board's RK); 0 once he is drafted. */
const rankIn = (st: LeagueState, p: Prospect): number => (p.club === null ? publicRank(st, p.year).indexOf(p.id) + 1 : 0);

/** A prospect's card. */
export function prospectView(st: LeagueState, id: string, past?: readonly CompPlayer[]): ProspectView {
  const p = (st.prospects ?? []).find((q) => q.id === id);
  if (p === undefined) throw new Error(`no prospect ${id}`);
  const f = prospectFacts(p);
  const rank = rankIn(st, p);
  return {
    ...rowOf(st, p, rank > 0 ? rank : null, past),
    born: f.born, birthplace: f.birthplace, height: f.height, weight: f.weight, shoots: f.shoots,
    lines: f.lines.map((l) => ({ season: seasonLabel(l[0]), league: l[1], ...lineOf(l, f.position === 'G') })),
  };
}

const REGION: Record<Region, string> = { west: 'WESTERN', ontario: 'ONTARIO', quebec: 'QUEBEC', usa: 'U.S.', nordic: 'NORDIC', east: 'EASTERN', any: '' };
const GEM: Record<'boom' | 'ready' | 'sleeper' | 'late', string> = { boom: 'BOOM OR BUST', ready: 'READY EARLY', sleeper: 'SLEEPER', late: 'LATE BLOOMER' };
const GEM_KIND: Record<'boom' | 'ready' | 'sleeper' | 'late', string> = { boom: 'Boom or bust', ready: 'Ready early', sleeper: 'Sleeper', late: 'Late bloomer' };
const signed = (n: number): string => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

/** What a trip can be for: Potential always; the rest while the staff does not know it (a man nobody has watched: all of it). A real prospect has numbers only. */
export function sendMenu(real: boolean, r: ReturnType<typeof report>): Focus[] {
  if (real) return ['potential'];
  const k = r?.known;
  return ['potential', ...(k?.type === true ? [] : ['type'] as const), ...(k !== undefined && k.likes && k.worries ? [] : ['game'] as const), ...(k?.comp === true ? [] : ['comp'] as const), ...(k?.character === true ? [] : ['character'] as const)];
}

/** The AI's note on one man: null when he has none; else what the text is for, what was kept for it and the prompt that asks for it. */
function aiOf(st: LeagueState, p: Prospect, rep: ReturnType<typeof report> | null, ours: number | null, board: number | null): ProspectPanelView['ai'] {
  if (rep === null || rep.said === null || rep.facts === null || ours === null || board === null) return null;
  const scout = (st.scouts ?? []).find((x) => x.name === rep.said!.by);
  const persona = scout === undefined ? undefined : personasOf(st.seed, st.scouts ?? []).get(scout.id);
  if (persona === undefined) return null;
  const k = saidKey(rep);
  return {
    k, text: saidFor(st, p.id, k),
    prompt: promptFor({
      last: p.name.split(' ').slice(1).join(' ') || p.name, facts: rep.facts, character: rep.character?.words ?? [], ours, board, feeling: rep.said.feeling, talk: persona.talk, tone: persona.tone,
      seed: `${scout!.id}|${p.id}|${k}`, lately: latelyOf(st.talk?.messages ?? [], scout!.id, p.id),
    }),
  };
}

/**
 * The lead scout's latest letter about him (`letter`), when it was written from what the staff knows now: the panel shows its words and keeps the AI's answer on it. The scout who knows him
 * best, for the Ask button (`ask`), while he can still be asked about.
 */
function talkOf(st: LeagueState, p: Prospect, rep: ReturnType<typeof report> | null): { letter: ProspectPanelView['letter']; ask: ProspectPanelView['ask']; msg: Message | null } {
  const none = { letter: null, ask: null, msg: null };
  if (st.talk === undefined || rep === null) return none;
  const lead = (st.scouts ?? []).find((x) => x.name === rep.by);
  const mine = lead === undefined ? undefined : earlier(st, lead.id, p.id).filter((m) => m.from === 'them' && m.k !== undefined && (m.kind === 'trip' || m.kind === 'again' || m.kind === 'reply')).pop();
  const k = saidKey(rep);
  const msg = mine !== undefined && !isThinLine(mine.text) && mine.k === k ? mine : null;
  const letter = msg === null || lead === undefined ? null : { id: msg.id, text: msg.ai ?? msg.text, by: lead.name };
  const top = p.club !== null || p.year !== classYear(st) ? undefined : scoutsWhoSaw(st, p.id).reduce<ReturnType<typeof scoutsWhoSaw>[number] | undefined>((best, r) => (best === undefined || r.views > best.views ? r : best), undefined);
  return { letter, msg, ask: top === undefined ? null : { who: top.scout.id, last: top.scout.name.split(' ').slice(1).join(' ') || top.scout.name } };
}

/** The panel of one prospect. */
export function prospectPanelView(st: LeagueState, id: string, past?: readonly CompPlayer[]): ProspectPanelView {
  const p = (st.prospects ?? []).find((q) => q.id === id);
  if (p === undefined) throw new Error(`no prospect ${id}`);
  const rank = rankIn(st, p);
  const row = rowOf(st, p, rank > 0 ? rank : null, past);
  const v = staffView(st, p);
  const real = isRealProspect(p), old = ofOlderClass(st, p);
  const headline: string[] = [];
  if (!v.scouted) headline.push('NOT SCOUTED');
  else {
    // A real prospect gets numbers, never a verdict: no gem line, no "overrated" or "safe pick".
    if (real || old) { /* numbers only; a man of an older class has no board to stand on */ } else if (v.gem !== null) headline.push(`◆ ${GEM[v.gem]}`, `${v.consensus - v.ourRank} SPOTS HIGHER`);
    else if (v.flag === 'safe') headline.push('SAFE PICK');
    headline.push(`SEEN ${v.seen}×`);
    const top = scoutsWhoSaw(st, id).sort((a, b) => b.views - a.views)[0];
    if (top !== undefined) headline.push(REGION[top.scout.region] === '' ? top.scout.name.toUpperCase() : `${REGION[top.scout.region]} SCOUT`);
  }
  const f = prospectFacts(p);
  const goalie = f.position === 'G';
  const gp = row.gp;
  const season: { k: string; v: string }[] = goalie
    ? [{ k: 'GP', v: String(gp) }, { k: 'SV%', v: row.savePct === null ? '—' : row.savePct.toFixed(3).replace(/^0/, '') }]
    : [{ k: 'GP', v: String(gp) }, { k: 'G', v: String(row.g) }, { k: 'A', v: String(row.a) }, { k: 'P', v: String(row.p) },
      ...(row.plusMinus === null ? [] : [{ k: '+/−', v: signed(row.plusMinus) }])];
  const day = draftDayView(st, past);
  const clock = day === null ? null : day.onClock;
  const canDraft = day !== null && !day.done && !day.auto && clock !== null && clock.mine && p.club === null && p.year === day.year;
  const rep = real || !v.scouted ? null : report(st, p, past);
  const t = talkOf(st, p, rep);
  const conversation = !real ? interviewView(st, p) : undefined;
  const check = conversation?.turns.length ? checkOption(st, p) : undefined;
  let ai = aiOf(st, p, rep, v.scouted && !old ? v.ourRank : null, v.scouted && !old ? v.consensus : null);
  // His letter of today's key is the note: its AI words are the note's, and the AI is asked for it with what he said before.
  if (t.msg !== null) {
    const asked = promptOf(st, t.msg, past);
    // The letter's own AI words or none: never an older panel note's words over the letter (the panel and Talk show the same words).
    if (asked !== null || t.msg.ai !== undefined) ai = { k: t.msg.k!, text: t.msg.ai ?? null, prompt: asked?.prompt ?? ai?.prompt ?? '' };
  }
  return {
    row, headline, ourRank: v.scouted && !old ? v.ourRank : null, consensus: v.scouted && !old ? v.consensus : null,
    ...(conversation && (conversation.turns.length || conversation.choices.length)
      ? { interview: { ...conversation, ...(check ? { check } : {}) } } : {}),
    ...(!real && p.club === null && p.year === classYear(st) ? {
      interviewYear: p.year,
      ...(day?.interviewsClosed || day?.done || (day?.at ?? 0) > 0 ? { interviewStage: 'live' as const }
        : day?.onClock ? { interviewStage: 'ready' as const } : {}),
    } : {}),
    report: rep, real, ai, letter: t.letter, ask: t.ask,
    bio: { height: f.height, weight: f.weight, shoots: f.shoots },
    games: lastGames(st, p), season,
    league: { name: f.league, grade: leagueGrade(f.league), ppg: goalie || gp === 0 ? '—' : (row.p / gp).toFixed(2) },
    canSend: !row.sent && (p.club === null || p.club === st.userClub) && stepLeft(st),
    look: lookOf(st, p.id), worth: p.club === null || st.trade === undefined ? null : Math.round(assetValue(st, st.userClub, { kind: 'prospect', id: p.id })),
    canDraft, sendMenu: sendMenu(real, v.scouted ? report(st, p, past) : null),
  };
}

/** The user's star on or off for one prospect (a new state). */
export function toggleStar(st: LeagueState, id: string): LeagueState {
  if (!(st.prospects ?? []).some((p) => p.id === id)) throw new Error(`no prospect ${id}`);
  const have = st.starred ?? [];
  return { ...st, starred: have.includes(id) ? have.filter((x) => x !== id) : [...have, id] };
}
