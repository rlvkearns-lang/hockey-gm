import { expect, it } from 'vitest';
import { repeatsReply } from '../src/said';

const first = 'I sat the first four. That’s twice now you’ve told me six and I’ve had to ask what happened.';
const second = 'I play five straight, then I’m out against Montreal when it’s my last shot at six? That’s twice now you’ve told me six and I’ve come up short.';

it('recognizes nine shared words despite different lead-ins and endings', () => {
  expect(repeatsReply(first)(second)).toBe(true);
  expect(repeatsReply(second)(first)).toBe(true);
  expect(repeatsReply(first)("Look, THAT'S twice now—you've told me six, and I've dressed for three.")).toBe(true);
});

it('keeps a brief question reusable within different answers, but rejects exact replies and long sentences', () => {
  expect(repeatsReply('What changed?')('WHAT CHANGED!')).toBe(true);
  expect(repeatsReply('I sat in Montreal. What changed?')('I played last night. What changed?')).toBe(false);
  expect(repeatsReply('I thought I’d get another three games. Why?')("I thought I'd get another three games!")).toBe(true);
});

it('does not join short phrases across sentences or count contractions twice', () => {
  const repeats = repeatsReply('I want to be out there when we need a goal.');
  expect(repeats('I want to be out there. When we need a goal, can I get on the power play?')).toBe(false);
  expect(repeats('I want to be out there when we kill penalties.')).toBe(false);
  expect(repeatsReply(first)("That's twice now you've told me six and then changed the lines.")).toBe(false);
});

it('compares each earlier reply independently and leaves unrelated hockey answers alone', () => {
  const repeats = repeatsReply(second);
  expect(repeats(first)).toBe(true);
  expect(repeats('I played five straight before Montreal. What do I have to do to stay in?')).toBe(false);
  expect(repeats('I sat the first four. I could help on the kill.')).toBe(false);
});
