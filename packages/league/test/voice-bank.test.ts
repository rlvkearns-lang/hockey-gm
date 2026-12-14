/** The banks of the scouts' voices: every voice in `BANKS` must meet the same counts, shapes and bars. */
import { describe, expect, it } from 'vitest';
import { BANKS, SLOTS, VOICE_IDS, parsePart, type Bank, type ConcernTag, type LeanKey, type Part, type StrengthTag, type Standing, type VoiceId } from '../src/voices/bank';
import { ENTRY } from '../src/report-findings';

const STRENGTHS: StrengthTag[] = ['shot', 'hands', 'skating', 'physical', 'defence', 'mind', 'fitness', 'size', 'age', 'league', 'numbers', 'reflex', 'position', 'glove', 'poise'];
const CONCERNS: ConcernTag[] = ['shot', 'hands', 'skating', 'physical', 'defence', 'mind', 'fitness', 'small', 'thin', 'age', 'league', 'numbers', 'reflex', 'position', 'glove', 'poise', 'attitude'];
const STANDINGS: Standing[] = ['top', 'up', 'sleeper', 'down', 'agree'];
const LEANS: LeanKey[] = ['size', 'skill', 'numbers', 'small', 'home'];
const GOALIE_TAGS = ['reflex', 'position', 'glove', 'poise'];
/** Tags only a skater makes (size, age, league, numbers, small and attitude are shared with goalies, so a part there may say G or S). */
const SKATER_TAGS = ['shot', 'hands', 'skating', 'physical', 'defence', 'mind', 'fitness', 'thin'];
const HEDGE = /\b(might|maybe|perhaps|probably|could be|not sure|I think|I guess)\b/i;
const TALK_OF_STANDING = /\b(round|pick|picks|rank|ranked|board|slot|draft|drafted)\b/i;

const FACT_STRENGTH: Record<string, string> = { big: 'size', young: 'age', strongLeague: 'league', producer: 'numbers' };
const FACT_CONCERN: Record<string, string> = { small: 'small', thin: 'thin', old: 'age', weakLeague: 'league', light: 'numbers' };
/** The strength tag a finding key makes (null: none). */
function strengthTagOf(key: string): string | null {
  if (key.startsWith('+')) return key.slice(1);
  const e = ENTRY[key];
  if (e === undefined || e.kind !== 'like') return null;
  return e.group === 'fact' ? FACT_STRENGTH[key] ?? null : e.group === 'character' ? null : e.group;
}
function concernTagOf(key: string): string | null {
  const e = ENTRY[key];
  if (e === undefined || e.kind !== 'worry') return null;
  return e.group === 'fact' ? FACT_CONCERN[key] ?? null : e.group === 'character' ? 'attitude' : e.group;
}

type Row = { kind: string; tag: string; raw: string; part: Part };
function rows(b: Bank): Row[] {
  const out: Row[] = [];
  const add = (kind: string, tag: string, list: readonly string[]): void => { for (const raw of list) out.push({ kind, tag, raw, part: parsePart(raw) }); };
  add('open', '', b.open); add('turn', '', b.turn); add('comp', '', b.comp); add('signoff', '', b.signoff);
  for (const t of STRENGTHS) add('strength', t, b.strength[t]);
  for (const t of CONCERNS) add('worry', t, b.worry[t]);
  for (const s of STANDINGS) add('verdict', s, b.verdict[s]);
  for (const k of LEANS) add('lean', k, b.lean[k]);
  return out;
}
const slotsIn = (s: string): string[] => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!);

/**
 * Words of a man's body, by what they claim: a part that uses one (once the plain idioms below are taken out) carries a matching body condition or sits under the matching tag or lean.
 * Under the small or thin tag a word of bigness speaks of the men against him. `size` and `frame` claim nothing on their own side, so any body condition or body tag will do.
 */
