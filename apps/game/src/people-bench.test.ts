import { beforeAll, expect, it } from 'vitest';
import { loadFromJson, markRead, newLeague, saveToJson, say, type LeagueState, type Message } from '@hockey/league';
import { emptyTalk } from '@hockey/league/src/talk';
import { addDays } from '@hockey/league/src/util';
import { privateLines } from './people-voice';
import { FILE } from './ui/test-rig';

let initial: LeagueState;
beforeAll(() => { initial = { ...newLeague(FILE, 'VAN', 7), talk: emptyTalk() }; });

const subject = { who: 'coach:VAN', kind: 'role', prospect: { id: 'p2027-6', name: 'Blake Porter' } } as const;
const player = subject.prospect.name, opponent = 'the Colorado Avalanche', incumbent = 'Paul Cotter';
const question = 'Could you give Porter a look in Cotter’s spot?';
const answer = (yes: boolean) => yes ? 'I’ll try Porter there.' : 'I’m sticking with Cotter.';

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
