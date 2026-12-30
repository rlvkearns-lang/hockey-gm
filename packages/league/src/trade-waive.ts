/**
 * Asking one of the GM's own men to waive his clause for a team. He answers in his own thread; the answer stands for the season (`trade.asked`, read by `waives`), and a man who was asked and is
 * still here has not forgotten it when his contract is up (`askedMood`).
 */
import { streamOf } from './growth';
import { personalityOf } from './makeup';
import { peopleWaive } from './people';
import { TWO_WORD_NICKS } from './scout-draft';
import { say, todayOf } from './talk';
import { clauseOf, noGo, tradeOpen } from './trade';
import { directionIn } from './trade-value';
import { TUNING } from './tuning';
import type { Deal, LeaguePlayer, LeagueState, WaiveAsk } from './types';
import { dayNumber, hashString } from './util';

const W = TUNING.trade.waive;
export const nickOf = (name: string): string => TWO_WORD_NICKS.find((n) => name.endsWith(' ' + n)) ?? name.slice(name.lastIndexOf(' ') + 1);

const mine = (st: LeagueState, id: string): LeaguePlayer | undefined => st.clubs.find((c) => c.id === st.userClub)?.players.find((p) => p.id === id);

/** What he said about that team this season, if he was asked. */
export const askedOf = (st: LeagueState, id: string, to: string): WaiveAsk | undefined => st.trade?.asked?.find((a) => a.id === id && a.to === to && a.season === st.season);

/** Where one of the GM's men stands on going to `to`: free to go, still to be asked, or what he said. */
export function clauseStand(st: LeagueState, p: LeaguePlayer, to: string): 'free' | 'ask' | 'yes' | 'no' {
  const clause = clauseOf(st, p);
  if (clause === null) return 'free';
  const said = askedOf(st, p.id, to);
  if (said !== undefined) return said.yes ? 'yes' : 'no';
  return (clause === 'M-NTC' || clause === 'M-NMC') && !noGo(st, p).includes(to) ? 'free' : 'ask';
}

/** The GM's men in the deal who have not been asked yet. */
export function toAsk(st: LeagueState, deal: Deal): LeaguePlayer[] {
  const own = deal.from === st.userClub, to = own ? deal.to : deal.from;
  return (own ? deal.gives : deal.gets).flatMap((a) => {
    const p = a.kind === 'player' ? mine(st, a.id) : undefined;
    return p !== undefined && clauseStand(st, p, to) === 'ask' ? [p] : [];
  });
}

/** The state as if every man still to be asked had said yes: what else stands in the way of the deal is read on it. */
export function supposeYes(st: LeagueState, deal: Deal): LeagueState {
  const men = toAsk(st, deal);
  if (men.length === 0) return st;
  const to = deal.from === st.userClub ? deal.to : deal.from;
  return { ...st, trade: { ...st.trade!, asked: [...(st.trade!.asked ?? []), ...men.map((p) => ({ id: p.id, to, season: st.season, date: todayOf(st), yes: true }))] } };
}

/** The chance he says yes. */
export function waiveChance(st: LeagueState, p: LeaguePlayer, to: string): number {
  const d = directionIn(st, to), own = directionIn(st, st.userClub), me = personalityOf(st.seed, p.id), clause = clauseOf(st, p);
  const before = (st.trade?.asked ?? []).filter((a) => a.id === p.id && a.season === st.season).length;
  const x = W.to[d] + W.from[own] + W.loyal * me.loyal + (d === 'contending' && p.age >= W.ringAge ? W.ring : 0) + W.again * before + peopleWaive(st, p.id) + (clause === 'M-NTC' || clause === 'M-NMC' ? W.list : 0);
  return Math.max(W.low, Math.min(W.high, x));
}

