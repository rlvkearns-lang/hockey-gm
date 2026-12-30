import { afterEach, expect, it, vi } from 'vitest';
import type { InterviewVoice } from '@hockey/league';
import { forgetAsked, WRITING_MS, type Sample } from './ai-voice';
import { speak, withVoiceTime, type PrivateLine } from './people-voice';

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); forgetAsked(); });

const opening = {
  question: 'Where do you look first when they rim it around?',
  reply: 'I check for my centre coming back low.',
};
const followup = {
  question: 'What if their winger takes away the middle?',
  reply: 'I’ll go up the wall if he gives me room.',
};
const interview: InterviewVoice['facts'] = {
  speaker: { name: 'Pat Bell', position: 'LD', shoots: 'left', team: 'Regina', league: 'WHL' },
  disposition: { inConversation: 'speaks plainly', underPressure: 'looks for the next job', priority: 'helping a teammate' },
  subject: 'his first pass', approach: 'look for his centre', question: followup.question,
  followUp: true, games: [], history: [{ date: '2026-12-14', ...opening }],
};
const role: PrivateLine['context'] = {
  event: 'promise-broken', speaker: 'Pat Bell', date: '2027-12-10', intent: 'Ask what changed', manner: [],
  facts: { promised: 6, dressed: 3, games: 10 },
  history: [
    { date: '2027-11-10', from: 'GM', text: 'I’ll play you in at least six of our next ten.' },
    { date: '2027-11-10', from: 'you', text: 'I’ll need a few nights in a row for that. Why?' },
  ],
  draftConversation: { opening, ...followup },
};
const copy = "I'll need a few nights in a row for that! Was it my skating?";
const fresh = 'I only dressed three times. Why?';

function host(...outputs: string[]) {
  const sample = vi.fn<Sample>(async () => ({ text: outputs.shift() ?? '', truncated: false }));
  vi.stubGlobal('claude', { use: async () => sample });
  return sample;
}

it.each([
  ['an offline answer', copy],
  ['the GM’s promise', "I'll play you in at least six of our next ten?"],
  ['the opening draft question', opening.question],
  ['the opening draft answer', opening.reply],
  ['the follow-up draft question', followup.question],
  ['the follow-up draft answer', followup.reply],
])('rewrites a copy of %s before review and permits a shared short question', async (_, line) => {
  const sample = host(line, fresh, 'YES');
  expect(await withVoiceTime(signal => speak(role, signal))).toBe(fresh);
  expect(sample.mock.calls.map(([, opts]) => opts?.modelTier)).toEqual(['default', 'default', 'quick']);
  const [first, retry, review] = sample.mock.calls.map(([prompt]) => JSON.parse(prompt.split('\n').at(-1)!));
  expect(first).toEqual(role);
  expect(retry).toEqual(first);
  expect(review).toEqual({ record: first, line: fresh });
  expect(sample.mock.calls[1]![0]).not.toContain('Was it my skating?');
});

it.each([opening.question, opening.reply, followup.question])('catches a copied interview line before review — %s', async line => {
  const answer = 'I’d turn back and look for my partner.';
  const sample = host(line.toUpperCase(), answer, 'YES');
  expect(await withVoiceTime(signal => speak(interview, signal))).toBe(answer);
  expect(sample.mock.calls.map(([, opts]) => opts?.modelTier)).toEqual(['default', 'default', 'quick']);
});

it('uses a junior goal as private background without repeating it or treating it as a promise', async () => {
  const earlierGoal = { date: '2026-10-01', question: 'What are you working on this fall?',
    reply: 'I want to earn a spot on the penalty kill.' };
  const sample = host(earlierGoal.reply, fresh, 'YES');
  expect(await withVoiceTime(signal => speak({ ...role, earlierGoal }, signal))).toBe(fresh);
  const [writer, retry, review] = sample.mock.calls.map(([prompt]) => {
    expect(prompt).toContain('neither a current preference nor a commitment');
    return JSON.parse(prompt.split('\n').at(-1)!);
  });
  expect(writer.earlierGoal).toEqual(earlierGoal);
  expect(retry).toEqual(writer);
  expect(review).toEqual({ record: writer, line: fresh });
});

it('lets a follow-up qualify the old goal without turning a hypothetical into an event or repeating the answer', async () => {
  const earlierGoal = { date: '2026-10-01', question: 'What are you trying to earn?', reply: 'Power play time.',
    followUp: { date: '2026-11-02', question: 'What if the point is covered?', reply: 'I’d try walking it down the wall first.' } };
  const sample = host(earlierGoal.followUp.reply, fresh, 'YES');
  expect(await withVoiceTime(signal => speak({ ...role, earlierGoal }, signal))).toBe(fresh);
  const [writer, retry, review] = sample.mock.calls.map(([prompt]) => {
    expect(prompt).toContain('A hypothetical play is not evidence it happened');
    return JSON.parse(prompt.split('\n').at(-1)!);
  });
  expect(writer.earlierGoal).toEqual(earlierGoal);
  expect(retry).toEqual(writer);
  expect(review).toEqual({ record: writer, line: fresh });
});

it('allows a request for special teams but no guarantee even with a permissive reviewer', async () => {
  const earlierGoal = { date: '2026-10-01', question: 'What are you working on this fall?',
    reply: 'I want to earn a spot on the penalty kill.' };
  const context = { ...role, earlierGoal };
  const invalid = host('You promised me a spot on the penalty kill.', 'YES');
  expect(await withVoiceTime(signal => speak(context, signal))).toBeUndefined();
  expect(invalid).toHaveBeenCalledTimes(1);
  const question = 'How can I earn time on the penalty kill if I only dress three times?';
  host(question, 'YES');
  expect(await withVoiceTime(signal => speak(context, signal))).toBe(question);
});

it('stops after a second copy and requires approval of a fresh answer', async () => {
  const twice = host(copy, opening.reply, 'YES');
  expect(await withVoiceTime(signal => speak(role, signal))).toBeUndefined();
  expect(twice.mock.calls.map(([, opts]) => opts?.modelTier)).toEqual(['default', 'default']);
  const refused = host(copy, fresh, 'NO');
  expect(await withVoiceTime(signal => speak(role, signal))).toBeUndefined();
  expect(refused.mock.calls.map(([, opts]) => opts?.modelTier)).toEqual(['default', 'default', 'quick']);
});

