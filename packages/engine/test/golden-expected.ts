import type { Golden } from './golden';

/** Written by scripts/golden-update.ts; every runtime must reproduce these exactly. */
export const GOLDEN_EXPECTED: Record<number, Golden> = {
  "7": {
    "roster": "fdd0da2cea1a01f5",
    "ticks": [
      "1:09225207d0b00d1a",
      "10:743ef079b0171f10",
      "100:e62c68672b8c2578",
      "1000:f94d4f893cda2160",
      "10000:9e053265e8c5b418",
      "50000:de05960a50602b83",
      "100000:30e35d94093ea959"
    ],
    "final": "16a74be1de468b87",
    "score": "2-2",
    "events": 7142
  },
  "42": {
    "roster": "acdb74d6c714fb4a",
    "ticks": [
      "1:44074fdf942f31e4",
      "10:6e76f789c8034c15",
      "100:921b31a3fc68fa2b",
      "1000:c7195375a4ba137d",
      "10000:cb079ac7c584f0b0",
      "50000:fa63ebf0508f7566",
      "100000:c060fe634751c125"
    ],
    "final": "12ff3ce131ffa316",
    "score": "5-3",
    "events": 7158
  },
  "123456": {
    "roster": "3958e1574a710fbc",
    "ticks": [
      "1:db5139ae22d6f337",
      "10:6124f6504c064c4a",
      "100:3224939cde675193",
      "1000:8eb2c6af81b0adeb",
      "10000:dec3d2664d9cc305",
      "50000:5a9badf79fc7a68b",
      "100000:c52f3f7a314e3c2c"
    ],
    "final": "18c4fe225ab58504",
    "score": "0-3",
    "events": 6576
  }
};
