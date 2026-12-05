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
      "10000:5a10c4d5ea57f633",
      "50000:72ead4b40a4f97fc",
      "100000:b2bfb17d9c2e8770"
    ],
    "final": "8d921cc1f2304b9e",
    "score": "3-1",
    "events": 6450
  },
  "42": {
    "roster": "bef9db3764c59ebd",
    "ticks": [
      "1:9e7e4d9f66bc8f0e",
      "10:fb8b7268104d2f22",
      "100:1899fb48e633cdc4",
      "1000:1c26b15e62cffe4d",
      "10000:3665196994b35755",
      "50000:3fae3004e8da926c",
      "100000:efb282d2466ed581"
    ],
    "final": "1a6259e30028e29e",
    "score": "2-4",
    "events": 6557
  },
  "123456": {
    "roster": "8bace99d987e0c08",
    "ticks": [
      "1:7b9fd6b12cd1202f",
      "10:db78872a8d8b013c",
      "100:32f7f3c2c36b4a89",
      "1000:9afcac64d962e0a6",
      "10000:2fc559b0fcc5d5d6",
      "50000:d700b8a4d75ba1b4",
      "100000:e06c63065f77d55c"
    ],
    "final": "f27c7a8af902c305",
    "score": "4-2",
    "events": 6590
  }
};
