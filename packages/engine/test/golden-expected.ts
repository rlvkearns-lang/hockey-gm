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
      "10000:4d7b8250acd5cc61",
      "50000:9fd1f42f8651c4c0",
      "100000:f3433e2bb2437d67"
    ],
    "final": "272a5c3e45d3fb1e",
    "score": "3-4",
    "events": 6809
  },
  "42": {
    "roster": "acdb74d6c714fb4a",
    "ticks": [
      "1:44074fdf942f31e4",
      "10:6e76f789c8034c15",
      "100:921b31a3fc68fa2b",
      "1000:2492c46b0fd80cee",
      "10000:5128b18ae9eabdb6",
      "50000:9794bec2b29af1ac",
      "100000:c14e28d5e30d59c9"
    ],
    "final": "59b6cec12bc33a6a",
    "score": "2-4",
    "events": 7255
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
      "100000:3021344bf2d65536"
    ],
    "final": "b9aa023c4cfef34b",
    "score": "1-4",
    "events": 6763
  }
};
