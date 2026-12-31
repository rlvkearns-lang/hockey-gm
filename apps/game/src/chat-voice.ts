/**
 * What Claude is asked for one line of a talk between the GM and one of his own people: a player, the coach, or a scout who was asked a second question. He gets who he is, how he comes across, the talk so
 * far, what is true today, and what he means by it. What the man said in the league's own words stays when nothing usable comes back.
 */
import { mannerOf, personalityOf, personasOf, threadOf, type LeagueState, type Message } from '@hockey/league';

/** How he comes across, in a few words; at most two, and nothing for a man with no edges. */
function manner(st: LeagueState, m: Message): string[] {
  if (m.voice?.event.startsWith('scout.') === true) {
    const p = personasOf(st.seed, st.scouts ?? []).get(m.who);
    return p === undefined ? [] : [...(p.talk === 1 ? ['says little'] : p.talk === 3 ? ['likes to talk'] : []), ...(p.tone === 'sure' ? ['sure of himself'] : p.tone === 'hedge' ? ['careful about being wrong'] : [])];
  }
  const id = m.who.startsWith('player:') ? m.who.slice(7) : m.who, p = personalityOf(st.seed, id), x = mannerOf(st.seed, id);
  const all: [number, string][] = [
    [Math.abs(p.quiet), p.quiet > 0 ? 'quiet, gets it out in a few words' : 'easy to talk to'], [Math.abs(p.temper), p.temper > 0 ? 'gets hot, then it passes' : 'even'],
    [Math.abs(p.ego), p.ego > 0 ? 'thinks well of his own game' : 'plays himself down'], [Math.abs(p.team), p.team > 0 ? 'thinks of the group first' : 'thinks of his own situation'],
    [p.quiet < 0.8 ? x.wry : 0, 'dry, makes a small joke when it gets awkward'], [p.ego < 0.8 ? x.worry : 0, 'worries, wants to know where he stands'],
  ];
  return all.filter(([w]) => w > 0.6).sort((a, b) => b[0] - a[0]).slice(0, 2).map(([, t]) => t);
}

const WORD = (k: string): string => k.replace(/([A-Z])/g, ' $1').replace(/_/g, ' ').toLowerCase();

/** The prompt for a `chat` line; null when it is not one, or it has no facts. */
export function chatPrompt(st: LeagueState, m: Message): { k: string; prompt: string } | null {
  if (m.kind !== 'chat' || m.from !== 'them' || m.voice === undefined || m.k === undefined || m.ai !== undefined) return null;
  const all = threadOf(st, m.who), at = all.findIndex((x) => x.id === m.id), before = all.slice(Math.max(0, at - 8), at), asked = before.at(-1)?.from === 'me';
  const lately = (st.talk?.messages ?? []).filter((x) => x.kind === 'chat' && x.from === 'them' && x.ai !== undefined && x.id < m.id && x.who !== m.who).slice(-4).map((x) => x.ai!);
  const { player: _p, name, age, position, ...facts } = m.voice.facts as Record<string, string | number | boolean>;
  const job = m.who.startsWith('player:') ? `You are ${name ?? m.prospect?.name}, ${age === undefined ? 'an NHL player' : `a ${age}-year-old NHL ${position === 'G' ? 'goalie' : position === 'LD' || position === 'RD' ? 'defenceman' : 'forward'}`}. Your general manager is across the desk.`
    : m.who.startsWith('coach:') ? `You are an NHL head coach. Your general manager is in your office.${m.prospect === undefined ? '' : ` You are talking about ${m.prospect.name}.`}`
      : `You are a hockey scout on the phone with your general manager.${m.prospect === undefined ? '' : ` You are talking about ${m.prospect.name}, a draft prospect.`}`;
  const how = manner(st, m), notes = Object.entries(facts).filter(([, v]) => v !== '' && v !== undefined).map(([k, v]) => `${WORD(k)}: ${v}`);
  return { k: m.k, prompt: [
    `${job}${how.length === 0 ? '' : ` People would say you are: ${how.join('; ')}. Nobody describes himself, so you do not either.`}`,
    ...(before.length === 0 ? [] : ['The talk so far:', ...before.map((x) => `${x.from === 'me' ? 'GM' : 'You'}: ${x.ai ?? x.text}`)]),
    ...(asked ? [] : ['You are the one who came to him this time.']),
    `What is going on: ${m.voice.intent}`,
    ...(notes.length === 0 ? [] : ['True today, use one of these at most, or none:', ...notes]),
    `The gist of what you say: ${m.text}`,
    ...(lately.length === 0 ? [] : ['Other people in the building said these lately. Do not sound like them:', ...lately]),
    'Say it the way a man in hockey talks out loud: one to three short sentences, sometimes only a few words. Answer what was just said to you. Leave things unsaid. No speech, no summing up, no listing, no numbers read off a sheet.',
    'Agree or disagree exactly as the gist does. Promise nothing it does not. Say nothing about family, home, health or people who are not named here. Invent no games, scores or events.',
    'Say team, not club. Plain text, only his words, no quotation marks.',
  ].join('\n') };
}

const NUMBER = /\d+(?:[.:]\d+)?/g;
const PRIVATE = /\b(?:wife|my (?:son|daughter|kids|mom|dad|mother|father|brother|sister|girlfriend|family)|divorce|baby|clubs?|as an ai|language model)\b/i;
/** Whether the words can stand for the line: short, his own, no number that is not true, nothing private made up. */
export function chatFits(m: Message, text: string): boolean {
  if (text.length < 2 || text.length > 320 || /[<>{}*#\n]/.test(text) || PRIVATE.test(text) || /^(?:GM|You|Coach|Me)\s*:/i.test(text)) return false;
  const known = new Set([...Object.values(m.voice?.facts ?? {}).flatMap((v) => String(v).match(NUMBER) ?? []), ...(m.text.match(NUMBER) ?? [])]);
  return (text.match(NUMBER) ?? []).every((n) => known.has(n));
}
