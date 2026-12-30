/** A private commitment about games for a young skater. The actual ten boxes
 * settle it, even when the GM leaves the lineup to the coach or sims past it. */
import { requestedGameDate, reviewTrial, type CoachRequest, type TrialWatch } from './coach-request';
import { injuryFor } from './injuries';
import { interviewFor } from './interviews';
import { lastDecision, singleRole } from './role-history';
import { rolePartner } from './role-partner';
import { arrivalDay, transfers, type Transfer } from './role-transfers';
import { firstYear } from './labels';
import { personalityOf } from './makeup';
import { TWO_WORD_NICKS } from './scout-draft';
import { privateVoiceKey, remember, say, todayOf } from './talk';
import type { GameSlot, LeagueState, MovedAsset } from './types';
import { addDays, gameSeed, hashString } from './util';

export type RolePromise = {
  /** How this player knew this GM at the time. No transcript or other team. */
  previousPromise?: 'kept' | 'broken';
  coach?: CoachRequest;
  /** Only the partner named by the rookie. No suggestion is inferred on load. */
  partner?: {
    id: string; name: string; games: number; seconds: number; asked?: { date: string; yes: boolean; opener?: string };
    // When meeting before puck drop, remember which game had yet to be played.
    review?: { date: string; game: string; focus: 'for' | 'against'; opener?: string; checked?: string; pending?: string };
  };
  id: string; name: string; team: string; season: string; date: string;
  /** A medically missed slot rolls forward. Only available games count toward played. */
  games: string[]; played: number; dressed: number;
  outcome?: 'kept' | 'broken' | 'traded' | 'excused'; settled?: string;
  /** Sheet evidence for a kept run when the player sent no closing message. */
  silent?: [opening: number, longest: number, before: number, after: number, key: number];
};

const teamOf = (st: LeagueState) => st.clubs.find(c => c.id === st.userClub);
const regular = (team: string, g: GameSlot) => g.round === undefined && (g.home === team || g.away === team);

function opponentOf(st: LeagueState, slot: GameSlot): string {
  const rival = slot.home === st.userClub ? slot.away : slot.home;
  const name = st.clubs.find(c => c.id === rival)?.name ?? rival;
  return TWO_WORD_NICKS.find(n => name.endsWith(' ' + n)) ?? name.slice(name.lastIndexOf(' ') + 1);
}

/** One appearance, by the same rule as the GP column. A trimmed box is not evidence of a scratch. */
function appearance(st: LeagueState, slot: GameSlot, id: string): boolean | undefined {
  const box = st.results[slot.id];
  if (!box || box.trimmed || !regular(st.userClub, slot)) return;
  return box.result.skaters.some(s => s.id === id && slot[s.side] === st.userClub);
}

function missed(st: LeagueState, id: string, game: string): boolean {
  return st.health?.cases.some(c => c.id === id && c.missed.includes(game)) ?? false;
}

function opportunity(st: LeagueState, id: string) {
  if (injuryFor(st, id)) return;
  if (!/^p\d{4}-\d+$/.test(id) || st.phase !== 'regular' || st.offseason
    || st.talk?.roles?.some(r => r.team === st.userClub && r.id === id && r.season === st.season)) return;
  const team = teamOf(st), player = team?.players.find(p => p.id === id);
  if (!team || !player || player.position === 'G' || player.nhlId !== 0 || player.real !== null || player.age > 24) return;
  if ((st.gamesBefore[id] ?? 0) + (st.stats.regular.skaters[id]?.gp ?? 0) >= 100) return;
  const met = interviewFor(st, id);
  if (!met?.turns.length || met.year > firstYear(st.season) || met.turns[0]!.date > todayOf(st)) return;
  const schedule = st.schedule.filter(g => regular(team.id, g)).sort((a, b) => a.day - b.day);
  const games = schedule.filter(g => g.day >= st.day && !st.results[g.id]).slice(0, 10).map(g => g.id);
  if (games.length !== 10) return;
  const after = arrivalDay(st, player);
  const completed = schedule.filter(g => g.day > after && st.results[g.id]);
  const available = completed.filter(g => !missed(st, id, g.id)).slice(-10);
  const recent = available.map(g => appearance(st, g, id));
  const dressed = recent.filter(Boolean).length;
  const limited = recent.length >= 3 && !recent.includes(undefined) && dressed * 10 < recent.length * 6;
  if (!team.scratches.includes(id) && !limited) return;
  const key = [team.id, id, st.season, todayOf(st), games[0], team.scratches.includes(id)].join('|');
  return { player, games, key, limited, dressed, available, completed, schedule, after };
}

