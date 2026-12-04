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
      "10000:9875b6c45d9a53a9",
      "50000:680b057d62483d1d",
      "100000:cb60032f64c7b7c9"
    ],
    "final": "2aafad8268d6fd70",
    "score": "1-1",
    "events": 10075
  },
  "42": {
    "roster": "acdb74d6c714fb4a",
    "ticks": [
      "1:44074fdf942f31e4",
      "10:6e76f789c8034c15",
      "100:121f39e12a675d5a",
      "1000:c1e0d8bee5d1d61c",
      "10000:83c9823e174c7643",
      "50000:7e0ad6e8c900b8af",
      "100000:011c02d2d52ba159"
    ],
    "final": "3dbbd1667d2f7b52",
    "score": "3-1",
    "events": 10072
  },
  "123456": {
    "roster": "3958e1574a710fbc",
    "ticks": [
      "1:db5139ae22d6f337",
      "10:6124f6504c064c4a",
      "100:5158f4937b4b2b4a",
      "1000:e5fb00b73b5d8d5f",
      "10000:9e2748db1970e24b",
      "50000:56df3244f01b1399",
      "100000:253a5e0039176cf6"
    ],
    "final": "4f9dc438bd068508",
    "score": "2-4",
    "events": 9366
  }
};
