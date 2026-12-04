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
      "50000:88825e13f7446d3f",
      "100000:33106ffaf91c57ba"
    ],
    "final": "ed63bf9f8064b3ee",
    "score": "5-6",
    "events": 7225
  },
  "123456": {
    "roster": "3958e1574a710fbc",
    "ticks": [
      "1:db5139ae22d6f337",
      "10:6124f6504c064c4a",
      "100:3224939cde675193",
      "1000:cf2dd755af94f72b",
      "10000:8af8973a09f6cae2",
      "50000:ed0ef8919cfddad3",
      "100000:24bcee243777abcc"
    ],
    "final": "1b5bc232c83323e9",
    "score": "1-1",
    "events": 6912
  }
};
