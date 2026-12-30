import { injuryFor } from './injuries';
import { personalityOf } from './makeup';
import type { RolePromise } from './role-promise';
import { rolePartner } from './role-partner';
import { say, todayOf, type Message } from './talk';
import type { LeagueState } from './types';

// Local identity for matching conversation history. Never sent to the model.
function filmSession(role: RolePromise, veteran: string) {
  return JSON.stringify([role.team, role.season, role.date, role.id, veteran]);
}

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
  const key = ['film', st.seed, role.team, role.season, todayOf(st), stillToPlay(st), id, role.date, role.settled,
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
  const opener = stillToPlay(st);
  const asked = { date: todayOf(st), yes, ...(opener ? { opener } : {}) };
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
  return say(request, { who, prospect, kind: 'role', from: 'them', text,
    voice: {
      event: 'filmInvite',
      facts: { filmSession: filmSession(role, veteran.id), rookie: rookie.name, veteran: veteran.name, position: veteran.position, gamesTogetherAtFiveOnFive: partner.games, accepted: yes },
      intent: yes
        ? 'Agree to review shifts together. Suggest one thing to compare in the future, without claiming a meeting or a particular play happened.'
        : me.quiet > me.team ? 'Decline in favour of solo review.' : 'Decline out of concern about giving conflicting advice.',
    },
  });
}

type Sample = { games: number; seconds: number; for: number; against: number };

type Night = Sample & { game: string; played: string; opponent: string };
type Focus = 'for' | 'against';
type Review = NonNullable<NonNullable<RolePromise['partner']>['review']>;
type Report = {
  veteran: string; name: string; requested: string; run: Sample; since?: Sample;
  review?: Review & { opponent: string; played: string; ready?: boolean; after?: Sample };
};

function total(nights: Night[]): Sample {
  const sum = { games: nights.length, seconds: 0, for: 0, against: 0 };
  for (const n of nights) {
    sum.seconds += n.seconds;
    sum.for += n.for;
    sum.against += n.against;
  }
  return sum;
}

// The unit book counts attempts, not puck locations, passes or individual
// mistakes. Only a complete original run can anchor a review.
function evidence(st: LeagueState, id: string) {
  const role = st.talk?.roles?.find(r => r.id === id && r.team === st.userClub && r.season === st.season);
  const partner = role?.partner;
  if (st.phase !== 'regular' || st.offseason || role?.outcome !== 'kept' || !partner?.asked?.yes) return;
  const requested = partner.asked.date;
  if (!role.settled || requested < role.settled || requested > todayOf(st) || !partner.games) return;
  const team = st.clubs.find(c => c.id === role.team);
  const kid = team?.players.find(p => p.id === id);
  const vet = team?.players.find(p => p.id === partner.id);
  if (!kid || !vet || vet.name !== partner.name || vet.id === id || kid.position === 'G' || vet.position === 'G' || kid.position.endsWith('D') !== vet.position.endsWith('D')) return;
  const size = kid.position.endsWith('D') ? 2 : 3;
  const arrived = (player: string) => {
    const move = st.trade?.got[player];
    return move?.season === st.season ? move.day : -1;
  };
  const togetherFrom = Math.max(arrived(id), arrived(vet.id));
  const games = new Set(role.games);
  const trial: Night[] = [], later: Night[] = [];
  for (const slot of st.schedule) {
    if (slot.round !== undefined || slot.day < togetherFrom || slot.day > st.day
        || (slot.home !== role.team && slot.away !== role.team)) continue;
    if (games.has(slot.id) && slot.date > requested) return;
    const since = slot.date > requested || (slot.date === requested &&
      (slot.id === partner.asked.opener || slot.id === partner.review?.opener));
    const sample = games.has(slot.id) ? trial : since ? later : undefined;
    if (!sample) continue;
    const box = st.results[slot.id];
    if (!box || box.trimmed || !box.result.units) continue;
    const ours = new Set(box.result.skaters.filter(s => slot[s.side] === role.team).map(s => s.id));
    const night = { game: slot.id, played: slot.date, opponent: slot.home === role.team ? slot.away : slot.home,
      games: 1, seconds: 0, for: 0, against: 0 };
    for (const u of box.result.units) {
      if (u.ids.length !== size || new Set(u.ids).size !== size || !u.ids.includes(id) || !u.ids.includes(vet.id)
          || !u.ids.every(p => ours.has(p)) || !Number.isFinite(u.seconds) || u.seconds <= 0
          || !Number.isInteger(u.attemptsFor) || u.attemptsFor < 0
          || !Number.isInteger(u.attemptsAgainst) || u.attemptsAgainst < 0) continue;
      night.seconds += u.seconds;
      night.for += u.attemptsFor;
      night.against += u.attemptsAgainst;
    }
    if (night.seconds > 0) sample.push(night);
  }
  const run = total(trial);
  if (run.games !== partner.games || run.seconds !== partner.seconds) return;
  const report: Report = { veteran: vet.id, name: vet.name, requested, run };
  if (later.length) report.since = total(later);
  const review = partner.review;
  if (review) {
    const game = trial.find(n => n.game === review.game);
    const fixture = (key: string, date?: string) => st.schedule.some(g => g.id === key && g.date === date
      && g.round === undefined && (g.home === role.team || g.away === role.team) && !games.has(key));
    if (!game || review.date < requested || review.date > todayOf(st)
        || (review.focus !== 'for' && review.focus !== 'against') || !game[review.focus]
        || (review.checked !== undefined && (review.checked <= review.date || review.checked > todayOf(st)))
        || (review.opener !== undefined && !fixture(review.opener, review.date))
        || (review.pending !== undefined && !fixture(review.pending, review.checked))) return;
    const after = total(later.filter(n => (n.played > review.date || n.game === review.opener)
      && (!review.checked || (n.played <= review.checked && n.game !== review.pending))));
    const enough = after.games >= 3 && after.seconds >= 600;
    if (review.checked && !enough) return;
    const ready = enough && !review.checked && !injuryFor(st, kid.id) && !injuryFor(st, vet.id);
    report.review = { ...review, played: game.played, opponent: game.opponent,
      ...(after.games ? { after } : {}), ...(ready ? { ready } : {}) };
  }
  return { report, trial, kid, vet, role, partner };
}