type Why = 'win' | 'fresh' | 'again' | 'stay' | 'down' | 'list';
/** His own words when the AI has not written them. `{t}` is the other team. */
const LINES: Record<Why, readonly string[]> = {
  win: ['The {t}? Yeah. I’d go there. I want to be playing in June.', 'That’s a team with a chance. OK, I’ll sign off on it.', 'I wasn’t looking to leave. But the {t} have a real shot, so yes.'],
  fresh: ['Alright. If it’s the {t}, I’ll waive it.', 'I’ve thought about it. I’d go to the {t}.', 'If that’s where this is headed, fine. You can tell the {t} yes.'],
  again: ['You’ve asked me before. If you want me gone that much, the {t} are fine.', 'We both know where this is going. Yes, the {t}.'],
  stay: ['No. I signed here to be here.', 'I’m going to say no. I like this room and I’m not done with it.', 'I’ve got that clause for a day like this one. I’m staying.'],
  down: ['Not the {t}. Come back to me with a team that’s trying to win.', 'I’m not going to the {t} to play out a string.', 'No. I’d have to see a reason to go to the {t}, and I don’t.'],
  list: ['They’re on my list, and they’re on it for a reason.', 'The {t} were the first team I wrote down. No.'],
};

/** Asks him. His answer is kept for the season and said in his thread. Throws when there is nothing to ask. */
export function askWaive(st: LeagueState, id: string, to: string): { state: LeagueState; yes: boolean } {
  if (st.trade === undefined) throw new Error('Trades are off');
  if (!tradeOpen(st)) throw new Error('Window closed');
  const p = mine(st, id), team = st.clubs.find((c) => c.id === to);
  if (p === undefined) throw new Error('Not your player');
  if (team === undefined || to === st.userClub) throw new Error('No such team');
  const stand = clauseStand(st, p, to);
  if (stand !== 'ask') return { state: st, yes: stand !== 'no' };
  const chance = waiveChance(st, p, to), yes = streamOf(st.seed, id, `trade:waive:${st.season}:${to}`)() < chance;
  const before = (st.trade.asked ?? []).filter((a) => a.id === id && a.season === st.season).length;
  const dir = directionIn(st, to), clause = clauseOf(st, p)!;
  const why: Why = yes ? (before > 0 ? 'again' : dir === 'contending' ? 'win' : 'fresh') : clause.startsWith('M-') ? 'list' : dir === 'contending' || dir === 'bubble' ? 'stay' : 'down';
  const nick = nickOf(team.name), who = 'player:' + id, prospect = { id, name: p.name };
  const bank = LINES[why];
  const ask: WaiveAsk = { id, to, season: st.season, date: todayOf(st), yes };
  let out: LeagueState = { ...st, trade: { ...st.trade, asked: [...(st.trade.asked ?? []).filter((a) => dayNumber(ask.date) - dayNumber(a.date) <= W.moodDays), ask] } };
  out = say(out, { who, from: 'me', kind: 'role', prospect, text: `The ${nick} want you. Would you waive your ${clause.endsWith('NMC') ? 'no-move' : 'no-trade'} for them?` });
  const rec = (c: string): string => { const x = st.records[c]; return x === undefined ? '0-0-0' : `${x.w}-${x.l}-${x.otl}`; };
  return {
    yes,
    state: say(out, {
      who, from: 'them', kind: 'role', prospect, text: bank[hashString(`${st.seed}|${who}|${to}|${st.season}`) % bank.length]!.replace('{t}', nick),
      voice: {
        event: 'waive-asked',
        facts: { accepted: yes, destination: team.name, destinationRecord: rec(to), ownRecord: rec(st.userClub), age: p.age, timesAskedBefore: before },
        intent: yes ? (why === 'win' ? 'Agrees to go. Wants to win.' : why === 'again' ? 'Agrees. Tired of being asked.' : 'Agrees to go, without joy.')
          : why === 'stay' ? 'Refuses. Wants to stay here.' : why === 'list' ? 'Refuses. That team is on his no-trade list.' : 'Refuses. Does not want to go to a losing team.',
      },
    }),
  };
}

/** What being asked to leave does to his mood when his contract is up: he was asked within the year and is still here. */
export function askedMood(st: LeagueState, id: string): number {
  const now = dayNumber(todayOf(st));
  return st.trade?.asked?.some((a) => a.id === id && now - dayNumber(a.date) <= W.moodDays) && mine(st, id) !== undefined ? W.mood : 0;
}