it('uses the original deadline and never reviews a late rewrite', async () => {
  vi.useFakeTimers();
  const sample = host('YES');
  const delayed = (text: string, ms: number): Sample => async () => {
    await new Promise(resolve => setTimeout(resolve, ms));
    return { text, truncated: false };
  };
  sample.mockImplementationOnce(delayed(copy, WRITING_MS - 1)).mockImplementationOnce(delayed(fresh, 2));
  const pending = withVoiceTime(signal => speak(role, signal));
  await vi.advanceTimersByTimeAsync(WRITING_MS - 1);
  expect(sample).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(1);
  expect(await pending).toBeUndefined();
  await vi.advanceTimersByTimeAsync(1);
  expect(sample).toHaveBeenCalledTimes(2);
});

it('distinguishes the first fixture and the two seasons even with an approving reviewer', async () => {
  const again = { ...role, date: '2028-11-12', event: 'promise-kept',
    facts: { promised: 6, games: 10, dressed: 6, playedOpener: false, openingOpponent: 'Ducks',
      previousPromise: 'broken', previousDressed: 3, previousSeason: '2027-28' } };
  for (const bad of ['Last time I played six of ten.', 'I played three this time.', 'You came through last season.',
    'I played the opener.', 'You promised me the first game.']) {
    const sample = host(bad, 'YES');
    expect(await withVoiceTime(s => speak(again, s)), bad).toBeUndefined();
    expect(sample).toHaveBeenCalledTimes(1);
  }
  for (const good of ['Last time I played three of ten. I played six this time.',
    'I sat the first game. You came through this time.', 'I sat seven of ten last time.']) {
    host(good, 'YES');
    expect(await withVoiceTime(s => speak(again, s)), good).toBe(good);
  }
  const older = { ...again, date: '2030-11-12' };
  const sample = host('Last season I played three of ten.', 'YES');
  expect(await withVoiceTime(s => speak(older, s))).toBeUndefined();
  expect(sample).toHaveBeenCalledTimes(1);
});

it('lets the reviewer distinguish an exposed motive or a dodged follow-up from a factual rejection', async () => {
  for (const [context, flat, reply] of [
    [role, 'My priority is establishing myself and I feel deeply disappointed.', 'What changed after my third game?'],
    [interview, 'I try to do whatever the team needs.', 'If he cuts off my centre I can still go off the glass.'],
    [{ ...role, event: 'coachRequest', speaker: 'Head coach', history: [], draftConversation: undefined,
      facts: { player: 'Pat Bell', accepted: false, incumbent: 'Phil Lake', priorTrialPlay: 'goal', priorTrialOpponent: 'Ducks', priorTrialDate: '2027-04-20' } },
    'I feel a strong need to protect the unit.', 'I remember Bell scoring against the Ducks. I’m keeping Lake in tonight.'],
  ] satisfies [Parameters<typeof speak>[0], string, string][]) {
    const sample = host(flat, 'REWRITE', reply, 'YES');
    expect(await withVoiceTime(s => speak(context, s))).toBe(reply);
    expect(sample.mock.calls.map(([, opts]) => opts?.modelTier)).toEqual(['default', 'quick', 'default', 'quick']);
    const inputs = sample.mock.calls.map(([input]) => input);
    expect(inputs[1]).toContain('REWRITE');
    expect(inputs[2]).toContain(inputs[0]!);
    expect(inputs[2]).not.toContain(flat);
    expect(inputs[3]).toContain(reply);
    const twice = host(flat, 'REWRITE', reply, 'REWRITE');
    expect(await withVoiceTime(s => speak(context, s))).toBeUndefined();
    expect(twice).toHaveBeenCalledTimes(4);
    const denied = host(flat, 'NO', reply, 'YES');
    expect(await withVoiceTime(s => speak(context, s))).toBeUndefined();
    expect(denied).toHaveBeenCalledTimes(2);
  }
});

it('keeps the first ten games, the year between offers and the new run distinct', async () => {
  const again = { ...role, date: '2029-11-02', facts: { ...role.facts, dressed: 5, previousPromise: 'broken',
    previousSeason: '2027-28', previousDressed: 3, interveningSeason: '2028-29', interveningGP: 84 } };
  for (const event of ['promise-made', 'promise-broken']) {
    const context = { ...again, event };
    for (const bad of ['Last season I played three of ten.', 'I got five games last year.',
      'I played 84 last time.', 'I played five two years ago.', 'Two years ago I played 84 games.',
      'I played five games for you last year.', 'I got three games here last season.',
      'I dressed three times in 2028-29.', 'Last year you promised six.', 'I sat three last season.',
      'You came through two seasons ago.', 'You promised me the Avalanche game.', 'I got three games three years ago.']) {
      const sample = host(bad, 'YES');
      expect(await withVoiceTime(s => speak(context, s)), bad).toBeUndefined();
      expect(sample).toHaveBeenCalledTimes(1);
    }
    for (const good of ['Last year I played 84 games. What changed?', 'I got three games two seasons ago.',
      'I dressed 84 times last season.', 'Two years ago, I played three of ten. I played 84 in 2028-29.',
      'I played 84 games for you last year.', 'I got 84 games here last season.',
      'I played three last time. I’m not asking you to hand me anything.']) {
      const sample = host(good, 'YES');
      expect(await withVoiceTime(s => speak(context, s)), good).toBe(good);
      expect(sample.mock.calls[0]![0]).toContain('full regular season');
    }
  }
  const good = 'I got 84 games last season. This time I played five of ten.';
  host(good, 'YES');
  expect(await withVoiceTime(s => speak(again, s))).toBe(good);
  host('I played 84 games this time.', 'YES');
  expect(await withVoiceTime(s => speak(again, s))).toBeUndefined();
});

it.each([
  ['promise-made', 'We didn’t finish that run last year. Am I in against the Ducks?'],
  ['promise-kept', 'Last year we didn’t get through the ten. You kept your word this time.'],
  ['promise-broken', 'We didn’t finish last season’s run. Why did I only get five this time?'],
] as const)('does not turn an unfinished spring into a verdict or a diagnosis — %s', async (event, reply) => {
  const context = { ...role, date: '2029-11-02', event, history: [],
    facts: { promised: 6, games: 10, opponent: 'Ducks', unfinishedSeason: '2028-29',
      ...(event === 'promise-made' ? { gameDate: '2029-11-03' } : { dressed: event === 'promise-kept' ? 6 : 5 }) } };
  for (const bad of ['You broke your promise last year.', 'Last season you kept your word.',
    'You came through in 2028-29.', 'I played three of ten last season.', 'I was injured last year.',
    'You broke your word last spring.', 'Last spring you kept your promise.']) {
    const sample = host(bad, 'YES');
    expect(await withVoiceTime(s => speak(context, s)), bad).toBeUndefined();
    expect(sample).toHaveBeenCalledTimes(1);
  }
  const sample = host(reply, 'YES');
  expect(await withVoiceTime(s => speak(context, s))).toBe(reply);
  const [draft, check] = sample.mock.calls.map(([prompt]) => JSON.parse(prompt.split('\n').at(-1)!));
  expect(draft.facts).toEqual(context.facts);
  expect(check.record).toEqual(draft);

  const earlier = { ...context, facts: { ...context.facts, previousPromise: 'broken',
    previousSeason: '2027-28', previousDressed: 3 } };
  const remembered = 'In 2027-28 I played three of ten. We didn’t finish last year’s run.';
  host(remembered, 'YES');
  expect(await withVoiceTime(s => speak(earlier, s))).toBe(remembered);
  host('You broke your word last season.', 'YES');
  expect(await withVoiceTime(s => speak(earlier, s))).toBeUndefined();
});

