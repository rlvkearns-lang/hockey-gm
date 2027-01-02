/** A request to dress a reserve for one specific game. The player's private
 * words don't go to the bench. Only a GM asking the coach can change the plan. */
import type { BlockPlay } from '@hockey/sim';
import { coachSetup, lockKey } from './coach';
import { firstYear } from './labels';
import { availableTeam } from './medical-roster';
import { personalityOf } from './makeup';
import { plannedTeam } from './people-coach';
import { privateVoiceKey, remember, say, standingWith, todayOf, type Message } from './talk';
import { TUNING } from './tuning';
import { addDays, gameSeed } from './util';
import { currentRole } from './role-history';
import { arrivalDay, transfers } from './role-transfers';
import { teamParts } from './stats';
import type { RolePromise } from './role-promise';
import type { ClubState, GameSlot, LeagueState } from './types';

/** Lives only until the games of the day are settled. The pregame bench
 * excludes absences, but includes anyone who left during the game. */
export type TrialWatch = Map<string, { bench: ClubState; blocks: BlockPlay[]; swap?: { id: string; out: string } }>;
export type CoachRequest = { game: string; out: string; accepted: boolean };

function trialSlot(position: string) {
  const d = position.endsWith('D');
  return { group: d ? 'defence' as const : 'forwards' as const, index: d ? 2 : 3,
    slot: (d ? ['LD', 'RD'] : ['LW', 'C', 'RW']).indexOf(position) };
}

function opening(team: ClubState, id: string) {
  const kid = team.players.find(p => p.id === id);
  if (!kid || kid.position === 'G' || team.scratches.includes(id)) return;
  const { group, index, slot } = trialSlot(kid.position);
  if (team.lines?.[group].flat().some(Boolean)) return;
  const lines = coachSetup(team, { backToBack: false, gameSeed: 0 }).lines;
  if (lines.forwards.flat().includes(id) || lines.defence.flat().includes(id)) return;
  const unit = lines[group][index];
  if (!unit) return;
  const out = team.players.find(p => p.id === unit[slot]);
  if (!out || out.position.endsWith('D') !== (group === 'defence')) return;
  if (Object.values(team.locks ?? {}).includes(out.id) ||
      Object.values(team.units ?? {}).some(rows => rows.flat().includes(out.id))) return;
  return { kid, out, unit, slot, lines };
}

function option(st: LeagueState, id: string) {
  if (st.phase !== 'regular' || st.offseason) return;
  const roles = st.talk?.roles;
  const role = currentRole(st, id);
  if (!role || role.outcome || role.coach || role.dressed >= 6) return;
  const game = role.games[role.played];
  if (!game || roles!.some(r => r.team === role.team && r.season === role.season && r.coach?.game === game && r.coach.accepted && !r.outcome
    && currentRole(st, r.id) === r)) return;
  const slot = st.schedule.find(g => g.id === game && !g.round && (g.home === role.team || g.away === role.team));
  const team = st.clubs.find(t => t.id === role.team);
  if (!team || team.lineControl === 'manual' || !slot || st.results[game]) return;
  const spot = opening(availableTeam(st, team), id);
  if (!spot) return;
  const opponent = slot.home === team.id ? slot.away : slot.home;
  const key = [team.id, st.season, todayOf(st), game, id, ...spot.unit].join('|');
  return { ...spot, role, game, key, opponent, fixture: slot };
}

// The GM can ask on a day off. Keep the matchup date separate from the
// reply date, and only if the upcoming fixture is unambiguous.
export function requestedGameDate(st: LeagueState, slot: GameSlot) {
  if (slot.round !== undefined || !Number.isSafeInteger(slot.day) || slot.day < st.day
    || slot.date !== addDays(st.start, slot.day) || slot.home === slot.away) return;
  const candidates = st.schedule.filter(g => g.id === slot.id || (g.round === undefined
    && (g.home === st.userClub || g.away === st.userClub) && !st.results[g.id]
    && g.day >= st.day && g.day <= slot.day));
  if (candidates.length === 1) return slot.date;
}

