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
      "10000:ee6f3bff941dbbcb",
      "50000:054384744033d003",
      "100000:f5bf54e487510257"
    ],
    "final": "bc5329bcb1f6d881",
    "score": "4-1",
    "events": 7136
  },
  "42": {
    "roster": "acdb74d6c714fb4a",
    "ticks": [
      "1:44074fdf942f31e4",
      "10:6e76f789c8034c15",
      "100:921b31a3fc68fa2b",
      "1000:2492c46b0fd80cee",
      "10000:7a8a58381c36cf57",
      "50000:07e86fe97f55f0c5",
      "100000:a26ffced70eea9f2"
    ],
    "final": "a2baef48bf78ac74",
    "score": "5-5",
    "events": 7129
  },
  "123456": {
    "roster": "3958e1574a710fbc",
    "ticks": [
      "1:db5139ae22d6f337",
      "10:6124f6504c064c4a",
      "100:3224939cde675193",
      "1000:b24d7463da9c9042",
      "10000:b350581830c55024",
      "50000:01ff782913514bc3",
      "100000:29249cbfebe084ac"
    ],
    "final": "d98bb91e9d30f7ce",
    "score": "1-5",
    "events": 6900
  }
};
