import type { Golden } from './golden';

/** Written by scripts/golden-update.ts; every runtime must reproduce these exactly. */
export const GOLDEN_EXPECTED: Record<number, Golden> = {
  "7": {
    "roster": "fdd0da2cea1a01f5",
    "ticks": [
      "1:09225207d0b00d1a",
      "10:743ef079b0171f10",
      "100:e62c68672b8c2578",
      "1000:ff0c94886c8f4e06",
      "10000:f84a5ae88e9a5698",
      "50000:1d2bf2860c766d7b",
      "100000:aa62466d264b5aff"
    ],
    "final": "ff8fcbcf7c718c7d",
    "score": "0-3",
    "events": 6615
  },
  "42": {
    "roster": "acdb74d6c714fb4a",
    "ticks": [
      "1:44074fdf942f31e4",
      "10:6e76f789c8034c15",
      "100:921b31a3fc68fa2b",
      "1000:69f3e34565ed5cd1",
      "10000:b6afb4ee6554cc88",
      "50000:6c3ac4db3b3391d5",
      "100000:f87b0fae2315e74b"
    ],
    "final": "e40250321100fe02",
    "score": "9-6",
    "events": 6672
  },
  "123456": {
    "roster": "3958e1574a710fbc",
    "ticks": [
      "1:db5139ae22d6f337",
      "10:6124f6504c064c4a",
      "100:3224939cde675193",
      "1000:a699a51232998fca",
      "10000:c296560eb968e895",
      "50000:92b72ddcae55ea57",
      "100000:af7851bf210a8f23"
    ],
    "final": "253344bb9f68d847",
    "score": "2-8",
    "events": 6583
  }
};