export function coachOffer(st: LeagueState, id: string) {
  const o = option(st, id);
  return o && { key: o.key, label: 'Ask coach · ' + o.opponent };
}

function iceTime(toi: number) {
  const seconds = Math.round(toi);
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}

// Only count the actual group on the ice. Missing archives aren't bad shifts.
function recent(st: LeagueState, unit: string[]) {
  let seconds = 0, shots = 0, against = 0, together = 0;
  const games = st.schedule.filter(g => g.round === undefined && (g.home === st.userClub || g.away === st.userClub)
    && st.results[g.id]).sort((a, b) => b.day - a.day).slice(0, 5);
  for (const g of games) {
    const box = st.results[g.id]!;
    if (box.trimmed) continue;
    const before = seconds;
    for (const row of box.result.units ?? []) {
      if (row.ids.length !== unit.length || !unit.every(id => row.ids.includes(id))) continue;
      seconds += row.seconds;
      shots += row.attemptsFor;
      against += row.attemptsAgainst;
    }
    if (seconds > before) together++;
  }
  if (seconds >= 600 && shots + against > 0) return { shots, against, together, seconds };
}

function opponentName(st: LeagueState, id: string): string {
  const team = st.clubs.find(c => c.id === id);
  return team ? 'the ' + team.name : id;
}

// The coach saw the reserve's own last game here, independently of any
// promise. Stop at a gap rather than calling an older performance his last.
function lastShift(st: LeagueState, role: RolePromise, gameDate?: string) {
  if (!gameDate) return;
  const { id, team, season } = role;
  const book = st.stats.regular.skaters[id];
  if (!book || book.club !== team || st.clubs.flatMap(c => c.players).filter(p => p.id === id).length !== 1) return;
  const arrived = arrivalDay(st, role);
  // A split season without a dated arrival can't distinguish an earlier stint.
  const current = book.teams?.length ? teamParts(book).at(-1) : book;
  if (!current || !Number.isSafeInteger(current.gp) || current.gp < 1 || !Number.isFinite(current.toi)
    || (book.teams?.length && arrived < 0)) return;
  const year = firstYear(season);
  const games = st.schedule.filter(g => g.round === undefined && (g.home === team || g.away === team));
  if (games.some(g => !Number.isSafeInteger(g.day) || g.day < 0 || (g.day > st.day && st.results[g.id]))) return;
  // nextUserGame can stop on the game day itself with the box already final.
  const past = games.filter(g => g.day < st.day || st.results[g.id]).sort((a, b) => b.day - a.day);
  if (st.records[team]?.gp !== past.length || current.gp > past.length) return;
  for (const g of past.slice(0, 5)) {
    const box = st.results[g.id];
    const opponent = g.home === team ? g.away : g.home;
    if (g.day <= arrived || g.date >= gameDate || g.date !== addDays(st.start, g.day)
      || g.date < `${year}-07-01` || g.date >= `${year + 1}-07-01`
      || opponent === team || !st.clubs.some(c => c.id === opponent)
      || past.some(other => other !== g && other.day === g.day) || st.schedule.filter(x => x.id === g.id).length !== 1
      || !box || box.trimmed || box.id !== g.id || box.result?.seed !== gameSeed(st.seed, g.id)) return;
    const skaters = box.result.skaters;
    if (!Array.isArray(skaters) || skaters.some(p => !p?.id || (p.side !== 'home' && p.side !== 'away'))
      || new Set(skaters.map(p => p.id)).size !== skaters.length) return;
    const ours = skaters.filter(p => g[p.side] === team);
    // A short or incomplete sheet does not rule out a more recent game.
    if (ours.length !== 18 || skaters.length !== 36) return;
    const line = skaters.find(p => p.id === id);
    if (!line) continue;
    if (g[line.side] !== team || !Number.isFinite(line.toi) || Math.round(line.toi) < 1
      || line.toi > 3900 || Math.round(line.toi) > Math.round(current.toi)
      || st.health?.cases.some(c => c.id === id && c.missed.includes(g.id))) return;
    const stats = [line.shots, line.goals, line.assists, line.giveaways, line.takeaways];
    const totals = [current.s, current.g, current.a, current.gv, current.tk];
    if (line.goals > line.shots || stats.some((n, i) => !Number.isSafeInteger(n) || n < 0 || !(n <= totals[i]!))) return;
    return {
      lastShiftDate: g.date, lastShiftOpponent: opponentName(st, opponent), lastShiftTOI: iceTime(line.toi),
      lastShiftShots: line.shots, lastShiftGoals: line.goals, lastShiftAssists: line.assists,
      lastShiftGiveaways: line.giveaways, lastShiftTakeaways: line.takeaways,
    };
  }
}

