import type { Golden } from './golden';

/** Written by scripts/golden-update.ts; every runtime must reproduce these exactly. */
export const GOLDEN_EXPECTED: Record<number, Golden> = {
  "7": {
    "roster": "fdd0da2cea1a01f5",
    "ticks": [
      "1:09225207d0b00d1a",
      "10:743ef079b0171f10",
      "100:e62c68672b8c2578",
      "1000:c8c8457f3ef50869",
      "10000:ca267bd6a39646f7",
      "50000:28eb6c4e61b97fa7",
      "100000:95421a91ceb447bc"
    ],
    "final": "1cd880ac143c0ace",
    "score": "1-2",
    "events": 7114
  },
  "42": {
    "roster": "acdb74d6c714fb4a",
    "ticks": [
      "1:44074fdf942f31e4",
      "10:6e76f789c8034c15",
      "100:921b31a3fc68fa2b",
      "1000:69f3e34565ed5cd1",
      "10000:5cd20000aa93637b",
      "50000:8129037c547047fc",
      "100000:728779421954b549"
    ],
    "final": "60305e022cdf8083",
    "score": "2-2",
    "events": 7261
  },
  "123456": {
    "roster": "3958e1574a710fbc",
    "ticks": [
      "1:db5139ae22d6f337",
      "10:6124f6504c064c4a",
      "100:3224939cde675193",
      "1000:0302a1c0e2a0736a",
      "10000:91c9775fdba8765c",
      "50000:1216f3daf14c5f99",
      "100000:2fbb7d242da75b66"
    ],
    "final": "c4007898d194e34d",
    "score": "4-3",
    "events": 6619
  }
};
