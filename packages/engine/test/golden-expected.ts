import type { Golden } from './golden';

/** Written by scripts/golden-update.ts; every runtime must reproduce these exactly. */
export const GOLDEN_EXPECTED: Record<number, Golden> = {
  "7": {
    "roster": "fdd0da2cea1a01f5",
    "ticks": [
      "1:09225207d0b00d1a",
      "10:743ef079b0171f10",
      "100:e62c68672b8c2578",
      "1000:c8c8457f3ef50869",
      "10000:5018262bf10c984d",
      "50000:0941819d95755012",
      "100000:f77b5ccd6d1ae457"
    ],
    "final": "e09488f5ea85f9ab",
    "score": "1-2",
    "events": 7086
  },
  "42": {
    "roster": "acdb74d6c714fb4a",
    "ticks": [
      "1:44074fdf942f31e4",
      "10:6e76f789c8034c15",
      "100:921b31a3fc68fa2b",
      "1000:69f3e34565ed5cd1",
      "10000:25d79264da1e458a",
      "50000:c6e34d44653ea881",
      "100000:5558f809a79ae074"
    ],
    "final": "5f61b7595a7630ec",
    "score": "4-2",
    "events": 6992
  },
  "123456": {
    "roster": "3958e1574a710fbc",
    "ticks": [
      "1:db5139ae22d6f337",
      "10:6124f6504c064c4a",
      "100:3224939cde675193",
      "1000:0302a1c0e2a0736a",
      "10000:b091c8496f64ee2e",
      "50000:a6c42deb6c07241f",
      "100000:11030ba51fd49c83"
    ],
    "final": "3facad4f77fd63bb",
    "score": "1-3",
    "events": 6555
  }
};