export function filmReport(st: LeagueState, id: string): Report | undefined {
  return evidence(st, id)?.report;
}

type Choice = { key: string; label: string; destination: string };
type Pair = NonNullable<ReturnType<typeof evidence>>;
type Meeting = { option: Choice; pair: Pair; night: Night; focus: Focus; later?: Sample };

// The calendar can show the same date before and after the user game.
function stillToPlay(st: LeagueState) {
  return st.schedule.find(g => g.day === st.day && g.round === undefined && !st.results[g.id]
    && (g.home === st.userClub || g.away === st.userClub))?.id;
}

// A GM who skips this never schedules anything. Open a specific game from
// the veteran's thread. The rookie can be asked again only after real ice.
function meetings(st: LeagueState, player: string): Meeting[] {
  const options: Meeting[] = [];
  for (const r of st.talk?.roles ?? []) {
    const p = r.partner;
    if (!p?.asked?.yes || p.review?.checked || r.team !== st.userClub || r.season !== st.season
        || (p.review ? r.id : p.id) !== player || injuryFor(st, r.id) || injuryFor(st, p.id)) continue;
    const pair = evidence(st, r.id);
    if (!pair || pair.role !== r) continue;
    const { kid, vet, trial, report } = pair;
    const key = [st.seed, todayOf(st), r.team, kid.id, vet.id, stillToPlay(st), report.requested, JSON.stringify(trial)].join('|');
    if (report.review) {
      const { after, focus, game, date } = report.review;
      if (!after || !report.review.ready) continue;
      const option = { key: [key, date, focus, game, JSON.stringify(after)].join('|'), destination: vet.id,
        label: 'Compare ' + after.games + ' games with ' + vet.name };
      options.push({ option, pair, focus, night: trial.find(n => n.game === game)!, later: after });
      continue;
    }
    for (const focus of ['against', 'for'] as const) {
      const night = trial.reduce((a, b) => a[focus] > b[focus] ? a : b);
      if (!night[focus]) continue;
      const label = (focus === 'against' ? 'Limit attempts' : 'Create looks') + ' · ' + kid.name + ' · '
        + night.opponent + ' ' + night.played.slice(5) + ' · ' + night.for + ' for, ' + night.against + ' against';
      options.push({ option: { key: key + '|' + focus, destination: kid.id, label }, pair, night, focus });
    }
  }
  return options;
}

export const filmOptions = (st: LeagueState, player: string): Choice[] => meetings(st, player).map(m => m.option);

