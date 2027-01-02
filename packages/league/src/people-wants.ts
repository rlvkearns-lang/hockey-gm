/**
 * What a man wants from the GM when he is asked: the power play, a line up, penalties to kill, more nights in net, a team that wins, a deal. It is read from where he plays now, what he can do beside the men
 * ahead of him, and who he is; a man may as well want nothing. What he says is in people-bits.ts, and what the GM says he will do about it is a promise like any other (people.ts).
 */
import { coachUnits, pkValue, ppValue } from '@hockey/sim';
import { coachSetup } from './coach';
import { availableTeam } from './medical-roster';
import { personalityOf } from './makeup';
import { plannedTeam } from './people-coach';
import { PLAYER, type BitKey } from './people-bits';
import { dealOpen } from './people-deal';
import { concernsOf, type Situation } from './people-read';
import { askedLately, learn, line, memo, mine, setOpen, them, turnsOf, type Sayable } from './people';
import { clauseHeWants, clauseSaid } from './clause';
import { askAfterTalks, wantsOf } from './resign-talk';
import { todayOf } from './talk';
import { TUNING } from './tuning';
import type { LeaguePlayer, LeagueState } from './types';

export type Wish = 'in' | 'pp' | 'line' | 'pk' | 'net' | 'ice' | 'win' | 'deal' | 'stay' | 'none';
/** Where he plays tonight: his line or pair, and his power-play and penalty-kill unit (1 is the first); null when he is on none. */
export type Place = { unit: number | null; pp: number | null; pk: number | null };

const isD = (p: { position: string }): boolean => p.position === 'LD' || p.position === 'RD';
let held: { st: LeagueState; team: unknown; plans: unknown; lines: string[][]; pp: string[][]; pk: string[][] } | null = null;
function setupOf(st: LeagueState) {
  const team = mine(st), plans = st.talk?.people?.plans;
  if (held === null || held.st !== st || held.team !== team || held.plans !== plans) {
    const setup = coachSetup(plannedTeam(st, availableTeam(st, team)), { backToBack: false, gameSeed: 0 }), units = coachUnits(setup);
    held = { st, team, plans, lines: [...setup.lines.forwards, ...setup.lines.defence], pp: units.powerPlay, pk: units.penaltyKill };
  }
  return held;
}
export function placeOf(st: LeagueState, man: LeaguePlayer): Place {
  const s = setupOf(st), at = (units: string[][]): number | null => { const i = units.findIndex((u) => u.includes(man.id)); return i < 0 ? null : i + 1; };
  const lines = isD(man) ? s.lines.slice(4) : s.lines.slice(0, 4);
  return { unit: man.position === 'G' ? null : at(lines), pp: at(s.pp), pk: at(s.pk) };
}

/** How many of the men who dress and play his kind of position are better at it than he is. */
function ahead(st: LeagueState, man: LeaguePlayer, value: (p: LeaguePlayer) => number): number {
  const on = new Set(setupOf(st).lines.flat()), own = value(man);
  return mine(st).players.filter((p) => p.position !== 'G' && p.id !== man.id && isD(p) === isD(man) && on.has(p.id) && value(p) > own).length;
}
/** Places for his kind on the two units: power play 4 and 3 forwards, 1 and 2 defencemen; penalty kill 2 and 2 of each. */
const PLACES = { pp: { F: 7, D: 3 }, pk: { F: 4, D: 4 } } as const;
/** How far he is from a unit by what he can do: 0 or less, he is as good as a man on it. */
export const short = (st: LeagueState, man: LeaguePlayer, unit: 'pp' | 'pk'): number => ahead(st, man, unit === 'pp' ? ppValue : pkValue) - PLACES[unit][isD(man) ? 'D' : 'F'] + 1;

