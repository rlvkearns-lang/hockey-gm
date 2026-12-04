import type { Golden } from './golden';

/** Written by scripts/golden-update.ts; every runtime must reproduce these exactly. */
export const GOLDEN_EXPECTED: Record<number, Golden> = {
  "7": {
    "roster": "fdd0da2cea1a01f5",
    "ticks": [
      "1:09225207d0b00d1a",
      "10:743ef079b0171f10",
      "100:3f65d9b4cc66130c",
      "1000:a086bbc7458791f5",
      "10000:32b67ea1d875b163",
      "50000:cb3acbf7acbbd41a",
      "100000:ca9bab6df39a4c85"
    ],
    "final": "918e71f3336b3608",
    "score": "6-3",
    "events": 7679
  },
  "42": {
    "roster": "acdb74d6c714fb4a",
    "ticks": [
      "1:44074fdf942f31e4",
      "10:6e76f789c8034c15",
      "100:26362d5519b9ac1a",
      "1000:c2c5f664e9aa1964",
      "10000:0c1005530c7dd6eb",
      "50000:bbd300097b3f4836",
      "100000:31c65da4665a0d0e"
    ],
    "final": "c50d8fc90750bc99",
    "score": "1-2",
    "events": 7764
  },
  "123456": {
    "roster": "3958e1574a710fbc",
    "ticks": [
      "1:db5139ae22d6f337",
      "10:6124f6504c064c4a",
      "100:bc19eda52a2ab8a6",
      "1000:e6c22dc74403124d",
      "10000:ed7997aafebccee3",
      "50000:f24d5fc0102e2d8b",
      "100000:35bb8f3c2837c1ca"
    ],
    "final": "59b33d294e9fd80d",
    "score": "2-4",
    "events": 7186
  }
};
