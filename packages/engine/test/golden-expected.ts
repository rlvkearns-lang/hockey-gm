import type { Golden } from './golden';

/** Written by scripts/golden-update.ts; every runtime must reproduce these exactly. */
export const GOLDEN_EXPECTED: Record<number, Golden> = {
  "7": {
    "roster": "fdd0da2cea1a01f5",
    "ticks": [
      "1:09225207d0b00d1a",
      "10:743ef079b0171f10",
      "100:696e9aab139a305c",
      "1000:f4affb29ec228c1c",
      "10000:87ed088f62d85088",
      "50000:2c1b014809c5a366",
      "100000:ec254ab99d117fbe"
    ],
    "final": "bb57e3ced9a50565",
    "score": "2-2",
    "events": 8012
  },
  "42": {
    "roster": "acdb74d6c714fb4a",
    "ticks": [
      "1:44074fdf942f31e4",
      "10:6e76f789c8034c15",
      "100:c27182c8a7df78f4",
      "1000:7497105b77dfb6ec",
      "10000:895fafbb6a4f0d10",
      "50000:7b41bde184ac64a0",
      "100000:43681989e3bd11e9"
    ],
    "final": "6b177ba4c0daa040",
    "score": "4-3",
    "events": 8619
  },
  "123456": {
    "roster": "3958e1574a710fbc",
    "ticks": [
      "1:db5139ae22d6f337",
      "10:6124f6504c064c4a",
      "100:f21ee8a2cd07962c",
      "1000:0f9b156c2f52f123",
      "10000:ed7ebf7589e0fa84",
      "50000:911d3d333e54c859",
      "100000:131c96d5e7a29703"
    ],
    "final": "1b32a8ae339c22f3",
    "score": "1-3",
    "events": 8036
  }
};