// Trust already affects the decision. For tone, only use an experience the
// coach still remembers and can place in his own recent bench reviews.
// Don't send the other player's identity, the earlier words or a trust score.
function benchExperience(st: LeagueState, who: string) {
  const today = todayOf(st);
  const since = addDays(today, -TUNING.talk.fade.halfDays);
  const memory = st.talk?.memory[who] ?? [];
  for (let i = memory.length - 1; i >= 0; i--) {
    const m = memory[i]!;
    if ((m.what !== 'overruled' && m.what !== 'trial') || !m.about || m.date < since || m.date > today) continue;
    const event = m.what === 'overruled' ? 'coachOverride' : 'coachReview';
    const review = st.talk?.messages.find(x => x.who === who && x.from === 'them' && x.kind === 'role'
      && x.date === m.date && x.prospect?.id === m.about && x.voice?.event === event);
    if (!review) continue;
    if (m.what === 'overruled') return 'GM overrode a refusal';
    if (m.weight > 0) return 'encouraging trial';
    if (m.weight < 0) return 'concerning trial';
  }
}

// Older reviews may contain fewer totals. Reject a play contradicted by
// any recorded totals, using the same order as reviewTrial below.
function consistentPlay({ play, goals, assists, giveaways, takeaways }: NonNullable<Message['voice']>['facts']) {
  for (const count of [goals, assists, giveaways, takeaways]) {
    if (count !== undefined && (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0)) return;
  }
  if (goals !== undefined && Boolean(goals) !== (play === 'goal')) return;
  if (play === 'goal') return play;
  if (assists !== undefined && Boolean(assists) !== (play === 'assist')) return;
  if (play === 'assist') return play;
  const costly = typeof giveaways === 'number' && giveaways >= 2;
  if (play === 'giveaways' && (giveaways === undefined || costly) && !takeaways) return play;
  if (play === 'block' && !(costly && takeaways === 0)) return play;
}