it.each([
  ['You broke your word two years in a row.', false],
  ['That’s two straight seasons you’ve let me down.', false],
  ['You’ve missed two promises in a row.', false],
  ['You didn’t keep your word last spring either.', false],
  ['Two years ago you gave me five of ten. Did I do something wrong?', false],
  ['Two years ago you gave me five of ten. This time I got three.', false],
  ['You gave me three of ten again. How do I earn the sixth game?', false],
  ['That’s twice you’ve told me six and come up short. What changed?', true],
  ['Two years ago you gave me three of ten. This time I got five.', true],
  ['You gave me five of ten. What happened to the sixth?', true],
  ['Last spring we ran out of games. This time you came up short.', true],
  ['Can I get two games in a row next time?', true],
] as const)('distinguishes two misses from consecutive misses across an unfinished spring — %s', async (reply, ok) => {
  const second = { ...role, history: [], date: '2029-11-02', facts: { ...role.facts, dressed: 5,
    previousPromise: 'broken', previousSeason: '2027-28', previousDressed: 3, unfinishedSeason: '2028-29' } };
  const sample = host(reply, 'YES');
  expect(await withVoiceTime(s => speak(second, s))).toBe(ok ? reply : undefined);
  expect(sample).toHaveBeenCalledTimes(ok ? 2 : 1);
});

it('allows a player to call out consecutive misses when the two broken promises are a season apart', async () => {
  const second = { ...role, history: [], date: '2029-11-02', facts: { ...role.facts, dressed: 5,
    previousPromise: 'broken', previousSeason: '2028-29', previousDressed: 3 } };
  for (const reply of ['You broke your word two years in a row.', 'You’ve missed two promises in a row.']) {
    host(reply, 'YES');
    expect(await withVoiceTime(s => speak(second, s)), reply).toBe(reply);
  }
});

it('keeps a season total separate from the unfinished run even when it matches this year’s tally', async () => {
  const end = { ...role, date: '2029-11-02', facts: { ...role.facts, dressed: 5,
    previousSeason: '2027-28', previousPromise: 'broken', previousDressed: 3,
    unfinishedSeason: '2028-29', interveningSeason: '2028-29', interveningGP: 5 } };
  const good = 'I played five games last season. I got five of ten this time.';
  host(good, 'YES');
  expect(await withVoiceTime(s => speak(end, s))).toBe(good);
  for (const bad of ['I played five of ten last season.', 'I sat five last season.', 'I played five last time.']) {
    host(bad, 'YES');
    expect(await withVoiceTime(s => speak(end, s)), bad).toBeUndefined();
  }
});

it('lets a player mention his last goal without moving it to a game he sat out', async () => {
  const end = { ...role, facts: { ...role.facts, playedLast: false, opponent: 'Canadiens',
    lastAppearanceOpponent: 'Blackhawks', lastAppearanceGoals: 1, healthyGamesOutSince: 1 } };
  for (const wrong of ['I scored tonight.', 'I dressed for game ten.', 'I played the last game.']) {
    host(wrong, 'YES');
    expect(await withVoiceTime(s => speak(end, s))).toBeUndefined();
  }
  const good = 'I scored against the Blackhawks and I sat tonight. What changed?';
  host(good, 'YES');
  expect(await withVoiceTime(s => speak(end, s))).toBe(good);
});

it.each([
  ['His two shots against Colorado looked good. I’m keeping Lake in.', true],
  ['He played 9:07 against Colorado. I still want Lake.', true],
  ['He had an assist against Colorado. I still prefer Lake.', true],
  ['He scored against Colorado.', false],
  ['Lake had an assist against Colorado.', false],
  ['He had two assists against Colorado.', false],
  ['He had an assist against Utah.', false],
  ['He played 7:09 against Colorado.', false],
  ['He had an assist last night.', false],
  ['You went over my head with Bell before.', false],
  ['You overruled me on this guy.', false],
] as const)('keeps a recent appearance distinct from the coming game and unrelated bench history — %s', async (line, ok) => {
  const record: PrivateLine['context'] = { event: 'coachRequest', date: '2028-10-14', speaker: 'Head coach',
    history: [], manner: [], intent: 'Decline', facts: {
      player: 'Pat Bell', incumbent: 'Phil Lake', accepted: false, gameDate: '2028-10-16', opponent: 'the Utah Mammoth',
      priorBenchExperience: 'GM overrode a refusal', lastShiftDate: '2028-10-11', lastShiftOpponent: 'the Colorado Avalanche',
      lastShiftTOI: '9:07', lastShiftShots: 2, lastShiftGoals: 0, lastShiftAssists: 1, lastShiftGiveaways: 0, lastShiftTakeaways: 0,
    } };
  const sample = host(line, 'YES');
  expect(await withVoiceTime(s => speak(record, s))).toBe(ok ? line : undefined);
  expect(sample).toHaveBeenCalledTimes(ok ? 2 : 1);
});

it('keeps the earlier override separate from the new choice or an unrelated bench memory', async () => {
  const bench = { ...role, event: 'coachRequest', speaker: 'Head coach', history: [], draftConversation: undefined,
    facts: { accepted: false, player: 'Pat Bell', incumbent: 'Phil Lake', priorBenchExperience: 'GM overrode a refusal' } };
  const override = { ...bench, facts: { ...bench.facts, priorOverrideOpponent: 'the Ducks', priorOverrideDate: '2027-04-20' } };
  const line = 'You overruled me last time. I’m keeping Lake in tonight.';
  host(line, 'YES');
  expect(await withVoiceTime(s => speak(bench, s))).toBeUndefined();
  host(line, 'YES');
  expect(await withVoiceTime(s => speak(override, s))).toBe(line);
  for (const wrong of ['I agreed last time against the Ducks.', 'You overruled me last time. I’ll play him.']) {
    host(wrong, 'YES');
    expect(await withVoiceTime(s => speak(override, s))).toBeUndefined();
  }
});

