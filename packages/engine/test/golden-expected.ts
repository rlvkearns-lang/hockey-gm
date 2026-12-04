import type { Golden } from './golden';

/** Written by scripts/golden-update.ts; every runtime must reproduce these exactly. */
export const GOLDEN_EXPECTED: Record<number, Golden> = {
  "7": {
    "roster": "fdd0da2cea1a01f5",
    "ticks": [
      "1:09225207d0b00d1a",
      "10:743ef079b0171f10",
      "100:e62c68672b8c2578",
      "1000:3b153cc34a37a2a6",
      "10000:12db9715e0540166",
      "50000:44381645979bc054",
      "100000:d6bc0889760406f5"
    ],
    "final": "0a0f323320b0a3f6",
    "score": "3-6",
    "events": 7141
  },
  "42": {
    "roster": "acdb74d6c714fb4a",
    "ticks": [
      "1:44074fdf942f31e4",
      "10:6e76f789c8034c15",
      "100:921b31a3fc68fa2b",
      "1000:0b1d3219b70fb789",
      "10000:f49d35c1fac6a0f9",
      "50000:791e1e3c332c2b29",
      "100000:c2436926963fb26b"
    ],
    "final": "31c182ab037e1c89",
    "score": "1-1",
    "events": 7421
  },
  "123456": {
    "roster": "3958e1574a710fbc",
    "ticks": [
      "1:db5139ae22d6f337",
      "10:6124f6504c064c4a",
      "100:3224939cde675193",
      "1000:268cf936747361e3",
      "10000:2e8185f37caac449",
      "50000:347622dfc62e8cd3",
      "100000:a46e53e4c677ad90"
    ],
    "final": "42b5b7fe4f3b649e",
    "score": "4-6",
    "events": 6952
  }
};
