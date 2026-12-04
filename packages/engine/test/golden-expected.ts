import type { Golden } from './golden';

/** Written by scripts/golden-update.ts; every runtime must reproduce these exactly. */
export const GOLDEN_EXPECTED: Record<number, Golden> = {
  "7": {
    "roster": "fdd0da2cea1a01f5",
    "ticks": [
      "1:09225207d0b00d1a",
      "10:743ef079b0171f10",
      "100:e62c68672b8c2578",
      "1000:f94d4f893cda2160",
      "10000:9e053265e8c5b418",
      "50000:f4d89e95021f58f1",
      "100000:2ad3c47f4f51343e"
    ],
    "final": "77b7c17860716820",
    "score": "4-2",
    "events": 7161
  },
  "42": {
    "roster": "acdb74d6c714fb4a",
    "ticks": [
      "1:44074fdf942f31e4",
      "10:6e76f789c8034c15",
      "100:921b31a3fc68fa2b",
      "1000:76d6014b5778faf7",
      "10000:b977923773ac2a35",
      "50000:a382f2165ec1dc8d",
      "100000:025836217ff23d6e"
    ],
    "final": "162ffbf7168f71c9",
    "score": "8-6",
    "events": 7238
  },
  "123456": {
    "roster": "3958e1574a710fbc",
    "ticks": [
      "1:db5139ae22d6f337",
      "10:6124f6504c064c4a",
      "100:3224939cde675193",
      "1000:8eb2c6af81b0adeb",
      "10000:cef38099f2b34977",
      "50000:982019879f8342da",
      "100000:f8c854a3e97e6edf"
    ],
    "final": "db66e1ec19aaccae",
    "score": "1-3",
    "events": 6621
  }
};
