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
      "10000:c47bf34a43a25f4b",
      "50000:1791e33db6e32f53",
      "100000:e91219e0a2fc2a64"
    ],
    "final": "ffd86672a3fcb9b9",
    "score": "1-2",
    "events": 7015
  },
  "42": {
    "roster": "acdb74d6c714fb4a",
    "ticks": [
      "1:44074fdf942f31e4",
      "10:6e76f789c8034c15",
      "100:921b31a3fc68fa2b",
      "1000:69f3e34565ed5cd1",
      "10000:3ddf74d5e1eeede3",
      "50000:0d589182afcf8374",
      "100000:1d0a2989aa75d35e"
    ],
    "final": "439efbd52ae5e01b",
    "score": "1-1",
    "events": 7014
  },
  "123456": {
    "roster": "3958e1574a710fbc",
    "ticks": [
      "1:db5139ae22d6f337",
      "10:6124f6504c064c4a",
      "100:3224939cde675193",
      "1000:0302a1c0e2a0736a",
      "10000:bb54d75dde899f00",
      "50000:f854c0dd68e33819",
      "100000:9997bdd7988fea13"
    ],
    "final": "479b1ee1f63bd194",
    "score": "2-0",
    "events": 6543
  }
};