// The offer remains available even when the save can't back up a particular
// recollection. A missed game is neither a scratch nor evidence of a decision.
function recentUsage(st: LeagueState, r: RolePromise, offer: NonNullable<ReturnType<typeof opportunity>>) {
  const { available, completed, limited, dressed, schedule, after } = offer;
  if (!limited) return;
  const since = available.length === 10 ? available[0]!.day : after + 1;
  if (schedule.some(g => g.day >= since && g.day < st.day && !st.results[g.id])) return;
  const sheets = available.map(g => verifiedSheet(st, r, g));
  if (available.some((g, i) => g.day > st.day || !sheets[i] || (i > 0 && g.day <= available[i - 1]!.day))) return;
  const last = available.at(-1)!;
  const uninterrupted = available[0] === completed.at(-available.length);
  return {
    uninterrupted,
    facts: { recentGames: available.length, recentDressed: dressed,
      ...(last === completed.at(-1) ? {
        recentLastDate: last.date, recentLastOpponent: opponentOf(st, last), recentPlayedLast: !!sheets.at(-1)?.line,
      } : {}) },
  };
}

const label = 'I’ll play you in at least six of our next ten.';
export function roleOffer(st: LeagueState, id: string): { key: string; label: string } | undefined {
  const offer = opportunity(st, id);
  if (offer) return { key: offer.key, label };
}

export function promiseRole(st: LeagueState, id: string, key: string): LeagueState {
  const offer = opportunity(st, id);
  if (!st.talk || !offer || key !== offer.key) return st;
  const { games, player, dressed } = offer;
  const role: RolePromise = { id, name: player.name, team: st.userClub, season: st.season, date: todayOf(st), games, played: 0, dressed: 0 };
  const prior = previousPromise(st, role);
  if (prior) role.previousPromise = prior;
  const roles = [...(st.talk.roles ?? []), role];
  const who = 'player:' + id, prospect = { id, name: role.name };
  const proposed = say({ ...st, talk: { ...st.talk, roles } }, { from: 'me', who, prospect, kind: 'role', text: label });
  const me = personalityOf(st.seed, id);
  const first = st.schedule.find(g => g.id === games[0])!;
  const opponent = opponentOf(st, first);
  // The team schedule is shared. The coach's choice is private, and the
  // first scheduled game may not end up counting towards the promise.
  const gameDate = requestedGameDate(st, first);
  const usage = recentUsage(st, role, offer);
  const total = offer.available.length;
  const text = usage?.uninterrupted
    ? dressed === 0 ? `I’ve watched the last ${total}. Any chance I’m in against the ${opponent}?`
      : `I got into ${dressed} of the last ${total}. Can I get a couple in a row this time?`
    : me.quiet > me.ego ? `All right. Am I still sitting against the ${opponent}?`
      : `Put me in against the ${opponent}. I’d like to make it hard to take me back out.`;
  const reaction = promiseReaction(st, role);
  return say(proposed, { from: 'them', who, prospect, kind: 'role', text, voice: {
    event: 'promise-made',
    facts: { opponent, ...(gameDate ? { gameDate } : {}), promised: 6, games: 10, ...previousFacts(st, role),
      ...usage?.facts },
    intent: reaction.feeling + '. ' + reaction.concern,
  } });
}

export function roleStatus(st: LeagueState, id: string): string | undefined {
  const r = singleRole(st, id);
  if (!r) return;
  const player = r.outcome === 'traded' ? st.clubs.flatMap(c => c.players).find(p => p.id === id)
    : teamOf(st)?.players.find(p => p.id === id);
  if (player?.name !== r.name) return;
  if (r.outcome === 'excused') return 'Injury · ' + r.dressed + ' GP';
  if (r.outcome === 'traded') return 'Traded · ' + r.dressed + ' GP';
  return r.played ? `${r.dressed} of ${r.played} GP · 6 promised` : '6 GP promised · 10 left';
}

