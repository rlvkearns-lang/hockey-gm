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
      "10000:995fcbe0bdfb9f03",
      "50000:b41bf96580f86e49",
      "100000:efb1a9ae38fb2f95"
    ],
    "final": "de9567d279182c4f",
    "score": "2-5",
    "events": 6518
  },
  "42": {
    "roster": "acdb74d6c714fb4a",
    "ticks": [
      "1:44074fdf942f31e4",
      "10:6e76f789c8034c15",
      "100:3a6a88ee8020e2c3",
      "1000:1014efe427cce263",
      "10000:6ea8170f37c5d7c9",
      "50000:83ac17f2fbb6c0ba",
      "100000:42d1b22f1619dc46"
    ],
    "final": "2c119861c35110db",
    "score": "3-0",
    "events": 6433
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
    "final": "b28552e3f07739d4",
    "score": "1-3",
    "events": 6221
  }
};