// One request per player per season. After summer the old box is gone
// and game IDs can repeat. Match the coach's own dated records instead.
function previousRequest(st: LeagueState, who: string, kid: { id: string; name: string }, year: number) {
  const talk = st.talk;
  if (!talk) return;
  const previous = talk.roles?.filter(r => r.team === st.userClub && r.id === kid.id
    && firstYear(r.season) === year);
  const role = previous?.[0];
  if (previous?.length !== 1 || !role?.coach || role.name !== kid.name || !role.outcome
    || role.season !== `${year}-${String(year + 1).slice(-2)}` || typeof role.date !== 'string' || role.date < `${year}-07-01`
    || typeof role.settled !== 'string' || role.settled >= `${year + 1}-07-01` || role.settled >= st.start
    || addDays(role.date, 0) !== role.date || addDays(role.settled, 0) !== role.settled
    || !Number.isInteger(role.dressed) || role.dressed < 0 || role.dressed > role.played
    || !Number.isInteger(role.played) || role.played > 10 || !Array.isArray(role.games)
    || role.games.length !== 10 || new Set(role.games).size !== 10 || role.games.some(g => typeof g !== 'string' || !g.trim())
    || (role.outcome === 'kept' && role.dressed < 6) || (role.outcome === 'broken' && (role.dressed >= 6 || role.played !== 10))
    || typeof role.coach.game !== 'string' || !role.coach.game.trim()
    || typeof role.coach.out !== 'string' || !role.coach.out.trim() || role.coach.out === kid.id) return;
  const index = role.games.indexOf(role.coach.game);
  if (index < 0 || index > role.played) return;
  const settled = role.settled;
  const inWindow = (night: string) => night >= role.date && night <= settled;
  const ownReply = (m: Message) => m.kind === 'role' && m.from === 'them' && !m.off && !m.interviewCheck
    && m.prospect?.name === kid.name && Number.isSafeInteger(m.id) && m.id > 0 && m.k === privateVoiceKey(st, m);
  const inSeason = (day: string) => day >= `${year}-07-01` && day < `${year + 1}-07-01`;
  const messages = talk.messages.filter(m => m.who === who && m.prospect?.id === kid.id && inSeason(m.date));
  return { role, coach: role.coach, index, settled, inWindow, inSeason, ownReply, messages };
}

// A pregame agreement belongs to the coach. Losing either skater can
// make that particular substitution impossible even if the rookie ends
// up playing by ordinary selection. Neither implies a trial or a verdict.
export function interruptedPlan(st: LeagueState, kid: { id: string; name: string }, asOf: string) {
  if (!st.talk || typeof asOf !== 'string' || addDays(asOf, 0) !== asOf || asOf > todayOf(st)) return;
  const year = Number(asOf.slice(0, 4)) - (asOf.slice(5, 7) < '07' ? 2 : 1);
  if (!/^p\d{4}-\d+$/.test(kid.id) || year < Number(kid.id.slice(1, 5))) return;
  const who = 'coach:' + st.userClub;
  const prior = previousRequest(st, who, kid, year);
  if (!prior || prior.coach.accepted !== true) return;
  const { role, coach, index, settled, messages, ownReply, inWindow } = prior;
  const answers = messages.filter(m => m.voice?.event === 'coachRequest');
  const answer = answers[0];
  const facts = answer?.voice?.facts;
  if (answers.length !== 1 || !answer || !facts || !ownReply(answer) || !inWindow(answer.date)
    || answer.date < addDays(asOf, -TUNING.talk.fade.halfDays) || addDays(answer.date, 0) !== answer.date
    || answer.date < addDays(role.date, Math.max(0, index - 1)) || answer.id >= st.talk.next
    || facts.accepted !== true || facts.player !== kid.name || typeof facts.incumbent !== 'string' || !facts.incumbent.trim()
    || typeof facts.opponent !== 'string' || !st.clubs.some(c => c.id !== st.userClub && facts.opponent === 'the ' + c.name)
    || typeof facts.gameDate !== 'string' || addDays(facts.gameDate, 0) !== facts.gameDate
    || facts.gameDate <= answer.date || facts.gameDate >= `${year + 1}-07-01`
    || messages.some(m => m.voice?.event === 'coachReview' || m.voice?.event === 'coachOverride')) return;
  // A review on game day would contradict the trade even if the
  // rookie's commitment closed before that day.
  const memos = (st.talk.memory[who] ?? []).filter(m => m.about === kid.id && prior.inSeason(m.date));
  if (memos.length !== 1 || memos[0]?.what !== 'asked' || memos[0].date !== answer.date) return;

  // Both names were here when the coach agreed. A single outgoing move
  // that day can follow the agreement. A game-day trade has no such order.
  const player = transfers(st, kid, answer.date, facts.gameDate);
  const incumbent = transfers(st, { id: coach.out, name: facts.incumbent }, answer.date, facts.gameDate);
  if (!player || !incumbent || player.length + incumbent.length !== 1) return;
  const move = player[0] ?? incumbent[0];
  if (!move || move.from !== st.userClub || move.date >= facts.gameDate) return;
  if (player.length) {
    if (role.outcome !== 'traded' || settled !== move.date || index !== role.played) return;
  } else if (index >= role.played || settled < addDays(facts.gameDate, role.played - index - 1)) return;
  const priorPlanMoved: 'player' | 'incumbent' = player.length ? 'player' : 'incumbent';
  return { answer, facts: { priorPlanDate: answer.date, priorPlanOpponent: facts.opponent,
    priorPlanGameDate: facts.gameDate, priorPlanMoved } };
}

