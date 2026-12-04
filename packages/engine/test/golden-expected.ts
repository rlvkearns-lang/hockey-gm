import type { Golden } from './golden';

/** Written by scripts/golden-update.ts; every runtime must reproduce these exactly. */
export const GOLDEN_EXPECTED: Record<number, Golden> = {
  "7": {
    "roster": "fdd0da2cea1a01f5",
    "ticks": [
      "1:09225207d0b00d1a",
      "10:743ef079b0171f10",
      "100:e62c68672b8c2578",
      "1000:7374af326b24a2f9",
      "10000:d5a737639b4b5440",
      "50000:f7cc10c0d223f90e",
      "100000:5f9a6bfc1fb46da5"
    ],
    "final": "f24b787beadf8d75",
    "score": "4-2",
    "events": 7097
  },
  "42": {
    "roster": "acdb74d6c714fb4a",
    "ticks": [
      "1:44074fdf942f31e4",
      "10:6e76f789c8034c15",
      "100:921b31a3fc68fa2b",
      "1000:d61c5e00f6205bcc",
      "10000:7eb650ae44c2acbd",
      "50000:ba3d1ab6c3ef5f48",
      "100000:b92b5be80b07611a"
    ],
    "final": "b8c4d7b35a021058",
    "score": "4-5",
    "events": 7150
  },
  "123456": {
    "roster": "3958e1574a710fbc",
    "ticks": [
      "1:db5139ae22d6f337",
      "10:6124f6504c064c4a",
      "100:3224939cde675193",
      "1000:b24d7463da9c9042",
      "10000:a2eb7a808e1e908f",
      "50000:4bb37d4e86a453a9",
      "100000:505f327012db530c"
    ],
    "final": "c0ee90d8c13d880e",
    "score": "2-3",
    "events": 6997
  }
};