export function reviewFilm(st: LeagueState, player: string, key: string): LeagueState {
  const choice = meetings(st, player).find(m => m.option.key === key);
  if (!choice || !st.talk?.roles) return st;
  const { pair: { kid, vet, role, partner, report }, night, focus, later } = choice;
  const date = todayOf(st);
  const pending = stillToPlay(st);
  const review: Review = partner.review
    ? { ...partner.review, checked: date, ...(pending ? { pending } : {}) }
    : { date, focus, game: night.game, ...(pending ? { opener: pending } : {}) };
  const roles = st.talk.roles.map(r => r === role ? { ...role, partner: { ...partner, review } } : r);
  let out: LeagueState = { ...st, talk: { ...st.talk, roles } };
  const opponent = st.clubs.find(c => c.id === night.opponent)?.name ?? night.opponent;
  function line(person: typeof kid, text: string, voice?: NonNullable<Message['voice']>) {
    out = say(out, { who: 'player:' + person.id, prospect: { id: person.id, name: person.name }, kind: 'role', text,
      ...(voice ? { from: 'them', voice } : { from: 'me' }) });
  }
  const attack = focus === 'for';
  // Both were in the film room. Neither hears the other's private answer.
  const shared = { filmSession: filmSession(role, vet.id), rookie: kid.name, veteran: vet.name, opponent, filmDate: night.played, focus, strength: 'five-on-five' };
  if (later) {
    const rate = (s: Sample) => Math.round(600 * s[focus] / s.seconds * 10) / 10;
    const before = rate(report.run), now = rate(later);
    const better = attack ? now > before : now < before;
    const target = attack ? 'our attempts' : 'attempts against us';
    line(kid, 'Since you watched the game against ' + opponent + ', what do you make of ' + target + '?');
    const comparison = { ...shared, reviewedOn: partner.review!.date,
      gamesTogetherBefore: report.run.games, attemptsBefore: report.run[focus],
      gamesTogetherSince: later.games, attemptsSince: later[focus],
      attemptsPerTenMinutesBefore: before, attemptsPerTenMinutesSince: now };
    const trend = before === now ? 'Still ' + now : 'From ' + before + ' to ' + now;
    line(kid, trend + ' per ten minutes together at five-on-five. ' + (better
      ? 'I’d like another stretch with ' + vet.name + ' to see if we can keep that up.'
      : 'I’m not seeing the change we wanted. Maybe try us on different units for a bit.'), {
      event: 'filmFollowup', facts: { ...comparison, speaker: 'rookie' },
      intent: better ? 'Encouraged by the rate together. Ask for more time together without crediting the film as the cause.'
        : 'The rate together did not improve. Consider a spell apart without blaming your partner.',
    });
    const count = later[focus];
    const caution = attack
      ? count === 0 ? 'We haven’t managed an attempt together. We need to start getting pucks through.'
        : count === 1 ? 'We got one look. Was it from the slot or the wall?'
        : 'I’d want to see how many of those ' + count + ' tries came from inside the dots before I judge us.'
      : count === 0 ? 'We haven’t given up an attempt together. I’d still check who we were up against.'
        : count === 1 ? 'They got one attempt. I’d check where it came from.'
        : 'They got ' + count + ' attempts with us out there. I’d check how many were second chances before I put that on ' + kid.name + '.';
    line(vet, 'We’ve had ' + later.games + ' games together since then. ' + caution, {
      event: 'filmFollowup', facts: { ...comparison, speaker: 'veteran' },
      intent: count ? 'Withhold judgment. The location or quality of those attempts is unknown.'
        : attack ? 'Address the lack of attempts on your shared shifts.' : 'Be cautious about the clean stretch. Check the opposition before judging.',
    });
  } else {
    const defence = kid.position.endsWith('D');
    const leads = personalityOf(st.seed, vet.id).lead > personalityOf(st.seed, vet.id).quiet;
    line(vet, 'Go over the ' + night.played + ' game against ' + opponent + ' with ' + kid.name + '. '
      + (attack ? 'What can you two build on?' : 'Where could we cut down their looks?'));
    const idea = defence
      ? attack ? 'one of us sliding down the wall while the other stays high' : 'calling the switch before either of us goes behind the net'
      : attack ? 'giving the puck carrier a short option before we stretch the ice' : 'keeping one of us above the puck when the other goes in';
    const session = { ...shared, reviewedTogether: true, attemptsTogetherThatNight: night[focus],
      topic: defence ? attack ? 'defensive activation and high cover' : 'early switch calls and net-front coverage'
        : attack ? 'short passing support before stretching the ice' : 'high forward coverage when a teammate commits' };
    line(vet, 'We watched it together. ' + (leads ? 'I showed him where I’d try ' : 'We talked about ') + idea + '.', {
      event: 'filmReview', facts: { ...session, speaker: 'veteran' },
      intent: leads ? 'Offer one tactical adjustment to try together. Do not assign blame for past plays.'
        : 'Consider how to read the same situation together. No observed mistake or proven benefit.',
    });
    const count = night[focus];
    const read = defence
      ? attack ? 'I want to see that winger commit before I go.' : 'I need to hear the call early enough to take the front.'
      : attack ? 'I’d come back a little deeper for the first pass.' : 'I’d wait until I see him turn up ice before I jump in.';
    line(kid, 'I went through the ' + night.opponent + ' game with ' + vet.name + '. ' + (attack ? 'We' : 'They')
      + ' had ' + count + (count === 1 ? ' attempt' : ' attempts') + ' with us together at five-on-five. ' + read, {
      event: 'filmReview', facts: { ...session, speaker: 'rookie' },
      intent: 'Pick out the decision you want to make on your next shift together. No claim that you already made it.',
    });
  }
  return out;
}
