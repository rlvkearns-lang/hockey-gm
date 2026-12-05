import type { Golden } from './golden';

/** Written by scripts/golden-update.ts; every runtime must reproduce these exactly. */
export const GOLDEN_EXPECTED: Record<number, Golden> = {
  "7": {
    "roster": "fdd0da2cea1a01f5",
    "ticks": [
      "1:09225207d0b00d1a",
      "10:743ef079b0171f10",
      "100:e62c68672b8c2578",
      "1000:509e2487978add2f",
      "10000:a8b2a954c3f2ed25",
      "50000:03db15879205c52c",
      "100000:283bee9e90a4b662"
    ],
    "final": "55a92a68ab091fe9",
    "score": "2-3",
    "events": 6536
  },
  "42": {
    "roster": "acdb74d6c714fb4a",
    "ticks": [
      "1:44074fdf942f31e4",
      "10:6e76f789c8034c15",
      "100:3a6a88ee8020e2c3",
      "1000:1014efe427cce263",
      "10000:6ea8170f37c5d7c9",
      "50000:5b4d2cf29dbff10e",
      "100000:658b374bbf1fca72"
    ],
    "final": "0727a86615be633c",
    "score": "2-3",
    "events": 6548
  },
  "123456": {
    "roster": "3958e1574a710fbc",
    "ticks": [
      "1:db5139ae22d6f337",
      "10:6124f6504c064c4a",
      "100:3224939cde675193",
      "1000:d1457b964baed20d",
      "10000:d92c40970fb0f45c",
      "50000:ebd123d2f3c7d197",
      "100000:588f7cb75fdbdf90"
    ],
    "final": "ccaa8544d432109f",
    "score": "1-5",
    "events": 6244
  }
};
