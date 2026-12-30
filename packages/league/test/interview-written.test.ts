import { expect, it } from 'vitest';
import prospects from '@hockey/data/prospects.json';
import { lastGames, loadFromJson, newLeague, saveToJson, simUntil, type ProspectsFile } from '../src/index';
import { checkInterview, checkOption } from '../src/interview-check';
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

it('keeps the original night distinct from a rematch in the same rink after reload', () => {
  const st = simUntil(start(), fakeSim(), { date: '2026-11-02' });
  const p = st.prospects!.find(x => x.id === 'p2027-76')!;
  const { key } = interviewView(st, p).choices[0]!;
  const first = interviewVoice(st, p.id, key)!.facts;
  expect(first).toMatchObject({ speakingDate: '2026-11-02', latestGameStillCurrent: true });
  expect(first.games[0]).toMatchObject({
    date: '2026-10-29', opponent: 'Sodertalje', away: true, shotsAgainst: 25, goalsAgainst: 6,
  });
  const met = interviewTurn(st, p.id, key);
  const follow = key + '.next';
  expect(interviewVoice(met, p.id, follow)!.facts.latestGameStillCurrent).toBe(true);
  const later = simUntil(loadFromJson(saveToJson(met), leagueFile(), undefined, file), fakeSim(), { date: '2026-12-02' });
  const goalie = later.prospects!.find(x => x.id === p.id)!;
  expect(lastGames(later, goalie)[0]).toMatchObject({
    date: '2026-11-27', opponent: 'Sodertalje', away: true, sa: 30, ga: 3,
  });
  const next = interviewVoice(later, p.id, follow)!.facts;
  expect(next).toMatchObject({ speakingDate: '2026-12-02', latestGameStillCurrent: false });
  expect(next.games).toEqual(first.games);
  expect(next.history).toEqual([{ date: first.speakingDate, question: first.question, reply: interviewFor(met, p.id)!.turns[0]!.reply }]);
  const duplicate = { ...goalie, lines: [...goalie.lines, goalie.lines.at(-1)!] };
  expect(interviewVoice({ ...later, prospects: [duplicate] }, p.id, follow)!.facts).not.toHaveProperty('latestGameStillCurrent');
}, 60_000);

it('keeps other prospects, the scout and the live draft out of the room and rejects recycled or malformed words', () => {
  const st = start();
  const [a, b] = st.prospects!.filter(x => x.position === 'LD' && x.id.startsWith('p2027-')).slice(0, 2);
  const key = interviewView(st, a!).choices[0]!.key;
  const voice = interviewVoice(st, a!.id, key)!;
  expect(voice.facts.games).toEqual([]);
  expect(voice.facts).not.toHaveProperty('latestGameStillCurrent');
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

it('gives the writer the individual job he wants before his first game, without handing over a script or a promise', () => {
  const st = start();
  const ambitions = new Set<string>();
  for (const p of st.prospects!.filter(p => /^p2027-\d+$/.test(p.id) && !p.club).slice(0, 40)) {
    const key = interviewView(st, p).choices.find(c => c.key.startsWith('game.0.'))!.key;
    const facts = interviewVoice(st, p.id, key)!.facts;
    const job = facts.assignmentHeWantsToEarn!;
    expect(job).toBeTruthy();
    expect(facts.games).toEqual([]);
    expect(JSON.stringify(facts)).not.toContain(interviewOptions(st, p.id, key)[0]!);
    if (p.position === 'G') expect(job).toMatch(/starts|five-on-three/);
    else expect(job).not.toMatch(/starts|five-on-three/);
    ambitions.add(job);
  }
  expect(ambitions.size).toBeGreaterThan(4);
}, 60_000);

it('does not send an impossible earlier conversation from a mixed save to the writer', () => {
  const st = start();
  const p = st.prospects!.find(q => /^p2027-\d+$/.test(q.id) && !q.club)!;
  const key = interviewView(st, p).choices[0]!.key;
  const met = interviewTurn(st, p.id, key);
  const record = interviewFor(met, p.id)!;
  expect(interviewVoice(met, p.id, key + '.next')).toBeDefined();
  const turn = record.turns[0]!;
  const imported = (year: number, date: string) => ({ ...met, talk: { ...met.talk!,
    interviews: [{ ...record, year, turns: [{ ...turn, date }] }] } });
  for (const mixed of [imported(2026, turn.date), imported(2027, '2099-11-12')]) {
    expect(interviewVoice(mixed, p.id, key + '.next')).toBeUndefined();
    expect(interviewFor(mixed, p.id)!.turns[0]!.reply).toBe(turn.reply);
  }
}, 60_000);

// Keep the commands from the intact meeting, as if its panel were still open.
function mixedMeeting(change: 'future' | 'subject') {
  const st = start();
  const p = st.prospects!.find(q => q.id === 'p2027-4')!;
  const first = interviewView(st, p).choices[0]!;
  const met = interviewTurn(st, p.id, first.key);
  const trip = checkOption(met, p)!.key;
  const follow = first.key + '.next';
  expect(interviewOptions(met, p.id, follow).length).toBeGreaterThan(0);
  const turn = interviewFor(met, p.id)!.turns[0]!;
  if (change === 'future') turn.date = '2026-11-12';
  else turn.subject = turn.reply;
  const saved = saveToJson(met);
  const loaded = loadFromJson(saved);
  return { saved, loaded, player: loaded.prospects!.find(q => q.id === p.id)!, trip, follow, turn };
}

it('keeps a future-dated note readable without appending an earlier offline answer or sending a scout', () => {
  const { saved, loaded, player, trip, follow, turn } = mixedMeeting('future');
  expect(interviewView(loaded, player)).toEqual({ turns: [turn], choices: [] });
  expect(interviewVoice(loaded, player.id, follow)).toBeUndefined();
  expect(interviewOptions(loaded, player.id, follow)).toEqual([]);
  const after = interviewTurn(loaded, player.id, follow);
  expect(after).toBe(loaded);
  expect(checkOption(after, player)).toBeUndefined();
  expect(() => checkInterview(after, player.id, trip)).toThrow('Scout unavailable');
  const reopened = loadFromJson(saveToJson(after));
  expect(interviewFor(reopened, player.id)!.turns).toEqual([turn]);
  expect(reopened.sent).toBeUndefined();
  const advance = (state: typeof loaded) => simUntil(state, fakeSim(), { date: '2026-11-01' });
  const attempted = advance(reopened), skipped = advance(loadFromJson(saved));
  expect(attempted.talk).toEqual(skipped.talk);
  expect(attempted.viewings).toEqual(skipped.viewings);
  expect(attempted.records).toEqual(skipped.records);
}, 60_000);

it('does not send a private reply imported as the scout’s subject, even with the original trip key', () => {
  const { loaded, player, trip, turn } = mixedMeeting('subject');
  expect(interviewFor(loaded, player.id)!.turns[0]!.reply).toBe(turn.reply);
  expect(checkOption(loaded, player)).toBeUndefined();
  expect(() => checkInterview(loaded, player.id, trip)).toThrow('Scout unavailable');
  expect(loaded.sent).toBeUndefined();
  expect(loaded.talk!.messages).toEqual([]);
}, 30_000);
