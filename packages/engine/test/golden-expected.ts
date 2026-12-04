import type { Golden } from './golden';

/** Written by scripts/golden-update.ts; every runtime must reproduce these exactly. */
export const GOLDEN_EXPECTED: Record<number, Golden> = {
  "7": {
    "roster": "fdd0da2cea1a01f5",
    "ticks": [
      "1:09225207d0b00d1a",
      "10:743ef079b0171f10",
      "100:f9931efba17d5b78",
      "1000:4db8b7877c09987a",
      "10000:d86365bb25b0b1e9",
      "50000:a2722dd3e28a1fcc",
      "100000:6ff8bedefa66af5e"
    ],
    "final": "cac1f75cf423c5ff",
    "score": "0-2",
    "events": 7268
  },
  "42": {
    "roster": "acdb74d6c714fb4a",
    "ticks": [
      "1:44074fdf942f31e4",
      "10:6e76f789c8034c15",
      "100:54e163994632da86",
      "1000:ecc770df01e256bb",
      "10000:734f8425b90bd101",
      "50000:e27c1aa7185e6358",
      "100000:2b40a4bda9e83d51"
    ],
    "final": "e6265484e450869e",
    "score": "3-3",
    "events": 6894
  },
  "123456": {
    "roster": "3958e1574a710fbc",
    "ticks": [
      "1:db5139ae22d6f337",
      "10:6124f6504c064c4a",
      "100:1228de6ed94ca85e",
      "1000:ee65fe9ddff58b1c",
      "10000:7234db6bfd2b5368",
      "50000:a865278ad69d04c7",
      "100000:6f954c4d48d11181"
    ],
    "final": "69e5594a6cddf7b0",
    "score": "1-0",
    "events": 6636
  }
};
