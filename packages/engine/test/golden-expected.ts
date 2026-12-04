import type { Golden } from './golden';

/** Written by scripts/golden-update.ts; every runtime must reproduce these exactly. */
export const GOLDEN_EXPECTED: Record<number, Golden> = {
  "7": {
    "roster": "fdd0da2cea1a01f5",
    "ticks": [
      "1:09225207d0b00d1a",
      "10:743ef079b0171f10",
      "100:696e9aab139a305c",
      "1000:fe107bc9190ad340",
      "10000:f2ce5300b3307906",
      "50000:214e9ca6757bf858",
      "100000:8089f3579bc47306"
    ],
    "final": "47e4cfe5b55236a7",
    "score": "2-3",
    "events": 8693
  },
  "42": {
    "roster": "acdb74d6c714fb4a",
    "ticks": [
      "1:44074fdf942f31e4",
      "10:6e76f789c8034c15",
      "100:c27182c8a7df78f4",
      "1000:a06b2c0458d85bbf",
      "10000:92067da4f1853be2",
      "50000:1da4f01879ca1504",
      "100000:30113a7ffce138cf"
    ],
    "final": "cb3e7d1d7cab27a2",
    "score": "2-2",
    "events": 8607
  },
  "123456": {
    "roster": "3958e1574a710fbc",
    "ticks": [
      "1:db5139ae22d6f337",
      "10:6124f6504c064c4a",
      "100:f21ee8a2cd07962c",
      "1000:5de160bcdd0453a7",
      "10000:accdec6b6e604c9b",
      "50000:1f8475a70d62b52e",
      "100000:2a549ddfce79bf18"
    ],
    "final": "1b423e1ea2fcda2c",
    "score": "1-3",
    "events": 7965
  }
};
