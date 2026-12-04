import type { Golden } from './golden';

/** Written by scripts/golden-update.ts; every runtime must reproduce these exactly. */
export const GOLDEN_EXPECTED: Record<number, Golden> = {
  "7": {
    "roster": "fdd0da2cea1a01f5",
    "ticks": [
      "1:09225207d0b00d1a",
      "10:743ef079b0171f10",
      "100:cacf73d7b29e82ed",
      "1000:9048b8714dd896c2",
      "10000:094194167b1c7bd0",
      "50000:829dd138d50a512a",
      "100000:f93bf57ee7ce0db1"
    ],
    "final": "da169d6f88bd689c",
    "score": "1-4",
    "events": 9928
  },
  "42": {
    "roster": "acdb74d6c714fb4a",
    "ticks": [
      "1:44074fdf942f31e4",
      "10:6e76f789c8034c15",
      "100:121f39e12a675d5a",
      "1000:cdd3ade918bbf4a2",
      "10000:745562a504d71dbf",
      "50000:b484a240ef377300",
      "100000:6cf4e03dfb21f752"
    ],
    "final": "3ace3dd0ce4fd076",
    "score": "4-3",
    "events": 10336
  },
  "123456": {
    "roster": "3958e1574a710fbc",
    "ticks": [
      "1:db5139ae22d6f337",
      "10:6124f6504c064c4a",
      "100:5158f4937b4b2b4a",
      "1000:e5fb00b73b5d8d5f",
      "10000:8874c561ffd3b9b3",
      "50000:a74d4b644907d1c9",
      "100000:de504e967c8a8524"
    ],
    "final": "9e5df997d69ad210",
    "score": "1-2",
    "events": 9339
  }
};