function priorDecision(st: LeagueState, who: string, kid: { id: string; name: string }): Record<string, string> | undefined {
  const talk = st.talk;
  const prior = previousRequest(st, who, kid, firstYear(st.season) - 1);
  if (!talk || !prior || prior.role.dressed < 1 || prior.index >= prior.role.played) return;
  const { role, coach, index, settled, messages, ownReply, inWindow } = prior;
  const memos = (talk.memory[who] ?? []).filter(m => m.about === kid.id && inWindow(m.date)
    && (m.what === 'trial' || m.what === 'overruled'));
  const memo = memos[0];
  const since = addDays(todayOf(st), -TUNING.talk.fade.halfDays);
  if (memos.length !== 1 || !memo || !Number.isFinite(memo.weight) || typeof memo.date !== 'string'
    || addDays(memo.date, 0) !== memo.date || memo.date < since
    || memo.date < addDays(role.date, index) || memo.date > addDays(settled, index + 1 - role.played)) return;
  const reviews = messages.filter(m => inWindow(m.date) && (m.voice?.event === 'coachReview' || m.voice?.event === 'coachOverride'));
  const review = reviews[0];
  if (reviews.length !== 1 || !review?.voice || review.date !== memo.date || !ownReply(review)) return;
  const facts = review.voice.facts;
  if (facts?.player !== kid.name || typeof facts.opponent !== 'string'
    || !st.clubs.some(c => c.id !== st.userClub && facts.opponent === 'the ' + c.name)) return;
  // An old approval can roll out of the inbox before its review. When
  // retained it must be this coach's earlier answer for the same night.
  const requests = messages.filter(m => m.voice?.event === 'coachRequest');
  const request = requests[0];
  const decision = request?.voice?.facts;
  if (requests.length > 1) return;
  if (request && (!decision || !ownReply(request) || !inWindow(request.date)
    || request.id >= review.id || messages.indexOf(request) >= messages.indexOf(review)
    || request.date > review.date || addDays(request.date, 0) !== request.date
    || decision.accepted !== coach.accepted || decision.player !== kid.name || decision.opponent !== facts.opponent
    || (decision.gameDate !== undefined && decision.gameDate !== review.date))) return;
  if (coach.accepted === false) {
    // An appearance alone could be an automatic fill. Only reviewTrial
    // records a GM's actual substitution in the disputed spot.
    if (memo.what !== 'overruled' || memo.weight >= 0 || review.voice.event !== 'coachOverride'
      || facts.play !== undefined || facts.accepted === true || !request || !decision
      || typeof facts.incumbent !== 'string' || !facts.incumbent.trim() || decision.incumbent !== facts.incumbent
      || typeof facts.requestedPosition !== 'string' || decision.requestedPosition !== facts.requestedPosition) return;
    return { priorOverrideDate: memo.date, priorOverrideOpponent: facts.opponent,
      ...(decision.gameDate === review.date && request.date >= since ? { priorRefusalDate: request.date } : {}) };
  }
  if (coach.accepted !== true || memo.what !== 'trial' || review.voice.event !== 'coachReview' || facts.accepted === false) return;
  const play = consistentPlay(facts);
  if (!play || (play === 'giveaways' ? memo.weight >= 0 : memo.weight <= 0)) return;
  return { priorTrialDate: memo.date, priorTrialOpponent: facts.opponent, priorTrialPlay: play };
}