const BODY: { words: RegExp; conds: string[]; tags: string[] }[] = [
  { words: /\b(big|bigger|huge|tall|taller|towering|giant|lanky|rangy)\b/i, conds: ['tall', 'tallest', 'heavy'], tags: ['strength.size', 'lean.size', 'worry.small', 'worry.thin', 'lean.small'] },
  { words: /\b(heavy|thick|thickset|stocky|bulky|burly)\b/i, conds: ['heavy', 'tall', 'tallest'], tags: ['strength.size', 'lean.size', 'worry.small', 'worry.thin', 'lean.small'] },
  { words: /\b(small|smaller|short|shorter|undersized|tiny|little (man|guy|fellow|kid))\b/i, conds: ['short'], tags: ['worry.small', 'lean.small'] },
  { words: /\b(light|lighter|slight|skinny|slim|wiry|thin|beanpole)\b/i, conds: ['light'], tags: ['worry.thin', 'worry.small', 'lean.small'] },
  { words: /\b(size|frame|(his|a) build)\b/i, conds: ['tall', 'tallest', 'short', 'light', 'heavy'], tags: ['strength.size', 'worry.small', 'worry.thin', 'lean.size', 'lean.small'] },
];
/** Plain idioms that use a body word of something else (a game, a shot, a sample, a sentence, an opponent): taken out before the body words are looked for. */
const BODY_IDIOMS = new RegExp([
  'big (motor|engine|part|minutes|save|saves|letters|enough|moment|moments|games?|stage)', 'winds up big', 'sample is big', 'small (stuff|sample|jobs|parts|details|things)', 'small kids',
  'bigger (man|men|boys|players|opponents)', 'short (version|a tool|fuse|story|telling|of breath|of the final horn)', 'shifts were short and heavy', 'plays small', 'sample is (still )?(small|thin)', 'thin on talent', 'a thin read', '(results|numbers) are thin', 'upside is smaller', 'falls? short', 'time is (a little )?short',
  'release time is short', 'reaction time to the shot is short', 'heavy (minutes|puck|going|stuff|nights|opponents|shot|traffic|lifting)', 'puck comes heavy', 'shot is heavy', '(game|games) (gets|got) heavy',
  'legs go heavy', 'short and heavy', 'light on his feet', '(numbers|production|output) (are|is) (a little )?light', 'light this season', 'not one to frame', 'frame of \\{height\\}',
].map((x) => `\\b${x}\\b`).join('|'), 'gi');
/** Words of a forward's job: a part that uses one (idioms aside) carries F, C or W. */
const FORWARD_JOB = /\b(wingers?|centres?|centers?|centreman|on the wing|faceoffs?|draws?|the dot)\b/i;
const FORWARD_IDIOMS = /\b(opening faceoff|draws penalties|draw your own|draw me|draws me)\b/gi;

describe('parsePart', () => {
  it('reads conditions, tones and finding keys from the prefix', () => {
    expect(parsePart('He skates well.')).toEqual({ text: 'He skates well.', need: [], tone: null, keys: [] });
    expect(parsePart('bigAndMoves tall|He moves well.')).toEqual({ text: 'He moves well.', need: ['tall'], tone: null, keys: ['bigAndMoves'] });
    expect(parsePart('hedge F|Maybe so.')).toEqual({ text: 'Maybe so.', need: ['F'], tone: 'hedge', keys: [] });
    expect(parsePart('sure|Yes.')).toMatchObject({ tone: 'sure' });
  });
});

