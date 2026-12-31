/**
 * The rest of what there is to talk about with a man or the coach: last night, the man beside him, the young ones, whether he likes it here, and the one more question that comes after an answer.
 * What he says is read from the season as it was played, like everything else in people.ts; the words are in people-bits.ts.
 */
import { injuryFor } from './injuries';
import { mannerOf, personalityOf } from './makeup';
import type { BitKey } from './people-bits';
import { concernsOf, feelingOfMan, situationOf, type Situation } from './people-read';
import { askedLately, coachSays, formOf, kidOf, lastOf, learn, memo, mine, promisesTo, setOpen, them, turnsOf, type Sayable } from './people';
import { seasonDay } from './season-day';
import { standingWith, todayOf } from './talk';
import { needsOf } from './trade-value';
import { TUNING } from './tuning';
import { wantAnswer } from './people-wants';
import type { LeaguePlayer, LeagueState } from './types';
import { dayNumber, hashString } from './util';

const W = TUNING.people.weights;
const isD = (p: { position: string }): boolean => p.position === 'LD' || p.position === 'RD';
const unit = (key: string): number => hashString(key) / 4294967296;
const who = (s: Situation): string => `player:${s.man.id}`;

/** Beside him tonight, by name; the bank's lines name him too. */
const mateOf = (s: Situation): string | undefined => (s.mates[0] === undefined ? undefined : lastOf(s.mates[0]));

/** What there is to ask him besides what is going on with him, in an order that changes with the day. */
export function asides(st: LeagueState, s: Situation): Sayable[] {
  const last = s.nights.at(-1), kid = s.man.age >= 27 ? kidOf(st, s) : undefined, mate = mateOf(s);
  const lately = last !== undefined && st.offseason === null && dayNumber(todayOf(st)) - dayNumber(last.date) <= 2 && last.dressed;
  const rows: (Sayable | false)[] = [
    mate !== undefined && s.games >= 10 && s.sat === 0 && !s.hurt && st.offseason === null && { key: 'm:mate', text: `How is it playing with ${mate}?` },
    s.games >= 10 && st.offseason === null && { key: 'm:bench', text: 'How are you and the coach getting along?' },
    kid !== undefined && { key: 'm:kid', text: `How’s ${lastOf(kid.name)} coming along?` },
    { key: 'm:here', text: 'Do you like it here?' },
  ];
  const rest = rows.filter((x): x is Sayable => x !== false).map((x) => ({ x, at: unit(`${st.seed}|${todayOf(st)}|${s.man.id}|${x.key}`) })).sort((a, b) => a.at - b.at).map((r) => r.x);
  return lately ? [{ key: 'm:last', text: last.won ? 'Good win last night.' : 'Tough one last night.' }, ...rest] : rest;
}

/** The questions that can follow what he just said; the talk stays on it. */
export function moreFollow(st: LeagueState, s: Situation, topic: string): Sayable[] {
  const w = who(s), rows: Record<string, (Sayable | false)[]> = {
    sat: [{ key: 'm:need', text: 'What do you think you need to work on?' }], ice: [{ key: 'm:need', text: 'What do you think you need to work on?' }],
    slump: [{ key: 'm:light', text: 'You’re due. You’re overdue, actually.' }], losing: [s.nights.length >= 10 && { key: 'm:see', text: 'What are you seeing out there?' }],
    trade: [{ key: 'm:here', text: 'Do you want to be here?' }], gm: [{ key: 'm:right', text: 'What would make it right?' }], hot: [{ key: 'm:click', text: 'What’s clicking?' }],
    hurt: [{ key: 'm:when', text: 'How close are you?' }], new: [{ key: 'm:miss', text: 'What’s different here?' }], fine: [{ key: 'm:any', text: 'Anything you need from me?' }], winning: [{ key: 'm:any', text: 'Anything you need from me?' }],
    request: [{ key: 'm:why', text: 'What happened?' }],
  };
  return (rows[topic] ?? []).filter((x): x is Sayable => x !== false && !askedLately(st, w, x.text));
}

const PARTS: [string, string[]][] = [
  ['my skating', ['speed', 'acceleration', 'agility', 'balance']], ['my shot', ['wristAccuracy', 'wristPower', 'slapAccuracy', 'slapPower']], ['my hands', ['puckHandling', 'handEye', 'deking']],
  ['making the simple play', ['passing', 'vision', 'poise']], ['my own end', ['defensivePositioning', 'stickChecking', 'shotBlocking']], ['the battles along the wall', ['strength', 'bodyChecking', 'compete']],
];
/** Where he is furthest behind the men who play his position here. */
function weakest(st: LeagueState, man: LeaguePlayer): string {
  const men = mine(st).players.filter((p) => p.position !== 'G' && isD(p) === isD(man));
  const at = (p: LeaguePlayer, keys: string[]): number => keys.reduce((a, k) => a + ((p.attrs as unknown as Record<string, number>)[k] ?? 0), 0) / keys.length;
  return PARTS.map(([name, keys]) => ({ name, gap: at(man, keys) - men.reduce((a, p) => a + at(p, keys), 0) / men.length })).sort((a, b) => a.gap - b.gap)[0]!.name;
}

