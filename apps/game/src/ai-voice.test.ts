/** The AI's note, page side: the prompt, the cleaning, the request and its three outcomes, the host's `sample`. */
import { afterEach, describe, expect, it } from 'vitest';
import { SAID_MAX, clean as leagueClean } from '@hockey/league';
import { askScout, clean, dayOf, placeOf, promptFor, relationOf, sampleOf, type Facts, type Sample } from './ai-voice';

const FACTS: Facts = {
  last: 'Rowe', character: ['Driven', 'Quiet'], ours: 12, board: 47, feeling: 'for', talk: 2, tone: 'hedge',
  facts: {
    decides: ['hands like nothing he has seen', 'works every shift'], other: ['a step slow'],
    saw: [{ date: '2026-12-19', opponent: 'Kelowna', away: true, did: 'two goals and an assist on five shots' }, { date: '2027-02-11', opponent: 'Spokane', away: false, did: 'no points' }],
    seen: 4, season: '52 games, 31 goals, 20 assists', becomes: 'Top-line forward', comp: 'Some Veteran', sure: 'medium',
    colleague: { name: 'Pat Moss', side: 'lower' }, standout: 'Hands', rounds: { ours: 1, board: 2 },
  },
};
const host = (g: unknown): void => { (globalThis as { claude?: unknown }).claude = g; };
afterEach(() => { delete (globalThis as { claude?: unknown }).claude; });
const NO_FACTS: Facts['facts'] = { decides: [], other: [], saw: [], seen: 0, season: null, becomes: null, comp: null, sure: 'low', colleague: null, standout: null, rounds: { ours: 3, board: 3 } };

/** The head of the prompt (its first line) as its sentences. */
const headOf = (p: string): string => p.split('\n')[0]!;
const LEANS: Record<Facts['feeling'], string> = {
  must: 'You want your team to draft him and you would not wait for him.',
  for: 'You like him more than the public lists do and would take him ahead of where they have him.',
  fine: 'You see him about the way the public lists do.',
  against: 'You like him less than the public lists do and would let another team take him there.',
  bust: 'The public lists have him high and you do not believe it: you would not spend that pick on him.',
};