// Only promises he heard here before this one. A future season or a
// subsequent negotiation must not rewrite the reasons for an older reply.
function previousPromise(st: LeagueState, r: RolePromise) {
  if (r.previousPromise === 'kept' || r.previousPromise === 'broken') return r.previousPromise;
  const verdict = lastDecision(st, r, r.team, firstYear(r.season), false)?.outcome;
  return verdict === 'kept' || verdict === 'broken' ? verdict : undefined;
}

// Game IDs repeat after rollover. Only use the original record, never
// this year's boxes, to identify what the two people agreed to.
function knownRun(history: RolePromise[], old: RolePromise, r: RolePromise) {
  const start = firstYear(old.season);
  return old.name === r.name && history.filter(x => firstYear(x.season) === start).length === 1
    && start >= Number(r.id.slice(1, 5)) && old.season === `${start}-${String(start + 1).slice(-2)}`
    && Array.isArray(old.games) && old.games.length === 10 && new Set(old.games).size === 10
    && old.games.every(g => typeof g === 'string' && g.trim())
    && Number.isInteger(old.played) && old.played >= 0 && old.played <= 10
    && Number.isInteger(old.dressed) && old.dressed >= 0 && old.dressed <= old.played
    && typeof old.settled === 'string' && typeof old.date === 'string'
    && addDays(old.date, 0) === old.date && addDays(old.settled, 0) === old.settled
    && old.date >= `${start}-07-01` && old.settled < `${start + 1}-07-01`
    && old.settled >= addDays(old.date, Math.max(0, old.played - 1)) && old.settled < r.date;
}

// A trade log can establish that the player left and came back. It
// cannot say why, what he wanted, or what anyone elsewhere told him.
export function returnedSincePromise(st: LeagueState, old: RolePromise, current: RolePromise): boolean {
  return old.played === 10 && lastDecision(st, current, current.team, firstYear(current.season), false) === old
    && verifiedReturn(st, old, current);
}

function verifiedReturn(st: LeagueState, old: RolePromise, current: RolePromise): boolean {
  const year = firstYear(current.season);
  if (!old.settled || old.team !== st.userClub || current.team !== old.team
    || old.id !== current.id || old.name !== current.name || !/^p\d{4}-\d+$/.test(current.id)
    || current.season !== `${year}-${String(year + 1).slice(-2)}`
    || typeof current.date !== 'string' || addDays(current.date, 0) !== current.date || current.date > todayOf(st)
    || current.date < `${year}-07-01` || current.date >= `${year + 1}-07-01`
    || !knownRun([old], old, current)) return false;
  const moves = transfers(st, current, old.settled, current.date);
  // Only the trade itself can close an unfinished run on the day he left.
  // For a completed verdict the two events must be separately dated.
  if (!moves || moves.length < 2 || (moves[0]!.date === old.settled) !== (old.outcome === 'traded')) return false;
  let owner = current.team;
  let prior: Transfer | undefined;
  for (const move of moves) {
    // cannotTrade rules out a direct reversal during the same season.
    if (move.from !== owner || (prior?.season === move.season && prior.from === move.to)) return false;
    owner = move.to;
    prior = move;
  }
  if (owner !== current.team) return false;
  // The live marker is dropped on a subsequent season's first trade.
  // A later deal cannot establish or erase a past round trip.
  if (current.season !== st.season) return true;
  const last = moves.at(-1)!;
  const marker = st.trade?.got?.[current.id];
  if (last.date < st.start) return marker?.season !== current.season;
  return marker?.season === current.season && marker.from === last.from
    && Number.isSafeInteger(marker.day) && addDays(st.start, marker.day) === last.date;
}

function previousFacts(st: LeagueState, r: RolePromise): Record<string, string | number | boolean> {
  const year = firstYear(r.season);
  const history = st.talk?.roles?.filter(old => old.team === r.team && old.id === r.id
    && firstYear(old.season) >= year - 3 && firstYear(old.season) < year) ?? [];
  const facts: Record<string, string | number> = {};
  // He remembers the unfinished opportunity, even if the last promise
  // he can judge is older. No reason for the interruption goes to the writer.
  const last = history.find(x => firstYear(x.season) === year - 1);
  if (last && last.played < 10 && last.dressed < 6 && knownRun(history, last, r)
    && (last.outcome === 'excused' || (last.outcome === 'traded' && verifiedReturn(st, last, r)))) {
    facts.unfinishedSeason = last.season;
  }
  const verdict = previousPromise(st, r);
  if (!verdict) return facts;
  facts.previousPromise = verdict;
  const old = lastDecision(st, r, r.team, year, false);
  if (!old || old.outcome !== verdict || old.played !== 10 || !knownRun(history, old, r)
    || (old.dressed >= 6) !== (old.outcome === 'kept')) return facts;
  const start = firstYear(old.season);
  return { ...facts, previousSeason: old.season, previousDressed: old.dressed,
    ...(returnedSincePromise(st, old, r) ? { returnedSincePromise: true } : {}),
    ...(start < year - 1 ? interveningGames(st, r, year - 1) : {}) };
}

