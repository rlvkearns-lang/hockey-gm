import { beforeAll, expect, it, vi } from 'vitest';
import { loadFromJson, markRead, newLeague, saveToJson, say, TUNING, type LeagueState, type Message } from '@hockey/league';
import { emptyTalk } from '@hockey/league/src/talk';
import { addDays } from '@hockey/league/src/util';
import { privateLines, speak } from './people-voice';
import { forgetAsked, type Sample } from './ai-voice';
import { FILE } from './ui/test-rig';

let initial: LeagueState;
beforeAll(() => { initial = { ...newLeague(FILE, 'VAN', 7), talk: emptyTalk() }; });

const subject = { who: 'coach:VAN', kind: 'role', prospect: { id: 'p2027-6', name: 'Blake Porter' } } as const;
const player = subject.prospect.name, opponent = 'the Colorado Avalanche', incumbent = 'Paul Cotter';
const question = 'Could you give Porter a look in Cotter’s spot?';
const answer = (yes: boolean) => yes ? 'I’ll try Porter there.' : 'I’m sticking with Cotter.';

it('lets a coach cite the actual turnovers from the earlier trial even if the unit has different numbers', async () => {
  const night = '2028-03-04', today = '2028-10-07';
  function reviewed(play: string, stats: NonNullable<Message['voice']>['facts']) {
    const spring = say({ ...initial, season: '2027-28', start: night, day: 0 }, {
      ...subject, from: 'them', text: 'He struggled with the puck.', voice: {
        event: 'coachReview', intent: 'Review his trial', facts: { player, opponent, play, ...stats },
      },
    });
    const fall = say({ ...markRead(spring, subject.who), season: '2028-29', start: today }, {
      ...subject, from: 'them', text: answer(true), voice: {
        event: 'coachRequest', intent: 'Approve a new look', facts: { player, incumbent, accepted: true,
          priorTrialDate: night, priorTrialOpponent: opponent, priorTrialPlay: play, recentFiveOnFiveGames: 5, priorTrialGoals: 99,
          opponent: 'the New Jersey Devils' },
      },
    });
    return privateLines(loadFromJson(saveToJson(fall)), subject.who)[0]!.context;
  }
  const request = (count?: number) => reviewed('giveaways', count === undefined ? {} : { giveaways: count, takeaways: 0 });
  const facts = request(3);
  expect(facts.facts).not.toHaveProperty('priorTrialGoals');
  const points = reviewed('goal', { goals: 1, assists: 2, giveaways: 6 });
  expect(points.facts).toMatchObject({ priorTrialGoals: 1, priorTrialAssists: 2 });
  expect(points.facts).not.toHaveProperty('priorTrialGiveaways');
  const block = { shooter: 'Morgan Smith', situation: 'in overtime' };
  expect(reviewed('block', block).facts).toMatchObject({ priorTrialShooter: block.shooter, priorTrialSituation: block.situation });
  expect(reviewed('block', { ...block, situation: 'unknown' }).facts).not.toHaveProperty('priorTrialShooter');
  expect(reviewed('assist', { assists: 1, ...block }).facts).not.toHaveProperty('priorTrialShooter');
  expect(facts.facts.priorTrialGiveaways).toBe(3);
  expect(request().facts).not.toHaveProperty('priorTrialGiveaways');
  expect(request(1).facts).not.toHaveProperty('priorTrialGiveaways');
  try {
    for (const [line, ok] of [
      ['I remember his 3 giveaways. I’ll give him another look.', true],
      ['Those five giveaways still bother me. He’s in.', false],
      ['He had three assists. I’ll play him.', false],
    ] as const) {
      const sample: Sample = async prompt => ({ text: prompt.startsWith('Write only') ? line : 'YES', truncated: false });
      vi.stubGlobal('claude', { use: async () => sample });
      expect(await speak(facts, new AbortController().signal), line).toBe(ok ? line : undefined);
    }
  } finally { vi.unstubAllGlobals(); forgetAsked(); }
});