/** What he would ask for, the most wanted first, each with how much. `none` is in every list: a man may be content. */
export function wishesOf(st: LeagueState, s: Situation): { wish: Wish; weight: number }[] {
  const per = personalityOf(st.seed, s.man.id), out: { wish: Wish; weight: number }[] = [{ wish: 'none', weight: 0.3 }], on = placeOf(st, s.man), concerns = concernsOf(st, s);
  const add = (wish: Wish, weight: number): void => { if (weight > 0.12) out.push({ wish, weight }); };
  const feels = (topic: string): number => concerns.find((c) => c.topic === topic && !c.good)?.weight ?? 0;
  const season = st.offseason === null;
  if (season && s.sat > 0) add('in', 0.6 + 0.05 * Math.min(8, s.sat));
  if (!s.goalie && on.unit !== null) {
    const pp = short(st, s.man, 'pp'), pk = short(st, s.man, 'pk');
    if (on.pp === null && pp <= 4) add('pp', 0.58 - 0.09 * Math.max(0, pp) + 0.1 * per.ego);
    if (on.unit > 1) {
      const units = setupOf(st).lines.slice(isD(s.man) ? 4 : 0)[on.unit - 2] ?? [], men = mine(st).players.filter((p) => units.includes(p.id)), low = Math.min(...men.map((p) => p.overall));
      add('line', 0.5 - 0.09 * Math.max(0, low - s.man.overall) + 0.12 * per.ego + (s.man.age <= 24 ? 0.06 : 0) - (s.man.age >= 33 ? 0.15 : 0));
    }
    if (on.pk === null && pk <= 3) add('pk', 0.34 - 0.07 * Math.max(0, pk) + 0.12 * per.team);
    if (feels('ice') > 0) add('ice', 0.25 + feels('ice'));
  }
  if (s.goalie && season && s.nights.length >= 8) {
    const ten = s.nights.slice(-10), starts = ten.filter((n) => n.started).length;
    if (starts < 0.5 * ten.length) add('net', 0.5 + 0.1 * per.ego - (s.man.age >= 34 ? 0.15 : 0));
  }
  add('win', 0.1 + 0.9 * feels('losing') + 0.09 * per.team + (s.man.age >= 31 ? 0.16 : 0));
  if (s.lastYear) add('deal', 0.24 + 0.5 * feels('contract') + (s.man.age >= 30 ? 0.05 : 0));
  add('stay', 0.05 + 0.16 * per.loyal + (s.onBlock ? 0.35 : 0));
  return out.sort((a, b) => b.weight - a.weight || (a.wish < b.wish ? -1 : 1));
}

const LABEL: Record<Wish, string> = {
  in: 'Wants back in', pp: 'Wants power play time', line: 'Wants to play higher up', pk: 'Wants to kill penalties', net: 'Wants more starts', ice: 'Wants more ice', win: 'Wants to win', deal: 'Wants a new deal',
  stay: 'Wants to stay', none: 'Happy where he is',
};
const MEANS: Record<Wish, string> = {
  in: 'Asked what he wants: to get back in the lineup.', pp: 'Asked what he wants: time on the power play. He is not on a unit now.', line: 'Asked what he wants: to play higher in the lineup than he does now.',
  pk: 'Asked what he wants: to kill penalties. He is not on a unit now.', net: 'Asked what he wants: more starts.', ice: 'Asked what he wants: more ice time.', win: 'Asked what he wants: a team that wins.',
  deal: 'Asked what he wants: to know about his next deal.', stay: 'Asked what he wants: to stay here.', none: 'Asked what he wants: nothing. He is happy with what he has.',
};

const topicOf = (w: Wish): string => `w:${w}`;
export const wishOf = (topic: string): Wish | null => (topic.startsWith('w:') ? (topic.slice(2) as Wish) : null);
const SAID = 'wish';

/** He is asked, and says it. `skip`: what he has said already in this talk. */
function sayWish(st: LeagueState, s: Situation, wish: Wish, turn: number): LeagueState {
  const who = `player:${s.man.id}`;
  let out = setOpen(st, who, { topic: topicOf(wish), date: todayOf(st), turns: turnsOf(st, who) + turn });
  out = memo(out, who, 'talked', TUNING.people.weights.talked);
  out = learn(out, s.man.id, { key: SAID, label: LABEL[wish], tone: wish === 'none' || wish === 'stay' ? 'good' : 'even', by: s.man.name });
  return them(out, s, `w.${wish}`, MEANS[wish]);
}

