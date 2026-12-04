import type { Golden } from './golden';

/** Written by scripts/golden-update.ts; every runtime must reproduce these exactly. */
export const GOLDEN_EXPECTED: Record<number, Golden> = {
  "7": {
    "roster": "fdd0da2cea1a01f5",
    "ticks": [
      "1:09225207d0b00d1a",
      "10:743ef079b0171f10",
      "100:f9931efba17d5b78",
      "1000:4db8b7877c09987a",
      "10000:9a129d2fefe1bc20",
      "50000:23fb89f980c4cefa",
      "100000:d12b003e8ad9fb33"
    ],
    "final": "58e96d970d4e3290",
    "score": "1-1",
    "events": 6919
  },
  "42": {
    "roster": "acdb74d6c714fb4a",
    "ticks": [
      "1:44074fdf942f31e4",
      "10:6e76f789c8034c15",
      "100:54e163994632da86",
      "1000:ecc770df01e256bb",
      "10000:21668119495e7a89",
      "50000:e218e48e4fb69e72",
      "100000:0f50ecf101cb9ddb"
    ],
    "final": "fd4fbfcb1e8b5c6b",
    "score": "2-3",
    "events": 6851
  },
  "123456": {
    "roster": "3958e1574a710fbc",
    "ticks": [
      "1:db5139ae22d6f337",
      "10:6124f6504c064c4a",
      "100:1228de6ed94ca85e",
      "1000:ee65fe9ddff58b1c",
      "10000:00da6309a1685f7b",
      "50000:6c06419d8308747b",
      "100000:f7d16e19d771fbce"
    ],
    "final": "8b70f39c6d9411e1",
    "score": "1-1",
    "events": 6491
  }
};
