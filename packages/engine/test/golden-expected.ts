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
      "10000:9e79454efa104e36",
      "50000:d671a686b7c029a1",
      "100000:067b963a6b7b5606"
    ],
    "final": "5774d2ab58174d68",
    "score": "5-4",
    "events": 10266
  },
  "42": {
    "roster": "acdb74d6c714fb4a",
    "ticks": [
      "1:44074fdf942f31e4",
      "10:6e76f789c8034c15",
      "100:121f39e12a675d5a",
      "1000:cdd3ade918bbf4a2",
      "10000:745562a504d71dbf",
      "50000:78d3f1ea630d2abd",
      "100000:ebe918f701cb744d"
    ],
    "final": "bd0a827460c9b63f",
    "score": "1-3",
    "events": 10072
  },
  "123456": {
    "roster": "3958e1574a710fbc",
    "ticks": [
      "1:db5139ae22d6f337",
      "10:6124f6504c064c4a",
      "100:5158f4937b4b2b4a",
      "1000:e5fb00b73b5d8d5f",
      "10000:8874c561ffd3b9b3",
      "50000:ebdf1e27580aa77d",
      "100000:cd12f83099072b10"
    ],
    "final": "abbaa16dfdf3f1b1",
    "score": "2-4",
    "events": 9214
  }
};
