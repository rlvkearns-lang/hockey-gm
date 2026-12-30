import { expect, it } from 'vitest';
import { emptyTalk, isRepeatedRoleReply, keepAi, markRead, say } from '../src/talk';
import type { LeagueState } from '../src/types';

const base = { seed: 7, userClub: 'NYI', day: 18, start: '2027-10-07', offseason: null, talk: emptyTalk() } as LeagueState;
const fallback = 'I was in for three games.';
function role(st: LeagueState, id: string, name: string) {
  return say(st, {
    who: 'player:' + id, prospect: { id, name }, from: 'them', kind: 'role', text: fallback,
    voice: { event: 'promise-broken', facts: { dressed: 3, promised: 6, games: 10 }, intent: 'Ask what changed' },
  });
}

const first = role(base, 'p2027-1', 'Pat Bell');
const m = first.talk!.messages[0]!;
const words = 'I thought I’d get another three games. What changed?';
const saved = keepAi(first, m.id, m.k!, words);

it('reports only a repeat on an otherwise valid unanswered role message', () => {
  expect(isRepeatedRoleReply(first, m.id, m.k!, ' I WAS in for three games! ')).toBe(true);
  expect(keepAi(first, m.id, m.k!, fallback)).toBe(first);
  expect(isRepeatedRoleReply(first, m.id, m.k!, words)).toBe(false);
  expect(saved.talk!.messages[0]!.ai).toBe(words);
  expect(isRepeatedRoleReply(saved, m.id, m.k!, words)).toBe(false);
  expect(isRepeatedRoleReply(saved, m.id, m.k!, fallback)).toBe(false);
});

it('compares full replies and substantial sentences locally while allowing a brief shared question', () => {
  const second = role(markRead(saved, m.who), 'p2027-2', 'Lee Dunn');
  const next = second.talk!.messages[1]!;
  const before = JSON.stringify(second);
  for (const copy of [words, "Was it my skating?\nI THOUGHT I'd   get another three games!"]) {
    expect(isRepeatedRoleReply(second, next.id, next.k!, copy)).toBe(true);
    expect(keepAi(second, next.id, next.k!, copy)).toBe(second);
  }
  const fresh = 'I dressed three times. What changed?';
  expect(isRepeatedRoleReply(second, next.id, next.k!, fresh)).toBe(false);
  expect(keepAi(second, next.id, next.k!, fresh).talk!.messages[1]!.ai).toBe(fresh);
  expect(JSON.stringify(second)).toBe(before);
});

it('does not request another reply after a read, a change in evidence, or a missing or mismatched key', () => {
  const stale = structuredClone(first);
  stale.talk!.messages[0]!.voice!.facts.dressed = 4;
  const unkeyed = structuredClone(first);
  delete unkeyed.talk!.messages[0]!.k;
  for (const st of [base, markRead(first, m.who), stale, unkeyed]) {
    expect(isRepeatedRoleReply(st, m.id, m.k!, fallback)).toBe(false);
    expect(keepAi(st, m.id, m.k!, fallback)).toBe(st);
  }
  expect(isRepeatedRoleReply(first, m.id, 'wrong', fallback)).toBe(false);
  expect(isRepeatedRoleReply(first, m.id, m.k!, '<' + fallback + '>')).toBe(false);
});

it('keeps non-role messages outside the comparison', () => {
  const scout = say(base, { who: 'scout:1', from: 'them', kind: 'trip', text: words, k: 'trip' });
  expect(isRepeatedRoleReply(scout, 1, 'trip', words)).toBe(false);
  const st = role(keepAi(scout, 1, 'trip', words), 'p2027-1', 'Pat Bell');
  const next = st.talk!.messages[1]!;
  expect(isRepeatedRoleReply(st, next.id, next.k!, words)).toBe(false);
  expect(keepAi(st, next.id, next.k!, words).talk!.messages.map(line => line.ai)).toEqual([words, words]);
});