/** What is costing the team games, from the season's own numbers against the rest of the league: goals, the net, or what gets to it. */
export function trouble(st: LeagueState): 'score' | 'saves' | 'leak' | 'close' {
  const rows = st.clubs.map((c) => {
    const r = st.records[c.id], gp = Math.max(1, r?.gp ?? 0);
    let sa = 0, sv = 0;
    for (const p of c.players) { const g = p.position === 'G' ? st.stats.regular.goalies[p.id] : undefined; if (g !== undefined) { sa += g.sa; sv += g.sv; } }
    return { id: c.id, gf: (r?.gf ?? 0) / gp, ga: (r?.ga ?? 0) / gp, save: sa === 0 ? 0.9 : sv / sa };
  });
  const rank = (k: 'gf' | 'save', low: boolean): number => rows.slice().sort((a, b) => (low ? a[k] - b[k] : b[k] - a[k])).findIndex((x) => x.id === st.userClub);
  const ga = rows.slice().sort((a, b) => b.ga - a.ga).findIndex((x) => x.id === st.userClub), gf = rank('gf', true), save = rank('save', true), third = Math.floor(rows.length / 3);
  if (Math.min(ga, gf) > third) return 'close';
  return gf <= ga ? 'score' : save <= third ? 'saves' : 'leak';
}
const TROUBLE = { score: 'The team does not score enough.', saves: 'The goaltending is costing the team.', leak: 'The team gives up too much in its own end.', close: 'Not much is wrong; the team has been close.' } as const;