/** What can be asked about what he wants, once they are on it: the things he has not been asked about yet. */
export function wantQuestions(st: LeagueState, s: Situation, topic: string): Sayable[] {
  const wish = wishOf(topic);
  if (wish === null) return [];
  const w = `player:${s.man.id}`, skater = !s.goalie && s.unit !== null, D = isD(s.man);
  const rows: (Sayable | false)[] = [
    skater && wish !== 'pp' && { key: 'm:q.pp', text: 'Do you want power play time?' },
    skater && s.unit! > 1 && wish !== 'line' && { key: 'm:q.line', text: `Do you see yourself on a higher ${D ? 'pair' : 'line'}?` },
    skater && wish !== 'pk' && { key: 'm:q.pk', text: 'Would you kill penalties for us?' },
    { key: 'm:q.deal', text: 'What would you want in your next contract?' },
  ];
  return rows.filter((x): x is Sayable => x !== false && !askedLately(st, w, x.text));
}

const YEARS = ['', 'one year', 'two years', 'three years', 'four years', 'five years', 'six years', 'seven years', 'eight years'];
const money = (n: number): string => (n < 1_000_000 ? `$${Math.round(n / 1000)},000` : `$${+(n / 1e6).toFixed(1)} million`);

/** He is asked what he wants (`wants`), or about one thing (`q.pp`, `q.line`, `q.pk`, `q.deal`). */
export function wantAnswer(st: LeagueState, s: Situation, key: string, topic?: string): LeagueState {
  const list = wishesOf(st, s), who = `player:${s.man.id}`;
  if (key === 'wants') return sayWish(st, s, list[0]!.wish, 1);
  const on = placeOf(st, s.man), per = personalityOf(st.seed, s.man.id), stay = (x: LeagueState): LeagueState => setOpen(x, who, { topic: topic ?? 'done', date: todayOf(x), turns: turnsOf(st, who) });
  if (key === 'q.deal') {
    const want = wantsOf(st, s.man)[0], open = dealOpen(st, s.man);
    const out = learn(stay(st), s.man.id, { key: 'want', label: { money: 'Wants to be paid', term: 'Wants years', winning: 'Wants to win', staying: 'Wants to stay' }[want], tone: 'even', by: s.man.name });
    if (!open) return them(out, s, 'q.deal.far', `His deal is not up yet. In the next one, what matters most to him: ${{ money: 'the money', term: 'years', winning: 'a team that can win', staying: 'staying here' }[want]}.`, {}, line(st, who, PLAYER[`want.${want}`], {}, 'far'));
    const ask = askAfterTalks(st, s.man), asks = clauseHeWants(st, s.man), clause = asks === null ? '' : clauseSaid(asks, ask.years);
    const slots = { years: YEARS[ask.years] ?? `${ask.years} years`, Years: ((y) => y.charAt(0).toUpperCase() + y.slice(1))(YEARS[ask.years] ?? `${ask.years} years`), money: money(ask.capHit), ...(clause === '' ? {} : { clause, Clause: clause.charAt(0).toUpperCase() + clause.slice(1) }) };
    return them(out, s, clause !== '' ? 'q.deal.clause' : 'q.deal', `What he wants in his next deal: ${slots.years} at about ${slots.money} a year${clause === '' ? '' : `, with ${clause}`}.`, slots);
  }
  const kind = key.slice(2) as 'pp' | 'pk' | 'line';
  if (kind !== 'line' && on[kind] !== null) return them(stay(st), s, `q.${kind}.on`, kind === 'pp' ? 'He is on the power play now and likes it.' : 'He kills penalties now and is fine with it.');
  const wish = list.find((x) => x.wish === kind);
  if (wish !== undefined && wish.weight >= 0.3) return sayWish(st, s, kind, 0);
  // Close enough to do it, and willing; or he knows it is not his game.
  const close = kind === 'line' ? per.ego > -0.3 : short(st, s.man, kind) <= 5;
  const out = setOpen(st, who, { topic: close ? topicOf(kind) : topic ?? 'done', date: todayOf(st), turns: turnsOf(st, who) });
  return them(out, s, `q.${kind}.${close ? 'sure' : 'no'}` as BitKey, close ? 'He had not asked for it. He would do it if the GM wants him to.' : 'He does not think it is for him.');
}
