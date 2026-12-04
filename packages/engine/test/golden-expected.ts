import type { Golden } from './golden';

/** Written by scripts/golden-update.ts; every runtime must reproduce these exactly. */
export const GOLDEN_EXPECTED: Record<number, Golden> = {
  "7": {
    "roster": "fdd0da2cea1a01f5",
    "ticks": [
      "1:09225207d0b00d1a",
      "10:743ef079b0171f10",
      "100:e62c68672b8c2578",
      "1000:84a7fb59b7eb87c5",
      "10000:d93db1b7cd5b6bd1",
      "50000:c26d20db08aa8536",
      "100000:26a1149672d76402"
    ],
    "final": "07b78d41d7f4712d",
    "score": "0-3",
    "events": 7025
  },
  "42": {
    "roster": "acdb74d6c714fb4a",
    "ticks": [
      "1:44074fdf942f31e4",
      "10:6e76f789c8034c15",
      "100:57e63d8ac92642ab",
      "1000:367aa1dc3d33ccb1",
      "10000:d4340b4aea375a4c",
      "50000:9c67ecc7b3cd2fb2",
      "100000:2efeffeaa5ac1a00"
    ],
    "final": "50d5f134025a2db7",
    "score": "2-2",
    "events": 7594
  },
  "123456": {
    "roster": "3958e1574a710fbc",
    "ticks": [
      "1:db5139ae22d6f337",
      "10:6124f6504c064c4a",
      "100:3224939cde675193",
      "1000:68ff07f730662d7e",
      "10000:8825bc3e51cb0276",
      "50000:0d4dc53b4be98154",
      "100000:52ccb010a51c81eb"
    ],
    "final": "6a87aa661d023c9c",
    "score": "1-4",
    "events": 7105
  }
};
