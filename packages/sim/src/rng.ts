/**
 * The sim's seeded random stream (mulberry32 on a hashed seed). Deterministic: the same seed gives the same numbers on
 * every machine. `reseed` restarts the same object on a new seed without allocating (the game gives each stretch of play
 * its own stream, so a change in one stretch does not shift the draws of every later one).
 */
export type Rng = {
  /** Uniform in [0, 1). */
  next(): number;
  /** Uniform integer in [0, n). */
  int(n: number): number;
  /** One of `items`, chosen in proportion to `weights` (uniformly when they sum to zero or less). */
  pick<T>(items: T[], weights: number[]): T;
  /** A Poisson count of mean `mean`, drawn by inversion from one uniform. */
  poisson(mean: number): number;
  /** A standard normal (Box-Muller, two uniforms). */
  gauss(): number;
  /** Restart the stream on `seed`. */
  reseed(seed: number): void;
};

/** A 32-bit hash of any finite number (integers and fractions alike), and of a second number when given. */
export function hashSeed(seed: number, salt = 0): number {
  const whole = Math.floor(seed);
  const frac = Math.floor((seed - whole) * 4294967296) >>> 0;
  let h = (whole | 0) ^ Math.imul(frac, 0x9e3779b1) ^ Math.imul(salt | 0, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return (h ^ (h >>> 16)) >>> 0;
}

export function createRng(seed: number): Rng {
  let s = hashSeed(seed);
  const next = (): number => {
    s = (s + 0x6d2b79f5) | 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (n) => Math.floor(next() * n),
    pick<T>(items: T[], weights: number[]): T {
      let total = 0;
      for (let i = 0; i < items.length; i++) total += Math.max(0, weights[i] ?? 0);
      if (!(total > 0)) return items[Math.floor(next() * items.length)]!;
      let u = next() * total;
      for (let i = 0; i < items.length; i++) {
        u -= Math.max(0, weights[i] ?? 0);
        if (u < 0) return items[i]!;
      }
      return items[items.length - 1]!;
    },
    poisson(mean: number): number {
      if (!(mean > 0)) return 0;
      if (mean > 30) return Math.max(0, Math.round(mean + Math.sqrt(mean) * gaussOf(next)));
      const u = next();
      let p = Math.exp(-mean), cdf = p, k = 0;
      while (u >= cdf && k < 200) {
        k++;
        p *= mean / k;
        cdf += p;
      }
      return k;
    },
    gauss: () => gaussOf(next),
    reseed(seed: number) { s = hashSeed(seed); },
  };
}

function gaussOf(next: () => number): number {
  const u = 1 - next();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * next());
}
