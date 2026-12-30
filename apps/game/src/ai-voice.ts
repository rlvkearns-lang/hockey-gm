/**
 * The AI's note, page side: asks Claude through the page host's `sample` capability for what one scout says about a man. What comes back is untrusted text: it is cleaned
 * here (the league's `clean`, the one function) and the page only ever sets it as text, never as markup. The prompt is built from the report's facts only (the worker builds it).
 */
import { SAID_MAX, clean, type Feeling, type MsgKind, type Report, type Tone } from '@hockey/league';

export { SAID_MAX, clean };

/**
 * The slant of one note (Task 10): how likely each of the scout's optional notes is handed to the AI this time, so no two notes are asked for with the same list. `nights`: one night
 * he was watched (when there are any; `nightsAtTable` for a line at the draft table), with its weekday-and-month words `day` of the time; the rest when he has them. The standout, what
 * decides it, the other side, the character words, where the lists have him, where the scout has him and the leaning are always handed over; when the draw leaves nothing beyond those,
 * one more is handed over, drawn from what he has.
 */
export const SLANT = { nights: 0.45, nightsAtTable: 0.2, day: 0.3, sure: 0.35, colleague: 0.5, comp: 0.6, becomes: 0.6, season: 0.5, seen: 0.3 } as const;

export type Sample = (input: string, opts?: { modelTier?: 'quick' | 'default' | 'complex' }) => Promise<{ text: string; truncated: boolean }>;
type Host = { use?: (name: string) => Promise<unknown> };

// Hosts and browser models signal denial differently. Neither permits
// trying another provider. AbortError only cancels the current turn.
export function voiceDenied(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  return ('code' in error && error.code === 'not_granted')
    || ('name' in error && error.name === 'NotAllowedError');
}

/** The host's `sample` function; null when the page has no host, no such capability, or asking for it throws. */
export async function sampleOf(): Promise<Sample | null> {
  if (isRefused()) return null;
  try {
    const host = (globalThis as { claude?: Host }).claude;
    if (host === undefined || host === null || typeof host.use !== 'function') return null;
    const s = await host.use('sample');
    if (isRefused()) return null;
    if (typeof s === 'function') return s as Sample;
    asking.dry = true;
    return null;
  } catch (error) {
    // Permission can be declined before the host even returns a sampler.
    // Treat that like a refusal during generation, including local fallbacks.
    if (voiceDenied(error)) setRefused();
    else asking.dry = true;
    return null;
  }
}

const TONE: Record<Tone, string> = { hedge: 'You are careful and hedge.', sure: 'You are certain and never hedge.', even: '' };
const COUNT = { 1: 'Two', 2: 'Three', 3: 'Four' } as const;
const LEAN: Record<Feeling, string> = {
  must: 'You want your team to draft him and you would not wait for him.',
  for: 'You like him more than the public lists do and would take him ahead of where they have him.',
  fine: 'You see him about the way the public lists do.',
  against: 'You like him less than the public lists do and would let another team take him there.',
  bust: 'The public lists have him high and you do not believe it: you would not spend that pick on him.',
};
/** The same leanings for a man who has just been taken: said as a man who lost him. */
const LEAN_GONE: Record<Feeling, string> = {
  must: 'He is no longer available. You wanted your team to draft him and you would not have waited for him.',
  for: 'He is no longer available. You liked him more than the public lists did and would have taken him ahead of where they had him.',
  fine: 'He is no longer available. You saw him about the way the public lists did.',
  against: 'He is no longer available. You liked him less than the public lists did and would have let another team take him there.',
  bust: 'He is no longer available. The public lists had him high and you did not believe it: you would not have spent that pick on him.',
};
/** The leanings on the clock (Task 17): the man is one of the men around this pick, so a must man is wanted here. */
const LEAN_CLOCK: Record<Feeling, string> = { ...LEAN, must: 'You want your team to draft him, and you would take him right here.' };
/** What a scout thinks of one of the other men around the pick, from his letters (Task 17). */
const VIEW: Record<Feeling, string> = { must: 'you want him', for: 'you like him', fine: 'no strong view', against: 'you would not take him', bust: 'you think he is a bust' };
/** The most of the other men around the pick that a line is handed. */
const AROUND_MAX = 5;
const STANDOUT = 'One thing about him is special and it is why he is where he is: dwell on it, in your own words, the way you would if you had seen it yourself.';
const NO_STANDOUT = 'If you bring up something from his card, make it one thing and say how it looked when he was watched; never a run of traits.';