// Only the last full regular season. gamesBefore includes playoffs, and
// seasonLines writes no row at all for a skater with zero appearances.
function interveningGames(st: LeagueState, r: RolePromise, year: number) {
  const rows = st.careers?.[r.id]?.r, splits = st.careerSplits?.[r.id];
  if (!Array.isArray(rows) || rows.some(row => !Array.isArray(row) || !Number.isInteger(row[0]))) return;
  const matching = rows.filter(row => row[0] === year);
  const line = matching[0];
  if (matching.length !== 1 || !line || line.length !== 9 || line[1] !== r.team
    || !Number.isInteger(line[2]) || line[2] < 1 || line[2] > 84
    || ![line[3], line[4], line[6], line[7]].every(n => Number.isSafeInteger(n) && n >= 0)
    || !Number.isSafeInteger(line[5]) || !Number.isFinite(line[8]) || line[8] < 0) return;
  if (splits !== undefined && (!Array.isArray(splits)
    || splits.some(row => !Array.isArray(row) || !Number.isInteger(row[0]) || row[0] === year))) return;

  // A deal before his first game might leave only one team on the season line.
  const season = `${year}-${String(year + 1).slice(-2)}`;
  const moved = (deal: { gives: MovedAsset[]; gets: MovedAsset[] }) =>
    [...deal.gives, ...deal.gets].some(a => a.kind === 'player' && a.id === r.id);
  if (st.trade?.got[r.id]?.season === season || st.trade?.done.some(d => d.season === season && moved(d))
    || st.history.some(h => h.season === season && h.moves?.trades.some(moved))
    || st.talk?.roles?.some(o => o.id === r.id && o.season === season && o.outcome === 'traded')) return;
  return { interveningSeason: season, interveningGP: line[2] };
}

/** Older saves computed the reaction from two full records. Capture just the
 * earlier verdict while both are still known. Otherwise routine pruning can
 * shorten a second disappointment or even revive a forgiven one. */
export function carryRoles(st: LeagueState, year: number): RolePromise[] {
  return (st.talk?.roles ?? []).filter(r => year - firstYear(r.season) < 4).map(r => {
    if (r.previousPromise || r.outcome === 'excused' || r.outcome === 'traded') return r;
    const prior = previousPromise(st, r);
    return prior ? { ...r, previousPromise: prior } : r;
  });
}

/** A private motive for the writer and the consequences for the game. The
 * strength of today's reaction and how long he holds it are distinct. A
 * short temper can make a near miss sting without costing years of trust.
 * Only the engine's dated commitments and immutable personality enter here.
 * Seasons includes the season of settlement. Negative impact is a cost. */
