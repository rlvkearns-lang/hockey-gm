/** The bank of a scout's pieces of talk (`scout-bits.ts`): every finding has its pieces on the right side, and every piece is short talk about the player, true of its finding. */
import { describe, expect, it } from 'vitest';
import { BITS } from '../src/scout-bits';
import { parsePart, SLOTS, type Part } from '../src/scout-tags';
import { CATALOGUE, ENTRY } from '../src/report-findings';

const TRAITS = ['+shot', '+hands', '+skating', '+physical', '+defence', '+mind', '+reflex', '+position', '+glove', '+poise'];
const GOALIE_TRAITS = ['+reflex', '+position', '+glove', '+poise'];
/** The character findings `findingsOf` can return, by the side the bank says them on (heart, quiet and vocal read as good things). */
const CHAR_PLUS = ['work+', 'early', 'bloom', 'lead', 'loyal', 'humble', 'room', 'heart', 'keel', 'quiet', 'vocal', 'dog'];
const CHAR_MINUS = ['lazy', 'work-', 'late', 'disloyal', 'ego', 'trouble'];
const PLUS = [...TRAITS, ...CATALOGUE.filter((e) => e.kind === 'like').map((e) => e.key), ...CHAR_PLUS];
const MINUS = [...CATALOGUE.filter((e) => e.kind === 'worry').map((e) => e.key), ...CHAR_MINUS];

const HEDGE = /\b(might|maybe|perhaps|probably|could be|I think|I guess|not sure|seems?|likely)\b/i;
const SELF = /\bI('ve| have)? always\b|\bmy (kind|type) of\b|\bin my (day|years)\b|\bold[- ]school\b|\bcall me\b|\bI'?m a (guy|man|scout)\b|\bI (value|prefer|tend to)\b|\bgrain of salt\b|\bweigh that\b/i;
/** Praise of a man's character that must not sit beside a bad character word on the same report (the words of the findings test). */
const PRAISE = /gentle|nice kid|lovely kid|good kid|great kid|sweet kid|polite (kid|young|boy)|good family|great teammate|glue|captain|leader|loves him|room listens|works harder|nobody works|lives in the gym|never saw a man want it more|no one trains|first on the ice/i;
/** What only a skater does: a piece a goalie can be given names none of it. */
const SKATER_DOING = /\b(shoots?|shooting|his shot|scor(e|es|ed|er|ing)|points|assists?|skater|stride|passer|passing|dekes?|backchecks?|forechecks?|hits?|hitting|checks|checking|faceoffs?|draws|wingers?|centres?|defencem[ae]n|blue ?line|the boards|power play|on the point|one-timer)\b/i;
const PICK_TALK = /\b(round|pick|picks|rank|ranked|board|draft|drafted|lists?)\b/i;

/** Words of a man's body, by what they claim (the regexes of the previous gate): a piece that uses one (idioms aside) carries a matching condition or sits under the matching finding. */
const BODY: { words: RegExp; conds: string[]; keys: string[] }[] = [
  { words: /\b(big|bigger|huge|tall|taller|towering|giant|lanky|rangy)\b/i, conds: ['tall', 'tallest', 'heavy'], keys: ['plus.big', 'minus.small', 'minus.thin'] },
  { words: /\b(heavy|thick|thickset|stocky|bulky|burly)\b/i, conds: ['heavy', 'tall', 'tallest'], keys: ['plus.big', 'minus.small', 'minus.thin'] },
  { words: /\b(small|smaller|short|shorter|undersized|tiny|little (man|guy|fellow|kid))\b/i, conds: ['short'], keys: ['minus.small'] },
  { words: /\b(light|lighter|slight|skinny|slim|wiry|thin|beanpole)\b/i, conds: ['light'], keys: ['minus.thin', 'minus.small'] },
  { words: /\b(size|frame|(his|a) build)\b/i, conds: ['tall', 'tallest', 'short', 'light', 'heavy'], keys: ['plus.big', 'minus.small', 'minus.thin'] },
];
const BODY_IDIOMS = new RegExp([
  'big (motor|engine|part|minutes|save|saves|letters|enough|moment|moments|games?|stage|ego)', 'winds up big', 'sample is big', 'small (stuff|sample|jobs|parts|details|things)', 'small kids',
  'bigger (man|men|boys|players|opponents)', 'short (version|a tool|fuse|story|telling|of breath|of the final horn)', 'shifts were short and heavy', 'plays small', 'sample is (still )?(small|thin)', 'thin on talent', 'a thin read', '(results|numbers) are thin', 'upside is smaller', 'falls? short', 'time is (a little )?short',
  'release time is short', 'reaction time to the shot is short', 'heavy (minutes|puck|going|stuff|nights|opponents|shot|traffic|lifting)', 'puck comes heavy', 'shot is heavy', '(game|games) (gets|got) heavy',
  'legs go heavy', 'short and heavy', 'light on his feet', '(numbers|production|output) (are|is) (a little )?light', 'light this season', 'not one to frame', 'frame of \\{height\\}',
].map((x) => `\\b${x}\\b`).join('|'), 'gi');
const FORWARD_JOB = /\b(wingers?|centres?|centers?|centreman|on the wing|faceoffs?|draws?|the dot)\b/i;
const FORWARD_IDIOMS = /\b(opening faceoff|draws penalties|draw your own|draw me|draws me)\b/gi;

type Row = { where: string; key: string; raw: string; part: Part };
const rows: Row[] = [];
for (const side of ['plus', 'minus'] as const) for (const [key, list] of Object.entries(BITS[side])) for (const raw of list) rows.push({ where: side, key, raw, part: parsePart(raw) });
for (const kind of ['lead', 'push'] as const) for (const [key, list] of Object.entries(BITS[kind])) for (const raw of list as readonly string[]) rows.push({ where: kind, key, raw, part: parsePart(raw) });
const pieces = rows.filter((r) => r.where === 'plus' || r.where === 'minus');
const sentences = rows.filter((r) => r.where === 'lead' || r.where === 'push');
const slotsIn = (s: string): string[] => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!);
const plain = (raw: string): boolean => !raw.includes('|') && slotsIn(raw).length === 0;
/** A finding only a goalie can make; one only a skater can make. */
const goalieOnly = (key: string): boolean => GOALIE_TRAITS.includes(key) || ENTRY[key]?.for === 'G';
const skaterOnly = (key: string): boolean => (key.startsWith('+') && !GOALIE_TRAITS.includes(key)) || ENTRY[key]?.for === 'S';

