/** The league file's types restated in src/types.ts match `@hockey/data`'s both ways (a compile-time check). */
import { expect, it } from 'vitest';
import type { LeagueFile as DataFile, CareersFile as DataCareers, CareerBook as DataBook, SkaterLine as DataSkaterLine, GoalieLine as DataGoalieLine } from '@hockey/data';
import type { LeagueFile, CareersFile, CareerBook, SkaterLine, GoalieLine } from '../src/types';
import type { RecordsFile as DataRecords, RealMark as DataMark, RecordStat as DataStat } from '@hockey/data';
import type { RecordsFile, RealMark, RecordStat } from '../src/types';
import type { ProspectsFile as DataProspects, RealProspect as DataProspect } from '@hockey/data';
import type { ProspectsFile, RealProspect } from '../src/types';

type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const same: Same<LeagueFile, DataFile> = true;

const sameCareers: Same<CareersFile, DataCareers> = true;
const sameBook: Same<CareerBook, DataBook> = true;
const sameSkater: Same<SkaterLine, DataSkaterLine> = true;
const sameGoalie: Same<GoalieLine, DataGoalieLine> = true;

it('restates the careers file types exactly', () => {
  expect([sameCareers, sameBook, sameSkater, sameGoalie]).toEqual([true, true, true, true]);
});

it('restates the league file type exactly', () => {
  expect(same).toBe(true);
});

it('restates the records file types exactly', () => {
  const r: Same<RecordsFile, DataRecords> = true;
  const m: Same<RealMark, DataMark> = true;
  const s: Same<RecordStat, DataStat> = true;
  expect([r, m, s]).toEqual([true, true, true]);
});

it('restates the prospects file types exactly', () => {
  const f: Same<ProspectsFile, DataProspects> = true;
  const p: Same<RealProspect, DataProspect> = true;
  expect([f, p]).toEqual([true, true]);
});
