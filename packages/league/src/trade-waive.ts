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
import { listWhy } from './trade-list';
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

/** Whether this GM gave him the clause that counts now. */
const gaveIt = (st: LeagueState, p: LeaguePlayer): boolean => p.contract?.by === st.userClub && (p.contract.ext === undefined || st.season >= p.contract.ext);

/** The chance he says yes; `before` the times he has been asked this season (left out: counted). */
export function waiveChance(st: LeagueState, p: LeaguePlayer, to: string, before = askedNow(st, p.id).length): number {
  const d = directionIn(st, to), own = directionIn(st, st.userClub), me = personalityOf(st.seed, p.id), clause = clauseOf(st, p);
  const x = W.to[d] + W.from[own] + W.loyal * me.loyal + (d === 'contending' && p.age >= W.ringAge ? W.ring : 0) + W.again * before + peopleWaive(st, p.id) + (clause === 'M-NTC' || clause === 'M-NMC' ? W.list : 0) + (gaveIt(st, p) ? W.gave : 0);
  return Math.max(W.low, Math.min(W.high, x));
}

const askedNow = (st: LeagueState, id: string): WaiveAsk[] => (st.trade?.asked ?? []).filter((a) => a.id === id && a.season === st.season);
const roll = (st: LeagueState, id: string, to: string): number => streamOf(st.seed, id, `trade:waive:${st.season}:${to}`)();

/** The teams he would go to instead, as he names them with his no: the ones he would want most among those he would say yes to. A man who only wants to stay names none. */
function wouldGo(st: LeagueState, p: LeaguePlayer, no: string): string[] {
  const before = askedNow(st, p.id).length + 1, chance = (id: string): number => waiveChance(st, p, id, before);
  return st.clubs.map((c) => c.id).filter((id) => id !== st.userClub && id !== no && clauseStand(st, p, id) === 'ask' && directionIn(st, id) === 'contending' && roll(st, p.id, id) < chance(id))
    .sort((a, b) => roll(st, p.id, a) - roll(st, p.id, b) || (a < b ? -1 : 1)).slice(0, W.would);
}

type Why = 'win' | 'fresh' | 'again' | 'said' | 'stay' | 'down' | 'losing' | 'rival' | 'settled' | 'own';
/** His own words when the AI has not written them. `{t}` is the other team. */
const LINES: Record<Why, readonly string[]> = {
  win: ['The {t}? Yeah. I’d go there. I want to be playing in June.', 'That’s a team with a chance. OK, I’ll sign off on it.', 'I wasn’t looking to leave. But the {t} have a real shot, so yes.'],
  fresh: ['Alright. If it’s the {t}, I’ll waive it.', 'I’ve thought about it. I’d go to the {t}.', 'If that’s where this is headed, fine. You can tell the {t} yes.'],
  again: ['You’ve asked me before. If you want me gone that much, the {t} are fine.', 'We both know where this is going. Yes, the {t}.'],
  said: ['I told you I’d go there. I meant it.', 'The {t}, yeah. I said I would.', 'OK. That’s one I can live with.'],
  stay: ['No. I signed here to be here.', 'I’m going to say no. I like this room and I’m not done with it.', 'I’ve got that clause for a day like this one. I’m staying.'],
  down: ['Not the {t}. Come back to me with a team that’s trying to win.', 'I’m not going to the {t} to play out a string.', 'No. I’d have to see a reason to go to the {t}, and I don’t.'],
  losing: ['The {t} were the first team I wrote down. No.', 'They’re on my list. Look at where they are in the standings.', 'I’ve only got so many seasons. I’m not spending one there.'],
  rival: ['The {t}? I’ve spent years trying to beat those guys. No.', 'I can’t picture myself in that sweater. They’re on the list and they’re staying on it.', 'Anybody but them.'],
  settled: ['They’re on the list because I figured they’d call. I want to be here.', 'I had a feeling it would be the {t}. No. I like where I am.', 'I put them down so we wouldn’t have to have this talk.'],
  own: ['They’re on my list. I’d rather leave it at that.', 'Not there. It’s nothing against them.', 'I thought about that list for a while. They’re staying on it.'],
};
/** What he adds when the clause came from this GM, and when there is somewhere he would go. */
const GAVE: readonly string[] = ['You put that clause in there yourself.', 'You gave me that so I wouldn’t get this call.', 'We shook on that, you and me.'];
const WOULD: readonly string[] = ['If it was {w}, that’s different.', 'Come back to me with {w} and we can talk.', 'I’d listen if it was {w}.'];

