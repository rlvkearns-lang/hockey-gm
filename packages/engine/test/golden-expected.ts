import type { Golden } from './golden';

/** Written by scripts/golden-update.ts; every runtime must reproduce these exactly. */
export const GOLDEN_EXPECTED: Record<number, Golden> = {
  "7": {
    "roster": "fdd0da2cea1a01f5",
    "ticks": [
      "1:09225207d0b00d1a",
      "10:743ef079b0171f10",
      "100:f9931efba17d5b78",
      "1000:a37f59a7a09ec8ba",
      "10000:4c36a870b86e8062",
      "50000:ef72479b39ff2c91",
      "100000:b58f98e89fc08e09"
    ],
    "final": "c384ff53b0704ab5",
    "score": "3-1",
    "events": 6722
  },
  "42": {
    "roster": "acdb74d6c714fb4a",
    "ticks": [
      "1:44074fdf942f31e4",
      "10:6e76f789c8034c15",
      "100:54e163994632da86",
      "1000:3c2e587ed2b65cc3",
      "10000:84ef2ef4e11416bd",
      "50000:975a1b070668d679",
      "100000:924425af0aba981a"
    ],
    "final": "43422ca87a8db4ed",
    "score": "3-3",
    "events": 7172
  },
  "123456": {
    "roster": "3958e1574a710fbc",
    "ticks": [
      "1:db5139ae22d6f337",
      "10:6124f6504c064c4a",
      "100:1228de6ed94ca85e",
      "1000:23f5ff5eccc82a81",
      "10000:3637584b2db3fab5",
      "50000:8e1b33a308bfcb18",
      "100000:75f92b8d6f97c904"
    ],
    "final": "f2b82b775f6af4cb",
    "score": "3-5",
    "events": 6819
  }
};