export function askCoach(st: LeagueState, id: string, key: string): LeagueState {
  const o = option(st, id);
  if (!o || o.key !== key || !st.talk) return st;
  const { role, game, kid, out, unit } = o;
  const opponent = opponentName(st, o.opponent);
  const gameDate = requestedGameDate(st, o.fixture);
  const who = 'coach:' + role.team;
  const evidence = recent(st, unit);
  const coach = personalityOf(st.seed, who);
  // A coach may protect a unit that's carrying play. Give a natural fit
  // a longer look when a winger or defender has been filling the other side.
  const tilt = evidence ? (evidence.against - evidence.shots) / (evidence.shots + evidence.against) : 0;
  const fit = out.position === kid.position ? 0 : 2;
  const trust = standingWith(st, who);
  const priorBenchExperience = benchExperience(st, who);
  const prior: Record<string, string> | undefined = role.name === kid.name
    ? priorDecision(st, who, kid) ?? interruptedPlan(st, kid, todayOf(st))?.facts : undefined;
  const patience = 4 + fit + 5 * tilt - coach.loyal + 3 * trust;
  const accepted = out.overall - kid.overall <= patience;
  const coachRequest = { game, out: out.id, accepted };
  const roles = st.talk.roles!.map(r => r === role ? { ...r, coach: coachRequest } : r);
  const prospect = { id, name: kid.name };
  const me = say({ ...st, talk: { ...st.talk, roles } }, { who, prospect, from: 'me', kind: 'role',
    text: `Can you get ${kid.name} in against ${opponent}? I’d like to see him in ${out.name}’s spot.` });
  const pair = unit.length === 2 ? 'pair' : 'line';
  const citeUnit = Math.abs(tilt) >= 0.1 && accepted === (tilt > 0);
  const reason = citeUnit && evidence
    ? `With that ${pair} out there we’re at ${evidence.shots} attempts for and ${evidence.against} against lately at five-on-five. ` : '';
  const reply = accepted
    ? `I’ll sit ${out.name} for this one. Let’s see how ${kid.name} handles ${opponent}.`
    : `I’m sticking with ${out.name} against ${opponent}. I don’t want to break up that ${pair} for ${kid.name}.`;
  // Capture the bench decision here. By the time the GM opens Talk the
  // unit may be different, or the player may have moved on. No private
  // conversation with the player entered this decision.
  const answer = say(me, { who, prospect, from: 'them', kind: 'role', text: reason + reply,
    voice: {
      event: 'coachRequest',
      facts: {
        player: kid.name, incumbent: out.name, opponent, unit: pair, accepted,
        ...(gameDate ? { gameDate } : {}),
        requestedPosition: kid.position, incumbentPosition: out.position,
        ...(priorBenchExperience ? { priorBenchExperience } : {}),
        ...prior,
        ...lastShift(st, role, gameDate),
        // The GM can hear a counterargument too. These are the incumbent
        // unit's shifts, never the reserve's individual results.
        ...(evidence ? {
          recentFiveOnFiveGames: evidence.together, recentFiveOnFiveTOI: iceTime(evidence.seconds),
          recentFiveOnFiveAttemptsFor: evidence.shots, recentFiveOnFiveAttemptsAgainst: evidence.against,
        } : {}),
      },
      intent: (accepted ? 'Approve a one-game look in the named spot.' : 'Decline the change and protect the existing unit.')
        + (evidence ? citeUnit ? ' The current unit’s attempts support that call.' : ' Treat the current unit’s attempts as context, not justification.' : '')
        + (trust < -0.25 ? ' Wary of interference in lineup decisions.' : trust > 0.25 ? ' Respect the GM’s judgment.' : '')
        + (priorBenchExperience ? ' Use general bench experience for tone only. Do not attribute it to either player.' : '')
        + (prior?.priorTrialDate ? ' You can draw on the dated trial of this player. One play does not settle today’s choice.' : '')
        + (prior?.priorOverrideDate ? ' You declined the request. The GM put this player in the spot anyway on the game date. You don’t know from that who sat.' : ''),
    },
  });
  return remember(answer, who, { what: 'asked', about: id, weight: -0.2 });
}

