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
      "10000:379c2d919bea1526",
      "50000:419e0fc75d5a424f",
      "100000:6880c3323aa5cad6"
    ],
    "final": "07b1727f23a714b8",
    "score": "1-1",
    "events": 7398
  },
  "42": {
    "roster": "acdb74d6c714fb4a",
    "ticks": [
      "1:44074fdf942f31e4",
      "10:6e76f789c8034c15",
      "100:921b31a3fc68fa2b",
      "1000:69f3e34565ed5cd1",
      "10000:a0a74b7174685652",
      "50000:73cb0c3048bf90d0",
      "100000:de6f63806cda083e"
    ],
    "final": "3d0ce48949d0a09a",
    "score": "4-3",
    "events": 7147
  },
  "123456": {
    "roster": "3958e1574a710fbc",
    "ticks": [
      "1:db5139ae22d6f337",
      "10:6124f6504c064c4a",
      "100:3224939cde675193",
      "1000:0302a1c0e2a0736a",
      "10000:f36318f6e8de8b9d",
      "50000:d5f95396701eebb3",
      "100000:b7a31506f8dbcc89"
    ],
    "final": "fab7aa5cd5443402",
    "score": "0-5",
    "events": 6880
  }
};