describe('promptFor (Ruling N.14)', () => {
  it('the head is the fifteen sentences, in order, joined by a space', () => {
    expect(headOf(promptFor(FACTS))).toBe([
      'You are a hockey scout on the phone with your general manager about a draft prospect.',
      "He has the player's card open in front of him: the name, size, position, team, the strengths and concerns, the character words and where the lists have him. Do not read any of that back to him.",
      'Talk to him the way you would about a kid you have watched and have a feeling about.',
      'Three short sentences at most, under 300 characters, plain text, no quotation marks, no lists.',
      'Talk about what stays with you; you do not have to cover everything, and you do not have to use every note below.',
      'One thing about him is special and it is why he is where he is: dwell on it, in your own words, the way you would if you had seen it yourself.',
      'You like him more than the public lists do and would take him ahead of where they have him.',
      'Let that come through the way it would on the phone; you do not have to announce it.',
      'If it comes naturally you can bring up a night he was watched, what you would do with the pick, how sure you are, or a colleague who sees him differently; none of that is required.',
      'Do not talk about yourself or how you scout.',
      'You are careful and hedge.',
      'Everything you say about him must come from the notes below: add nothing that is not there, invent no numbers and no games.',
      'Call him Rowe or he.',
      'Name nobody but the comparison and your colleague.',
      'Say team, not club.',
    ].join(' '));
  });

  it('the notes, each on its own line, under their headings', () => {
    expect(promptFor(FACTS).split('\n').slice(1)).toEqual([
      'The one thing about him: Hands',
      'On his card already (he can see these):',
      'What decides it for you: hands like nothing he has seen; works every shift',
      'On the other side: a step slow',
      'Character: Driven, Quiet',
      "From the trips, yours and your staff's:",
      'Nights he was watched: a Saturday in December, at Kelowna: two goals and an assist on five shots; a Thursday in February, against Spokane: no points',
      'Times seen: 4',
      'His season: 52 games, 31 goals, 20 assists',
      'What you think he becomes: Top-line forward',
      'Reminds you of: Some Veteran',
      'Where the public lists have him: in the second round',
      'Where you have him: well ahead of that',
      'How sure you are: medium',
      'A colleague: Pat Moss has him lower than you do',
    ]);
  });

  it('no date, no rank number and no round number reaches it', () => {
    for (const feeling of Object.keys(LEANS) as Facts['feeling'][]) {
      const p = promptFor({ ...FACTS, feeling });
      expect(p).not.toMatch(/\d{4}-\d{2}-\d{2}/);
      expect(p).not.toMatch(/round \d|round one/i);
      expect(p).not.toMatch(/\b12\b/); expect(p).not.toMatch(/\b47\b/);
      expect(p).not.toMatch(/Your list|Public lists:/);
      expect(p).not.toContain('undefined');
      expect(p.replace(/not club/g, '')).not.toMatch(/club/i);
    }
  });

  it('the length follows his talk', () => {
    expect(promptFor({ ...FACTS, talk: 1 })).toContain('Two short sentences at most,');
    expect(promptFor({ ...FACTS, talk: 3 })).toContain('Four short sentences at most,');
  });

  it('each lean has its own line, and only that one', () => {
    for (const f of Object.keys(LEANS) as Facts['feeling'][]) {
      const p = promptFor({ ...FACTS, feeling: f });
      for (const g of Object.keys(LEANS) as Facts['feeling'][]) expect(p.includes(LEANS[g])).toBe(g === f);
    }
  });

  it('with no standout the one-thing line goes and the never-a-run line comes; no line for an empty part, no heading with nothing under it', () => {
    const p = promptFor({ ...FACTS, facts: NO_FACTS, character: [], tone: 'even' });
    expect(p).not.toContain('One thing about him is special');
    expect(p).toContain('If you bring up something from his card, make it one thing and say how it looked when he was watched; never a run of traits.');
    expect(promptFor(FACTS)).not.toContain('never a run of traits');
    for (const label of ['The one thing', 'On his card already', 'What decides', 'On the other side', 'Nights he was watched', 'Times seen', 'His season', 'What you think he becomes', 'Reminds you of', 'Character:', 'A colleague']) expect(p, label).not.toContain(label);
    expect(p.split('\n').slice(1)).toEqual(["From the trips, yours and your staff's:", 'Where the public lists have him: in the third round', 'Where you have him: well ahead of that', 'How sure you are: low']);
    expect(p).not.toMatch(/hedge\.|never hedge/);
    expect(p).not.toContain('  ');
    expect(promptFor({ ...FACTS, tone: 'sure' })).toContain('You are certain and never hedge.');
    expect(p.split('Rowe').length - 1).toBe(1);
  });

  it('the weekday and month of a game, read as UTC', () => {
    expect(dayOf('2026-12-19')).toBe('a Saturday in December');
    expect(dayOf('2027-01-01')).toBe('a Friday in January');
    expect(dayOf('2027-03-14')).toBe('a Sunday in March');
  });

  it('where the lists have him, at the edges', () => {
    const at = (board: number): string => placeOf(board, Math.min(7, Math.ceil(board / 32)));
    expect([1, 3, 4, 10, 11, 32, 33, 64, 65, 96, 97, 128, 160, 192, 193, 224, 225, 300].map(at)).toEqual([
      'right at the top', 'right at the top', 'in the top ten', 'in the top ten', 'in the first round', 'in the first round', 'in the second round', 'in the second round',
      'in the third round', 'in the third round', 'in the fourth round', 'in the fourth round', 'in the fifth round', 'in the sixth round', 'in the seventh round', 'in the seventh round', 'late', 'late',
    ]);
  });

  it('where we have him against that, at the edges', () => {
    // board 20: near 3, far 10
    expect(relationOf(20, 17)).toBe('about there'); expect(relationOf(20, 23)).toBe('about there');
    expect(relationOf(20, 16)).toBe('a little ahead of that'); expect(relationOf(20, 11)).toBe('a little ahead of that'); expect(relationOf(20, 10)).toBe('well ahead of that');
    expect(relationOf(20, 24)).toBe('a little behind that'); expect(relationOf(20, 29)).toBe('a little behind that'); expect(relationOf(20, 30)).toBe('well behind that');
    // board 4: near 2 (the floor), far 10 (the floor)
    expect(relationOf(4, 2)).toBe('about there'); expect(relationOf(4, 1)).toBe('a little ahead of that'); expect(relationOf(4, 14)).toBe('well behind that'); expect(relationOf(4, 13)).toBe('a little behind that');
    // board 100: near 15, far 50
    expect(relationOf(100, 85)).toBe('about there'); expect(relationOf(100, 84)).toBe('a little ahead of that'); expect(relationOf(100, 50)).toBe('well ahead of that'); expect(relationOf(100, 51)).toBe('a little ahead of that');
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
