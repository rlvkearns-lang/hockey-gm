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
      "10000:2ea522f4bb6fb070",
      "50000:73e34681e2ba67a3",
      "100000:b48597401a832f2c"
    ],
    "final": "a695e1b684f95411",
    "score": "3-7",
    "events": 7148
  },
  "42": {
    "roster": "acdb74d6c714fb4a",
    "ticks": [
      "1:44074fdf942f31e4",
      "10:6e76f789c8034c15",
      "100:921b31a3fc68fa2b",
      "1000:3558b195e701c22d",
      "10000:f720d557ee252360",
      "50000:d8d8a6483e4d9e3f",
      "100000:54c1253a70848586"
    ],
    "final": "0a681ca79dea1145",
    "score": "6-2",
    "events": 7077
  },
  "123456": {
    "roster": "3958e1574a710fbc",
    "ticks": [
      "1:db5139ae22d6f337",
      "10:6124f6504c064c4a",
      "100:3224939cde675193",
      "1000:c5d41348c6f4eeba",
      "10000:e114b26f3d815025",
      "50000:dd046c765c856a63",
      "100000:78426be1c58c432d"
    ],
    "final": "ffc10d15a4b5e064",
    "score": "4-2",
    "events": 7134
  }
};
