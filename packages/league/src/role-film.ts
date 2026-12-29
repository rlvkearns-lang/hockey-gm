import { injuryFor } from './injuries';
import { personalityOf } from './makeup';
import { rolePartner } from './role-partner';
import { say, todayOf } from './talk';
import type { LeagueState } from './types';

// Only the rookie's actual request opens the door. A past line combination
// on its own, or a veteran who has since left and returned, doesn't.
function option(st: LeagueState, id: string) {
  const role = st.talk?.roles?.find(r => r.id === id && r.team === st.userClub && r.season === st.season);
  if (!role?.partner || role.partner.asked || role.played !== 10 || role.dressed < 6 || role.partner.games > role.dressed
      || !role.settled || role.settled > todayOf(st) || injuryFor(st, id)) return;
  const partner = rolePartner(st, role);
  if (!partner || partner.id !== role.partner.id || partner.name !== role.partner.name
    || partner.games !== role.partner.games || partner.seconds !== role.partner.seconds) return;
  const club = st.clubs.find(c => c.id === role.team)!;
  const rookie = club.players.find(p => p.id === id)!;
  const veteran = club.players.find(p => p.id === partner.id)!;
  const key = ['film', st.seed, role.team, role.season, todayOf(st), id, role.date, role.settled,
    ...role.games, partner.id, partner.games, partner.seconds].join('|');
  return { key, role, rookie, veteran, partner };
}

export function filmOffer(st: LeagueState, id: string): { key: string; label: string; veteran: string } | undefined {
  const o = option(st, id);
  if (o) return { key: o.key, label: `Ask ${o.veteran.name} to review shifts`, veteran: o.veteran.id };
}

export function askFilm(st: LeagueState, id: string, key: string): LeagueState {
  const o = option(st, id);
  if (!o || o.key !== key || !st.talk?.roles) return st;
  const { role, rookie, veteran, partner } = o;
  // Familiarity can make an invitation easier to accept. It doesn't turn
  // a yes into a completed session, a coaching credential or a growth bonus.
  const me = personalityOf(st.seed, veteran.id);
  const familiarity = Math.min(1, (partner.seconds - 600) / 3000);
  const yes = me.team + me.lead + familiarity >= me.quiet;
  const asked = { date: todayOf(st), yes };
  const roles = st.talk.roles.map(r => r === role ? { ...r, partner: { ...partner, asked } } : r);
  const who = 'player:' + veteran.id, prospect = { id: veteran.id, name: veteran.name };
  const request = say({ ...st, talk: { ...st.talk, roles } }, {
    who, prospect, kind: 'role', from: 'me',
    text: `You and ${rookie.name} had five-on-five shifts together in ${partner.games} games. Would you go over a couple of those clips with him?`,
  });
  const text = yes
    ? veteran.position.endsWith('D') ? 'Sure. We could pause it on a dump-in and see who each of us expects to go back for it.'
      : me.lead > me.quiet ? 'Yeah. I’d let him stop the tape first. I want to see where he’d like the puck coming out of our end.'
      : 'Just the two of us? Sure. We could compare where we want the first pass on a breakout.'
    : me.quiet > me.team ? 'I’d rather watch my shifts on my own. I’d leave that one to the coach.'
      : 'I’ll pass. I don’t want him trying to read a play my way if the coach sees it differently.';
  return say(request, { who, prospect, kind: 'role', from: 'them', text });
}

type Sample = { games: number; seconds: number; for: number; against: number };

/** Private profile read only. A yes dates a request, never a film session
 * or the cause of a change in attempts. No archive, no inferred minutes. */
export function filmReport(st: LeagueState, id: string): {
  veteran: string; name: string; requested: string; run: Sample; since?: Sample;
} | undefined {
  const role = st.talk?.roles?.find(r => r.id === id && r.team === st.userClub && r.season === st.season);
  const partner = role?.partner;
  if (st.phase !== 'regular' || st.offseason || role?.outcome !== 'kept' || !partner?.asked?.yes) return;
  const requested = partner.asked.date;
  if (requested > todayOf(st)) return;
  const team = st.clubs.find(c => c.id === role.team);
  const kid = team?.players.find(p => p.id === id);
  const vet = team?.players.find(p => p.id === partner.id);
  if (!kid || !vet || kid.position === 'G' || vet.position === 'G' || kid.position.endsWith('D') !== vet.position.endsWith('D')) return;
  const size = kid.position.endsWith('D') ? 2 : 3;
  const arrived = (player: string) => {
    const move = st.trade?.got[player];
    return move?.season === st.season ? move.day : -1;
  };
  const togetherFrom = Math.max(arrived(id), arrived(vet.id));
  const games = new Set(role.games);
  const run: Sample = { games: 0, seconds: 0, for: 0, against: 0 };
  const since = { ...run };
  for (const slot of st.schedule) {
    if (slot.round !== undefined || slot.day < togetherFrom || slot.day > st.day
        || (slot.home !== role.team && slot.away !== role.team)) continue;
    const sample = games.has(slot.id) ? run : slot.date > requested ? since : undefined;
    if (!sample) continue;
    const box = st.results[slot.id];
    if (!box || box.trimmed || !box.result.units) continue;
    const ours = new Set(box.result.skaters.filter(s => slot[s.side] === role.team).map(s => s.id));
    // Sum the trios within each game before adding the game, just as
    // rolePartner did when it captured the promise's measured time.
    let seconds = 0;
    for (const u of box.result.units) {
      if (u.ids.length !== size || !u.ids.includes(id) || !u.ids.includes(vet.id) || !u.ids.every(p => ours.has(p))
          || !Number.isFinite(u.seconds) || u.seconds <= 0 || !Number.isInteger(u.attemptsFor) || u.attemptsFor < 0
          || !Number.isInteger(u.attemptsAgainst) || u.attemptsAgainst < 0) continue;
      seconds += u.seconds;
      sample.for += u.attemptsFor;
      sample.against += u.attemptsAgainst;
    }
    if (seconds > 0) {
      sample.seconds += seconds;
      sample.games++;
    }
  }
  // Missing boxes or an intervening departure can invalidate the baseline.
  if (run.games !== partner.games || run.seconds !== partner.seconds) return;
  return { veteran: vet.id, name: vet.name, requested, run, ...(since.games ? { since } : {}) };
}