it('keeps two games against the same team apart when weighing an earlier dispute', async () => {
  const record: PrivateLine['context'] = { event: 'coachRequest', date: '2028-10-14', speaker: 'Head coach',
    history: [], manner: [], intent: 'Decline', facts: {
      player: 'Pat Bell', incumbent: 'Phil Lake', accepted: false, gameDate: '2028-10-16', opponent: 'the Utah Mammoth',
      priorOverrideOpponent: 'the New York Rangers', priorOverrideDate: '2028-04-02',
      priorOverrideIceTime: '11:52', priorOverrideShots: 1, priorOverrideGoals: 1,
      lastShiftDate: '2028-10-14', lastShiftOpponent: 'the New York Rangers',
      lastShiftTOI: '9:07', lastShiftShots: 2, lastShiftGoals: 0, lastShiftAssists: 1, lastShiftGiveaways: 0, lastShiftTakeaways: 0,
    } };
  const good = 'He scored against the Rangers last spring. I liked his assist today. Lake stays in.';
  for (const line of [good, 'He scored today.', 'He had two shots last spring.', 'He played 11:52 today.',
    'He had two shots against New Jersey.', 'He had two shots against the New York Islanders.']) {
    host(line, 'YES');
    expect(await withVoiceTime(s => speak(record, s))).toBe(line === good ? good : undefined);
  }
});

it('lets a coach who agreed in spring decline today without rewriting that first decision', async () => {
  const bench = { ...role, event: 'coachRequest', speaker: 'Head coach', history: [], draftConversation: undefined,
    date: '2028-10-07', facts: { accepted: false, player: 'Pat Bell', incumbent: 'Phil Lake' } };
  const trial = { ...bench, facts: { ...bench.facts, priorTrialDate: '2028-03-04', priorTrialOpponent: 'the Ducks', priorTrialPlay: 'assist' } };
  const line = 'I agreed last time. I want Lake tonight.';
  host(line, 'YES');
  expect(await withVoiceTime(s => speak(trial, s))).toBe(line);
  host(line, 'YES');
  expect(await withVoiceTime(s => speak(bench, s))).toBeUndefined();
  host('I said no last time. Lake stays in.', 'YES');
  expect(await withVoiceTime(s => speak(trial, s))).toBeUndefined();
});

it.each(['player', 'incumbent'])('keeps a coach’s cancelled swap separate from tonight’s decision after a trade of the %s', async priorPlanMoved => {
  const playerMoved = 'You traded him before the Utah game. I’ll dress him tonight.';
  const incumbentMoved = 'You traded the guy he was replacing before the Utah game. I’ll dress him tonight.';
  const bench: PrivateLine['context'] = {
    event: 'coachRequest', speaker: 'Head coach', date: '2028-10-08', intent: 'Approve a one-game look.', manner: [],
    facts: { player: 'Pat Bell', incumbent: 'Phil Lake', accepted: true, opponent: 'the Colorado Avalanche',
      gameDate: '2028-10-08', priorPlanDate: '2028-02-28', priorPlanGameDate: '2028-03-02',
      priorPlanOpponent: 'the Utah Mammoth', priorPlanMoved },
    history: [
      { date: '2028-02-28', from: 'GM', text: 'Can you put Bell in for Webb against Utah?' },
      { date: '2028-02-28', from: 'you', text: 'I can give him that spot on the third pair.' },
      { date: '2028-10-08', from: 'GM', text: 'What about Bell in Lake’s spot against Colorado?' },
    ],
  };
  const decline = { ...bench, intent: 'Leave the pair together.', facts: { ...bench.facts, accepted: false } };
  for (const [record, line, ok] of [
    [bench, 'I agreed last time. Let’s give him a look tonight.', true],
    [bench, 'We never got to try that swap against Utah. He’s in tonight.', true],
    [bench, 'I’ll dress him tonight.', true],
    [bench, playerMoved, priorPlanMoved === 'player'],
    [bench, 'You traded Bell before the Utah game. I’ll dress him tonight.', priorPlanMoved === 'player'],
    [bench, 'Pat Bell was dealt before we got that chance. He’s in tonight.', priorPlanMoved === 'player'],
    [bench, 'You traded Lake before the Utah game. I’ll dress him tonight.', false],
    [bench, incumbentMoved, priorPlanMoved === 'incumbent'],
    [decline, 'I agreed last time. I won’t dress him tonight.', true],
    [decline, 'I agreed last time. I’ll dress him tonight.', false],
    [bench, 'I agreed last time. I won’t dress him tonight.', false],
    [bench, 'I refused last time.', false],
    [bench, 'You traded him because I asked.', false],
    [bench, 'You overruled me last time.', false],
    [bench, 'He played well against Utah.', false],
    [bench, 'He had two giveaways against Utah.', false],
    [bench, 'We won that game.', false],
  ] as const) {
    const sample = host(line, 'YES');
    expect(await withVoiceTime(s => speak(record, s)), line).toBe(ok ? line : undefined);
    const calls = sample.mock.calls.map(([prompt]) => JSON.parse(prompt.split('\n').at(-1)!));
    expect(calls, line).toEqual(ok ? [record, { record, line }] : [record]);
  }
});

it.each(['player', 'incumbent', 'unverified'])('reviews the Colorado assist without inventing a Utah trial — %s trade', async moved => {
  const verified = moved !== 'unverified';
  const record: PrivateLine['context'] = {
    event: 'coachReview', speaker: 'Head coach', date: '2028-10-08', intent: 'Review the game.', manner: [],
    facts: { player: 'Pat Bell', opponent: 'the Colorado Avalanche', play: 'assist', assists: 1,
      ...(verified && { priorPlanDate: '2028-02-28', priorPlanGameDate: '2028-03-02',
        priorPlanOpponent: 'the Utah Mammoth', priorPlanMoved: moved }) },
    history: verified ? [
      { date: '2028-10-07', from: 'GM', text: 'Can Bell play in Lake’s spot against Colorado?' },
      { date: '2028-10-07', from: 'you', text: moved === 'player'
        ? 'You traded him before the Utah game. I’ll dress him against Colorado.'
        : 'You traded the guy he was replacing before the Utah game. I’ll dress him against Colorado.' },
    ] : [],
  };
  for (const [line, ok] of [
    ['He played well against Colorado tonight. I liked the pass.', true],
    ['He played well against the Avalanche.', true],
    ['He played well against their top line.', true],
    ['He had one assist tonight.', true],
    ['He had two assists tonight.', false],
    ['He played well against Utah too.', false],
    ['He had an assist against Utah too.', false],
    ['He had an assist against Utah.', false],
    ['He scored against the Mammoth.', false],
    ['He scored last spring.', false],
    ['You traded the incumbent before that Utah game.', moved === 'incumbent'],
    ['You traded Bell before the Utah game. I liked his assist tonight.', moved === 'player'],
    ['You traded Lake before the Utah game.', false],
  ] as const) {
    const sample = host(line, 'YES');
    expect(await withVoiceTime(s => speak(record, s)), line).toBe(ok ? line : undefined);
    expect(sample.mock.calls.map(([prompt]) => JSON.parse(prompt.split('\n').at(-1)!)), line)
      .toEqual(ok ? [record, { record, line }] : [record]);
  }
});

