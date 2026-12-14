/** The AI voice, page side: the prompt, the cleaning, the request and its three outcomes, the host's `sample`. */
import { afterEach, describe, expect, it } from 'vitest';
import { GUIDE, SAID_MAX, clean as leagueClean } from '@hockey/league';
import { askScout, clean, promptFor, sampleOf, type Facts, type Sample } from './ai-voice';

const FACTS: Facts = {
  name: 'Alex Rowe', position: 'LW', height: '6\'1"', team: 'Kelowna Rockets', league: 'WHL', type: 'Sniper', strengths: ['Shot', 'Skating'], concerns: ['Defence'],
  character: ['Driven', 'Quiet'], comp: 'Some Veteran', standing: 'sleeper', voice: 'dry', talk: 2, tone: 'hedge',
};
const host = (g: unknown): void => { (globalThis as { claude?: unknown }).claude = g; };
afterEach(() => { delete (globalThis as { claude?: unknown }).claude; });

describe('promptFor', () => {
  it('holds the voice guide, the length, the tone and every fact', () => {
    const p = promptFor(FACTS);
    expect(p).toContain(GUIDE.dry);
    expect(p).toContain('Write 2 sentences, under 300 characters, plain text only, no quotation marks, no lists.');
    expect(p).toContain('You are careful and hedge.');
    for (const x of ['Alex Rowe', '6\'1"', 'LW', 'Kelowna Rockets', 'WHL', 'Sniper', 'Shot, Skating', 'Defence', 'Driven, Quiet', 'Some Veteran', 'a late name the public lists are missing']) expect(p).toContain(x);
    expect(p).not.toContain('undefined');
    expect(p.replace(/never club/g, '')).not.toMatch(/club/i);
  });
  it('leaves out a fact that is not known, and says one sentence, certain, or nothing for an even tone', () => {
    const p = promptFor({ ...FACTS, type: null, strengths: [], concerns: [], character: [], comp: null, standing: null, talk: 1, tone: 'even' });
    for (const label of ['Type:', 'Strengths:', 'Concerns:', 'Character:', 'Reminds him of:', 'Where he stands:']) expect(p).not.toContain(label);
    expect(p).toContain('Prospect:'); expect(p).toContain('Position:'); expect(p).toContain('Plays for:');
    expect(p).toContain('Write 1 sentence,');
    expect(p).not.toMatch(/hedge\.|never hedge/);
    expect(promptFor({ ...FACTS, tone: 'sure' })).toContain('You are certain and never hedge.');
    expect(promptFor({ ...FACTS, standing: 'top' })).toContain('top of the class on every list');
  });
});

describe('clean', () => {
  it('is the league\'s one function: one line, cut at a sentence end', () => {
    expect(clean).toBe(leagueClean);
    expect(clean(' a\n\n b  c ')).toBe('a b c');
    const text = `${'Short one. '.repeat(60)}`;
    const out = clean(text);
    expect(out.length).toBeLessThanOrEqual(SAID_MAX);
    expect(out.endsWith('.')).toBe(true);
    expect(clean('x'.repeat(900))).toHaveLength(SAID_MAX);
  });
});

describe('askScout', () => {
  it('an answer is cleaned; an empty one is null', async () => {
    const calls: unknown[][] = [];
    const ok: Sample = async (...a) => { calls.push(a); return { text: '  <b>Big</b>\nkid. ', truncated: false }; };
    expect(await askScout(ok, 'P')).toEqual({ text: '<b>Big</b> kid.' });
    expect(calls).toEqual([['P', { modelTier: 'quick' }]]);
    expect(await askScout(async () => ({ text: '  ', truncated: false }), 'P')).toBeNull();
  });
  it('not_granted is a refusal, any other rejection is null, and it never throws', async () => {
    expect(await askScout(async () => { throw { code: 'not_granted' }; }, 'P')).toEqual({ refused: true });
    expect(await askScout(async () => { throw { code: 'rate_limited' }; }, 'P')).toBeNull();
    expect(await askScout(async () => { throw new Error('x'); }, 'P')).toBeNull();
    expect(await askScout(async () => { throw null; }, 'P')).toBeNull();
  });
});

describe('sampleOf', () => {
  it('is null with no host, a host with no sample, or a host that throws; else the function', async () => {
    expect(await sampleOf()).toBeNull();
    host({ use: async () => null });
    expect(await sampleOf()).toBeNull();
    host({ use: async () => { throw new Error('no'); } });
    expect(await sampleOf()).toBeNull();
    const fn: Sample = async () => ({ text: 'x', truncated: false });
    host({ use: async (n: string) => (n === 'sample' ? fn : null) });
    expect(await sampleOf()).toBe(fn);
  });
});
