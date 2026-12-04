import type { Golden } from './golden';

/** Written by scripts/golden-update.ts; every runtime must reproduce these exactly. */
export const GOLDEN_EXPECTED: Record<number, Golden> = {
  "7": {
    "roster": "fdd0da2cea1a01f5",
    "ticks": [
      "1:09225207d0b00d1a",
      "10:743ef079b0171f10",
      "100:696e9aab139a305c",
      "1000:dd14f4d726164323",
      "10000:9009d1ec5d916cfe",
      "50000:d34d193af42b7a7a",
      "100000:b3c3d74c6ca5c5ab"
    ],
    "final": "bdfff9b5e4d613b7",
    "score": "0-0",
    "events": 8060
  },
  "42": {
    "roster": "acdb74d6c714fb4a",
    "ticks": [
      "1:44074fdf942f31e4",
      "10:6e76f789c8034c15",
      "100:9ec51cd9afda09c8",
      "1000:3782aa67d6fab901",
      "10000:e9eaeb18a2eb2d33",
      "50000:c0b40f025cb436c9",
      "100000:2dc65dc22699a336"
    ],
    "final": "47ea168738eefb37",
    "score": "6-3",
    "events": 8639
  },
  "123456": {
    "roster": "3958e1574a710fbc",
    "ticks": [
      "1:db5139ae22d6f337",
      "10:6124f6504c064c4a",
      "100:f21ee8a2cd07962c",
      "1000:7b2aaf4271fd2515",
      "10000:4dad9d203bab73a3",
      "50000:44a3cc8898b6ea48",
      "100000:5d680e3df45ca6a8"
    ],
    "final": "08294e83e4b8f634",
    "score": "2-4",
    "events": 7800
  }
};