/** Project the same single substitution for previews and the actual box.
 * Never persist a lock. A trade, scratch or a GM's own unit takes precedence. */
export function coachRoster(st: LeagueState, team: ClubState, game?: string, watch?: TrialWatch): ClubState {
  return plannedTeam(st, trialRoster(st, team, game, watch));
}

function trialRoster(st: LeagueState, team: ClubState, game?: string, watch?: TrialWatch): ClubState {
  team = availableTeam(st, team);
  if (team.id !== st.userClub || team.lineControl === 'manual' || st.phase !== 'regular') return team;
  if (watch && game) watch.set(game, { bench: team, blocks: [] });
  const r = st.talk?.roles?.find(x => x.team === team.id && !x.outcome && x.season === st.season
    && x.coach?.accepted && x.coach.game === x.games[x.played] && currentRole(st, x.id) === x);
  if (!r?.coach || (game !== undefined && r.coach.game !== game) || st.results[r.coach.game]) return team;
  const spot = opening(team, r.id);
  if (!spot || spot.out.id !== r.coach.out) return team;
  const trial = watch?.get(r.coach.game);
  if (trial) trial.swap = { id: r.id, out: spot.out.id };
  spot.unit[spot.slot] = r.id;
  return { ...team, lines: spot.lines };
}

/** A single night isn't a verdict on the player. The coach can remember
 * a good suggestion or question another push after a bad outing. No box,
 * a changed lineup, or nothing that stood out means no claim either way. */
