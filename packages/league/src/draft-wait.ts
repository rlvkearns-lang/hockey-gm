/** How long a computer team takes with a pick, in real seconds: seeded and pure, saves nothing. */
import { streamOf } from './growth';
import { TUNING } from './tuning';

/**
 * One stream a pick, three draws in a fixed order: the wait (drawn evenly in its round's band, a whole number), whether it runs long (the wait times `long.factor`, never over `long.max`),
 * whether the team calls a time out (only in the first `timeout.rounds` rounds; adds `timeout.extra` seconds).
 */
export const pickWait = (seed: number, year: number, overall: number, round: number): { seconds: number; timeout: boolean } => {
  const T = TUNING.draftClock;
  const next = streamOf(seed, `${year}|${overall}`, 'draft:wait');
  const [low, high] = round <= 1 ? T.wait.first : round <= 3 ? T.wait.early : T.wait.late;
  const base = low + next() * (high - low);
  const isLong = next() < T.long.chance;
  const isOut = next() < T.timeout.chance && round <= T.timeout.rounds;
  let seconds = isLong ? Math.min(T.long.max, Math.max(base, base * T.long.factor)) : base;
  if (isOut) seconds += T.timeout.extra;
  return { seconds: Math.round(seconds), timeout: isOut };
};