function overrideRecord(verified: boolean): PrivateLine['context'] {
  return {
    event: 'coachOverride', speaker: 'Head coach', date: '2028-10-08', intent: 'Object to the lineup change.', manner: [],
    facts: { player: 'Pat Bell', incumbent: 'Phil Lake', requestedPosition: 'LD', opponent: 'the Colorado Avalanche',
      ...(verified && { priorPlanDate: '2028-02-28', priorPlanGameDate: '2028-03-02',
        priorPlanOpponent: 'the Utah Mammoth', priorPlanMoved: 'incumbent' }) },
    history: verified ? [
      { date: '2028-10-07', from: 'GM', text: 'Can Bell play in Lake’s spot against Colorado?' },
      { date: '2028-10-07', from: 'you', text: 'We missed the chance in Utah. I’m keeping this pair together.' },
    ] : [],
  };
}

async function checkObjection(record: PrivateLine['context'], line: string, ok: boolean) {
  const sample = host(line, 'YES');
  expect(await withVoiceTime(s => speak(record, s)), record.facts.priorPlanDate ? 'verified plan' : 'missing plan')
    .toBe(ok ? line : undefined);
  expect(sample.mock.calls.map(([prompt]) => JSON.parse(prompt.split('\n').at(-1)!)))
    .toEqual(ok ? [record, { record, line }] : [record]);
}

// Older saves prove who chose this spot, but hold no performance record.
it.each([
  ['I wanted Lake there. You put Bell in his spot.', true, true],
  ['You overruled me against Colorado. Who picks the pair next time?', true, true],
  ['I approved that swap against Utah. You overruled me tonight.', true, false],
  ['I agreed tonight. Bell was my choice.', false, false],
  ['You overruled me against Utah.', false, false],
  ['I said no last time. You went over my head again.', false, false],
  ['You traded Lake before the Utah game.', false, false],
  ['Lake sat tonight.', false, false],
  ['Lake played tonight too.', false, false],
  ['You scratched Lake.', false, false],
  ['Bell scored tonight.', false, false],
  ['Bell played well tonight.', false, false],
  ['He had an assist against Utah.', false, false],
  ['You promised Bell six games.', false, false],
] as const)('keeps the coach’s objection within the bench record — %s', async (line, supported, missing) => {
  await checkObjection(overrideRecord(true), line, supported);
  await checkObjection(overrideRecord(false), line, missing);
});

it.each([
  ['Bell had an assist tonight. I still wanted Lake in that spot.', true],
  ['Lake played tonight too. I wanted him on that pair.', true],
  ['You gave Bell a shot. Lake played too.', true],
  ['Bell played 10:04 tonight. I still wanted Lake there.', true],
  ['Bell played 04:10 tonight.', false],
  ['Lake had an assist tonight.', false],
  ['Bell played well tonight. That was still your call.', true],
  ['Bell scored tonight.', false],
  ['Bell had two assists tonight.', false],
  ['Lake sat tonight.', false],
  ['He had an assist against Utah.', false],
] as const)('allows only the current game’s evidence after the GM overrules the coach — %s', async (line, ok) => {
  for (const verified of [true, false]) {
    const record = overrideRecord(verified);
    Object.assign(record.facts, { goals: 0, assists: 1, shots: 2, giveaways: 1, takeaways: 0, iceTime: '10:04', incumbentPlayed: true });
    await checkObjection(record, line, ok);
  }
});

it('allows tonight’s trial against the very opponent the cancelled swap was scheduled for', async () => {
  const record: PrivateLine['context'] = {
    event: 'coachReview', speaker: 'Head coach', date: '2028-10-08', intent: 'Review the game.', manner: [],
    facts: { player: 'Pat Bell', opponent: 'the Utah Mammoth', play: 'assist', assists: 1,
      priorPlanDate: '2028-02-28', priorPlanGameDate: '2028-03-02', priorPlanOpponent: 'the Utah Mammoth', priorPlanMoved: 'player' },
    history: [
      { date: '2028-10-07', from: 'GM', text: 'Can Bell play in Lake’s spot against Utah?' },
      { date: '2028-10-07', from: 'you', text: 'I’ll dress him tomorrow.' },
    ],
  };
  const line = 'He played well against Utah tonight. I liked his pass.';
  host(line, 'YES');
  expect(await withVoiceTime(s => speak(record, s))).toBe(line);
  host('He had an assist against Utah too.', 'YES');
  expect(await withVoiceTime(s => speak(record, s))).toBeUndefined();
});

it('lets a player distinguish a kept chance from a later miss against familiar opponents', async () => {
  const second = { ...role, date: '2029-11-23', facts: { ...role.facts, dressed: 5,
    previousPromise: 'kept', previousDressed: 6, previousSeason: '2028-29', gamesBeforeFirstAppearance: 4,
    lastAppearanceOpponent: 'Ducks', lastAppearanceGame: 9, lastAppearanceDate: '2029-11-20',
    lastAppearanceGoals: 1, playedLast: false, healthyGamesOutSince: 1, opponent: 'Ducks' } };
  for (const bad of ['I scored against the Ducks tonight.', 'Tonight I dressed against the Ducks.',
    'I scored in game ten.', 'My last game was game eight.', 'I last played in game seven.',
    'You broke your word again.', 'That’s twice now you’ve told me six and come up short.',
    'This is the second time you’ve missed.', 'You broke your promise last year.']) {
    const sample = host(bad, 'YES');
    expect(await withVoiceTime(s => speak(second, s)), bad).toBeUndefined();
    expect(sample).toHaveBeenCalledTimes(1);
  }
  for (const good of ['I scored against the Ducks and sat tonight. What changed?',
    'My last game was game nine. Why sit me?', 'You kept me out tonight. Why?',
    'You kept your word last time. I got five this time.', 'Why me?', 'Can I get another look?']) {
    host(good, 'YES');
    expect(await withVoiceTime(s => speak(second, s)), good).toBe(good);
  }
  const twice = { ...second, facts: { ...second.facts, previousPromise: 'broken', previousDressed: 5 } };
  host('You broke your word again.', 'YES');
  expect(await withVoiceTime(s => speak(twice, s))).toBe('You broke your word again.');
});

