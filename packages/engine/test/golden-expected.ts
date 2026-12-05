import type { Golden } from './golden';

/** Written by scripts/golden-update.ts; every runtime must reproduce these exactly. */
export const GOLDEN_EXPECTED: Record<number, Golden> = {
  "7": {
    "roster": "0b090610110cbefd",
    "ticks": [
      "1:76f794624cb4c58f",
      "10:fb4f0123010eb64c",
      "100:4c65595ba9dbb8c2",
      "1000:07660d07c6dd934c",
      "10000:47844b9788b3cee0",
      "50000:1de8116b262b2108",
      "100000:e4abc53a758c2b58"
    ],
    "final": "52e38818e423ec41",
    "score": "3-7",
    "events": 6480
  },
  "42": {
    "roster": "bef9db3764c59ebd",
    "ticks": [
      "1:9e7e4d9f66bc8f0e",
      "10:fb8b7268104d2f22",
      "100:1899fb48e633cdc4",
      "1000:4de53630c744d4c0",
      "10000:d678065830994938",
      "50000:6fa547afde21accc",
      "100000:a56f23e2febc0bd4"
    ],
    "final": "d901cf0fe4a5b76b",
    "score": "3-5",
    "events": 6295
  },
  "123456": {
    "roster": "8bace99d987e0c08",
    "ticks": [
      "1:7b9fd6b12cd1202f",
      "10:db78872a8d8b013c",
      "100:32f7f3c2c36b4a89",
      "1000:9afcac64d962e0a6",
      "10000:677b9bfd90b1db6c",
      "50000:e56625ad1252624b",
      "100000:2657df3d3e91bd1c"
    ],
    "final": "81960a6975b9843d",
    "score": "2-3",
    "events": 6551
  }
};