it('keeps the turnovers recalled in an approval separate from tonight’s shots and giveaways after reload', async () => {
  const night = '2028-03-04', today = '2028-10-07', gameDate = '2028-10-08';
  const next = 'the New Jersey Devils', approval = 'I remember his three giveaways. I’ll give him another look.';
  let st = say({ ...initial, season: '2027-28', start: night, day: 0 }, {
    ...subject, from: 'them', text: 'He struggled with the puck.', voice: { event: 'coachReview',
      facts: { player, opponent, play: 'giveaways', giveaways: 3, takeaways: 0 }, intent: 'Review his trial' },
  });
  st = say({ ...markRead(st, subject.who), season: '2028-29', start: today }, { ...subject, from: 'me', text: question });
  st = say(st, { ...subject, from: 'them', text: answer(true), ai: approval, voice: { event: 'coachRequest',
    facts: { player, incumbent, opponent: next, accepted: true, gameDate,
      priorTrialDate: night, priorTrialOpponent: opponent, priorTrialPlay: 'giveaways' }, intent: 'Approve a new look' } });
  st = say({ ...markRead(st, subject.who), day: 1 }, { ...subject, from: 'them', text: 'About tonight.', voice: {
    event: 'coachReview', facts: { player, opponent: next, play: 'giveaways', giveaways: 2, takeaways: 0, shots: 3 },
    intent: 'Review his puck management' } });
  const context = privateLines(loadFromJson(saveToJson(st)), subject.who)[0]!.context;
  expect(context).toMatchObject({ event: 'coachReview', date: gameDate, facts: { giveaways: 2, shots: 3 } });
  expect(context.history).toContainEqual({ date: today, from: 'you', text: approval });
  try {
    for (const [line, ok] of [
      ['His three giveaways tonight bother me.', false],
      ['Those 3 giveaways tonight bother me.', false],
      ['His two giveaways tonight bother me.', true],
      ['Those three shots were good. I still worry about the puck.', true],
      ['I gave him another look. He had two giveaways tonight.', true],
    ] as const) {
      const sample: Sample = async prompt => ({ text: prompt.startsWith('Write only') ? line : 'YES', truncated: false });
      vi.stubGlobal('claude', { use: async () => sample });
      expect(await speak(context, new AbortController().signal), line).toBe(ok ? line : undefined);
    }
  } finally { vi.unstubAllGlobals(); forgetAsked(); }
});

type Request = {
  accepted: boolean; opponent?: string; game?: number | null; incumbent?: string; requestedPosition?: string;
  missing?: 'question' | 'answer' | 'reply text';
};
function history(event: 'coachReview' | 'coachOverride', ...requests: Request[]) {
  let st = initial;
  for (const { game = 3, missing, ...request } of requests) {
    const facts = { player, opponent, incumbent, requestedPosition: 'C', ...request,
      ...(game === null ? {} : { gameDate: addDays(initial.start, game) }) };
    if (missing === 'answer') st = { ...st, day: 3 };
    if (missing !== 'question') st = say(st, { ...subject, from: 'me', text: question });
    if (missing === 'answer') continue;
    st = say(st, { ...subject, from: 'them', text: missing === 'reply text' ? ' ' : answer(request.accepted),
      voice: { event: 'coachRequest', facts, intent: request.accepted ? 'Agree' : 'Decline' } });
  }
  const voice: NonNullable<Message['voice']> = event === 'coachReview'
    ? { event, facts: { player, opponent, play: 'assist', assists: 1 }, intent: 'Review the assist' }
    : { event, facts: { player, opponent, incumbent, requestedPosition: 'C' }, intent: 'Question the override' };
  st = say({ ...markRead(st, subject.who), day: 3 }, { ...subject, from: 'them', text: 'About that game.', voice });
  const lines = privateLines(loadFromJson(saveToJson(st)), subject.who);
  expect(lines).toHaveLength(1);
  expect(lines[0]!.context).toMatchObject(voice);
  return lines[0]!.context.history;
}

for (const event of ['coachReview', 'coachOverride'] as const) {
  const accepted = event === 'coachReview';
  it(`keeps the GM question and matching decision together for ${event} after reload`, () => {
    const pair = [{ date: initial.start, from: 'GM', text: question }, { date: initial.start, from: 'you', text: answer(accepted) }];
    expect(history(event, { accepted })).toEqual(pair);
    expect(history(event, { accepted, game: null })).toEqual(pair);
  });

  it(`keeps ${event} without a contradictory, unrelated or ambiguous exchange`, () => {
    expect(history(event, { accepted: !accepted })).toEqual([]);
    expect(history(event, { accepted: !accepted, game: null })).toEqual([]);
    expect(history(event, { accepted, game: 5 })).toEqual([]);
    expect(history(event, { accepted, opponent: 'the Anaheim Ducks' })).toEqual([]);
    expect(history(event, { accepted }, { accepted })).toEqual([]);
    if (!accepted) {
      expect(history(event, { accepted, incumbent: 'Another veteran' })).toEqual([]);
      expect(history(event, { accepted, requestedPosition: 'LW' })).toEqual([]);
    }
  });

  it(`withholds both halves of an incomplete exchange before ${event}`, () => {
    expect(history(event, { accepted, missing: 'question' })).toEqual([]);
    expect(history(event, { accepted, missing: 'answer' })).toEqual([]);
    expect(history(event, { accepted, missing: 'reply text' })).toEqual([]);
  });
}

