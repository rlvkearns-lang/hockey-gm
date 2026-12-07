import type { Golden } from './golden';

/** Written by scripts/golden-update.ts; every runtime must reproduce these exactly. */
export const GOLDEN_EXPECTED: Record<number, Golden> = {
  "7": {
    "roster": "066f707a07296c06",
    "ticks": [
      "1:76f794624cb4c58f",
      "10:fb4f0123010eb64c",
      "100:4c65595ba9dbb8c2",
      "1000:07660d07c6dd934c",
      "10000:551cd1211a00e5ee",
      "50000:1ec7eb8a93ffc02a",
      "100000:a54a9e01143148ee"
    ],
    "final": "4bbbf20b95a760a8",
    "score": "4-4",
    "events": 6509
  },
  "42": {
    "roster": "5e7033a7d3a89899",
    "ticks": [
      "1:9e7e4d9f66bc8f0e",
      "10:fb8b7268104d2f22",
      "100:1899fb48e633cdc4",
      "1000:4de53630c744d4c0",
      "10000:d678065830994938",
      "50000:a8c5dc8565b4d6df",
      "100000:a5b16882f2b147be"
    ],
    "final": "bb8401428f213acb",
    "score": "3-5",
    "events": 6269
  },
  "123456": {
    "roster": "2d6d16ff778e7a18",
    "ticks": [
      "1:7b9fd6b12cd1202f",
      "10:db78872a8d8b013c",
      "100:32f7f3c2c36b4a89",
      "1000:9afcac64d962e0a6",
      "10000:677b9bfd90b1db6c",
      "50000:7cc9f8d638561c18",
      "100000:d1e69188d87872ce"
    ],
    "final": "c97ac11b461f8298",
    "score": "3-4",
    "events": 6571
  }
};
