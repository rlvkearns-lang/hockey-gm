/** The AI's note, page side: the prompt, the cleaning, the request and its three outcomes, the host's `sample`. */
import { afterEach, describe, expect, it } from 'vitest';
import { SAID_MAX, clean as leagueClean } from '@hockey/league';
import { askScout, clean, promptFor, sampleOf, type Facts, type Sample } from './ai-voice';

const FACTS: Facts = {
  last: 'Rowe', goalie: false, character: ['Driven', 'Quiet'], ours: 12, board: 31, feeling: 'for', talk: 2, tone: 'hedge',
  facts: {
    decides: ['hands like nothing he has seen', 'works every shift'], other: ['a step slow'],
    saw: [{ date: 'Mar 3', opponent: 'Kelowna', away: true, did: 'two goals, ran their top line' }, { date: 'Feb 11', opponent: 'Spokane', away: false, did: 'quiet night' }],
    seen: 4, season: '31 goals in 52 games', becomes: 'Top-line forward', comp: 'Some Veteran', sure: 'medium',
    colleague: { name: 'Pat Moss', side: 'lower' }, standout: 'Hands', rounds: { ours: 1, board: 2 },
  },
};
const host = (g: unknown): void => { (globalThis as { claude?: unknown }).claude = g; };
afterEach(() => { delete (globalThis as { claude?: unknown }).claude; });
const NO_FACTS: Facts['facts'] = { decides: [], other: [], saw: [], seen: 0, season: null, becomes: null, comp: null, sure: 'low', colleague: null, standout: null, rounds: { ours: 3, board: 3 } };

describe('promptFor', () => {
  it('holds the frame, the length for his talk, the tone and every note', () => {
    const p = promptFor(FACTS);
    expect(p).toContain('You are a hockey scout on the phone with your general manager about a draft prospect.');
    expect(p).toContain('so do not read them back to him.');
    expect(p).toContain('Three short sentences at most, under 300 characters, plain text, no quotation marks, no lists.');
    expect(p).toContain('You are careful and hedge.');
    expect(p).toContain('Call him Rowe or he.');
    expect(p).toContain('Say team, not club.');
    for (const x of [
      'What stands out above everything: Hands', 'What decides it for you: hands like nothing he has seen; works every shift', 'On the other side: a step slow',
      'Nights you watched him: Mar 3, at Kelowna: two goals, ran their top line; Feb 11, against Spokane: quiet night',
      'Times you have seen him: 4', 'His season: 31 goals in 52 games', 'What you think he becomes: Top-line forward', 'Reminds you of: Some Veteran', 'Character: Driven, Quiet',
      'Your list: 12, round 1', 'Public lists: 31, round 2', 'How sure you are: medium', 'A colleague: Pat Moss has him lower than you do',
    ]) expect(p).toContain(x);
    expect(p).not.toContain('undefined');
    expect(p.replace(/not club/g, '')).not.toMatch(/club/i);
  });
  it('the length follows his talk', () => {
    expect(promptFor({ ...FACTS, talk: 1 })).toContain('Two short sentences at most,');
    expect(promptFor({ ...FACTS, talk: 3 })).toContain('Four short sentences at most,');
  });
  it('each lean has its own line, and only that one', () => {
    const lines: Record<Facts['feeling'], string> = {
      must: 'You want your team to draft him and you would not wait: say so.',
      for: 'You have him higher than the public lists and would take him ahead of where they have him.',
      fine: 'You have him about where the public lists do.',
      against: 'You have him lower than the public lists and would let another team take him there.',
      bust: 'The public lists have him high and you do not believe it: you would not spend that pick on him.',
    };
    for (const f of Object.keys(lines) as Facts['feeling'][]) {
      const p = promptFor({ ...FACTS, feeling: f });
      for (const g of Object.keys(lines) as Facts['feeling'][]) expect(p.includes(lines[g])).toBe(g === f);
    }
  });
  it('the standout line only for a man with a standout; no line for an empty part; no height or team', () => {
    expect(promptFor(FACTS)).toContain('One thing about him is special and it is why he is where he is: dwell on it');
    const p = promptFor({ ...FACTS, facts: NO_FACTS, character: [], tone: 'even' });
    expect(p).not.toContain('One thing about him is special');
    for (const label of ['What stands out', 'What decides', 'On the other side', 'Nights you watched', 'Times you have seen', 'His season', 'What you think he becomes', 'Reminds you of', 'Character:', 'A colleague']) expect(p).not.toContain(label);
    expect(p).toContain('Your list: 12, round 3');
    expect(p).not.toMatch(/hedge\.|never hedge/);
    expect(p).not.toContain('  ');
    expect(promptFor({ ...FACTS, tone: 'sure' })).toContain('You are certain and never hedge.');
    expect(p.split('Rowe').length - 1).toBe(1);
    expect(p).not.toMatch(/6'|WHL|Rockets|Prospect:/);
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
    expect(calls).toEqual([['P', { modelTier: 'default' }]]);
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