it('keeps a goalie on the original game when answering about tape weeks later', async () => {
  const clip = { ...interview, speaker: { ...interview.speaker, position: 'G', catches: 'left' },
    speakingDate: '2026-12-02', latestGameStillCurrent: false, history: [],
    games: [{ date: '2026-10-29', opponent: 'Sodertalje', away: true, shotsAgainst: 25, goalsAgainst: 6 }] };
  for (const bad of ['I made 19 saves last night.', 'I made 19 saves yesterday.', 'I made 19 saves in my last game.',
    'My last start was against Sodertalje.', 'I made 27 saves that game.']) {
    const sample = host(bad, 'YES');
    expect(await withVoiceTime(s => speak(clip, s)), bad).toBeUndefined();
    expect(sample).toHaveBeenCalledTimes(1);
  }
  const good = 'I made 19 saves that game. I’d work on my angles.';
  const sample = host(good, 'YES');
  expect(await withVoiceTime(s => speak(clip, s))).toBe(good);
  const [draft, review] = sample.mock.calls.map(([p]) => JSON.parse(p.split('\n').at(-1)!));
  expect(review.record).toEqual(draft);
  expect(draft).toMatchObject({ latestGameStillCurrent: false, speakingDate: clip.speakingDate });
  const fresh = { ...clip, speakingDate: '2026-10-30', latestGameStillCurrent: true };
  const reply = 'I made 19 saves last night.';
  host(reply, 'YES');
  expect(await withVoiceTime(s => speak(fresh, s))).toBe(reply);
});

it.each([
  ['2027-12-10', 'Am I in tonight?', false],
  ['2027-12-10', 'Am I playing tomorrow?', false],
  ['2027-12-10', 'Am I in against the Ducks?', true],
  ['2027-12-10', 'Can we talk tonight?', true],
  ['2027-12-11', 'Am I playing tomorrow?', true],
  ['2027-12-12', 'Am I in tonight?', true],
  ['2027-12-12', 'You promised me tonight.', false],
] as const)('checks the first game of a new promise against the date of the offer — %s, %s', async (date, reply, ok) => {
  const offer = { ...role, date, event: 'promise-made', intent: 'Ask about the first game',
    facts: { promised: 6, games: 10, opponent: 'Ducks', gameDate: '2027-12-12' },
    history: [{ ...role.history[0]!, date }] };
  const sample = host(reply, 'YES');
  expect(await withVoiceTime(s => speak(offer, s))).toBe(ok ? reply : undefined);
  expect(sample).toHaveBeenCalledTimes(ok ? 2 : 1);
});

it.each(['promise-made', 'promise-broken'] as const)('uses an undated verdict without inventing a year or a tally on %s', async event => {
  const context = { ...role, event, history: [], facts: { promised: 6, games: 10, previousPromise: 'kept',
    ...(event === 'promise-made' ? { recentGames: 10, recentDressed: 2 } : { dressed: 3 }) } };
  for (const claim of ['I played six of ten last time.', 'Last year I played six games.',
    'You kept your promise last year.', 'You broke your word last time.']) {
    const sample = host(claim, 'YES');
    expect(await withVoiceTime(s => speak(context, s)), claim).toBeUndefined();
    expect(sample).toHaveBeenCalledTimes(1);
  }
  const reply = event === 'promise-made' ? 'You came through last time. I got two of the last ten.'
    : 'You kept your word last time. I got three this time.';
  const sample = host(reply, 'YES');
  expect(await withVoiceTime(s => speak(context, s))).toBe(reply);
  expect(sample.mock.calls[0]![0]).toContain('Only the outcome of that promise is known');
});

it.each([
  ['You came up short last time. How is this any different?', false],
  ['You let me down last time. What changed?', false],
  ['I played six of ten. Are we doing that again?', false],
  ['I sat four of ten.', false],
  ['I played two of six.', false],
  ['You came through last time. I played two of ten.', true],
  ['I sat eight of ten.', true],
  ['If I played six of ten, could I stay up?', true],
] as const)('separates short spring credit from recent ice and a new offer — %s', async (reply, ok) => {
  const offer = { ...role, event: 'promise-made', intent: 'Ask about the first game', history: [],
    facts: { promised: 6, games: 10, opponent: 'Ducks', previousPromise: 'kept', recentGames: 10, recentDressed: 2 } };
  const sample = host(reply, 'YES');
  expect(await withVoiceTime(s => speak(offer, s))).toBe(ok ? reply : undefined);
  expect(sample).toHaveBeenCalledTimes(ok ? 2 : 1);
});

it('does not lend this run’s streak to a previous promise with no game sheets', async () => {
  const settled = { ...role, history: [], facts: { ...role.facts, previousPromise: 'kept', longestRunDressed: 3 } };
  for (const [reply, ok] of [
    ['Last time I played three straight. What happened?', false],
    ['I played three straight last time.', false],
    ['You came through last time. I played three straight this time.', true],
  ] as const) {
    const sample = host(reply, 'YES');
    expect(await withVoiceTime(s => speak(settled, s)), reply).toBe(ok ? reply : undefined);
    expect(sample).toHaveBeenCalledTimes(ok ? 2 : 1);
  }
});

it('keeps recent usage separate from the six games now on offer', async () => {
  const offer = { ...role, event: 'promise-made', intent: 'Ask about the first game', history: [],
    facts: { promised: 6, games: 10, opponent: 'Ducks', gameDate: '2027-12-12', recentGames: 10, recentDressed: 2 } };
  for (const [reply, ok] of [
    ['I got two of the last ten.', true],
    ['I got six of the last ten.', false],
    ['I got two of the last six.', false],
    ['Can I get six of the next ten?', true],
  ] as const) {
    const sample = host(reply, 'YES');
    expect(await withVoiceTime(s => speak(offer, s)), reply).toBe(ok ? reply : undefined);
    expect(sample).toHaveBeenCalledTimes(ok ? 2 : 1);
  }
  const early = { ...offer, facts: { ...offer.facts, recentGames: 3, recentDressed: 1 } };
  const good = 'I got one of the last three. Am I in against the Ducks?';
  host(good, 'YES');
  expect(await withVoiceTime(s => speak(early, s))).toBe(good);
  host('I got one of the last ten.', 'YES');
  expect(await withVoiceTime(s => speak(early, s))).toBeUndefined();
});

