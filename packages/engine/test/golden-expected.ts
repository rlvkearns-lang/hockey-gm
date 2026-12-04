import type { Golden } from './golden';

/** Written by scripts/golden-update.ts; every runtime must reproduce these exactly. */
export const GOLDEN_EXPECTED: Record<number, Golden> = {
  "7": {
    "roster": "fdd0da2cea1a01f5",
    "ticks": [
      "1:09225207d0b00d1a",
      "10:743ef079b0171f10",
      "100:e62c68672b8c2578",
      "1000:7374af32178e7d0c",
      "10000:ef51fa4c20de57eb",
      "50000:ee878e91035402d0",
      "100000:6acb0faae378254c"
    ],
    "final": "f22f4df74ac6f350",
    "score": "3-6",
    "events": 7163
  },
  "42": {
    "roster": "acdb74d6c714fb4a",
    "ticks": [
      "1:44074fdf942f31e4",
      "10:6e76f789c8034c15",
      "100:921b31a3fc68fa2b",
      "1000:7b8592f6992ca4f4",
      "10000:9aea11eda024263e",
      "50000:6d25ce5d855c433c",
      "100000:013bbcc5862bca6a"
    ],
    "final": "0ba6f45fbf3403cd",
    "score": "3-2",
    "events": 6979
  },
  "123456": {
    "roster": "3958e1574a710fbc",
    "ticks": [
      "1:db5139ae22d6f337",
      "10:6124f6504c064c4a",
      "100:3224939cde675193",
      "1000:20b3a084cbec4438",
      "10000:9257c1c0f9bde3c1",
      "50000:3c723eb485ffe854",
      "100000:9dcfc409a8966d34"
    ],
    "final": "93b83e4f17a839d9",
    "score": "4-7",
    "events": 6582
  }
};
