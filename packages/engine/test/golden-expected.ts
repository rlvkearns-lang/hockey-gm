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
      "10000:73c37bdc6c3daf46",
      "50000:c693ca840c99cb6f",
      "100000:718022875372683d"
    ],
    "final": "186c72924fcbc882",
    "score": "4-2",
    "events": 7069
  },
  "42": {
    "roster": "acdb74d6c714fb4a",
    "ticks": [
      "1:44074fdf942f31e4",
      "10:6e76f789c8034c15",
      "100:921b31a3fc68fa2b",
      "1000:7b8592f6992ca4f4",
      "10000:50a62172b7546a51",
      "50000:7f77c511e590981c",
      "100000:5526adc87b0e6a9c"
    ],
    "final": "9b5d05b5790abc20",
    "score": "3-5",
    "events": 6865
  },
  "123456": {
    "roster": "3958e1574a710fbc",
    "ticks": [
      "1:db5139ae22d6f337",
      "10:6124f6504c064c4a",
      "100:3224939cde675193",
      "1000:20b3a084cbec4438",
      "10000:6efa0b34c73744de",
      "50000:52dd995ef43247af",
      "100000:696464fa7c181f78"
    ],
    "final": "3d18a6a4ad4c62ec",
    "score": "5-7",
    "events": 6708
  }
};