describe.each(Object.keys(BANKS) as VoiceId[])('the %s bank', (voice) => {
  const bank = BANKS[voice]!;
  const all = rows(bank);

  it('has the exact counts', () => {
    expect(bank.open).toHaveLength(12);
    expect(bank.turn).toHaveLength(8);
    for (const t of STRENGTHS) expect(bank.strength[t], `strength ${t}`).toHaveLength(6);
    for (const t of CONCERNS) expect(bank.worry[t], `worry ${t}`).toHaveLength(5);
    for (const s of STANDINGS) expect(bank.verdict[s], `verdict ${s}`).toHaveLength(8);
    expect(bank.comp).toHaveLength(6);
    for (const k of LEANS) expect(bank.lean[k], `lean ${k}`).toHaveLength(3);
    expect(bank.signoff).toHaveLength(6);
    expect(Object.keys(bank.strength).sort()).toEqual([...STRENGTHS].sort());
    expect(Object.keys(bank.worry).sort()).toEqual([...CONCERNS].sort());
    expect(all).toHaveLength(262);
  });

  it('keeps every text 8 to 90 characters and never says one twice', () => {
    for (const r of all) { expect(r.part.text.length, r.raw).toBeGreaterThanOrEqual(8); expect(r.part.text.length, r.raw).toBeLessThanOrEqual(90); }
    const seen = new Set<string>();
    for (const r of all) { const k = r.part.text.toLowerCase(); expect(seen.has(k), `twice: ${r.raw}`).toBe(false); seen.add(k); }
  });

  it('ends leads with a colon or comma and everything else with a full stop, ! or ?', () => {
    for (const r of all) {
      if (r.kind === 'open' || r.kind === 'turn') expect(/[:,]$/.test(r.part.text), r.raw).toBe(true);
      else expect(/[.!?]$/.test(r.part.text), r.raw).toBe(true);
    }
  });

  it('says team, never club', () => {
    for (const r of all) expect(/\bclubs?\b/i.test(r.part.text), r.raw).toBe(false);
  });

  it('uses only known slots, and a comp part holds {comp} and nothing else does', () => {
    for (const r of all) {
      for (const s of slotsIn(r.part.text)) expect(SLOTS, r.raw).toContain(s);
      expect(slotsIn(r.part.text).includes('comp'), r.raw).toBe(r.kind === 'comp');
    }
  });

  it('has no capital letter that could be a name', () => {
    for (const r of all) {
      const t = r.part.text.replace(/\{\w+\}/g, 'x');
      for (const m of t.matchAll(/[A-Z]/g)) {
        const i = m.index!;
        const ok = i === 0 || ['. ', '! ', '? '].includes(t.slice(i - 2, i)) || /^I('m|'d|'ll|'ve)?(?![A-Za-z])/.test(t.slice(i));
        expect(ok, `capital in: ${r.raw}`).toBe(true);
      }
    }
  });

  it('talks of rounds, picks, ranks and boards only in a verdict, and never calls a man a steal in a down verdict', () => {
    for (const r of all) if (r.kind !== 'verdict') expect(TALK_OF_STANDING.test(r.part.text), r.raw).toBe(false);
    for (const r of all) if (r.kind === 'verdict' && r.tag === 'down') expect(/\b(steal|sleeper)\b/i.test(r.part.text), r.raw).toBe(false);
  });

  it('hedges only in a hedge part', () => {
    for (const r of all) if (HEDGE.test(r.part.text)) expect(r.part.tone, r.raw).toBe('hedge');
  });

  it('carries finding keys only where they belong', () => {
    for (const r of all) {
      if (r.kind !== 'strength' && r.kind !== 'worry') { expect(r.part.keys, r.raw).toEqual([]); continue; }
      for (const k of r.part.keys) {
        const tag = r.kind === 'strength' ? strengthTagOf(k) : concernTagOf(k);
        expect(tag, `${r.raw} (${r.kind} ${r.tag})`).toBe(r.tag);
      }
    }
  });

  it('gives a strength or worry clause at most one finding key, and no worry clause repeats a word of a turn', () => {
    for (const r of all) if (r.kind === 'strength' || r.kind === 'worry') expect(r.part.keys.length, r.raw).toBeLessThanOrEqual(1);
    const skip = new Set(['other', 'would', 'against', 'which', 'where']);
    const words = bank.turn.flatMap((t) => (parsePart(t).text.toLowerCase().match(/[a-z]{5,}/g) ?? []).filter((w) => !skip.has(w)));
    for (const r of all) if (r.kind === 'worry') for (const w of words) expect(new RegExp(`\\b${w}`, 'i').test(r.part.text), `${w} in ${r.raw}`).toBe(false);
  });

  it('has enough parts said of anyone (no prefix, no slot)', () => {
    const plain = (list: readonly string[]): number => list.filter((raw) => !raw.includes('|') && slotsIn(raw).length === 0).length;
    for (const t of STRENGTHS) expect(plain(bank.strength[t]), `strength ${t}`).toBeGreaterThanOrEqual(3);
    for (const t of CONCERNS) expect(plain(bank.worry[t]), `worry ${t}`).toBeGreaterThanOrEqual(3);
    expect(plain(bank.open)).toBeGreaterThanOrEqual(8);
    for (const raw of bank.turn) expect(raw.includes('|'), raw).toBe(false);
    for (const s of STANDINGS) expect(plain(bank.verdict[s]), `verdict ${s}`).toBeGreaterThanOrEqual(4);
    expect(bank.comp.filter((raw) => !raw.includes('|')).length).toBeGreaterThanOrEqual(3);
    expect(plain(bank.signoff)).toBe(6);
  });

  it('says a body word only of a man it fits (a body condition, or under the size, small or thin tag or lean), and a forward\'s job only with F, C or W', () => {
    for (const r of all) {
      const text = r.part.text.replace(BODY_IDIOMS, ' '), where = `${r.kind}.${r.tag}`;
      for (const b of BODY) if (b.words.test(text)) expect(b.tags.includes(where) || r.part.need.some((c) => b.conds.includes(c)), `${where}: ${r.raw}`).toBe(true);
      if (FORWARD_JOB.test(r.part.text.replace(FORWARD_IDIOMS, ' '))) expect(r.part.need.some((c) => ['F', 'C', 'W'].includes(c)), `${where}: ${r.raw}`).toBe(true);
    }
  });

  it('keeps a goalie tag free of skater conditions and a skater tag free of G', () => {
    for (const r of all) {
      if (r.kind !== 'strength' && r.kind !== 'worry') continue;
      if (GOALIE_TAGS.includes(r.tag)) for (const c of ['F', 'D', 'C', 'W', 'S']) expect(r.part.need, r.raw).not.toContain(c);
      else if (SKATER_TAGS.includes(r.tag)) expect(r.part.need, r.raw).not.toContain('G');
    }
  });
});

