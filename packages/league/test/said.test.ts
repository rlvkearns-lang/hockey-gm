/** The optional AI voice in the league state: keeping, reading, cleaning, dropping, saving; and that play never reads it. */
import { beforeAll, describe, expect, it } from 'vitest';
import prospectsJson from '@hockey/data/prospects.json';
import { SAID_MAX, clean, keepSaid, loadFromJson, newLeague, saidFor, saidKey, saveToJson, setAiVoices, simUntil, type LeagueState, type ProspectsFile } from '../src/index';
import { dropGone } from '../src/scouting';
import { report } from '../src/report';
import { fakeSim, leagueFile } from './helpers';

const file = prospectsJson as unknown as ProspectsFile;
let base: LeagueState;
let on: LeagueState;
let id: string;
beforeAll(() => {
  base = newLeague(leagueFile(), 'TOR', 5, { growth: true, prospects: file });
  on = setAiVoices(base, true);
  id = base.prospects!.find((p) => p.club === null && p.year === 2027)!.id;
}, 240000);

describe('keepSaid and saidFor', () => {
  it('keeps the cleaned text for its k, and answers null for another k', () => {
    const st = keepSaid(on, id, 'k1', '  Big   kid.  ');
    expect(saidFor(st, id, 'k1')).toBe('Big kid.');
    expect(saidFor(st, id, 'k2')).toBeNull();
    expect(on.voice?.said).toBeUndefined();
  });
  it('stores nothing with the setting off, and the same state object for an unknown man or an empty text', () => {
    expect(keepSaid(base, id, 'k', 'Big kid.')).toBe(base);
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
  it('turning the setting off keeps what was written, and a state is never edited in place', () => {
    const st = keepSaid(on, id, 'k', 'Big kid.');
    const off = setAiVoices(st, false);
    expect(off).not.toBe(st);
    expect(off.voice).toEqual({ said: { [id]: { k: 'k', text: 'Big kid.' } } });
    expect(st.voice?.ai).toBe(true);
    expect(setAiVoices(base, false)).toBe(base);
    expect('voice' in setAiVoices(on, false)).toBe(false);
  });
});

describe('saidKey', () => {
  it('joins the scout, how he feels, the tags and the character words with bars (no voice, no comp, no standing)', () => {
    const rep = { said: { by: 'A B', feeling: 'for', text: 't' }, strengths: [{ tag: 'skating', label: 'Skating' }, { tag: 'shot', label: 'Shot' }], concerns: [{ tag: 'size', label: 'Size' }], standing: 'up', comp: { id: null, name: 'X Y' }, character: { words: ['a', 'b'] } } as unknown as Parameters<typeof saidKey>[0];
    expect(saidKey(rep)).toBe('A B|for|skating,shot|size|a,b');
  });
});

describe('the league state', () => {
  it('dropGone removes the entry of a man who is gone, and keeps the setting', () => {
    const st = keepSaid(keepSaid(on, id, 'k', 'Big kid.'), 'p1999-1', 'k', 'x');
    expect(st.voice?.said && Object.keys(st.voice.said)).toEqual([id]);
    const gone = { ...st, voice: { ai: true as const, said: { ...st.voice!.said, 'p1999-1': { k: 'k', text: 'gone' } } } };
    const work = { ...gone };
    dropGone(work);
    expect(Object.keys(work.voice!.said!)).toEqual([id]);
    expect(work.voice!.ai).toBe(true);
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
    const filled = keepSaid(setAiVoices(watched, true), id, 'k', 'Big kid.');
    const p = (s: LeagueState) => s.prospects!.find((q) => q.id === id)!;
    expect(report(filled, p(filled))).toEqual(report(watched, p(watched)));
  });
});