it.each([true, false])('keeps the last game separate from a request for the rematch, dressed %s', async recentPlayedLast => {
  const offer = { ...role, event: 'promise-made', intent: 'Ask about the first game', history: [],
    facts: { promised: 6, games: 10, opponent: 'Ducks', gameDate: '2027-12-11', recentGames: 10, recentDressed: 2,
      recentLastOpponent: 'Ducks', recentLastDate: '2027-12-09', recentPlayedLast } };
  for (const [reply, ok] of [
    ['I sat out the last game.', !recentPlayedLast],
    ['I played the last game.', recentPlayedLast],
    ['I was scratched last night.', !recentPlayedLast],
    ['I played tonight.', false],
    ['Am I playing against the Ducks tomorrow?', true],
    ['I got two of the last ten. Am I playing tomorrow?', true],
  ] as const) {
    const sample = host(reply, 'YES');
    expect(await withVoiceTime(s => speak(offer, s)), reply).toBe(ok ? reply : undefined);
    expect(sample).toHaveBeenCalledTimes(ok ? 2 : 1);
  }
});

it('allows a postgame reply to distinguish tonight from tomorrow’s lineup', async () => {
  const offer = { ...role, event: 'promise-made', date: '2027-10-14', history: [],
    facts: { promised: 6, games: 10, opponent: 'Jets', gameDate: '2027-10-15', recentGames: 4, recentDressed: 1,
      recentLastOpponent: 'Avalanche', recentLastDate: '2027-10-14', recentPlayedLast: false } };
  const reply = 'I was scratched tonight. Am I in tomorrow?';
  host(reply, 'YES');
  expect(await withVoiceTime(s => speak(offer, s))).toBe(reply);
  for (const bad of ['I played tonight.', 'I was scratched last night.', 'I sat tonight. Am I in tonight?']) {
    host(bad, 'YES');
    expect(await withVoiceTime(s => speak(offer, s)), bad).toBeUndefined();
  }
});

it('distinguishes asking a coach on a day off from asking on game day', async () => {
  const bench = { ...role, event: 'coachRequest', speaker: 'Head coach', history: [], draftConversation: undefined,
    facts: { accepted: true, player: 'Pat Bell', incumbent: 'Phil Lake', opponent: 'Ducks', gameDate: '2027-12-12' } };
  for (const [date, reply, ok] of [
    ['2027-12-10', 'I’ll give him a look tonight.', false],
    ['2027-12-10', 'He’s in tomorrow.', false],
    ['2027-12-10', 'I’ll give him a look against the Ducks.', true],
    ['2027-12-11', 'He’s in tomorrow.', true],
    ['2027-12-12', 'He’s in tonight.', true],
  ] as const) {
    host(reply, 'YES');
    expect(await withVoiceTime(s => speak({ ...bench, date }, s))).toBe(ok ? reply : undefined);
  }
});

it('distinguishes tonight’s outing from the next lineup in a back-to-back', async () => {
  const bench: PrivateLine['context'] = {
    event: 'coachRequest', speaker: 'Head coach', date: '2027-11-11', history: [], manner: [], intent: 'Approve',
    facts: { accepted: true, player: 'Joel Lindgren', incumbent: 'Andre Lee', gameDate: '2027-11-12',
      opponent: 'the Seattle Kraken', lastShiftDate: '2027-11-11', lastShiftOpponent: 'the Philadelphia Flyers',
      lastShiftTOI: '7:27', lastShiftGiveaways: 1, lastShiftTakeaways: 0, lastShiftShots: 1, lastShiftGoals: 0, lastShiftAssists: 0 },
  };
  const full = 'That giveaway against the Flyers tonight worried me. I’ll give him a shot against Seattle tomorrow.';
  for (const reply of [full, full.replace('tomorrow', 'tonight'), full.replace('Seattle', 'Philadelphia'),
    full.replace('Flyers', 'Kraken'), full.replace('tonight', 'last night'), full.replace('giveaway', 'assist')]) {
    host(reply, 'YES');
    expect(await withVoiceTime(s => speak(bench, s))).toBe(reply === full ? full : undefined);
  }
});

it('dates the review to the game even when the request was earlier', async () => {
  const review = { ...role, event: 'coachReview', speaker: 'Head coach', draftConversation: undefined,
    history: [{ from: 'GM', date: '2027-12-08', text: 'Can you give Pat a game?' }],
    facts: { player: 'Pat Bell', opponent: 'Ducks', play: 'giveaways', giveaways: 2 } };
  const wrong = 'I want him to clean up those two giveaways from last night.';
  const sample = host(wrong, 'YES');
  expect(await withVoiceTime(s => speak(review, s))).toBeUndefined();
  expect(sample).toHaveBeenCalledTimes(1);
  const right = 'He had two giveaways tonight. Can we look at those?';
  host(right, 'YES');
  expect(await withVoiceTime(s => speak(review, s))).toBe(right);
  const asked = { ...review, history: [{ ...review.history[0]!, date: '2027-12-09' }] };
  const callback = 'You asked me yesterday. Those two giveaways tonight worry me.';
  host(callback, 'YES');
  expect(await withVoiceTime(s => speak(asked, s))).toBe(callback);
  host(wrong, 'YES');
  expect(await withVoiceTime(s => speak(asked, s))).toBeUndefined();
});

it.each([
  ['Two years ago I played the first three. This time I sat the first four.', true],
  ['Two years ago I played the first four. This time I sat the first three.', false],
  ['Two years ago I sat the first four.', false],
  ['Two years ago I sat the last seven.', true],
  ['Two years ago I played three straight. This time I played five straight.', true],
  ['Two years ago I played five straight.', false],
  ['Two years ago I played the last three.', false],
  ['Two years ago I got into the first four.', false],
  ['Two years ago I sat the last one.', true],
  ['Two years ago I sat the last eight.', false],
  ['This time I sat the last seven.', false],
] as const)('keeps prior usage separate from this run — %s', async (reply, ok) => {
  const context = { ...role, history: [], date: '2029-11-02',
    priorUsage: { openingRunDressed: 3, longestRunDressed: 3, gamesBeforeFirstAppearance: 0, healthyGamesOutSince: 7 },
    facts: { ...role.facts, previousSeason: '2027-28', previousDressed: 3, previousPromise: 'broken',
      dressed: 5, openingRunDressed: 0, longestRunDressed: 5, gamesBeforeFirstAppearance: 4, healthyGamesOutSince: 1 } };
  const sample = host(reply, 'YES');
  expect(await withVoiceTime(s => speak(context, s))).toBe(ok ? reply : undefined);
  expect(sample).toHaveBeenCalledTimes(ok ? 2 : 1);
});