export function promiseReaction(st: LeagueState, r: RolePromise) {
  const p = personalityOf(st.seed, r.id);
  const prior = previousPromise(st, r);
  if (!r.outcome) {
    const feeling = prior === 'broken' ? 'Skeptical after a previous missed commitment'
      : prior === 'kept' ? 'Reassured by a previous opportunity that came through'
      : p.quiet > p.ego ? 'Cautiously interested' : 'Eager to earn a regular spot';
    return { feeling, concern: p.team > p.ego ? 'How he can help in the upcoming matchup' : 'Whether the opportunity starts next game',
      impact: 0, seasons: 0, weight: 0 };
  }
  if (r.outcome === 'kept') return {
    feeling: prior === 'broken' ? 'Relief after a previous disappointment' : 'Appreciation for the opportunity',
    concern: p.team > p.ego ? 'Continuity with his linemates' : 'Holding his place beyond this stretch',
    impact: 1, seasons: 3, weight: 0.6,
  };
  if (r.outcome !== 'broken') return { feeling: '', concern: '', impact: 0, seasons: 0, weight: 0 };

  const shortfall = 6 - r.dressed;
  const history = prior === 'broken' ? 1 : prior === 'kept' ? -0.5 : 0;
  const sting = 0.30 + 0.09 * shortfall + 0.26 * p.ego + 0.27 * p.temper - 0.10 * p.team + 0.35 * history;
  const impact = sting >= 1.1 ? -2 : sting >= 0.35 ? -1 : 0;
  const years = 0.5 + 0.42 * shortfall + 0.6 * p.ego + 0.4 * p.loyal - 0.3 * p.team + history;
  const seasons = impact ? 1 + Math.max(0, Math.min(3, Math.round(years))) : 0;
  const weight = -Math.max(0.15, Math.min(1, sting));
  const feeling = sting >= 1.1 ? 'Angry about losing the opportunity'
    : sting < 0.35 ? 'Disappointed but willing to move on'
    : p.temper > 0.8 ? 'Frustrated in the moment'
    : p.loyal > 0.8 ? 'Personally let down by someone he trusted'
    : 'Uneasy about where he stands';
  const concerns: [number, string][] = [
    [p.ego, 'The lost chance to establish his place'],
    [p.loyal, 'Whether the GM’s word can be relied on again'],
    [p.team, 'What job the team actually needs him to do'],
    [p.lead, 'A straight explanation of the lineup decision'],
    [p.quiet, p.temper > 0.8 ? 'Hesitation about pressing the GM despite his frustration' : 'What he needs to change before he dresses again'],
    [p.temper, 'Why the plan changed without the promised appearances'],
  ];
  // History already shapes the reaction and is supplied separately to the
  // writer. A second miss doesn't give every player the same priority.
  const concern = concerns.sort(([a], [b]) => b - a)[0]![1];
  return { feeling, concern, impact, seasons, weight };
}

/** Existing talks retain their own mood. A fresh negotiation draws on
 * this memory once. Even a strong immediate reaction cools with time. */
export function roleMood(st: LeagueState, id: string): number {
  const roles = st.talk?.roles;
  if (!roles?.length) return 0;
  const player = teamOf(st)?.players.find(p => p.id === id);
  if (!player) return 0;
  const r = lastDecision(st, player, st.userClub, firstYear(st.season), true);
  if (!r) return 0;
  const age = firstYear(st.season) - firstYear(r.season);
  if (age < 0) return 0;
  const reaction = promiseReaction(st, r);
  if (age >= reaction.seasons) return 0;
  return age === 0 ? reaction.impact : Math.max(-1, reaction.impact);
}

export function settleRoles(st: LeagueState, watch?: TrialWatch): LeagueState {
  const roles = st.talk?.roles;
  if (!roles?.some(r => !r.outcome && r.team === st.userClub && r.season === st.season)) return st;
  const team = teamOf(st);
  if (!team) return st;
  const changes: { role: RolePromise; before: number }[] = [];
  const next = roles.map(r => {
    if (r.outcome || r.team !== team.id || r.season !== st.season || singleRole(st, r.id) !== r) return r;
    const player = team.players.find(p => p.id === r.id);
    // A keyed offer to the rostered player can corroborate an old counter
    // despite a stale name. Finish the tally without speaking for either name.
    const disputed = player && player.name !== r.name;
    if (disputed && !openingOffer(st, { ...r, name: player.name })) return r;
    let { played, dressed, games, coach } = r;
    let excused = false;
    while (played < games.length) {
      const game = games[played]!;
      if (!st.results[game]) break;
      if (missed(st, r.id, game)) {
        const last = st.schedule.find(g => g.id === games.at(-1))!;
        const later = st.schedule.filter(g => regular(r.team, g) && g.day > last.day).sort((a, b) => a.day - b.day)[0];
        if (!later) { excused = true; break; }
        games = [...games.slice(0, played), ...games.slice(played + 1), later.id];
        if (coach?.game === game) coach = undefined;
        continue;
      }
      const slot = st.schedule.find(g => g.id === game);
      const on = slot && appearance(st, slot, r.id);
      if (on === undefined) break;
      played++;
      if (on) dressed++;
    }
    const gone = !player;
    if (played === r.played && games === r.games && !gone && !excused) return r;
    const updated: RolePromise = { ...r, played, dressed, games };
    delete updated.silent;
    if (!coach) delete updated.coach;
    if (played === 10 || gone || excused) {
      updated.outcome = gone && played < 10 ? 'traded' : dressed >= 6 ? 'kept' : excused ? 'excused' : 'broken';
      updated.settled = todayOf(st);
    }
    if (!disputed) changes.push({ role: updated, before: r.played });
    return updated;
  });
  if (!changes.length && next.every((r, i) => r === roles[i])) return st;
  let out: LeagueState = { ...st, talk: { ...st.talk!, roles: next } };
  for (const { role: r, before } of changes) {
    if (r.coach && r.games.slice(before, r.played).includes(r.coach.game)) out = reviewTrial(out, r, watch);
    if (r.outcome) out = respond(out, r);
  }
  return out;
}

