import { expect, it } from 'vitest';
import prospects from '@hockey/data/prospects.json';
import { lastGames, loadFromJson, newLeague, saveToJson, simUntil, type ProspectsFile } from '../src/index';
import { interviewFor, interviewOptions, interviewTurn, interviewView, interviewVoice } from '../src/interviews';
import { fakeSim, leagueFile } from './helpers';

const file = prospects as unknown as ProspectsFile;
const start = () => newLeague(leagueFile(), 'VAN', 7, { growth: true, prospects: file, talk: true });

it('keeps his own answer and his original tape through a month and a reload, without giving the writer the answer bank', () => {
  const st = simUntil(start(), fakeSim(), { date: '2026-11-02' });
  const p = st.prospects!.find(x => x.position === 'G' && x.club === null)!;
  const { key, question } = interviewView(st, p).choices[0]!;
  const voice = interviewVoice(st, p.id, key)!;
  expect(voice.facts).toMatchObject({ speaker: { name: p.name, team: p.team }, question, history: [], followUp: false });
  const g = lastGames(st, p)[0]!;
  expect(voice.facts.games[0]).toEqual({ opponent: g.opponent, shotsAgainst: g.sa, goalsAgainst: g.ga, date: g.date, away: g.away });
  expect(JSON.stringify(voice.facts)).not.toMatch(/"seen"|"level"|"ceil"|"seed"|"replies"|"estimated"/);
  const text = 'I’d pause it when the puck comes off me. Could our D get to it before the guy in front?';
  const offline = interviewTurn(st, p.id, key);
  const met = interviewTurn(st, p.id, key, 0, { k: voice.k, text });
  const first = interviewFor(met, p.id)!.turns[0]!;
  expect(first).toEqual({ ...interviewFor(offline, p.id)!.turns[0], reply: text });
  expect(interviewView(met, p).choices).toEqual(interviewView(offline, p).choices);
  const later = simUntil(loadFromJson(saveToJson(met), leagueFile(), undefined, file), fakeSim(), { date: '2026-12-02' });
  const next = interviewVoice(later, p.id, key + '.next')!;
  expect(next.facts.history).toEqual([{ question, reply: text, date: first.date }]);
  expect(next.facts.games).toEqual(voice.facts.games);
  expect(next.facts.followUp).toBe(true);
  expect(interviewVoice(later, p.id, key)).toBeUndefined();
  const stale = interviewVoice(met, p.id, key + '.next')!;
  expect(interviewTurn(later, p.id, key + '.next', 0, { k: stale.k, text })).toBe(later);
}, 60_000);

it('keeps other prospects, the scout and the live draft out of the room and rejects recycled or malformed words', () => {
  const st = start();
  const [a, b] = st.prospects!.filter(x => x.position === 'LD' && x.id.startsWith('p2027-')).slice(0, 2);
  const key = interviewView(st, a!).choices[0]!.key;
  const voice = interviewVoice(st, a!.id, key)!;
  expect(voice.facts.games).toEqual([]);
  const text = 'I’d like to be a step closer to their winger when he gets it.';
  const met = interviewTurn(st, a!.id, key, 0, { k: voice.k, text });
  const other = interviewView(met, b!).choices[0]!.key;
  const second = interviewVoice(met, b!.id, other)!;
  expect(second.facts.history).toEqual([]);
  expect(JSON.stringify(second.facts)).not.toContain(text);
  expect(interviewTurn(met, b!.id, other, 0, { k: voice.k, text })).toBe(met);
  const fallback = interviewOptions(met, b!.id, other)[0]!;
  for (const bad of [text, text.toUpperCase(), text + ' That way he has to go around me.', ' ', 'X'.repeat(401), '<b>reply</b>']) {
    const saved = interviewTurn(met, b!.id, other, 0, { k: second.k, text: bad });
    expect(interviewFor(saved, b!.id)!.turns[0]!.reply).toBe(fallback);
  }
  expect(interviewVoice({ ...met, userClub: 'SEA' }, b!.id, other)).toBeUndefined();
  expect(interviewVoice({ ...met, prospects: [{ ...b!, id: '8471234' }] }, '8471234', other)).toBeUndefined();
  const closed = { ...met, draft: { year: b!.year, at: 0, interviewsClosed: true } as typeof st.draft };
  expect(interviewVoice(closed, b!.id, other)).toBeUndefined();
  expect(interviewTurn(closed, b!.id, other, 0, { k: second.k, text })).toBe(closed);
}, 30_000);