it('recalls the March refusal separately from the override when asked again in October', () => {
  const priorRefusalDate = '2028-03-02', priorOverrideDate = '2028-03-04', today = '2028-10-07';
  const objection = 'You put Porter there after I said I wanted Cotter.';
  const again = 'Can we try Porter against New Jersey?';
  const spot = { player, opponent, incumbent, requestedPosition: 'C' };
  let st = say({ ...initial, season: '2027-28', start: priorRefusalDate, day: 0 },
    { ...subject, from: 'me', text: question });
  st = say(st, { ...subject, from: 'them', text: answer(false), voice: { event: 'coachRequest',
    facts: { ...spot, accepted: false, gameDate: priorOverrideDate }, intent: 'Keep Cotter in' } });
  st = say({ ...st, day: 2 }, { ...subject, from: 'them', text: objection, voice: {
    event: 'coachOverride', facts: spot, intent: 'Question the override' } });
  const october = say({ ...markRead(st, subject.who), season: '2028-29', start: today, day: 0 },
    { ...subject, from: 'me', text: again });
  function recalled(variant: 'dated' | 'legacy' | 'missing question') {
    const current = say(october, { ...subject, from: 'them', text: answer(true), voice: {
      event: 'coachRequest', intent: 'Agree', facts: { ...spot, opponent: 'the New Jersey Devils', accepted: true,
        gameDate: '2028-10-09', priorOverrideDate, priorOverrideOpponent: opponent,
        ...(variant === 'legacy' ? {} : { priorRefusalDate }) } } });
    const talk = current.talk!;
    const saved = variant === 'missing question' ? { ...current, talk: { ...talk, messages: talk.messages.slice(1) } } : current;
    const lines = privateLines(loadFromJson(saveToJson(saved)), subject.who);
    expect(lines).toHaveLength(1);
    expect(lines[0]!.context).toMatchObject({ event: 'coachRequest', date: today, facts: { accepted: true } });
    return lines[0]!.context.history;
  }
  const later = [{ date: priorOverrideDate, from: 'you', text: objection }, { date: today, from: 'GM', text: again }];
  expect(recalled('dated')).toEqual([
    { date: priorRefusalDate, from: 'GM', text: question }, { date: priorRefusalDate, from: 'you', text: answer(false) }, ...later,
  ]);
  expect(recalled('legacy')).toEqual(later);
  expect(recalled('missing question')).toEqual(later);
});

it('uses only the paired March override sheet when the coach reconsiders Porter in October', async () => {
  const priorRefusalDate = '2028-03-02', priorOverrideDate = '2028-03-04';
  const spot = { player, opponent, incumbent, requestedPosition: 'C' };
  const sheet = { iceTime: '10:04', shots: 3, goals: 0, assists: 1, giveaways: 2, takeaways: 0, incumbentPlayed: true };
  const fresh = { ...spot, incumbent: 'Sam Frost', opponent: 'the New Jersey Devils', gameDate: '2028-10-09',
    accepted: true, priorRefusalDate, priorOverrideDate, priorOverrideOpponent: opponent };
  function recalled(variant: 'intact' | 'legacy' | 'missing question' | 'duplicate') {
    let st: LeagueState = { ...initial, season: '2027-28', start: priorRefusalDate, day: 0 };
    for (let i = 0; i < (variant === 'duplicate' ? 2 : 1); i++) {
      if (variant !== 'missing question') st = say(st, { ...subject, from: 'me', text: question });
      st = say(st, { ...subject, from: 'them', text: answer(false), voice: { event: 'coachRequest',
        facts: { ...spot, accepted: false, gameDate: priorOverrideDate }, intent: 'Keep Cotter in' } });
    }
    st = say({ ...st, day: 2 }, { ...subject, from: 'them', text: 'You took the decision away from me.', voice: {
      event: 'coachOverride', facts: variant === 'legacy' ? spot : { ...spot, ...sheet }, intent: 'Question the override' } });
    st = say({ ...markRead(st, subject.who), season: '2028-29', start: '2028-10-07', day: 0 },
      { ...subject, from: 'me', text: 'Can we try Porter in Frost’s spot against New Jersey?' });
    st = say(st, { ...subject, from: 'them', text: answer(true), voice: { event: 'coachRequest', intent: 'Agree',
      facts: { ...fresh, priorOverrideGoals: 1, priorOverrideGiveaways: 3, priorOverrideIceTime: '21:00',
        priorOverrideIncumbent: incumbent, priorOverrideIncumbentPlayed: true } } });
    return privateLines(loadFromJson(saveToJson(st)), subject.who)[0]!.context;
  }
  const current = recalled('intact');
  expect(current.facts).toEqual({ ...fresh, priorOverrideIceTime: sheet.iceTime, priorOverrideShots: 3,
    priorOverrideGoals: 0, priorOverrideAssists: 1, priorOverrideGiveaways: 2, priorOverrideTakeaways: 0 });
  for (const variant of ['legacy', 'missing question', 'duplicate'] as const) {
    expect(recalled(variant).facts, variant).toEqual(fresh);
  }
  try {
    for (const [line, ok] of [
      ['I remember his two giveaways against Colorado. I’ll play him.', true],
      ['You overruled me last time. I’ll give Porter a shot.', true],
      ['He played 10:04 against Colorado.', true],
      ['He played 10:04 against New Jersey.', false],
      ['He had two giveaways tonight.', false],
      ['I remember his three giveaways against Colorado. I’ll play him.', false],
      ['He scored against Colorado.', false],
    ] as const) {
      const sample: Sample = async prompt => ({ text: prompt.startsWith('Write only') ? line : 'YES', truncated: false });
      vi.stubGlobal('claude', { use: async () => sample });
      expect(await speak(current, new AbortController().signal), line).toBe(ok ? line : undefined);
    }
  } finally { vi.unstubAllGlobals(); forgetAsked(); }
});

