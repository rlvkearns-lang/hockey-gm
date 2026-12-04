import type { Golden } from './golden';

/** Written by scripts/golden-update.ts; every runtime must reproduce these exactly. */
export const GOLDEN_EXPECTED: Record<number, Golden> = {
  "7": {
    "roster": "fdd0da2cea1a01f5",
    "ticks": [
      "1:09225207d0b00d1a",
      "10:743ef079b0171f10",
      "100:e62c68672b8c2578",
      "1000:7374af32178e7d0c",
      "10000:4dfbfa19aaf87bad",
      "50000:a034b8f7a9a3e325",
      "100000:9791f5b5359cae0e"
    ],
    "final": "1b5ca54903d584f5",
    "score": "2-6",
    "events": 7206
  },
  "42": {
    "roster": "acdb74d6c714fb4a",
    "ticks": [
      "1:44074fdf942f31e4",
      "10:6e76f789c8034c15",
      "100:921b31a3fc68fa2b",
      "1000:7b8592f6992ca4f4",
      "10000:df03772a677ead53",
      "50000:68e3a631948a7ac1",
      "100000:04adaef3ca5bf04d"
    ],
    "final": "a622bc13ddf038c1",
    "score": "1-5",
    "events": 6892
  },
  "123456": {
    "roster": "3958e1574a710fbc",
    "ticks": [
      "1:db5139ae22d6f337",
      "10:6124f6504c064c4a",
      "100:3224939cde675193",
      "1000:c5d4134884cc9887",
      "10000:06037399ea46bea0",
      "50000:a5e2555e55f0cf1f",
      "100000:e030126bbafffd68"
    ],
    "final": "4315d0ad87051d07",
    "score": "2-5",
    "events": 6651
  }
};
