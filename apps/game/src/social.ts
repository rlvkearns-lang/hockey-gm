/**
 * The social ticker's posts: a pure function from the save (its news list, game records and, in the summer, the
 * off-season summary) to short posts by eight invented accounts. A post states what happened in the sim and reacts to
 * it; it never puts words in a real person's mouth. Which account speaks, and which of its wordings, comes from a seeded
 * stream on the item's id and the save's seed, so a save always shows the same posts.
 */
import type { LeagueState, NewsItem } from '@hockey/league';
import { addDays, splitClub } from './format';
import type { SocialPost } from './protocol';

export type Kind =
  | 'win' | 'otWin' | 'blowoutWin' | 'loss' | 'otLoss' | 'blowoutLoss' | 'star' | 'hatTrick' | 'shutout' | 'winStreak' | 'loseStreak'
  | 'milestone' | 'clinch' | 'eliminated' | 'seriesWon' | 'seriesLost' | 'champion' | 'retire' | 'rookie';

/** An account: a handle, a temperament and, for each kind it speaks about, at least four wordings ({tokens} are filled in). */
export type Voice = { handle: string; temperament: string; says: Partial<Record<Kind, string[]>> };

export const VOICES: Voice[] = [
  { handle: '@BlueLineBanter', temperament: 'analyst, dry', says: {
    win: ['{t} {us}, {o} {them}. Two points, no complaints.', 'The {t} beat the {o} {us}-{them}. Competent, as advertised.', '{us}-{them} over the {o}. The {t} did the expected thing.', 'Win for the {t}, {us}-{them}. The process looks fine.'],
    loss: ['The {t} lost {w}-{l} to the {o}. A routine defeat.', 'The {t} were beaten {w}-{l} by the {o}. Notes to follow.', '{w}-{l} to the {o}. The standings noted it.', 'No points tonight for the {t}. {o} {w}, {t} {l}.'],
    otLoss: ['{t} lose {w}-{l} to the {o} in {how}. One point, a consolation.', '{o} {w}, {t} {l} in {how}. A point is a point.', 'Lost in {how}, {w}-{l}. The {t} take one point from the {o} game.', '{how} defeat for the {t}, {w}-{l}. Half a result.'],
    shutout: ['{p} shuts out the {o}. The {c} defence will be credited.', 'Shutout for {p} and the {c}. The {o} were limited to nothing.', '{p}: shutout against the {o}. The numbers speak plainly.', 'The {o} score none. {p} and the {c} take it.'],
    clinch: ['The {t} clinch a playoff place. Planned for, then delivered.', 'Clinched: the {t} are in. The rest is seeding.', 'The {t} are in the playoffs. The question is where.', 'A playoff place for the {t}, now official.'],
  } },
  { handle: '@SinBinSally', temperament: 'fan, loud', says: {
    win: ['{t} WIN {w}-{l}!! Take that, {o}!', '{w}-{l} over the {o}!! Loudest building in the league!', 'WHAT A WIN! {t} {us}, {o} {them}! Two more points!', 'The {o} had no answer tonight! {w}-{l} {t}!'],
    otWin: ['OVERTIME!! The {t} beat the {o} {w}-{l} in {how}!', '{how} and the {t} win it {w}-{l}!! My heart!', 'Extra time, extra points! {t} {w}, {o} {l}!', 'The {t} steal it from the {o} in {how}, {w}-{l}! Unreal!'],
    blowoutWin: ['{t} {w}, {o} {l}!!! Absolute demolition!', '{w}-{l}! The {t} ran the {o} out of the building!', 'Not even close. {t} {w}, {o} {l}!', 'A beatdown! {w}-{l} over the {o}!'],
    hatTrick: ['{p} with {g} for the {c}!! Hats everywhere!', '{g} for {p} against the {o}!! Legend!', '{p}!! That is {g}! The {c} have a star on their hands!', 'Hats off to {p}. {g} against the {o}.'],
    winStreak: ['{n} STRAIGHT for the {t}!! Do not stop now!', 'The {t} have won {n} in a row!! Believe!', '{n} wins on the bounce! The {t} fever is real!', 'Nobody beats the {t} right now. {n} straight!'],
    champion: ['The {c} ARE CHAMPIONS!!! What a season!', 'The {c} win the title!! I am crying!!', 'CHAMPIONS! The {c} take the title!!', 'The {c} win it all! Best night of the year!'],
  } },
  { handle: '@FourthLineGrind', temperament: 'fan, loves depth players', says: {
    star: ['{p} was the first star for the {c} against the {o}.', 'First star: {p}. Give the {c} their due.', '{p} led the night for the {c}. First star, and earned.', 'Top spot in the three stars goes to {p} of the {c}.'],
    milestone: ['{p} reaches {f}. Good for him, good for the room.', '{p}: {f}. A quiet season of work pays off.', '{f} for {p}. The guys who do it every night.', '{p} reaches {f}. Give him a hand.'],
    retire: ['{p} is done at {a}. Thank you for the shifts.', '{p} retires at {a}. A career built on showing up.', 'Hanging them up: {p}, {a}. The room will miss him.', '{p} calls it a career at {a}. Well played.'],
    rookie: ['New man on the roster: {p}, {a}. Ready to earn it.', '{p} joins the {t} at {a}. Show him the ropes.', 'Welcome {p}, {a}, to the {t}.', 'The {t} sign {p}, {a}. Every roster needs new legs.'],
  } },
  { handle: '@PuckOverGlass', temperament: 'pessimist', says: {
    loss: ['The {t} lose {w}-{l} to the {o}. Of course they do.', '{o} {w}, {t} {l}. I saw that coming.', 'Lost to the {o}, {w}-{l}. The wheels are never far off.', '{w}-{l} loss. The {t} found a new way to disappoint.'],
    blowoutLoss: ['{o} {w}, {t} {l}. Embarrassing.', 'Lost by {m} to the {o}. Nobody is surprised.', '{w}-{l}. This is what the {t} look like when it goes wrong.', 'A {m}-goal loss to the {o}. Pack it in.'],
    winStreak: ['{n} wins in a row for the {t}. The fall comes next.', 'The {t} have won {n} straight. It cannot last.', '{n} straight wins. Enjoy it, the regression is coming.', 'A {n}-game winning run. I will believe it when it survives a bad week.'],
    loseStreak: ['The {t} are winless in {n}. It is what it is.', '{n} games without a win. Grim.', 'Winless in {n} for the {t}. Brace yourselves.', '{n} straight without a win. The season is slipping.'],
    eliminated: ['The {t} are out of playoff contention. As predicted.', 'Eliminated. The {t} season is over in all but name.', 'No playoffs for the {t}. Surprises nobody.', 'Out of contention. The {t} have time to rest.'],
    seriesLost: ['The {t} lose the series {sc} to the {o}. Predictable.', 'Out in round {r}, {sc} to the {o}. That is that.', 'The {o} take the series {sc}. The {t} fall short again.', 'The season ends in round {r}. The {t} lose {sc}.'],
  } },
  { handle: '@RinkRatRadio', temperament: 'radio host', says: {
    star: ['Your first star tonight: {p}, {c}.', 'And the first star goes to {p} of the {c}.', '{p} takes first star honours in the {c} game against the {o}.', 'Star of the night against the {o}: {p}, {c}.'],
    seriesWon: ['The {t} beat the {o} in {g} games. On to the next round!', 'Series over: {t} {sc} past the {o} in round {r}.', 'Round {r} belongs to the {t}. {sc} over the {o}.', 'It is done. The {t} take the series {sc} against the {o}.'],
    seriesLost: ['The {t} fall to the {o} {sc}. Season over.', 'That is the series. {o} {sc} over the {t} in round {r}.', 'Round {r} ends for the {t}, {sc} to the {o}.', 'The {o} advance, {sc}. The {t} go home.'],
    retire: ['News from the team: {p} has retired at {a}.', '{p}, {a}, has retired. A good run.', 'End of an era for {p}, retired at {a}.', '{p} retires. {a} years old and done.'],
    blowoutWin: ['The {t} win {w}-{l}. A statement against the {o}.', 'Final: {t} {w}, {o} {l}. It was never close.', 'A big night for the {t}: {w}-{l} over the {o}.', 'The {o} are routed {w}-{l}. Quite a night.'],
  } },
  { handle: '@CreaseCrasher', temperament: 'goalie fan', says: {
    otWin: ['The {t} beat the {o} {w}-{l} in {how}. The crease held when it had to.', 'Won in {how}, {w}-{l}. The goalie earned the extra point.', '{w}-{l} over the {o} in {how}. Saves made the difference at the end.', 'Survived {how} against the {o}. {w}-{l} {t}.'],
    blowoutLoss: ['{w}-{l} to the {o}. A bad night to be in net.', '{m} goals against, {w}-{l}. Someone check the defence.', 'Lost {w}-{l} to the {o}. A night to forget in the crease.', 'Rough one for the crease: {o} {w}, {t} {l}.'],
    shutout: ['{p} shut out the {o} for the {c}. Perfect crease work.', 'Zero goals against: {p} blanks the {o}.', '{p} with the shutout for the {c}. Pure goalie joy.', 'A clean sheet for {p} against the {o}. Textbook.'],
    seriesWon: ['The {t} win the series {sc}. The crease stood tall against the {o}.', '{sc} against the {o} and the {t} move on.', 'Round {r} won, {sc}. The net held.', 'The {o} are done. The {t} take it in {g}.'],
    champion: ['The {c} are champions. Somebody hug the goalie.', 'The {c} win the title. It starts in the crease.', 'Champions: the {c}. Goalies win this thing.', 'The {c} take it all. Net-first hockey wins again.'],
  } },
  { handle: '@NeutralZoneNed', temperament: 'stats', says: {
    win: ['Final: {t} {us}, {o} {them}. Margin {m}.', 'The {t} win by {m}. Final {us}-{them} against the {o}.', 'Result logged: {t} {us}-{them} {o}. Goal difference {m}.', 'The {t} take it {us}-{them}. Goal difference {m}, opponent {o}.'],
    blowoutWin: ['{t} {w}, {o} {l}. A {m}-goal margin.', 'Margin of {m} goals for the {t} over the {o}. Final {w}-{l}.', '{w}-{l}: the {t} win by {m}. Rare air.', 'Blowout logged. The {t} by {m}, {w}-{l}, against the {o}.'],
    hatTrick: ['{p}: {g} for the {c} against the {o}.', '{g} by {p} of the {c}. Rare for one night.', '{p} scores {g} versus the {o}. Count it.', 'The {c} skater {p} records {g} against the {o}.'],
    milestone: ['Milestone: {p} reaches {f}.', '{f} for {p}. Pace noted.', '{p} now at {f}. The tally keeps growing.', 'Tracker update: {p} gets to {f}.'],
    shutout: ['{p} posts a shutout against the {o}. The {c} allow zero.', 'Zero goals against for {p} and the {c} versus the {o}.', 'Shutout logged: {p}, {c}, against the {o}.', '{p} keeps the {o} off the board. A clean sheet.'],
  } },
  { handle: '@LateChangeLou', temperament: 'optimist', says: {
    loss: ['The {t} lose {w}-{l}, but the {o} had to work for it. Next one is ours!', 'Tough one, {w}-{l} to the {o}. Plenty of season left!', 'One bad night. {o} {w}, {t} {l}. Back at it next game!', 'Lost {w}-{l}. The {t} will bounce back, I can feel it.'],
    otLoss: ['Lost in {how}, {w}-{l}, but we got a point!', 'So close! The {o} win it in {how}, {w}-{l}. Positives everywhere.', 'A point against the {o} in {how}. We take it.', '{w}-{l} in {how}. The {t} showed real fight.'],
    loseStreak: ['Winless in {n}, sure, but the turn is coming!', '{n} without a win. The {t} are due, I just know it!', 'Rough {n}-game patch for the {t}. Better days ahead.', 'No wins in {n}, but the effort has been there.'],
    clinch: ['The {t} are IN! Playoffs, here we come!', 'Clinched! Cannot wait for the playoffs with the {t}!', 'Playoffs for the {t}! This team has more to give!', 'We are in! The {t} have a place in the playoffs!'],
    eliminated: ['Out of contention, but the {t} can build from here.', 'The {t} are out this year. Next season looks brighter!', 'Tough news on the playoffs, but the future is bright.', 'No playoffs for the {t}. We go again!'],
    champion: ['The {c} are champions. A fine ending to a fine year.', 'The {c} take the title! Everyone had a part in it!', 'Champions: the {c}. Great hockey all spring!', 'Congratulations to the {c}, champions of the league.'],
    rookie: ['{p} is here! {a} years old and full of promise!', 'New face for the {t}: {p}. Great pickup!', 'Rookie {p} joins the {t}. The future looks bright!', 'Welcome to the team, {p}!'],
  } },
];