// A scratch needs an actual team sheet. A line for the other side or two
// lines for the same skater cannot establish whether he played for us.
function verifiedSheet(st: LeagueState, r: RolePromise, slot: GameSlot) {
  const box = st.results[slot.id];
  if (!Number.isInteger(slot.day) || slot.day < 0 || slot.date !== addDays(st.start, slot.day)
    || slot.date >= `${firstYear(r.season) + 1}-07-01`
    || slot.home === slot.away || !st.clubs.some(c => c.id === (slot.home === r.team ? slot.away : slot.home))
    || !box || box.id !== slot.id || box.trimmed || box.result.seed !== gameSeed(st.seed, slot.id)
    || missed(st, r.id, slot.id)) return;
  const skaters = box.result.skaters;
  if (!Array.isArray(skaters) || !skaters.some(s => slot[s.side] === r.team)) return;
  const lines = skaters.filter(s => s.id === r.id);
  const line = lines[0];
  if (lines.length > 1 || (line && (slot[line.side] !== r.team || !Number.isFinite(line.toi) || line.toi < 0
    || ![line.shots, line.goals, line.assists].every(n => Number.isSafeInteger(n) && n >= 0)))) return;
  return { line };
}

// A medical deferral moves the window, but it cannot change which game the
// player meant when he answered the offer. Check his own dated reply and box.
function openingOffer(st: LeagueState, r: RolePromise) {
  const offers = st.talk!.messages.filter(m => m.kind === 'role' && m.who === 'player:' + r.id
    && m.from === 'them' && m.date === r.date && m.voice?.event === 'promise-made');
  const offer = offers[0];
  if (offers.length !== 1 || !offer || offer.prospect?.id !== r.id || offer.prospect.name !== r.name
    || offer.k !== privateVoiceKey(st, offer) || offer.voice?.facts?.promised !== 6 || offer.voice.facts.games !== 10) return;
  return offer.voice.facts;
}

function opener(st: LeagueState, r: RolePromise, offer: ReturnType<typeof openingOffer>, slot: GameSlot, playedOpener: boolean) {
  const openingOpponent = opponentOf(st, slot);
  if (!offer || (offer.gameDate !== undefined && offer.gameDate !== slot.date)
    || openingOpponent !== offer.opponent || (playedOpener ? !r.dressed : r.dressed === 10)) return;
  return { openingOpponent, openingDate: slot.date, playedOpener };
}

