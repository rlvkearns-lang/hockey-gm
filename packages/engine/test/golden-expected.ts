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
      "10000:cb3abc21ef3f6b1e",
      "50000:4192a5141b663ad7",
      "100000:27c86d2beb3be6cf"
    ],
    "final": "bc2d9398e4108f7c",
    "score": "0-4",
    "events": 8503
  },
  "42": {
    "roster": "acdb74d6c714fb4a",
    "ticks": [
      "1:44074fdf942f31e4",
      "10:6e76f789c8034c15",
      "100:9ec51cd9afda09c8",
      "1000:3782aa67d6fab901",
      "10000:81e3b3c51aef802f",
      "50000:dfc451bcbf0562f0",
      "100000:0d73cfe2c9dab440"
    ],
    "final": "c0c942f5b86f9800",
    "score": "3-0",
    "events": 8527
  },
  "123456": {
    "roster": "3958e1574a710fbc",
    "ticks": [
      "1:db5139ae22d6f337",
      "10:6124f6504c064c4a",
      "100:f21ee8a2cd07962c",
      "1000:7b2aaf4271fd2515",
      "10000:aa4069e17dbbbb87",
      "50000:a9cefd8b504468a4",
      "100000:5234509ff41c20fc"
    ],
    "final": "ed3cca66f7953807",
    "score": "1-4",
    "events": 7851
  }
};