/** Every five-word run of a bank's parts, lower-cased (a slot counts as a word). */
function runsOf(b: Bank): Set<string> {
  const out = new Set<string>();
  for (const r of rows(b)) {
    const w = r.part.text.toLowerCase().match(/\{\w+\}|[a-z']+/g) ?? [];
    for (let i = 0; i + 5 <= w.length; i++) out.add(w.slice(i, i + 5).join(' '));
  }
  return out;
}

describe('the voices against each other', () => {
  const voices = Object.keys(BANKS) as VoiceId[];

  it('has the plain, blunt, old school, numbers, warm and dry banks', () => {
    for (const v of ['plain', 'blunt', 'oldSchool', 'numbers', 'warm', 'dry'] as VoiceId[]) expect(BANKS[v], v).toBeDefined();
  });

  it('has a bank for every one of the eleven voices', () => {
    expect(Object.keys(BANKS).sort()).toEqual([...VOICE_IDS].sort());
  });

  it('never says one text in two voices', () => {
    const owner = new Map<string, VoiceId>();
    for (const v of voices) {
      for (const text of new Set(rows(BANKS[v]!).map((r) => r.part.text.toLowerCase()))) {
        expect(owner.get(text), `"${text}" in ${owner.get(text)} and ${v}`).toBeUndefined();
        owner.set(text, v);
      }
    }
  });

  it('keeps every voice but plain from being the plain bank lightly edited (under 25% of its five-word runs in plain)', () => {
    const plainRuns = runsOf(BANKS.plain!);
    for (const v of voices) {
      if (v === 'plain') continue;
      const runs = [...runsOf(BANKS[v]!)];
      const shared = runs.filter((x) => plainRuns.has(x)).length;
      expect(shared / runs.length, `${v}: ${shared} of ${runs.length}`).toBeLessThan(0.25);
    }
  });
});