it('separates a spring approval, the actual trial and a fresh refusal after rollover', () => {
  const asked = '2028-03-02', played = '2028-03-04', today = '2028-10-07';
  const approval = 'Let’s see how Porter handles Colorado.';
  const review = 'That pass set up a goal.';
  const again = 'Can we try Porter against New Jersey?';
  const spot = { player, opponent, incumbent, requestedPosition: 'C' };
  type Variant = 'intact' | 'skip' | 'pruned' | 'missing question' | 'duplicate' | 'stale' | 'other player'
    | 'legacy' | 'rematch' | 'refused' | 'unverified trial';
  function recalled(variant: Variant, date: string = today) {
    let st: LeagueState = { ...initial, season: '2027-28', start: asked, day: 0 };
    const prospect = variant === 'other player' ? { ...subject.prospect, id: 'p2027-99' } : subject.prospect;
    const accepted = variant !== 'refused';
    const fixture: Record<string, string> = variant === 'legacy' ? {} : { gameDate: variant === 'rematch' ? '2028-03-06' : played };
    if (variant !== 'skip' && variant !== 'pruned') {
      for (let i = 0; i < (variant === 'duplicate' ? 2 : 1); i++) {
        if (variant !== 'missing question') st = say(st, { ...subject, prospect, from: 'me', text: question });
        st = say(st, { ...subject, prospect, from: 'them', text: answer(accepted), ...(accepted && { ai: approval }),
          voice: { event: 'coachRequest', facts: { ...spot, accepted, ...fixture }, intent: accepted ? 'Agree' : 'Decline' } });
      }
      if (variant === 'stale') st.talk!.messages.at(-1)!.k = 'stale';
    }
    if (variant !== 'skip') st = say({ ...st, day: 2 }, { ...subject, from: 'them', text: review, voice: {
      event: 'coachReview', facts: { player, opponent, play: 'assist', assists: 1 }, intent: 'Review the assist' } });
    const prior: Record<string, string> = variant === 'skip' || variant === 'unverified trial' ? {}
      : { priorTrialDate: played, priorTrialOpponent: opponent, priorTrialPlay: 'assist' };
    st = say({ ...markRead(st, subject.who), season: '2028-29', start: date, day: 0 },
      { ...subject, from: 'me', text: again });
    st = say(st, { ...subject, from: 'them', text: answer(false), voice: { event: 'coachRequest', intent: 'Decline',
      facts: { ...spot, opponent: 'the New Jersey Devils', gameDate: addDays(date, 2), accepted: false, ...prior } } });
    const lines = privateLines(loadFromJson(saveToJson(st)), subject.who);
    expect(lines).toHaveLength(1);
    expect(lines[0]!.context).toMatchObject({ event: 'coachRequest', date, facts: { accepted: false } });
    return lines[0]!.context.history;
  }
  const now = { date: today, from: 'GM', text: again };
  const after = { date: played, from: 'you', text: review };
  expect(recalled('intact')).toEqual([
    { date: asked, from: 'GM', text: question }, { date: asked, from: 'you', text: approval }, after, now,
  ]);
  for (const variant of ['pruned', 'missing question', 'duplicate', 'stale', 'other player', 'legacy', 'rematch', 'refused'] as const) {
    expect(recalled(variant), variant).toEqual([after, now]);
  }
  expect(recalled('skip')).toEqual([now]);
  expect(recalled('unverified trial')).toEqual([now]);
  const faded = addDays(asked, TUNING.talk.fade.halfDays + 1);
  expect(recalled('intact', faded)).toEqual([after, { ...now, date: faded }]);
});
