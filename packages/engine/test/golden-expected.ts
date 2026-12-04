import type { Golden } from './golden';

/** Written by scripts/golden-update.ts; every runtime must reproduce these exactly. */
export const GOLDEN_EXPECTED: Record<number, Golden> = {
  "7": {
    "roster": "fdd0da2cea1a01f5",
    "ticks": [
      "1:09225207d0b00d1a",
      "10:743ef079b0171f10",
      "100:e62c68672b8c2578",
      "1000:7374af326b24a2f9",
      "10000:ea3241864130bc8f",
      "50000:44be2705f1c5fcaa",
      "100000:ed683fd04b19244a"
    ],
    "final": "4f430bcf3d20bfb5",
    "score": "1-7",
    "events": 6986
  },
  "42": {
    "roster": "acdb74d6c714fb4a",
    "ticks": [
      "1:44074fdf942f31e4",
      "10:6e76f789c8034c15",
      "100:921b31a3fc68fa2b",
      "1000:2492c46b0fd80cee",
      "10000:57f3a725fb0532af",
      "50000:899e765b96ca5304",
      "100000:ad175ce208d15728"
    ],
    "final": "24dea135151347bd",
    "score": "5-2",
    "events": 7129
  },
  "123456": {
    "roster": "3958e1574a710fbc",
    "ticks": [
      "1:db5139ae22d6f337",
      "10:6124f6504c064c4a",
      "100:3224939cde675193",
      "1000:b24d7463da9c9042",
      "10000:ef7c3a6bce17ed99",
      "50000:b5972c63fe0a81f4",
      "100000:97a044a3e963e36e"
    ],
    "final": "4cadd11f8e4941dd",
    "score": "2-3",
    "events": 6821
  }
};