type Ev = { id: string; kind: Kind; date: string; mine: boolean; ctx: Record<string, string | number> };

/** FNV-1a of a string, mixed (the same stream the league uses for its own seeds). */
function hashString(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return (h ^ (h >>> 16)) >>> 0;
}

const MAX = 120;
const fill = (t: string, ctx: Record<string, string | number>): string => t.replace(/\{(\w+)\}/g, (_, k: string) => String(ctx[k] ?? ''));

function events(st: LeagueState): Ev[] {
  const me = st.userClub;
  const nick = new Map(st.clubs.map((c) => [c.id, splitClub(c.name).nick]));
  const nickOf = (id: string) => nick.get(id) ?? id;
  const slots = new Map(st.schedule.map((s) => [s.id, s]));
  const who = new Map<string, { name: string; club: string }>();
  for (const c of st.clubs) for (const p of c.players) who.set(p.id, { name: p.name, club: c.id });
  const gone = new Map((st.offseason?.retired ?? []).map((r) => [r.id, { name: r.name, club: r.club }]));
  const find = (id: string | undefined) => (id === undefined ? undefined : who.get(id) ?? gone.get(id));
  const against = (game: string | undefined, club: string): string => {
    const s = game === undefined ? undefined : slots.get(game);
    return s === undefined ? 'league' : nickOf(s.home === club ? s.away : s.home);
  };
  const out: Ev[] = [];
  const today = addDays(st.start, st.day);

  // The summer: the user's team's retirements and new players.
  if (st.offseason !== null) {
    for (const r of st.offseason.retired) if (r.club === me) out.push({ id: `retire:${r.id}`, kind: 'retire', date: today, mine: true, ctx: { p: r.name, a: r.age, t: nickOf(me) } });
    for (const r of st.offseason.rookies) if (r.club === me) out.push({ id: `rookie:${r.id}`, kind: 'rookie', date: today, mine: true, ctx: { p: r.name, a: r.age, t: nickOf(me) } });
  }

  for (const n of st.news as NewsItem[]) {
    const mine = n.club === me;
    const t = nickOf(me);
    const base = { date: n.date, mine };
    switch (n.kind) {
      case 'result': {
        const slot = n.game === undefined ? undefined : slots.get(n.game);
        const rec = n.game === undefined ? undefined : st.results[n.game];
        if (slot === undefined || rec === undefined) break;
        const r = rec.result;
        const side = slot.home === me ? 'home' : 'away';
        const other = side === 'home' ? 'away' : 'home';
        const us = r.score[side], them = r.score[other];
        const won = r.winner === side, ot = r.decidedIn !== 'regulation', m = Math.abs(us - them);
        const kind: Kind = won ? (ot ? 'otWin' : m >= 4 ? 'blowoutWin' : 'win') : (ot ? 'otLoss' : m >= 4 ? 'blowoutLoss' : 'loss');
        out.push({ id: `result:${n.game}`, kind, ...base, mine: true, ctx: { t, o: nickOf(slot[other]), us, them, w: Math.max(us, them), l: Math.min(us, them), m, how: r.decidedIn === 'shootout' ? 'a shootout' : 'overtime' } });
        const star = find(r.stars[0]);
        if (star !== undefined && hashString(`star:${n.game}`) % 2 === 0) out.push({ id: `star:${n.game}`, kind: 'star', ...base, mine: true, ctx: { p: star.name, c: nickOf(star.club), o: against(n.game, star.club), t } });
        break;
      }
      case 'hatTrick': {
        const p = find(n.player);
        if (p === undefined || n.club === undefined) break;
        const goals = /scores (\d+) goals/.exec(n.text)?.[1];
        out.push({ id: `hatTrick:${n.game}:${n.player}`, kind: 'hatTrick', ...base, ctx: { p: p.name, c: nickOf(n.club), o: against(n.game, n.club), g: goals === undefined ? 'a hat trick' : `${goals} goals`, t } });
        break;
      }
      case 'shutout': {
        const p = find(n.player);
        if (p === undefined || n.club === undefined || /shootout loss/.test(n.text)) break;
        out.push({ id: `shutout:${n.game}:${n.player}`, kind: 'shutout', ...base, ctx: { p: p.name, c: nickOf(n.club), o: against(n.game, n.club), t } });
        break;
      }
      case 'streak': {
        if (!mine) break;
        const won = /have won (\d+) straight/.exec(n.text), lost = /winless in (\d+)/.exec(n.text);
        if (won !== null) out.push({ id: `streak:${n.game}`, kind: 'winStreak', ...base, ctx: { t, n: won[1]! } });
        else if (lost !== null) out.push({ id: `streak:${n.game}`, kind: 'loseStreak', ...base, ctx: { t, n: lost[1]! } });
        break;
      }
      case 'milestone': {
        const p = find(n.player);
        if (!mine || p === undefined) break;
        const f = /reaches (\d+ (?:goals|points))/.exec(n.text)?.[1] ?? (/wins his (\d+)/.exec(n.text) !== null ? `win number ${/wins his (\d+)/.exec(n.text)![1]}` : undefined);
        if (f !== undefined) out.push({ id: `milestone:${n.game}:${n.player}:${f}`, kind: 'milestone', ...base, ctx: { p: p.name, f, t } });
        break;
      }
      case 'clinch': if (mine) out.push({ id: `clinch:${n.date}`, kind: 'clinch', ...base, ctx: { t } }); break;
      case 'eliminated': if (mine) out.push({ id: `eliminated:${n.date}`, kind: 'eliminated', ...base, ctx: { t } }); break;
      case 'series': {
        const slot = n.game === undefined ? undefined : slots.get(n.game);
        const m = /in (\d+) \((\d+)-(\d+)\), round (\d+)/.exec(n.text);
        if (slot === undefined || m === null || n.club === undefined || (slot.home !== me && slot.away !== me)) break;
        const won = n.club === me;
        out.push({ id: `series:${n.game}`, kind: won ? 'seriesWon' : 'seriesLost', ...base, mine: true, ctx: { t, o: nickOf(slot.home === me ? slot.away : slot.home), g: m[1]!, sc: `${m[2]}-${m[3]}`, r: m[4]! } });
        break;
      }
      case 'champion': if (n.club !== undefined) out.push({ id: `champion:${n.club}:${n.date}`, kind: 'champion', ...base, ctx: { c: nickOf(n.club), t } }); break;
      default: break;
    }
  }
  return out;
}

/** Posts for the social ticker, newest first, at most `limit`; at most one in three is about another team. */
export function socialPosts(st: LeagueState, limit: number): SocialPost[] {
  const posts: SocialPost[] = [];
  const seen = new Set<string>();
  let other = 0;
  for (const e of events(st)) {
    if (seen.has(e.id)) continue;
    if (!e.mine && (other + 1) * 3 > posts.length + 1) continue;
    const speakers = VOICES.filter((v) => v.says[e.kind] !== undefined);
    const h = (hashString(`social:${e.id}`) ^ st.seed) >>> 0;
    const voice = speakers[h % speakers.length]!;
    const words = voice.says[e.kind]!;
    const first = Math.floor(h / speakers.length) % words.length;
    let text = '';
    for (let i = 0; i < words.length && text === ''; i++) {
      const t = fill(words[(first + i) % words.length]!, e.ctx);
      if (t.length <= MAX) text = t.charAt(0).toUpperCase() + t.slice(1);
    }
    if (text === '') continue;
    seen.add(e.id);
    if (!e.mine) other++;
    posts.push({ id: e.id, handle: voice.handle, text, date: e.date, mine: e.mine });
  }
  return posts.slice(0, limit);
}
