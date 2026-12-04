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
      "10000:e55b188e749e3661",
      "50000:7674b818f58e0d83",
      "100000:4f52b2cf54b60760"
    ],
    "final": "a4c59f2961b6d84a",
    "score": "3-3",
    "events": 6968
  },
  "42": {
    "roster": "acdb74d6c714fb4a",
    "ticks": [
      "1:44074fdf942f31e4",
      "10:6e76f789c8034c15",
      "100:54e163994632da86",
      "1000:ecc770df01e256bb",
      "10000:d8319cc3c254ac87",
      "50000:f034bef37066388b",
      "100000:cf5a56d380a6cd74"
    ],
    "final": "130f99288e5ec655",
    "score": "5-3",
    "events": 7117
  },
  "123456": {
    "roster": "3958e1574a710fbc",
    "ticks": [
      "1:db5139ae22d6f337",
      "10:6124f6504c064c4a",
      "100:1228de6ed94ca85e",
      "1000:ee65fe9ddff58b1c",
      "10000:dc290f79711875e8",
      "50000:43653b71ffefeea4",
      "100000:0de1657aac86887f"
    ],
    "final": "2b172c9516fbd1c8",
    "score": "3-3",
    "events": 6594
  }
};
