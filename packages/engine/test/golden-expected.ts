import type { Golden } from './golden';

/** Written by scripts/golden-update.ts; every runtime must reproduce these exactly. */
export const GOLDEN_EXPECTED: Record<number, Golden> = {
  "7": {
    "roster": "fdd0da2cea1a01f5",
    "ticks": [
      "1:09225207d0b00d1a",
      "10:743ef079b0171f10",
      "100:f9931efba17d5b78",
      "1000:85f19988162fffba",
      "10000:89e2c2d043dd4884",
      "50000:3360ca41545eb3e8",
      "100000:297218e94d4eb682"
    ],
    "final": "d3e5e16bfb0f6380",
    "score": "1-5",
    "events": 7045
  },
  "42": {
    "roster": "acdb74d6c714fb4a",
    "ticks": [
      "1:44074fdf942f31e4",
      "10:6e76f789c8034c15",
      "100:54e163994632da86",
      "1000:be0353ca79e02457",
      "10000:c840e59a505b6672",
      "50000:31967978da9b080f",
      "100000:e41a6a95e4f5894c"
    ],
    "final": "7f7bfde4096deecc",
    "score": "1-1",
    "events": 6982
  },
  "123456": {
    "roster": "3958e1574a710fbc",
    "ticks": [
      "1:db5139ae22d6f337",
      "10:6124f6504c064c4a",
      "100:1228de6ed94ca85e",
      "1000:23f5ff5eccc82a81",
      "10000:582ad20939ee75ad",
      "50000:dc9b8eefa8caaa78",
      "100000:ee22ff41a2a236b3"
    ],
    "final": "7030a821fccb09d1",
    "score": "2-3",
    "events": 6701
  }
};