/** What he says to one of these. `topic`: what they were on; a question about it leaves them on it. */
export function moreAnswer(st: LeagueState, s: Situation, key: string, topic?: string): LeagueState {
  const w = who(s), per = personalityOf(st.seed, s.man.id), manner = mannerOf(st.seed, s.man.id), trust = standingWith(st, w), id = s.man.id, name = s.man.name;
  const go = (x: LeagueState, on = 'done'): LeagueState => setOpen(x, w, { topic: on, date: todayOf(x), turns: turnsOf(st, w) + 1 });
  if (key === 'wants' || key.startsWith('q.')) return wantAnswer(st, s, key, topic);
  const stay = topic ?? 'done', talked = (x: LeagueState): LeagueState => memo(x, w, 'talked', W.talked);
  switch (key) {
    case 'last': {
      const n = s.nights.at(-1)!;
      return n.goals > 0 ? them(talked(go(st)), s, 'last.goal', `He scored ${n.goals === 1 ? 'a goal' : `${n.goals} goals`} last night. The team ${n.won ? 'won' : 'lost'}.`) : them(talked(go(st)), s, n.won ? 'last.won' : 'last.lost', `The team ${n.won ? 'won' : 'lost'} against the ${n.opponent} last night.`);
    }
    case 'mate': {
      const m = s.dry >= 6 ? 'bad' : s.hot >= (isD(s.man) ? 3 : 4) ? 'good' : 'ok', mate = mateOf(s) ?? '';
      const out = m === 'ok' ? st : learn(st, id, { key: 'mate', label: m === 'good' ? `Likes playing with ${mate}` : `Not clicking with ${mate}`, tone: m, by: name });
      return them(talked(go(out)), s, `mate.${m}`, { good: 'He and the man beside him are playing well together.', ok: 'He and the man beside him are getting there.', bad: 'He and the man beside him are not finding each other.' }[m], { mate });
    }
    case 'bench': {
      const on = concernsOf(st, s), bad = on.some((c) => (c.topic === 'sat' || c.topic === 'ice') && c.weight > 0.3), good = !bad && (on.some((c) => c.topic === 'hot') || (s.unit !== null && s.unit === 1));
      const m = bad ? 'bad' : good ? 'good' : 'ok', out = m === 'ok' ? st : learn(st, id, { key: 'bench', label: m === 'good' ? 'Likes the coach' : 'Not getting on with the coach', tone: m, by: name });
      return them(talked(go(out)), s, `bench.${m}`, { good: 'He likes playing for this coach.', ok: 'He has nothing much to say about the coach, good or bad.', bad: 'He does not feel the coach believes in him.' }[m]);
    }
    case 'kid': {
      const kid = kidOf(st, s)!, k = situationOf(st, kid.id)!, f = formOf(k), m = k.sat > 2 || f < -0.4 ? 'bad' : f > 0.35 ? 'good' : 'ok';
      const out = learn(st, kid.id, { key: 'vet', label: m === 'good' ? 'Coming along fast' : m === 'bad' ? 'Hard on himself' : 'Still learning', tone: m === 'ok' ? 'even' : m, by: name });
      return them(talked(go(out)), s, `kid.${m}`, `What he makes of ${kid.name}, ${kid.age}.`, { kid: lastOf(kid.name) });
    }
    case 'here': {
      const f = feelingOfMan(st, id);
      // A man who says little does not say this to somebody he does not trust yet.
      if (f < -0.15 && per.quiet - 1.2 * trust > 1) return them(go(st, stay), s, 'shut', 'He does not want to say how he feels about being here.');
      const m = f > 0.22 ? 'yes' : f < -0.15 ? 'no' : 'ok';
      const out = learn(st, id, { key: 'here', label: m === 'yes' ? 'Likes it here' : m === 'no' ? 'Not happy here' : 'Settled enough', tone: m === 'yes' ? 'good' : m === 'no' ? 'bad' : 'even', by: name });
      return them(talked(go(out, stay)), s, `here.${m}`, { yes: 'He likes being here.', ok: 'He does not mind it here.', no: 'He is not happy here and says so.' }[m]);
    }
    case 'need': {
      const owns = !s.goalie && per.ego < 0.7 && per.temper < 1.2;
      if (!owns) return them(talked(go(st, stay)), s, 'need.no', 'He does not think there is something to fix. He wants to play.');
      const need = weakest(st, s.man);
      const out = learn(st, id, { key: 'need', label: `Working on ${need.replace(/^my /, 'his ')}`, tone: 'even', by: name });
      return them(talked(go(out, stay)), s, 'need.yes', `He says what he has to work on: ${need}.`, { need, Need: need.charAt(0).toUpperCase() + need.slice(1) });
    }
    case 'light': {
      const takes = manner.wry - per.temper - 0.5 * manner.worry + 0.6 * trust > -0.6;
      return them(memo(go(st), w, takes ? 'straight' : 'brushed', takes ? W.straight : W.brushed / 2), s, takes ? 'light.yes' : 'light.no', takes ? 'The GM made light of it, and it helped.' : 'The GM made light of it. He did not find it funny.');
    }
    case 'see': { const t = trouble(st); return them(talked(go(st, stay)), s, `see.${t}`, TROUBLE[t]); }
    case 'right': {
      const p = promisesTo(st, id).find((x) => x.outcome === 'broke'), kind = p?.kind === 'ice' || p?.kind === 'lineup' ? 'ice' : p?.kind === 'help' ? 'help' : 'other';
      return them(go(st, stay), s, `right.${kind}` as BitKey, 'The GM asked what would make up for the promise he broke.');
    }
    case 'click': return them(talked(go(st)), s, 'click', 'Why it is going well for him, as he sees it.');
    case 'when': {
      const c = injuryFor(st, id), soon = c === undefined || c.cleared - seasonDay(st) <= 10;
      return them(talked(go(st, stay)), s, soon ? 'when.soon' : 'when.long', soon ? 'He is close to coming back.' : 'It will be a while before he is back.');
    }
    case 'miss': return them(talked(go(st, stay)), s, 'miss', 'What is different here from the team he came from.');
    case 'any': {
      const c = concernsOf(st, s).find((x) => !x.good && (x.topic === 'ice' || x.topic === 'losing') && x.weight > 0.15)?.topic, bit = c === 'ice' ? 'any.ice' : c === 'losing' ? 'any.help' : 'any.no';
      const out = c === undefined ? st : learn(st, id, { key: c, label: c === 'ice' ? 'Would like more ice' : 'Wants some help brought in', tone: 'even', by: name });
      return them(talked(go(out)), s, bit, c === 'ice' ? 'He would like a bit more ice.' : c === 'losing' ? 'He wants the team to get some help.' : 'He does not need anything.');
    }
    case 'why': {
      const c = concernsOf(st, s).find((x) => !x.good && ['sat', 'ice', 'losing', 'gm'].includes(x.topic))?.topic ?? 'other';
      return them(talked(go(st, 'request')), s, `why.${c}` as BitKey, 'Why he asked for a trade.');
    }
  }
  throw new Error('Nothing to say');
}

/** What else the coach can be asked. */
export function coachAsks(st: LeagueState): Sayable[] {
  if (st.offseason !== null || (st.records[st.userClub]?.gp ?? 0) < 10) return [];
  const r = st.records[st.userClub]!, rows: (Sayable | false)[] = [
    { key: 'm:want', text: 'If I could get you one player, what would he be?' }, r.w < r.gp * 0.55 && { key: 'm:cost', text: 'What’s costing us games?' }, r.w >= r.gp * 0.45 && { key: 'm:thanks', text: 'I like what you’re doing with this group.' },
  ];
  return rows.filter((x): x is Sayable => x !== false);
}
export function coachAnswer(st: LeagueState, key: string): LeagueState {
  const w = `coach:${st.userClub}`;
  if (key === 'thanks') return memo(coachSays(st, ['thanks'], 'The GM told him he is doing a good job.', {}, {}), w, 'praise', W.praise, 21);
  if (key === 'cost') { const t = trouble(st); return coachSays(st, [`cost.${t}`], TROUBLE[t], {}, {}); }
  const need = st.trade === undefined ? undefined : needsOf(st, st.userClub).find((n) => n !== 'picks');
  return coachSays(st, [`want.${need ?? 'none'}` as 'want.none'], need === undefined ? 'He is happy with the players he has.' : 'The kind of player he would ask for.', {}, {});
}
