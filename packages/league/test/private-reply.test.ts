import { expect, it } from 'vitest';
import { emptyTalk, keepAi, say } from '../src/talk';
import type { LeagueState } from '../src/types';

const base = { seed: 7, userClub: 'NYI', day: 18, start: '2027-10-07', offseason: null, talk: emptyTalk() } as LeagueState;
function reply(st: LeagueState, id: string, name: string) {
  return say(st, {
    who: 'player:' + id, prospect: { id, name }, from: 'them', kind: 'role', text: 'I dressed for three games.',
    voice: { event: 'promise-broken', facts: { dressed: 3, promised: 6, games: 10 }, intent: 'Ask what changed' },
  });
}
const first = reply(base, 'p2027-1', 'Pat Bell');
const original = 'I thought I’d get another three games. What changed?';

it('rejects an old reply when a saved decision changed but its stored key did not', () => {
  const restored: LeagueState = JSON.parse(JSON.stringify(first));
  const m = restored.talk!.messages[0]!;
  m.voice!.facts.dressed = 4;
  const before = JSON.stringify(restored);
  expect(keepAi(restored, m.id, m.k!, original)).toBe(restored);
  expect(JSON.stringify(restored)).toBe(before);
});

it('keeps different players from repeating a whole answer or a substantial sentence', () => {
  const message = first.talk!.messages[0]!;
  const saved = keepAi(first, message.id, message.k!, original);
  expect(saved.talk!.messages[0]!.ai).toBe(original);
  expect(message.ai).toBeUndefined();
  const second = reply(saved, 'p2027-2', 'Lee Dunn');
  const m = second.talk!.messages[1]!;
  const before = JSON.stringify(second);
  for (const copy of ["I THOUGHT I'd get another three games! What changed.", 'I thought I’d get another three games. Was it my skating?']) {
    expect(keepAi(second, m.id, m.k!, copy)).toBe(second);
  }
  const fresh = 'I only dressed three times. What changed?';
  const result = keepAi(second, m.id, m.k!, fresh);
  expect(result.talk!.messages.map(line => line.ai)).toEqual([original, fresh]);
  expect(JSON.stringify(second)).toBe(before);
});