const ON_LIST = { losing: 'losing', rival: 'rival', stay: 'settled', own: 'own' } as const;
const LISTED = {
  losing: 'Refuses. That team is on his no-trade list because it loses.', rival: 'Refuses. That team is on his no-trade list: a rival in his own division.',
  settled: 'Refuses. He put the teams likely to want him on his no-trade list, because he wants to stay.', own: 'Refuses. That team is on his no-trade list. He keeps his reasons to himself.',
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
  const asked = askedNow(st, id), before = asked.length, said = asked.some((a) => a.would?.includes(to));
  const yes = said || roll(st, id, to) < waiveChance(st, p, to);
  const dir = directionIn(st, to), clause = clauseOf(st, p)!;
  const why: Why = yes ? (said ? 'said' : before > 0 ? 'again' : dir === 'contending' ? 'win' : 'fresh') : clause.startsWith('M-') ? ON_LIST[listWhy(st, p, to)] : dir === 'contending' || dir === 'bubble' ? 'stay' : 'down';
  const nick = nickOf(team.name), who = 'player:' + id, prospect = { id, name: p.name };
  const pick = (bank: readonly string[], what: string): string => bank[hashString(`${st.seed}|${who}|${to}|${st.season}${what}`) % bank.length]!;
  const would = yes || why === 'stay' || why === 'settled' ? [] : wouldGo(st, p, to), gave = !yes && before === 0 && gaveIt(st, p);
  const first = pick(LINES[why], '').replace('{t}', nick);
  const names = would.map((t) => `the ${nickOf(st.clubs.find((c) => c.id === t)!.name)}`).join(' or ');
  const ask: WaiveAsk = { id, to, season: st.season, date: todayOf(st), yes, ...(would.length === 0 ? {} : { would }) };
  let out: LeagueState = { ...st, trade: { ...st.trade, asked: [...(st.trade.asked ?? []).filter((a) => dayNumber(ask.date) - dayNumber(a.date) <= W.moodDays), ask] } };
  out = say(out, { who, from: 'me', kind: 'role', prospect, text: `The ${nick} want you. Would you waive your ${clause.endsWith('NMC') ? 'no-move' : 'no-trade'} for them?` });
  const rec = (c: string): string => { const x = st.records[c]; return x === undefined ? '0-0-0' : `${x.w}-${x.l}-${x.otl}`; };
  return {
    yes,
    state: say(out, {
      who, from: 'them', kind: 'role', prospect, text: [would.length === 0 ? first : first.replace(' Come back to me with a team that’s trying to win.', ''), gave ? pick(GAVE, '|gave') : '', would.length === 0 ? '' : pick(WOULD, '|would').replace('{w}', names)].filter((t) => t !== '').join(' '),
      voice: {
        event: 'waive-asked',
        facts: { accepted: yes, destination: team.name, destinationRecord: rec(to), ownRecord: rec(st.userClub), age: p.age, timesAskedBefore: before, ...(gave ? { clauseFromThisGM: true } : {}), ...(would.length === 0 ? {} : { wouldGoTo: names }) },
        intent: yes ? (why === 'win' ? 'Agrees to go. Wants to win.' : why === 'said' ? 'Agrees. He had said he would go there.' : why === 'again' ? 'Agrees. Tired of being asked.' : 'Agrees to go, without joy.')
          : why === 'stay' ? 'Refuses. Wants to stay here.' : why in LISTED ? LISTED[why as keyof typeof LISTED] : 'Refuses. Does not want to go to a losing team.',
      },
    }),
  };
}

/** What being asked to leave does to his mood when his contract is up: he was asked within the year and is still here. */
export function askedMood(st: LeagueState, id: string): number {
  const now = dayNumber(todayOf(st));
  return st.trade?.asked?.some((a) => a.id === id && now - dayNumber(a.date) <= W.moodDays) && mine(st, id) !== undefined ? W.mood : 0;
}