export type Facts = {
  last: string; facts: NonNullable<Report['facts']>; character: string[]; ours: number; board: number; feeling: Feeling; talk: 1 | 2 | 3; tone: Tone;
  /** The slant's seed: the scout, the man and the note's key (`scout|man|k`), so a redraw asks with the same prompt and two notes differ. */
  seed?: string;
  /** What he has said to the GM lately about other players, oldest first (the AI's words where they were kept). */
  lately?: readonly string[];
  /**
   * A line at the table (`draft`, `gone`): the other men around the GM's pick, our board's order, each with this scout's feeling from his letters (null: he has not written about
   * him). Task 17.
   */
  around?: readonly { name: string; feeling: Feeling | null }[];
};

/** Which of the scout's optional notes one prompt hands over: one night (its index in `saw`) or none, with its weekday and month or not, and each other note. */
export type Slant = { night: number | null; day: boolean; seen: boolean; season: boolean; becomes: boolean; comp: boolean; sure: boolean; colleague: boolean };

/** FNV-1a of a string, then mulberry32: the page's own small seeded draw (no Math.random). */
function drawOf(seed: string): () => number {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 0x01000193);
  let t0 = h >>> 0;
  return () => {
    t0 = (t0 + 0x6d2b79f5) | 0;
    let t = t0;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The slant of one note, drawn from its seed by `SLANT` (`table`: a line at the draft table, the nights less often). Every draw is made whatever he has, so the draws of one note keep
 * their order; a note he does not have is not handed over. When nothing is handed over beyond the always-notes, one he has is, at random.
 */
export function slantOf(seed: string, x: NonNullable<Report['facts']>, table = false): Slant {
  const r = drawOf(seed);
  const nightOn = r() < (table ? SLANT.nightsAtTable : SLANT.nights), nightAt = r(), day = r() < SLANT.day;
  const out: Slant = {
    night: nightOn && x.saw.length > 0 ? Math.floor(nightAt * x.saw.length) : null, day: false,
    seen: r() < SLANT.seen && x.seen > 0, season: r() < SLANT.season && x.season !== null, becomes: r() < SLANT.becomes && x.becomes !== null,
    comp: r() < SLANT.comp && x.comp !== null, sure: r() < SLANT.sure, colleague: r() < SLANT.colleague && x.colleague !== null,
  };
  const extra = r();
  if (out.night === null && !out.seen && !out.season && !out.becomes && !out.comp && !out.sure && !out.colleague) {
    const has: (keyof Slant)[] = [...(x.saw.length > 0 ? ['night' as const] : []), ...(x.seen > 0 ? ['seen' as const] : []), ...(x.season !== null ? ['season' as const] : []),
      ...(x.becomes !== null ? ['becomes' as const] : []), ...(x.comp !== null ? ['comp' as const] : []), 'sure' as const, ...(x.colleague !== null ? ['colleague' as const] : [])];
    const pick = has[Math.floor(extra * has.length)]!;
    if (pick === 'night') out.night = Math.floor(nightAt * x.saw.length);
    else out[pick] = true as never;
  }
  out.day = out.night !== null && day;
  return out;
}

const WEEKDAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const article = (w: string): string => (/^[AEIOU]/.test(w) ? 'an' : 'a');
/** A game's date in words, read as UTC: "2026-12-19" is "a Saturday in December". No digit of the date is kept. */
export function dayOf(date: string): string {
  const d = new Date(`${date.slice(0, 10)}T00:00:00Z`), day = WEEKDAY[d.getUTCDay()]!;
  return `${article(day)} ${day} in ${MONTH[d.getUTCMonth()]!}`;
}

const ROUND = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh'];
/** Where the public lists have him, in words (from the board rank and its round): never a number. */
export function placeOf(board: number, round: number): string {
  if (board <= 3) return 'right at the top';
  if (board <= 10) return 'in the top ten';
  if (board <= 32) return 'in the first round';
  if (board > 7 * 32 || round > 7) return 'late';
  return `in the ${ROUND[Math.max(1, round) - 1]!} round`;
}

/** Where we have him against the lists, in words: about there, a little or well ahead of that or behind it. */
export function relationOf(board: number, ours: number): string {
  const d = board - ours, near = Math.max(2, Math.round(0.15 * board)), far = Math.max(10, Math.round(0.5 * board));
  if (Math.abs(d) <= near) return 'about there';
  if (d >= far) return 'well ahead of that';
  if (d > near) return 'a little ahead of that';
  if (d <= -far) return 'well behind that';
  return 'a little behind that';
}

/** A heading and the lines under it; nothing when no line is there. */
const under = (heading: string, lines: readonly (string | null)[]): string[] => {
  const kept = lines.filter((l): l is string => l !== null);
  return kept.length === 0 ? [] : [heading, ...kept];
};

/**
 * The scout's notes as lines, as the slant of this note hands them over (`table`: a line at the draft table); a part that is not there has no line. No date, rank or round number
 * reaches them.
 */
function notesOf(f: Facts, table = false): string[] {
  const x = f.facts, v = slantOf(f.seed ?? '', x, table);
  const s = v.night === null ? undefined : x.saw[v.night];
  const night = s === undefined ? null : `A night he was watched: ${v.day ? `${dayOf(s.date)}, ` : ''}${s.away ? 'at' : 'against'} ${s.opponent}: ${s.did}`;
  return [
    ...(x.standout === null ? [] : [`The one thing about him: ${x.standout}`]),
    ...under('On his card already (he can see these):', [
      x.decides.length === 0 ? null : `What decides it for you: ${x.decides.join('; ')}`,
      x.other.length === 0 ? null : `On the other side: ${x.other.join('; ')}`,
      f.character.length === 0 ? null : `Character: ${f.character.join(', ')}`,
    ]),
    ...under("From the trips, yours and your staff's:", [
      night,
      v.seen ? `Times seen: ${x.seen}` : null,
      v.season ? `His season: ${x.season}` : null,
      v.becomes ? `What you think he becomes: ${x.becomes}` : null,
      v.comp ? `Reminds you of: ${x.comp}` : null,
      `Where the public lists have him: ${placeOf(f.board, x.rounds.board)}`,
      `Where you have him: ${relationOf(f.board, f.ours)}`,
      v.sure ? `How sure you are: ${x.sure}` : null,
      v.colleague && x.colleague !== null ? `A colleague: ${x.colleague.name} has him ${x.colleague.side} than you do` : null,
    ]),
  ];
}

/** What he has said lately about other players: up to four lines, newest last, and the line that keeps the next note from starting the same way; nothing when there are none. */
function latelyBlock(lately: readonly string[] | undefined): string[] {
  const last = (lately ?? []).slice(-4);
  return last.length === 0 ? [] : ['Things you said to him lately about other players:', ...last, 'Do not start the way any of those start, and do not reuse their turns of phrase.'];
}

/**
 * What Claude is asked: the frame, then the scout's notes as lines, as this note's slant hands them over (a part that is not there has no line), then what he has said lately about
 * other players. No date, rank or round number reaches it.
 */
export function promptFor(f: Facts): string {
  return [...letterOf(f), ...latelyBlock(f.lately)].join('\n');
}

/** A letter's frame and notes, as lines. */
function letterOf(f: Facts): string[] {
  const x = f.facts;
  const head = [
    'You are a hockey scout on the phone with your general manager about a draft prospect.',
    "He has the player's card open in front of him: the name, size, position, team, the strengths and concerns, the character words and where the lists have him. Do not read any of that back to him.",
    'Talk to him the way you would about a kid you have watched and have a feeling about.',
    `${COUNT[f.talk]} short sentences at most, under 300 characters, plain text, no quotation marks, no lists.`,
    'Talk about what stays with you; you do not have to cover everything, and you do not have to use every note below.',
    x.standout === null ? NO_STANDOUT : STANDOUT,
    LEAN[f.feeling],
    'Let that come through the way it would on the phone; you do not have to announce it.',
    'Do not talk about yourself or how you scout.',
    ...(TONE[f.tone] === '' ? [] : [TONE[f.tone]]),
    'Everything you say about him must come from the notes below: add nothing that is not there, invent no numbers and no games.',
    `Call him ${f.last} or he.`,
    'Name nobody but the comparison and your colleague.',
    'Say team, not club.',
  ].join(' ');
  return [head, ...notesOf(f)];
}

const SUMMER = 'In the summer';
/** A date as a person says it, in words and no digits: "In November", "In early February", "In late March"; a summer line "In the summer". */
export function monthPhrase(date: string, off = false): string {
  if (off) return SUMMER;
  const day = Number(date.slice(8, 10)), name = MONTH[Number(date.slice(5, 7)) - 1] ?? '';
  return day <= 7 ? `In early ${name}` : day >= 24 ? `In late ${name}` : `In ${name}`;
}

/** What he said to the GM before about this man: the date as words and the words shown. */
export type Before = { date: string; off?: boolean; draft?: boolean; text: string };
/** The kinds of a scout's message, and of a GM's: a message goes to `promptForMessage` or to `promptForGm` by which list its kind is in. */
export const SCOUT_KINDS = ['trip', 'again', 'asked', 'reply', 'draft', 'after', 'near', 'gone', 'me'] as const;
export type ScoutKind = (typeof SCOUT_KINDS)[number];
export const isScoutKind = (k: MsgKind): k is ScoutKind => (SCOUT_KINDS as readonly string[]).includes(k);
/** The GM's messages the AI may put in other words: his call with an offer, his answer, his packages and the men he is moving. His `ask` and `proposal` are the GM's own. */
export const GM_KINDS = ['offer', 'answer', 'packages', 'moving'] as const;
export type GmKind = (typeof GM_KINDS)[number];
export const isGmKind = (k: MsgKind): k is GmKind => (GM_KINDS as readonly string[]).includes(k);
export type MessagePrompt = {
  kind: ScoutKind; before: readonly Before[]; /** A draft line: what he means to say at the table (his built-in words). */ meant?: string;
};

/** The other men around the pick, by name, then what he thinks of the ones he wrote about; nothing when there are none. No pick, rank or round. */
function aroundBlock(around: Facts['around']): string[] {
  const men = (around ?? []).slice(0, AROUND_MAX);
  if (men.length === 0) return [];
  const views = men.flatMap((x) => (x.feeling === null ? [] : [`${x.name}: ${VIEW[x.feeling]}`]));
  return ['The others around our pick:', ...men.map((x) => x.name), ...(views.length === 0 ? [] : ['What you think of them:', ...views])];
}

/**
 * What Claude is asked for one message: the scout prompt the panel builds, and, when he wrote about this man before, up to three of those lines with the month they were said in. A
 * letter after he saw him again says so. A line at the draft table is two short sentences at most, from the same notes (its own slant: a night less often). Last, what he has said
 * lately about other players.
 */
export function promptForMessage(f: Facts, m: MessagePrompt): string {
  if (m.kind === 'draft' || m.kind === 'near' || m.kind === 'gone') {
    const around = m.kind === 'near' ? [] : aroundBlock(f.around);
    const head = [
      ...(m.kind === 'draft' ? ["You are a hockey scout at your team's draft table, and your team is on the clock."]
        : ["You are a hockey scout at your team's draft table.", m.kind === 'gone' ? 'A player you wanted has just been taken by another team.' : 'Your team picks soon and a player you want is still there.']),
      'You speak up to your general manager about a draft prospect, the way you would across a table.',
      'One or two short sentences, under 160 characters, plain text, no quotation marks, no lists.',
      'Talk about what stays with you; you do not have to cover everything, and you do not have to use every note below.',
      (m.kind === 'gone' ? LEAN_GONE : m.kind === 'draft' ? LEAN_CLOCK : LEAN)[f.feeling],
      'Let that come through the way it would at the table; you do not have to announce it.',
      'Do not talk about yourself or how you scout.',
      ...(TONE[f.tone] === '' ? [] : [TONE[f.tone]]),
      'Everything you say about him must come from the notes below: add nothing that is not there, invent no numbers and no games.',
      `Call him ${f.last} or he.`,
      around.length === 0 ? 'Name nobody but the comparison and your colleague.' : 'Name nobody but the comparison, your colleague and the players around your pick.',
      'Say team, not club.',
    ].join(' ');
    const lines = [...(m.meant === undefined ? [] : [`What you mean to tell him, in your own words: ${m.meant}`]), ...notesOf(f, true)];
    return [head, ...lines, ...around, ...earlierBlock(m.before), ...latelyBlock(f.lately)].join('\n');
  }
  const base = letterOf(f);
  if (m.kind === 'again') base[0] = `${base[0]!} You have seen him again since you last spoke.`;
  return [...base, ...earlierBlock(m.before), ...latelyBlock(f.lately)].join('\n');
}

function earlierBlock(before: readonly Before[]): string[] {
  const last = before.slice(-3);
  if (last.length === 0) return [];
  return ['What you told him before:', ...last.map((b) => `${b.draft === true ? 'At the draft' : monthPhrase(b.date, b.off === true)}: ${b.text}`), 'You may call back to what you said before if it comes naturally.'];
}

// ---------------------------------------------------------------------------------------------------------------------
// The other GMs
// ---------------------------------------------------------------------------------------------------------------------

/** What a GM knows when he speaks: all in words, from his team's side (`ours` is what his team gives, `yours` what the GM's team gives). No value, rating or number of a man is here. */
export type GmFacts = {
  name: string; team: string; with: string;
  /** His team's direction and needs today; only for a message said today (an older one is not told today's). */
  direction: string | null; needs: string[];
  /** `answer` to an offer of his team that the GM took (not an answer to a proposal). */
  taken?: true;
  kind: GmKind;
  /** The deal the message is about, from his team's side; absent for a message about no deal. */
  deal: { ours: string[]; yours: string[] } | null;
  /** `answer`: what he decided, and why in plain words; the piece of the GM's that would make it yes. */
  decided?: { yes: boolean; why: string | null; counter: string | null };
  /** `packages`: the man the GM asked about, and the packages as deals. */
  about?: string; packages?: { ours: string[]; yours: string[] }[];
  /** `moving`: the men he would move and what he wants for each, in words. */
  moving?: { name: string; wants: string }[];
  /** What he means to say, in his own built-in words. */
  meant: string;
  /** The last lines of the thread before this one, oldest first. */
  before: { him: boolean; text: string }[];
};

const list = (xs: readonly string[]): string => (xs.length === 0 ? 'nothing' : xs.join('; '));

/** What Claude is asked for one GM's line: who he is, his team's direction and needs, the deal by the pieces' names, what he decided and why, and the last lines of the thread. */
export function promptForGm(f: GmFacts): string {
  const head = [
    `You are ${f.name}, general manager of ${f.team}, on the phone with the general manager of ${f.with} about a trade.`,
    'One or two short sentences at most, under 200 characters, plain text, no quotation marks, no lists.',
    'Say it the way you would on the phone: about the deal, not about yourself or how you run your team.',
    'Say it at about the length of the line you mean to say, given below.',
    'Everything you say about a player or a pick must come from what is given below: add nothing about a player that is not there, no ratings, no injuries, and no numbers other than the ones given.',
    'Name only the players given below. Do not use the words always or never.',
    'Say team when you mean a team.',
  ].join(' ');
  const lines: string[] = [
    ...(f.direction === null ? [] : [`Your team is ${f.direction.toLowerCase()}.`]),
    ...(f.direction === null || f.needs.length === 0 ? [] : [`Your team's needs: ${f.needs.join(', ')}.`]),
  ];
  if (f.kind === 'offer') lines.push('You are calling with an offer for his team.');
  else if (f.kind === 'packages') lines.push(f.about === undefined ? 'He asked what it would take.' : `He asked what it would take to get ${f.about} from your team.`);
  else if (f.kind === 'moving') lines.push('He asked which players your team would move.');
  else if (f.taken === true) lines.push('You made him an offer and he took it.');
  else lines.push(f.decided === undefined ? 'You are answering him.' : 'He put a deal to your team and you have answered.');
  if (f.deal !== null) lines.push(`Your team gives: ${list(f.deal.ours)}`, `His team gives: ${list(f.deal.yours)}`);
  if (f.packages !== undefined) f.packages.forEach((d, i) => lines.push(`${['First', 'Second', 'Third'][i] ?? 'Another'} package: your team gives ${list(d.ours)}; his team gives ${list(d.yours)}`));
  if (f.moving !== undefined) lines.push(...(f.moving.length === 0 ? ['Your team is not moving anyone.'] : f.moving.map((m) => `Moving: ${m.name}, wants ${m.wants} back`)));
  if (f.decided !== undefined && f.taken !== true) {
    lines.push(f.decided.yes ? 'You said yes.' : `You said no${f.decided.why === null ? '' : `: ${f.decided.why}`}.`);
    if (f.decided.counter !== null) lines.push(`You would do it if he added: ${f.decided.counter}`);
  } else if (f.taken !== true && f.kind === 'packages' && f.packages !== undefined && f.packages.length === 0) lines.push('You would not make a deal for him.');
  lines.push(`What you mean to tell him, in your own words: ${f.meant}`);
  const before = f.before.slice(-6);
  if (before.length > 0) lines.push('Earlier in this conversation:', ...before.map((b) => `${b.him ? 'You' : 'He'}: ${b.text}`));
  return [head, ...lines].join('\n');
}

/** The page's memory of asking, shared by the panel and the Talk page: the requests in flight and the failed ones (by key), and a refusal by the viewer for this page session. */
const asking = { flying: new Set<string>(), failed: new Set<string>(), refused: false, dry: false };
export const flying = asking.flying;
export const failed = asking.failed;
export const isRefused = (): boolean => asking.refused;
export const setRefused = (): void => { asking.refused = true; };
/** Forgets what the page remembers about asking (a new game, a test). */
export const forgetAsked = (): void => {
  asking.flying.clear(); asking.failed.clear(); asking.refused = false; asking.dry = false;
  for (const c of clocks.values()) clearTimeout(c.timer);
  clocks.clear(); timedOut.clear();
};

/** How long a line is written for before the built-in words show for good, from the moment it was drawn with the writing mark. */
export const WRITING_MS = 15000;
/** The lines (by key) whose 15 seconds ran out: they show their built-in words and are not asked again. */
export const timedOut = new Set<string>();
const clocks = new Map<string, { timer: ReturnType<typeof setTimeout>; subs: (() => void)[] }>();
/** Starts a line's 15 seconds (once; a later call only adds what to do when they run out). */
export function startClock(key: string, onOut: () => void): void {
  if (timedOut.has(key)) return;
  const had = clocks.get(key);
  if (had !== undefined) { had.subs.push(onOut); return; }
  const c = { subs: [onOut], timer: setTimeout(() => {
    clocks.delete(key);
    timedOut.add(key);
    for (const f of c.subs) { try { f(); } catch { /* one line's words never stop another's */ } }
  }, WRITING_MS) };
  clocks.set(key, c);
}
/** A line that is settled (its words came, or it failed) needs no clock. */
export function stopClock(key: string): void {
  const c = clocks.get(key);
  if (c !== undefined) { clearTimeout(c.timer); clocks.delete(key); }
}
/** The page has a host that may answer: a `use` function, no refusal by the viewer, and `sample` has not already come back empty. */
const hostThere = (): boolean => typeof (globalThis as { claude?: Host }).claude?.use === 'function';
/** Whether this line may still be asked for on this page: the rule that decides between the writing mark and the built-in words. */
export const mayAsk = (key: string): boolean => hostThere() && !asking.refused && !asking.dry && !asking.failed.has(key);
/** Whether a line that waits for the AI is drawn with the writing mark: it may be asked and its 15 seconds have not run out. */
export const isWriting = (key: string): boolean => mayAsk(key) && !timedOut.has(key);

/** One request: an answer (cleaned), a refusal by the viewer, or null (nothing usable). Never throws. */
export async function askScout(sample: Sample, prompt: string): Promise<{ text: string } | { refused: true } | null> {
  if (isRefused()) return { refused: true };
  try {
    const r = await sample(prompt, { modelTier: 'default' });
    if (isRefused()) return { refused: true };
    const text = typeof r?.text === 'string' ? clean(r.text) : '';
    return text === '' ? null : { text };
  } catch (e) {
    return voiceDenied(e) ? { refused: true } : null;
  }
}

/** Choose delivery only. No names, prior conversation, scout material or hidden
 * ratings go to the host, and no generated words can enter the record. */
export async function interviewDelivery(lines: readonly string[]): Promise<number> {
  if (lines.length < 2 || !mayAsk('interview')) return 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const select = async () => {
    const sample = await sampleOf();
    if (!sample) return 0;
    const result = await askScout(sample, [
      'Pick the most natural spoken reply from a young hockey prospect talking to a GM in private.',
      'Prefer a specific hockey thought to a rehearsed answer. Return only its number, starting at 1.',
      ...lines.map((s, i) => (i + 1) + '. ' + s),
    ].join('\n'));
    if (result && 'refused' in result) setRefused();
    if (!result || !('text' in result) || !/^[1-9]\d*$/.test(result.text)) return 0;
    const n = Number(result.text) - 1;
    return n < lines.length ? n : 0;
  };
  try {
    return await Promise.race([select(), new Promise<number>(done => { timer = setTimeout(() => done(0), 3000); })]);
  } finally { clearTimeout(timer); }
}
