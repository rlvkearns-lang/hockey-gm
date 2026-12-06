/** The league file's types restated in src/types.ts match `@hockey/data`'s both ways (a compile-time check). */
import { expect, it } from 'vitest';
import type { LeagueFile as DataFile } from '@hockey/data';
import type { LeagueFile } from '../src/types';

type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const same: Same<LeagueFile, DataFile> = true;

it('restates the league file type exactly', () => {
  expect(same).toBe(true);
});
