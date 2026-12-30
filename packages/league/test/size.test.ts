import { expect, it } from 'vitest';
import { makeClass, newLeague, saveToJson, loadFromJson } from '../src/index';
import { growProspects } from '../src/prospects';
import { agePlayer, summerSize } from '../src/size';
import { leagueFile } from './helpers';

it('a drafted 5′5″ teenager can grow or stay short, with the same outcome after a reload', () => {
  const st = newLeague(leagueFile(), 'TOR', 8, { growth: true });
  const year = Number(st.season.slice(0, 4));
  st.prospects = makeClass(st.seed, year + 1, undefined, new Set()).slice(0, 80).map((p, i) => ({
    ...p, born: (year - 17) + '-01-01', club: 'TOR', picked: [1 + Math.floor(i / 32), i + 1], height: 65, weight: 145,
  }));
  const grown = growProspects(st);
  expect(grown.some(p => p.height > 65)).toBe(true);
  expect(grown.some(p => p.height === 65 && p.weight > 145)).toBe(true);
  expect(grown.every(p => p.height <= 67 && p.weight >= 145)).toBe(true);
  expect(st.prospects.every(p => p.height === 65 && p.weight === 145)).toBe(true);
  expect(growProspects(loadFromJson(saveToJson(st), leagueFile()))).toEqual(grown);
  st.prospects = grown;
  expect(loadFromJson(saveToJson(st), leagueFile()).prospects).toEqual(grown);
});

it('young NHL players can fill out without a change in height or rating', () => {
  const p = { ...newLeague(leagueFile(), 'TOR', 1).clubs[0]!.players[0]!, age: 21, heightCm: 181, weightKg: 74 };
  const results = Array.from({ length: 32 }, (_, seed) => agePlayer(seed, p));
  expect(results.some(q => q.weightKg > 74)).toBe(true);
  for (const q of results) expect(q).toEqual({ ...p, age: 22, weightKg: q.weightKg });
  expect(agePlayer(1, { ...p, age: 23 })).toEqual({ ...p, age: 24 });
  expect(summerSize(1, p.id, 17, 80, 250)).toEqual({ height: 80, weight: 250 });
});
