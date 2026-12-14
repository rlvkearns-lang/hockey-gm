/** The optional AI voice in the league state: keeping, reading, cleaning, dropping, saving; and that play never reads it. */
import { beforeAll, describe, expect, it } from 'vitest';
import prospectsJson from '@hockey/data/prospects.json';
import * as league from '../src/index';
import { SAID_MAX, clean, keepSaid, loadFromJson, newLeague, saidFor, saidKey, saveToJson, simUntil, type LeagueState, type ProspectsFile } from '../src/index';
import { dropGone } from '../src/scouting';
import { report } from '../src/report';
import { fakeSim, leagueFile } from './helpers';

const file = prospectsJson as unknown as ProspectsFile;
let base: LeagueState;
let on: LeagueState;
let id: string;
beforeAll(() => {
  base = newLeague(leagueFile(), 'TOR', 5, { growth: true, prospects: file });
  on = base;                                  // there is no setting any more: the AI voice is always on
  id = base.prospects!.find((p) => p.club === null && p.year === 2027)!.id;
}, 240000);

describe('keepSaid and saidFor', () => {
  it('keeps the cleaned text for its k, and answers null for another k', () => {
    const st = keepSaid(on, id, 'k1', '  Big   kid.  ');
    expect(saidFor(st, id, 'k1')).toBe('Big kid.');
    expect(saidFor(st, id, 'k2')).toBeNull();
    expect(on.voice?.said).toBeUndefined();
  });
  it('keeps with no setting, and gives the same state object for an unknown man or an empty text', () => {
    expect(saidFor(keepSaid(base, id, 'k', 'Big kid.'), id, 'k')).toBe('Big kid.');
    expect('setAiVoices' in league).toBe(false);
    expect(keepSaid(on, 'nobody', 'k', 'Big kid.')).toBe(on);
    expect(keepSaid(on, id, 'k', ' \n ')).toBe(on);
  });
  it('stores 2,000 characters with line breaks as one line of at most 400', () => {
    const long = Array.from({ length: 100 }, (_, i) => `Sentence number ${i} is here.\n`).join('').padEnd(2000, 'x');
    expect(long.length).toBeGreaterThanOrEqual(2000);
    const text = saidFor(keepSaid(on, id, 'k', long), id, 'k')!;
    expect(text).not.toMatch(/\n/);
    expect(text.length).toBeLessThanOrEqual(SAID_MAX);
    expect(text.endsWith('.')).toBe(true);
    expect(clean(`${'a'.repeat(500)}`)).toHaveLength(SAID_MAX);
  });
  it('an old save with the setting (voice.ai) loads, its text is read, and keeping works on it', () => {
    const old = JSON.parse(saveToJson(keepSaid(base, id, 'k', 'Big kid.'))) as Record<string, unknown>;
    old.voice = { ai: true, said: { [id]: { k: 'k', text: 'Big kid.' } } };
    const loaded = loadFromJson(JSON.stringify(old));
    expect(saidFor(loaded, id, 'k')).toBe('Big kid.');
    expect(saidFor(keepSaid(loaded, id, 'k2', 'Small kid.'), id, 'k2')).toBe('Small kid.');
  });
  it('a state is never edited in place', () => {
    const st = keepSaid(on, id, 'k', 'Big kid.');
    expect(on.voice).toBeUndefined();
    expect(keepSaid(st, id, 'k', 'Other.')).not.toBe(st);
    expect(saidFor(st, id, 'k')).toBe('Big kid.');
  });
});

describe('saidKey', () => {
  it('joins the scout, how he feels, the tags, the character words and the dates of the nights he would tell with bars (no voice, no comp, no standing)', () => {
    const rep = { said: { by: 'A B', feeling: 'for', text: 't' }, strengths: [{ tag: 'skating', label: 'Skating' }, { tag: 'shot', label: 'Shot' }], concerns: [{ tag: 'size', label: 'Size' }], standing: 'up', comp: { id: null, name: 'X Y' }, character: { words: ['a', 'b'] }, facts: null } as unknown as Parameters<typeof saidKey>[0];
    expect(saidKey(rep)).toBe('A B|for|skating,shot|size|a,b|');
    const saw = (dates: string[]) => ({ ...rep, facts: { saw: dates.map((date) => ({ date, opponent: 'X', away: false, did: 'a goal' })) } }) as unknown as Parameters<typeof saidKey>[0];
    expect(saidKey(saw(['2027-01-09', '2026-11-20']))).toBe('A B|for|skating,shot|size|a,b|2027-01-09,2026-11-20');
    expect(saidKey(saw(['2027-02-03', '2026-11-20']))).not.toBe(saidKey(saw(['2027-01-09', '2026-11-20'])));
  });
});

describe('the league state', () => {
  it('dropGone removes the entry of a man who is gone', () => {
    const st = keepSaid(keepSaid(on, id, 'k', 'Big kid.'), 'p1999-1', 'k', 'x');
    expect(st.voice?.said && Object.keys(st.voice.said)).toEqual([id]);
    const gone = { ...st, voice: { said: { ...st.voice!.said, 'p1999-1': { k: 'k', text: 'gone' } } } };
    const work = { ...gone };
    dropGone(work);
    expect(Object.keys(work.voice!.said!)).toEqual([id]);
    const only: LeagueState = { ...base, voice: { said: { 'p1999-1': { k: 'k', text: 'gone' } } } };
    dropGone(only);
    expect(only.voice).toBeUndefined();
  });
  it('a save round trip keeps voice; a save without it loads with none', () => {
    const st = keepSaid(on, id, 'k', 'Big kid.');
    expect(loadFromJson(saveToJson(st)).voice).toEqual(st.voice);
    expect(loadFromJson(saveToJson(base)).voice).toBeUndefined();
    expect('voice' in JSON.parse(saveToJson(base))).toBe(false);
  });
  it('two leagues from one seed, one with the AI voice filled, play a month alike apart from voice itself', () => {
    const filled = keepSaid(on, id, 'k', 'Big kid.');
    const a = simUntil(base, fakeSim(), { date: '2026-11-15' }), b = simUntil(filled, fakeSim(), { date: '2026-11-15' });
    const { voice: _v, ...rest } = b;
    expect(JSON.stringify(rest)).toBe(JSON.stringify(a));
    expect(b.voice).toBeDefined();
  });
  it('report() does not read it', () => {
    const watched = { ...base, viewings: { [id]: base.scouts!.map(() => 6) } };
    const filled = keepSaid(watched, id, 'k', 'Big kid.');
    const p = (s: LeagueState) => s.prospects!.find((q) => q.id === id)!;
    expect(report(filled, p(filled))).toEqual(report(watched, p(watched)));
  });
});
