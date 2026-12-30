import { streamOf } from './growth';
import type { LeaguePlayer } from './types';

// One summer at the player's outgoing age. Independent of development rolls.
// Measurements here are in inches and pounds, as on the draft board.
export function summerSize(seed: number, id: string, age: number, height: number, weight: number) {
  if (age >= 23 || height <= 0 || weight <= 0) return { height, weight };
  const draw = streamOf(seed, id, 'size:' + age);
  const chance = age <= 17 ? .39 : age === 18 ? .19 : age === 19 ? .065 : age === 20 ? .015 : 0;
  const inches = height < 80 && draw() < chance ? (age <= 17 && height < 79 && draw() < .11 ? 2 : 1) : 0;
  // A lanky player has more room to fill out. Keep the same frame across summers.
  const frame = streamOf(seed, id, 'adult-frame')();
  const room = Math.round(190 + 20 * frame + 5 * (height + inches - 72)) - weight;
  const pace = age <= 18 ? 7 : age <= 20 ? 5 : 3;
  const gain = Math.min(Math.max(0, room), Math.round(pace * draw() + inches * 3));
  return { height: height + inches, weight: weight + Math.max(0, Math.min(250 - weight, gain)) };
}

export function agePlayer(seed: number, player: LeaguePlayer): LeaguePlayer {
  const { age, heightCm, weightKg } = player;
  const next = { ...player, age: age + 1 };
  if (age >= 23) return next;
  const inches = Math.round(heightCm / 2.54), pounds = Math.round(weightKg * 2.2046);
  const size = summerSize(seed, player.id, age, inches, pounds);
  // Only convert a changed measurement, so rounding cannot move a stationary one.
  if (size.height !== inches) next.heightCm = Math.round(size.height * 2.54);
  if (size.weight !== pounds) next.weightKg = Math.round(size.weight / 2.2046);
  return next;
}