// Derive his last game and his run from the same ten sheets. If a later
// fixture was deferred or cannot be verified, the opener can still stand.
function fixtureFacts(st: LeagueState, r: RolePromise, requireDatedOffer = false): Record<string, string | number | boolean> {
  const players = teamOf(st)?.players.filter(p => p.id === r.id);
  const games = new Set(r.games);
  if (players?.length !== 1 || players[0]!.name !== r.name || players[0]!.position === 'G'
    || r.played !== 10 || r.games.length !== 10 || games.size !== 10
    || !Number.isInteger(r.dressed) || r.dressed < 0 || r.dressed > 10
    || typeof r.date !== 'string' || r.date < st.start || r.date < `${firstYear(r.season)}-07-01` || addDays(r.date, 0) !== r.date
    || st.schedule.filter(g => games.has(g.id)).length !== 10) return {};
  const slots = st.schedule.filter(g => regular(r.team, g) && g.date >= r.date && g.day <= st.day)
    .sort((a, b) => a.day - b.day);
  const offer = openingOffer(st, r);
  if (requireDatedOffer && !offer?.gameDate) return {};
  // Other teams can still be playing when the GM makes a promise after
  // our game. Exclude that completed sheet only when the saved offer names
  // the next fixture. An older undated offer cannot resolve the ambiguity.
  const [prior, next] = slots;
  if (prior?.date === r.date && !games.has(prior.id) && next && next.day > prior.day
    && next.id === r.games[0] && next.date === offer?.gameDate && opponentOf(st, next) === offer.opponent
    && verifiedSheet(st, r, prior)) slots.shift();
  let opening: ReturnType<typeof opener>;
  let count = 0, run = 0, openingRunDressed = 0, longestRunDressed = 0, gamesBeforeFirstAppearance = 0;
  let last: Record<string, string | number> | undefined;
  for (const [i, slot] of slots.entries()) {
    if (slot.id !== r.games[i] || slots[i + 1]?.day === slot.day) return opening ?? {};
    const sheet = verifiedSheet(st, r, slot);
    if (!sheet) return opening ?? {};
    const { line } = sheet;
    if (i === 0 && slot.day <= st.day - 9) opening = opener(st, r, offer, slot, !!line);
    if (i === 9 && line && slot.day !== st.day) return opening ?? {};
    if (!line) { run = 0; continue; }
    if (i === openingRunDressed) openingRunDressed++;
    if (!count) gamesBeforeFirstAppearance = i;
    count++;
    longestRunDressed = Math.max(longestRunDressed, ++run);
    const seconds = Math.round(line.toi);
    const toi = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
    last = { lastAppearanceOpponent: opponentOf(st, slot), lastAppearanceDate: slot.date, lastAppearanceGame: i + 1,
      lastAppearanceTOI: toi, lastAppearanceShots: line.shots, lastAppearanceGoals: line.goals,
      lastAppearanceAssists: line.assists, healthyGamesOutSince: r.played - 1 - i };
  }
  if (slots.length !== r.played || count !== r.dressed) return opening ?? {};
  if (!last) return { ...opening, healthyGamesOutSince: r.played };
  return { ...opening, ...last, openingRunDressed, longestRunDressed, gamesBeforeFirstAppearance };
}

// The same game IDs recur every season. Bind this small summary to the
// original ten and their owner so a mixed save cannot lend it to another run.
function usageKey(st: LeagueState, r: RolePromise, counts: readonly number[]) {
  return hashString(JSON.stringify([st.seed, r.team, r.id, r.name, r.season, r.date, r.settled, r.games, r.dressed, counts]));
}

// Every absence inside the run can separate at most two stretches of play.
// The opener, if played, consumes one stretch of a known length.
export function validUsage(dressed: number, first: number, longest: number, before: number, after: number) {
  if (!Number.isInteger(dressed) || dressed < 1 || dressed > 10
    || ![first, longest, before, after].every(n => Number.isInteger(n) && n >= 0 && n <= 10)
    || (first > 0) !== (before === 0) || first > longest || longest > dressed) return false;
  const inside = 10 - dressed - before - after;
  if (!inside) return longest === dressed && (!first || first === longest);
  const rest = dressed - first;
  return inside > 0 && longest < dressed && (first === longest || rest >= longest)
    && rest <= (inside + (first ? 0 : 1)) * longest;
}

/** For the player's own later conversation only. Missing evidence in an
 * older save leaves his original verdict intact, without a guessed pattern. */
export function silentUsage(st: LeagueState, r: RolePromise) {
  const year = firstYear(r.season), now = firstYear(st.season);
  if (!Array.isArray(r.silent) || r.silent.length !== 5 || r.team !== st.userClub || r.partner
    || r.outcome !== 'kept' || r.played !== 10 || !/^p\d{4}-\d+$/.test(r.id) || !r.name
    || year > now || year < now - 3 || lastDecision(st, r, r.team, year, true) !== r
    || typeof r.date !== 'string' || addDays(r.date, 0) !== r.date || r.date < `${year}-07-01`
    || typeof r.settled !== 'string' || addDays(r.settled, 0) !== r.settled || r.settled < addDays(r.date, 9)
    || r.settled >= `${year + 1}-07-01` || r.settled > todayOf(st)
    || !Array.isArray(r.games) || r.games.length !== 10 || new Set(r.games).size !== 10
    || r.games.some(game => typeof game !== 'string' || !game)) return;
  const me = personalityOf(st.seed, r.id);
  const [openingRunDressed, longestRunDressed, gamesBeforeFirstAppearance, healthyGamesOutSince, key] = r.silent;
  const counts = [openingRunDressed, longestRunDressed, gamesBeforeFirstAppearance, healthyGamesOutSince] as const;
  if (!(me.quiet > me.loyal) || !validUsage(r.dressed, ...counts) || key !== usageKey(st, r, counts)) return;
  return { openingRunDressed, longestRunDressed, gamesBeforeFirstAppearance, healthyGamesOutSince };
}

