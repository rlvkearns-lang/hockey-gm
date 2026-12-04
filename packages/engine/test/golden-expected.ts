import type { Golden } from './golden';

/** Written by scripts/golden-update.ts; every runtime must reproduce these exactly. */
export const GOLDEN_EXPECTED: Record<number, Golden> = {
  "7": {
    "roster": "fdd0da2cea1a01f5",
    "ticks": [
      "1:09225207d0b00d1a",
      "10:743ef079b0171f10",
      "100:e62c68672b8c2578",
      "1000:7fe37699e1ac8761",
      "10000:723d5d648f5b3878",
      "50000:da92799809e816ce",
      "100000:a5529c5565146890"
    ],
    "final": "445cdb867ffdd466",
    "score": "2-5",
    "events": 6990
  },
  "42": {
    "roster": "acdb74d6c714fb4a",
    "ticks": [
      "1:44074fdf942f31e4",
      "10:6e76f789c8034c15",
      "100:921b31a3fc68fa2b",
      "1000:89e1e40ba6fdc5d5",
      "10000:72f266da9be89a97",
      "50000:d702b9e502116015",
      "100000:a5d2dfa8ef573a46"
    ],
    "final": "6fe93c32fd6a407d",
    "score": "6-6",
    "events": 7146
  },
  "123456": {
    "roster": "3958e1574a710fbc",
    "ticks": [
      "1:db5139ae22d6f337",
      "10:6124f6504c064c4a",
      "100:3224939cde675193",
      "1000:cf2dd755af94f72b",
      "10000:8af8973a09f6cae2",
      "50000:dfce15e79fe095be",
      "100000:b9f686ec573f3a3b"
    ],
    "final": "6e77e17cbb82c63e",
    "score": "1-4",
    "events": 6878
  }
};
