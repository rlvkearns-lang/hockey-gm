import type { Golden } from './golden';

/** Written by scripts/golden-update.ts; every runtime must reproduce these exactly. */
export const GOLDEN_EXPECTED: Record<number, Golden> = {
  "7": {
    "roster": "0b090610110cbefd",
    "ticks": [
      "1:76f794624cb4c58f",
      "10:fb4f0123010eb64c",
      "100:4c65595ba9dbb8c2",
      "1000:4d622442b0399392",
      "10000:5084d50ecd48242a",
      "50000:c2f076a34ee157db",
      "100000:3b9b6163410d2d36"
    ],
    "final": "48ccaca9e3b0ceaf",
    "score": "5-5",
    "events": 6311
  },
  "42": {
    "roster": "44358e87bb016dc7",
    "ticks": [
      "1:9e7e4d9f66bc8f0e",
      "10:fb8b7268104d2f22",
      "100:1899fb48e633cdc4",
      "1000:37aefd8c47557b44",
      "10000:d6d77c846f10a346",
      "50000:576c80cedd423749",
      "100000:cb17b1a42874d7b1"
    ],
    "final": "0f315e50391b26ea",
    "score": "2-5",
    "events": 6310
  },
  "123456": {
    "roster": "8bace99d987e0c08",
    "ticks": [
      "1:7b9fd6b12cd1202f",
      "10:db78872a8d8b013c",
      "100:32f7f3c2c36b4a89",
      "1000:9afcac64d962e0a6",
      "10000:93cfcaeed0846364",
      "50000:5810124d599cbb72",
      "100000:1c58ef3ed639f002"
    ],
    "final": "5da111f5b441af0b",
    "score": "4-3",
    "events": 6580
  }
};
