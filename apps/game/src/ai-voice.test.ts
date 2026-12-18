/** The AI's note, page side: the prompt, the cleaning, the request and its three outcomes, the host's `sample`. */
import { afterEach, describe, expect, it } from 'vitest';
import { SAID_MAX, clean as leagueClean } from '@hockey/league';
import { SLANT, askScout, clean, dayOf, placeOf, promptFor, promptForMessage, relationOf, sampleOf, slantOf, type Facts, type Sample } from './ai-voice';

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
  it('the head is the fourteen sentences, in order, joined by a space (Task 10: the line of what he can bring up is gone)', () => {
    expect(headOf(promptFor(FACTS))).toBe([
      'You are a hockey scout on the phone with your general manager about a draft prospect.',
      "He has the player's card open in front of him: the name, size, position, team, the strengths and concerns, the character words and where the lists have him. Do not read any of that back to him.",
      'Talk to him the way you would about a kid you have watched and have a feeling about.',
      'Three short sentences at most, under 300 characters, plain text, no quotation marks, no lists.',
      'Talk about what stays with you; you do not have to cover everything, and you do not have to use every note below.',
      'One thing about him is special and it is why he is where he is: dwell on it, in your own words, the way you would if you had seen it yourself.',
      'You like him more than the public lists do and would take him ahead of where they have him.',
      'Let that come through the way it would on the phone; you do not have to announce it.',
      'Do not talk about yourself or how you scout.',
      'You are careful and hedge.',
      'Everything you say about him must come from the notes below: add nothing that is not there, invent no numbers and no games.',
      'Call him Rowe or he.',
      'Name nobody but the comparison and your colleague.',
      'Say team, not club.',
    ].join(' '));
  });

  it('the notes, each on its own line, under their headings (a slant that hands over every note, the first night with its weekday and month)', () => {
    const seed = Array.from({ length: 20000 }, (_, i) => `s${i}`).find((x) => { const v = slantOf(x, FACTS.facts); return v.night === 0 && v.day && v.seen && v.season && v.becomes && v.comp && v.sure && v.colleague; })!;
    expect(seed).toBeDefined();
    expect(promptFor({ ...FACTS, seed }).split('\n').slice(1)).toEqual([
      'The one thing about him: Hands',
      'On his card already (he can see these):',
      'What decides it for you: hands like nothing he has seen; works every shift',
      'On the other side: a step slow',
      'Character: Driven, Quiet',
      "From the trips, yours and your staff's:",
      'A night he was watched: a Saturday in December, at Kelowna: two goals and an assist on five shots',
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

describe('the slant (Task 10): each note is handed only part of what the scout has', () => {
  const SEEDS = Array.from({ length: 2000 }, (_, i) => `scout3|p${i}|k${i % 7}`);
  const notes = (p: string): string[] => p.split('\n').slice(1);
  const has = (p: string, label: string): boolean => notes(p).some((l) => l.startsWith(label));

  it('has the brief\'s likelihoods in one table', () => {
    expect(SLANT).toEqual({ nights: 0.45, nightsAtTable: 0.2, day: 0.3, sure: 0.35, colleague: 0.5, comp: 0.6, becomes: 0.6, season: 0.5, seen: 0.3 });
  });

  it('is the same for the same seed and differs across seeds', () => {
    expect(slantOf('a|b|c', FACTS.facts)).toEqual(slantOf('a|b|c', FACTS.facts));
    expect(promptFor({ ...FACTS, seed: 'a|b|c' })).toBe(promptFor({ ...FACTS, seed: 'a|b|c' }));
    expect(new Set(SEEDS.slice(0, 50).map((x) => JSON.stringify(slantOf(x, FACTS.facts)))).size).toBeGreaterThan(20);
    expect(new Set(SEEDS.slice(0, 50).map((x) => promptFor({ ...FACTS, seed: x }))).size).toBeGreaterThan(20);
  });

  it('over 2,000 seeds each likelihood lands within 4 points of its number', () => {
    const n = SEEDS.length, rate = (f: (x: string) => boolean): number => SEEDS.filter(f).length / n;
    const v = (x: string) => slantOf(x, FACTS.facts);
    expect(Math.abs(rate((x) => v(x).night !== null) - SLANT.nights)).toBeLessThan(0.04);
    expect(Math.abs(rate((x) => slantOf(x, FACTS.facts, true).night !== null) - SLANT.nightsAtTable)).toBeLessThan(0.04);
    expect(Math.abs(rate((x) => v(x).sure) - SLANT.sure)).toBeLessThan(0.04);
    expect(Math.abs(rate((x) => v(x).colleague) - SLANT.colleague)).toBeLessThan(0.04);
    expect(Math.abs(rate((x) => v(x).comp) - SLANT.comp)).toBeLessThan(0.04);
    expect(Math.abs(rate((x) => v(x).becomes) - SLANT.becomes)).toBeLessThan(0.04);
    expect(Math.abs(rate((x) => v(x).season) - SLANT.season)).toBeLessThan(0.04);
    expect(Math.abs(rate((x) => v(x).seen) - SLANT.seen)).toBeLessThan(0.04);
    // The same rates in the prompt itself.
    const ps = SEEDS.map((seed) => promptFor({ ...FACTS, seed }));
    const pr = (label: string): number => ps.filter((p) => has(p, label)).length / n;
    expect(Math.abs(pr('A night he was watched') - SLANT.nights)).toBeLessThan(0.04);
    expect(Math.abs(pr('How sure you are') - SLANT.sure)).toBeLessThan(0.04);
    expect(Math.abs(pr('A colleague') - SLANT.colleague)).toBeLessThan(0.04);
    expect(Math.abs(pr('Reminds you of') - SLANT.comp)).toBeLessThan(0.04);
    expect(Math.abs(pr('What you think he becomes') - SLANT.becomes)).toBeLessThan(0.04);
    expect(Math.abs(pr('His season') - SLANT.season)).toBeLessThan(0.04);
    expect(Math.abs(pr('Times seen') - SLANT.seen)).toBeLessThan(0.04);
    const tables = SEEDS.map((seed) => promptForMessage({ ...FACTS, seed }, { kind: 'draft', before: [], meant: 'Take him here.' }));
    expect(Math.abs(tables.filter((p) => has(p, 'A night he was watched')).length / n - SLANT.nightsAtTable)).toBeLessThan(0.04);
  });

  it('the always-lines are always there; never more than one night; the month words only with a night, in about 30% of those', () => {
    let nights = 0, months = 0;
    for (const seed of SEEDS) {
      for (const p of [promptFor({ ...FACTS, seed }), promptForMessage({ ...FACTS, seed }, { kind: 'near', before: [] })]) {
        for (const line of ['The one thing about him: Hands', 'What decides it for you: hands like nothing he has seen; works every shift', 'Where the public lists have him: in the second round', 'Where you have him: well ahead of that', 'Character: Driven, Quiet', 'On the other side: a step slow']) expect(notes(p), seed).toContain(line);
        expect(p).toContain(LEANS.for);
        const night = notes(p).filter((l) => l.startsWith('A night he was watched'));
        expect(night.length).toBeLessThanOrEqual(1);
        expect(p).not.toContain('Nights he was watched');
        expect(p).not.toContain('can bring up');
        const month = /\b(January|February|March|April|May|June|July|August|September|October|November|December)\b/.test(p);
        if (month) expect(night).toHaveLength(1);
        if (night.length === 1) { nights++; if (month) months++; }
        expect(p).not.toMatch(/\d{4}-\d{2}-\d{2}/);
      }
    }
    expect(Math.abs(months / nights - SLANT.day)).toBeLessThan(0.04);
  });

  it('a night without its month words is the opponent and what he did', () => {
    const seed = SEEDS.find((x) => { const v = slantOf(x, FACTS.facts); return v.night === 1 && !v.day; })!;
    expect(notes(promptFor({ ...FACTS, seed }))).toContain('A night he was watched: against Spokane: no points');
  });

  it('a prompt with nothing drawn beyond the always-lines still carries one more note', () => {
    const optional = ['A night he was watched', 'Times seen', 'His season', 'What you think he becomes', 'Reminds you of', 'How sure you are', 'A colleague'];
    for (const seed of SEEDS) expect(optional.some((l) => has(promptFor({ ...FACTS, seed }), l)), seed).toBe(true);
    // With only one such note to hand (how sure he is), it is always there.
    for (const seed of SEEDS.slice(0, 300)) expect(notes(promptFor({ ...FACTS, facts: NO_FACTS, seed }))).toContain('How sure you are: low');
    // Seeds where every draw came up empty: exactly one note beyond the always-lines.
    const empty = SEEDS.filter((x) => { const v = slantOf(x, { ...FACTS.facts, saw: [] }); return [v.seen, v.season, v.becomes, v.comp, v.sure, v.colleague].filter(Boolean).length === 1; });
    expect(empty.length).toBeGreaterThan(0);
  });
});

describe('what he has said lately about other players (Task 10)', () => {
  it('a block of up to four lines, newest last, and the line about not starting the same way; none when he has said nothing', () => {
    const lately = ['One.', 'Two.', 'Three.', 'Four.', 'Five.'];
    const p = promptFor({ ...FACTS, seed: 'x', lately });
    expect(p.split('\n').slice(-6)).toEqual(['Things you said to him lately about other players:', 'Two.', 'Three.', 'Four.', 'Five.', 'Do not start the way any of those start, and do not reuse their turns of phrase.']);
    expect(promptFor({ ...FACTS, seed: 'x', lately: [] })).not.toContain('lately');
    expect(promptFor({ ...FACTS, seed: 'x' })).not.toContain('lately');
    for (const kind of ['trip', 'again', 'draft', 'near', 'gone'] as const) {
      const m = promptForMessage({ ...FACTS, seed: 'x', lately: ['Six.'] }, { kind, before: [{ date: '2027-01-10', text: 'About him.' }], meant: 'Take him.' });
      expect(m.split('\n').slice(-3), kind).toEqual(['Things you said to him lately about other players:', 'Six.', 'Do not start the way any of those start, and do not reuse their turns of phrase.']);
      expect(m).toContain('What you told him before:');
    }
  });
});

describe('the men around the pick (Task 17)', () => {
  const AROUND: Facts['around'] = [
    { name: 'Ty Ames', feeling: 'for' }, { name: 'Jon Berg', feeling: null }, { name: 'Ola Cruz', feeling: 'bust' }, { name: 'Max Dube', feeling: 'fine' },
    { name: 'Leo Ek', feeling: 'against' }, { name: 'Sam Fry', feeling: 'must' }, { name: 'Nik Gale', feeling: null },
  ];
  /** The lines from a heading to the next heading or the end of the notes. */
  const block = (p: string, heading: string): string[] => {
    const lines = p.split('\n'), i = lines.indexOf(heading);
    if (i < 0) return [];
    const out: string[] = [];
    for (const l of lines.slice(i + 1)) { if (l.endsWith(':') || l.startsWith('What you told him before') || l.startsWith('Things you said')) break; out.push(l); }
    return out;
  };

  it('9. a draft line and a gone line list the men around the pick (at most five, our order) and this scout\'s view of the ones he wrote about, no digits', () => {
    for (const kind of ['draft', 'gone'] as const) {
      const p = promptForMessage({ ...FACTS, seed: 'x', around: AROUND }, { kind, before: [], meant: 'Take him.' });
      expect(block(p, 'The others around our pick:'), kind).toEqual(['Ty Ames', 'Jon Berg', 'Ola Cruz', 'Max Dube', 'Leo Ek']);
      const views = block(p, 'What you think of them:');
      expect(views, kind).toEqual(['Ty Ames: you like him', 'Ola Cruz: you think he is a bust', 'Max Dube: no strong view', 'Leo Ek: you would not take him']);
      expect([...block(p, 'The others around our pick:'), ...views].join(' ')).not.toMatch(/\d/);
      // The others can be named; nothing tells him what to say of them.
      expect(headOf(p)).toContain('Name nobody but the comparison, your colleague and the players around your pick.');
      expect(p).not.toMatch(/\b(compare|comparing|instead of|rather than)\b/i);
    }
    // A man he wanted among them: "you want him".
    expect(block(promptForMessage({ ...FACTS, seed: 'x', around: [{ name: 'Sam Fry', feeling: 'must' }] }, { kind: 'draft', before: [] }), 'What you think of them:')).toEqual(['Sam Fry: you want him']);
    // None he wrote about: the names and no views heading; none around: no block, and the naming rule as before.
    const quiet = promptForMessage({ ...FACTS, seed: 'x', around: [{ name: 'Jon Berg', feeling: null }] }, { kind: 'draft', before: [] });
    expect(block(quiet, 'The others around our pick:')).toEqual(['Jon Berg']);
    expect(quiet).not.toContain('What you think of them:');
    const none = promptForMessage({ ...FACTS, seed: 'x', around: [] }, { kind: 'draft', before: [] });
    expect(none).not.toContain('The others around our pick');
    expect(headOf(none)).toContain('Name nobody but the comparison and your colleague.');
    // A near line is not handed the others.
    expect(promptForMessage({ ...FACTS, seed: 'x', around: AROUND }, { kind: 'near', before: [] })).not.toContain('The others around our pick');
  });

  it('10. a line at the table holds no word of disappointment, regret, relief, an early pick, waiting for one or moving down, whatever his leaning', () => {
    for (const kind of ['draft', 'gone'] as const) for (const feeling of ['must', 'for', 'fine', 'against', 'bust'] as const) for (const seed of ['a', 'b', 'c']) {
      const p = promptForMessage({ ...FACTS, feeling, seed, around: AROUND }, { kind, before: [], meant: 'Take him.' });
      for (const w of ['disappoint', 'regret', 'relief', 'early', 'wait for', 'move down']) expect(p.toLowerCase(), `${kind} ${feeling}: ${w}`).not.toContain(w);
    }
  });

  it('on the clock a must man is wanted with this pick; the letters keep their own words', () => {
    expect(headOf(promptForMessage({ ...FACTS, feeling: 'must', seed: 'x' }, { kind: 'draft', before: [] }))).toContain('You want your team to draft him, and you would take him right here.');
    expect(headOf(promptFor({ ...FACTS, feeling: 'must', seed: 'x' }))).toContain(LEANS.must);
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