function respond(st: LeagueState, r: RolePromise): LeagueState {
  const who = 'player:' + r.id;
  const prospect = { id: r.id, name: r.name };
  // A trade ends our ability to dress him. No claim about who wanted
  // the move, and no promise or apology on the GM's behalf.
  if (r.outcome === 'traded' || r.outcome === 'excused') return st;
  const kept = r.outcome === 'kept';
  const reaction = promiseReaction(st, r);
  const out = remember(st, who, { what: kept ? 'keptRole' : 'brokeRole', about: r.id, weight: reaction.weight });
  const me = personalityOf(st.seed, r.id);
  if (r.played < 10) return out;
  if (kept && me.quiet > me.loyal) {
    const { openingDate, lastAppearanceDate, openingRunDressed, longestRunDressed, gamesBeforeFirstAppearance, healthyGamesOutSince } = fixtureFacts(st, r, true);
    if (!openingDate || !lastAppearanceDate || st.schedule.find(g => g.id === r.games[9])?.date !== r.settled
      || typeof openingRunDressed !== 'number' || typeof longestRunDressed !== 'number'
      || typeof gamesBeforeFirstAppearance !== 'number' || typeof healthyGamesOutSince !== 'number') return out;
    const counts = [openingRunDressed, longestRunDressed, gamesBeforeFirstAppearance, healthyGamesOutSince] as const;
    const silent: RolePromise['silent'] = [...counts, usageKey(st, r, counts)];
    const talk = out.talk!;
    return { ...out, talk: { ...talk, roles: talk.roles!.map(item => item === r ? { ...item, silent } : item) } };
  }
  const last = st.schedule.find(g => g.id === r.games[9])!;
  const opponent = opponentOf(st, last);
  const played = appearance(st, last, r.id);
  const run = r.dressed === 10 ? 'I played all ten.' : `I got into ${r.dressed} of the ten.`;
  // Minutes can prompt a request from the rookie. They cannot tell us
  // whether the veteran is willing to help, or what either has learned.
  const partner = kept && played ? rolePartner(st, r) : undefined;
  const text = partner ? (partner.games === 10 ? `I got shifts with ${partner.name} in all ten games. `
    : `${run} I got shifts with ${partner.name} in ${partner.games} of them. `) +
    (me.team > me.ego ? 'Could we stay together a little longer?' : 'I’d like to watch a few of those shifts with him.')
    : kept ? (played ? `${run} I’d like to stay in after the ${opponent} game.`
    : `I know I sat against the ${opponent}. I still got my ${r.dressed} games. Thanks for giving me the run.`)
    : r.dressed === 0 ? `I was still out against the ${opponent}. I sat all ten since we talked. You said I’d get at least six. What changed?`
      : played ? `Even counting the ${opponent} game, I only got ${r.dressed}. I thought we’d agreed on six.`
        : `I sat against the ${opponent}. That left me at ${r.dressed} out of ten. What changed?`;
  const facts = { opponent, promised: 6, ...previousFacts(st, r), games: r.played, dressed: r.dressed, playedLast: !!played,
    ...fixtureFacts(st, r), ...(partner ? { partner: partner.name, shared: partner.games } : {}) };
  const request = !partner ? '' : me.team > me.ego ? '. Wants to stay with that partner' : '. Wants to review their shifts together';
  const reply = say(out, { who, from: 'them', prospect, kind: 'role', text, voice: {
    event: kept ? 'promise-kept' : 'promise-broken', facts,
    intent: reaction.feeling + '. ' + reaction.concern + request,
  } });
  if (!partner) return reply;
  const talk = reply.talk!;
  return { ...reply, talk: { ...talk, roles: talk.roles!.map(item => item === r ? { ...item, partner } : item) } };
}