it.each([3, 5])('only allows a repeated five of ten when the earlier count matches — was %i', async previousDressed => {
  const context = { ...role, history: [], date: '2029-11-02', facts: { ...role.facts,
    previousSeason: '2027-28', previousDressed, previousPromise: 'broken', dressed: 5 } };
  const reply = 'You gave me five of ten again.';
  const sample = host(reply, 'YES');
  expect(await withVoiceTime(s => speak(context, s))).toBe(previousDressed === 5 ? reply : undefined);
  expect(sample).toHaveBeenCalledTimes(previousDressed === 5 ? 2 : 1);
});

const quiet = {
  ...role, date: '2029-11-02', silentKept: true,
  history: [
    { date: '2028-10-08', from: 'GM', text: 'You’ll get six of our next ten.' },
    { date: '2028-10-08', from: 'you', text: 'Can I get a chance against the Jets?' },
  ],
  priorUsage: { openingRunDressed: 0, longestRunDressed: 6, gamesBeforeFirstAppearance: 4, healthyGamesOutSince: 0 },
  facts: { ...role.facts, dressed: 5, openingRunDressed: 2, longestRunDressed: 3, gamesBeforeFirstAppearance: 0,
    playedOpener: true, playedLast: false, lastAppearanceGame: 9, healthyGamesOutSince: 1,
    previousPromise: 'kept', previousSeason: '2028-29', previousDressed: 6 },
};

it.each(['promise-made', 'promise-broken'])('grounds a return to this GM separately from the earlier six games — %s', async event => {
  const offer = { opponent: 'Ducks', games: 10, promised: 6, previousPromise: 'kept', previousSeason: '2028-29', previousDressed: 6 };
  for (const back of [true, false]) {
    const context = {
      ...quiet, event, intent: event === 'promise-made' ? 'Ask about the next game' : quiet.intent,
      facts: { ...(event === 'promise-made' ? offer : quiet.facts), ...(back && { returnedSincePromise: true }) },
    };
    // A real earlier commitment can survive even when the moves cannot be verified.
    for (const [line, allowed] of [
      ['You traded me away and brought me back. Last year I played six straight.', back],
      ['You traded for me again. What changed?', back],
      ['Now that I’m back with this team, where do I fit?', back],
      ['I asked you to trade me.', false],
      ['You traded me because I complained.', false],
      ['The other GM promised me six games.', false],
      ['You promised to bring me back.', false],
      ['I played five games for my other team.', false],
      ['Are you thinking about trading me?', true],
      ['Last year I played six straight. Where do I fit now?', true],
      ['What do you need from me?', true],
    ] as const) {
      const sample = host(line, 'YES');
      expect(await withVoiceTime(s => speak(context, s)), line).toBe(allowed ? line : undefined);
      expect(sample, line).toHaveBeenCalledTimes(allowed ? 2 : 1);
      for (const [prompt] of sample.mock.calls) {
        const payload = JSON.parse(prompt.split('\n').at(-1)!);
        expect(payload.record ?? payload).toEqual(context);
      }
    }
  }
});

it('lets both voices see the original ask and the six appearances without inventing a settlement reply', async () => {
  const line = 'I asked for a chance last year and you came through. Why did I sit tonight?';
  const sample = host(line, 'YES');
  expect(await withVoiceTime(s => speak(quiet, s))).toBe(line);
  expect(sample).toHaveBeenCalledTimes(2);
  for (const [prompt] of sample.mock.calls) {
    const lines = prompt.split('\n');
    const payload = JSON.parse(lines.pop()!);
    expect(payload.record ?? payload).toEqual(quiet);
    expect(lines.join('\n')).toMatch(/(?:did not|didn['’]t|never) (?:reply|respond|answer).*?(?:earlier|previous|last) (?:run|promise|commitment)/i);
  }
});

it('distinguishes six in a row from six scattered appearances without filling gaps', async () => {
  // Both 1100110011 and 1101010011 fit these four counts. The fifth game differs.
  const scattered = { ...quiet, priorUsage: {
    openingRunDressed: 2, longestRunDressed: 2, gamesBeforeFirstAppearance: 0, healthyGamesOutSince: 0,
  } };
  for (const [line, straight, split] of [
    ['I played six straight last season.', true, false],
    ['Last season I played the last six.', true, false],
    ['I played the first two last season.', false, true],
    ['I played game five last year.', true, false],
    ['I sat game five last year.', false, false],
    ['Last year I dressed for game ten.', true, true],
    ['Last season I played six of ten.', true, true],
  ] as const) {
    for (const [record, ok] of [[quiet, straight], [scattered, split]] as const) {
      host(line, 'YES');
      expect(await withVoiceTime(s => speak(record, s)), line).toBe(ok ? line : undefined);
    }
  }
});

it('does not reconstruct individual games from a tally in a legacy save', async () => {
  const { priorUsage, silentKept, ...legacy } = quiet;
  for (const line of ['Last season I played game ten.', 'I sat the opener last year.']) {
    host(line, 'YES');
    expect(await withVoiceTime(s => speak(legacy, s))).toBeUndefined();
  }
});

it.each([
  ['I thanked you last time. What changed?', false],
  ['I complained after the last run. I’m asking again.', false],
  ['We spoke after game ten last year.', false],
  ['You told me when that run ended.', false],
  ['You explained why I sat last year. What about now?', false],
  ['Last time I played the last six. This time I sat the last one.', true],
  ['Last year I played game ten.', true],
  ['Last year I sat game ten.', false],
  ['I was scratched for game ten last season.', false],
  ['Last year I played the opener.', false],
  ['I played game one last time.', false],
  ['Last year my last game was game nine.', false],
  ['Last season I sat the final game.', false],
  ['Last year I sat game nine.', false],
  ['Last year I sat the opener.', true],
  ['Last season my last game was game ten.', true],
  ['I played game ten last season but sat tonight.', true],
  ['I scored in game ten last season.', false],
  ['Last year I had an assist in game ten.', false],
  ['I played game ten last season. Would a goal tonight have helped?', true],
  ['Last year I played the last seven.', false],
  ['Last year you came through after I sat the first four.', true],
  ['Last year I played six straight. Why stop at five this time?', true],
  ['Thanks for giving me that run last year. What happened this time?', true],
  ['I appreciate those six games last year. Can we talk about this year?', true],
  ['Can you explain why I sat tonight?', true],
] as const)('distinguishes a quiet success from a conversation about it — %s', async (line, ok) => {
  const sample = host(line, 'YES');
  expect(await withVoiceTime(s => speak(quiet, s))).toBe(ok ? line : undefined);
  expect(sample).toHaveBeenCalledTimes(ok ? 2 : 1);
});