describe('parsePart', () => {
  it('reads conditions, tones and top from the prefix, and throws on any other token', () => {
    expect(parsePart('good motor')).toEqual({ text: 'good motor', need: [], tone: null, top: false });
    expect(parsePart('top tall|big, mean and tough')).toEqual({ text: 'big, mean and tough', need: ['tall'], tone: null, top: true });
    expect(parsePart('hedge G|might be')).toMatchObject({ need: ['G'], tone: 'hedge', top: false });
    expect(() => parsePart('quickRelease|quick release')).toThrow();
  });
  it('parses every part of the bank', () => {
    expect(rows.length).toBeGreaterThan(400);
  });
});

describe('the bank', () => {
  it('has a list for every finding on its side and no other: at least 4 pieces, 2 of them said of anyone (no prefix, no slot)', () => {
    expect(Object.keys(BITS.plus).sort()).toEqual([...new Set(PLUS)].sort());
    expect(Object.keys(BITS.minus).sort()).toEqual([...new Set(MINUS)].sort());
    for (const k of PLUS) { expect(BITS.plus[k]!.length, k).toBeGreaterThanOrEqual(4); expect(BITS.plus[k]!.filter(plain).length, k).toBeGreaterThanOrEqual(2); }
    for (const k of MINUS) { expect(BITS.minus[k]!.length, k).toBeGreaterThanOrEqual(4); expect(BITS.minus[k]!.filter(plain).length, k).toBeGreaterThanOrEqual(2); }
  });

  it('has a top piece for every trait and every like of a rating group', () => {
    const rated = CATALOGUE.filter((e) => e.kind === 'like' && e.group !== 'fact' && e.group !== 'character' && !['disciplined', 'pest', 'durable', 'sticksUp', 'bodyOnLine'].includes(e.key) && e.for !== 'G').map((e) => e.key);
    for (const k of [...TRAITS, ...rated]) expect(BITS.plus[k]!.some((r) => parsePart(r).top), k).toBe(true);
  });

  it('has at least 8 leads and 12 pushes of each feeling', () => {
    for (const f of ['must', 'for', 'against', 'bust'] as const) expect(BITS.lead[f].length, f).toBeGreaterThanOrEqual(8);
    for (const f of ['must', 'for', 'fine', 'against', 'bust', 'top'] as const) expect(BITS.push[f].length, f).toBeGreaterThanOrEqual(12);
    expect('fine' in BITS.lead).toBe(false);
  });

  it('keeps a piece to 70 characters, lower-case with no end mark; a lead or push to 90, a whole sentence', () => {
    for (const r of pieces) {
      expect(r.part.text.length, r.raw).toBeLessThanOrEqual(70);
      expect(r.part.text.length, r.raw).toBeGreaterThanOrEqual(3);
      expect(/[.!?,;:]$/.test(r.part.text), r.raw).toBe(false);
      expect(/^([a-z]|I\b|I'|\{)/.test(r.part.text), r.raw).toBe(true);
    }
    for (const r of sentences) {
      expect(r.part.text.length, r.raw).toBeLessThanOrEqual(90);
      expect(/[.!?]$/.test(r.part.text), r.raw).toBe(true);
      expect(/^([A-Z]|\{)/.test(r.part.text), r.raw).toBe(true);
    }
  });

  it('has no capital letter that could be a name', () => {
    for (const r of rows) {
      const t = r.part.text.replace(/\{\w+\}/g, 'x');
      for (const m of t.matchAll(/[A-Z]/g)) {
        const i = m.index!;
        const ok = i === 0 || ['. ', '! ', '? '].includes(t.slice(i - 2, i)) || /^I('m|'d|'ll|'ve)?(?![A-Za-z])/.test(t.slice(i));
        expect(ok, `capital in: ${r.raw}`).toBe(true);
      }
    }
  });

  it('uses only known slots: a piece his own (no board or ours), a lead or push the board and ours', () => {
    for (const r of rows) for (const s of slotsIn(r.part.text)) {
      expect(SLOTS, r.raw).toContain(s);
      if (r.where === 'plus' || r.where === 'minus') expect(['board', 'ours', 'comp'], r.raw).not.toContain(s);
      else expect(['board', 'ours'], r.raw).toContain(s);
    }
  });

  it('hedges only in a hedge part', () => {
    for (const r of rows) if (HEDGE.test(r.part.text)) expect(r.part.tone, r.raw).toBe('hedge');
  });

  it('says team, never club; no piece talks of picks, rounds or lists', () => {
    for (const r of rows) expect(/\bclubs?\b/i.test(r.part.text), r.raw).toBe(false);
    for (const r of pieces) expect(PICK_TALK.test(r.part.text), r.raw).toBe(false);
  });

  it('never has a scout describe or explain himself', () => {
    for (const r of rows) expect(SELF.test(r.part.text), r.raw).toBe(false);
    expect(SELF.test('I am someone who values size, so take this with a grain of salt')).toBe(true);
    expect(SELF.test("I value size")).toBe(true);
  });

  it('never praises a man\'s character in the words that must not sit beside a bad character word', () => {
    for (const r of rows) expect(PRAISE.test(r.part.text), r.raw).toBe(false);
  });

  it('says a body word only with its condition or under a size, small or thin finding, and a forward\'s job only with F, C or W', () => {
    for (const r of pieces) {
      const text = r.part.text.replace(BODY_IDIOMS, ' '), where = `${r.where}.${r.key}`;
      for (const b of BODY) if (b.words.test(text)) expect(b.keys.includes(where) || r.part.need.some((c) => b.conds.includes(c)), `${where}: ${r.raw}`).toBe(true);
      if (FORWARD_JOB.test(r.part.text.replace(FORWARD_IDIOMS, ' '))) expect(r.part.need.some((c) => ['F', 'C', 'W'].includes(c)), `${where}: ${r.raw}`).toBe(true);
    }
    for (const r of sentences) for (const b of BODY) expect(b.words.test(r.part.text.replace(BODY_IDIOMS, ' ')), r.raw).toBe(false);
  });

  it('never says one text twice', () => {
    const seen = new Set<string>();
    for (const r of rows) { const k = r.part.text.toLowerCase(); expect(seen.has(k), `twice: ${r.raw}`).toBe(false); seen.add(k); }
  });

  it('gives a goalie finding pieces that name nothing a skater does, and no piece a goalie can be given names it either', () => {
    for (const r of pieces) {
      if (skaterOnly(r.key)) { expect(r.part.need, r.raw).not.toContain('G'); continue; }
      if (goalieOnly(r.key)) for (const c of ['F', 'D', 'C', 'W', 'S']) expect(r.part.need, r.raw).not.toContain(c);
      if (r.part.need.some((c) => ['F', 'D', 'C', 'W', 'S'].includes(c))) continue;
      expect(SKATER_DOING.test(r.part.text), `${r.where}.${r.key}: ${r.raw}`).toBe(false);
    }
  });
});