export function reviewTrial(st: LeagueState, role: RolePromise, watch?: TrialWatch): LeagueState {
  const request = role.coach;
  if (!request || role.team !== st.userClub || st.season !== role.season) return st;
  // Settled on the same day, before the roster changes. A GM override
  // can put the very same two names in and out without taking our plan.
  const trial = watch?.get(request.game);
  if (!trial) return st;
  const team = trial.bench;
  if (team.id !== role.team || team.lineControl === 'manual') return st;
  const box = st.results[request.game];
  const slot = st.schedule.find(g => g.id === request.game);
  if (!slot || slot.round !== undefined || slot.date !== todayOf(st) || !box || box.id !== request.game || box.trimmed) return st;
  const appearances = box.result.skaters.filter(p => p.id === role.id);
  const line = appearances[0];
  if (appearances.length !== 1 || !line || slot[line.side] !== role.team || !Number.isFinite(line.toi) || line.toi <= 0) return st;
  const who = 'coach:' + role.team;
  const opponent = opponentName(st, slot.home === role.team ? slot.away : slot.home);
  if (!request.accepted) {
    // Only a GM's choice on the actual game sheet can overrule a refusal.
    const kid = team.players.find(p => p.id === role.id);
    const incumbent = team.players.find(p => p.id === request.out);
    if (!kid || !incumbent) return st;
    const { group, index, slot: spot } = trialSlot(kid.position);
    // A displaced veteran may still have dressed on another line.
    const picked = team.lines?.[group][index]?.[spot] === role.id ||
      team.locks?.[lockKey(group, index, spot)] === role.id;
    if (!picked || coachSetup(team, { gameSeed: 0, backToBack: false }).lines[group][index]?.[spot] !== role.id) return st;
    // The coach saw the game even when he didn't choose the lineup. Keep
    // the evidence with this reply before boxes are trimmed or IDs reused.
    // A different spot is possible. Absence from the box is not a scratch.
    const other = box.result.skaters.filter(p => p.id === request.out);
    const alsoPlayed = other.length === 1 && other[0]!.side === line.side && other[0]!.toi > 0;
    const response = say(st, { who, from: 'them', kind: 'role', prospect: { id: role.id, name: role.name },
      voice: {
        event: 'coachOverride', facts: {
          player: role.name, incumbent: incumbent.name, opponent, requestedPosition: kid.position,
          iceTime: iceTime(line.toi), shots: line.shots, goals: line.goals, assists: line.assists,
          giveaways: line.giveaways, takeaways: line.takeaways, ...(alsoPlayed && { incumbentPlayed: true }),
        },
        intent: 'Respond to the GM taking the spot out of your hands. You can give the player credit and still question who picks the lineup.',
      },
      text: `You asked me about ${role.name} and I said I wanted ${incumbent.name} in that spot against ${opponent}. If you’re picking the lineup, I’d like to know that up front.` });
    return remember(response, who, { what: 'overruled', about: role.id, weight: -0.3 });
  }
  if (trial.swap?.id !== role.id || trial.swap.out !== request.out || box.result.skaters.some(p => p.id === request.out)) return st;
  // A goal or a costly turnover can stand on its own. Give the coach
  // a defensive read too, only when he saw the shot and knows who took it.
  const rival = slot.home === role.team ? slot.away : slot.home;
  const stop = line.blocks > 0 && trial.blocks.find(p =>
    p.blocker === role.id && p.side === line.side &&
    ((p.period === 3 && p.elapsed >= 900 && p.elapsed <= 1200 && (p.margin === 0 || p.margin === 1)) ||
      (p.period === 4 && box.result.periods >= 4 && p.elapsed >= 0 && p.elapsed <= 300 && p.margin === 0)) &&
    box.result.skaters.some(s => s.id === p.shooter && slot[s.side] === rival && s.attempts > 0));
  const shooter = stop && st.clubs.find(c => c.id === rival)?.players.find(p => p.id === stop.shooter);
  const points = line.goals + line.assists;
  const costly = line.giveaways >= 2 && line.takeaways === 0;
  const subject = { player: role.name, opponent, iceTime: iceTime(line.toi), shots: line.shots };
  let text: string, intent: string, facts: NonNullable<Message['voice']>['facts'];
  if (points > 0) {
    facts = { ...subject, play: line.goals ? 'goal' : 'assist', goals: line.goals, assists: line.assists };
    intent = 'Give the GM credit for suggesting the player on this night.';
    text = line.goals ? `You wanted ${role.name} in. I’ll take a goal against ${opponent} any night.`
      : `You were right about giving ${role.name} a look. He helped set one up against ${opponent}.`;
  } else if (costly) {
    facts = { ...subject, play: 'giveaways', giveaways: line.giveaways, takeaways: line.takeaways };
    intent = 'Press for better puck management after this trial.';
    text = `I gave ${role.name} a look against ${opponent}. It’s the ${line.giveaways} giveaways that stick with me. I need him to take better care of the puck.`;
  } else if (shooter && stop) {
    const situation = stop.period > 3 ? 'in overtime' : stop.margin ? 'late with a one-goal lead' : 'late in a tie game';
    facts = { ...subject, play: 'block', shooter: shooter.name, situation };
    intent = 'Value the defensive stop in a tight game. No conclusion about a permanent spot.';
    text = `Did you see ${role.name} block ${shooter.name}’s shot ${situation}? That’s a shift I can use.`;
  } else return st;
  const out = say(st, { who, from: 'them', kind: 'role', prospect: { id: role.id, name: role.name }, text,
    voice: { event: 'coachReview', facts, intent } });
  return remember(out, who, { what: 'trial', about: role.id, weight: points ? 0.3 : costly ? -0.1 : 0.15 });
}
