/**
 * A prospect's panel, drawn from `ProspectPanelView` (what the user's staff knows): the headline marks, name, stars, who he is, the Report / Games switch, the
 * report (our rank, consensus, range and how sure, comp, strengths and concerns as chips, character as chips, the scout's paragraph with NAME · VOICE, the scouts who saw him) or the games, and the buttons.
 * Beside the Draft board at 1280 and wider; under its controls as a sheet that closes on a phone; full width on the prospect card. A prospect nobody has watched
 * says "Not scouted" and offers "Send a scout"; a real prospect has numbers and no written part. Labels and numbers only: the report's lines are the scout's.
 */
import { pct3 } from '../format';
import type { Focus } from '@hockey/league';
import type { ProspectPanelView } from '../protocol';
import { askScout, failed, flying, forgetAsked, isRefused, isWriting, sampleOf, setRefused, startClock, stopClock, timedOut } from '../ai-voice';
import { hasMark, waitMark } from './voice-wait';
import { canInterview, draftInterview, type InterviewOptions } from './draft-interview';
import { h, stars } from './dom';
import { lookButton } from './look';

const DASH = '—';
const MONTH = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

export const feet = (inches: number): string => `${Math.floor(inches / 12)}′${inches % 12}″`;
/** "6′3″ 201" */
export const sizeText = (height: number, weight: number): string => `${feet(height)} ${weight}`;
/** "MAR 28" from "2027-03-28". */
export const gameDate = (date: string): string => `${MONTH[Number(date.slice(5, 7)) - 1] ?? ''} ${Number(date.slice(8, 10))}`;
export const lastName = (name: string): string => name.split(' ').slice(1).join(' ') || name;
const SVG = 'http://www.w3.org/2000/svg';
const svg = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string>): SVGElementTagNameMap[K] => {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
};
/** A cut stone seen from the front on a 24 x 24 box: a flat table on top, shoulders at the girdle, a pointed bottom. */
const STONE = '7,3.5 17,3.5 22.5,9 12,21.5 1.5,9';
/**
 * The gem or bust mark, drawn, never a word (Ruling N.15): a green cut stone with a few facet lines for a gem; the same stone in the bust red with a crack through it, from the top to
 * the point, in the page's background colour, for a bust. Told apart by shape alone. `title`: the gem's kind, or "Bust".
 */
export function gemMark(kind: 'gem' | 'bust', size: number, title: string): SVGSVGElement {
  const el = svg('svg', { class: `mark mark-${kind}`, width: String(size), height: String(size), viewBox: '0 0 24 24', role: 'img', 'aria-label': title });
  const t = svg('title', {});
  t.textContent = title;
  el.append(t, svg('polygon', { points: STONE, fill: 'currentColor', 'stroke-linejoin': 'round' }));
  if (kind === 'gem') {
    // The girdle, the crown's two facets down from the table, and the pavilion's two down to the point.
    el.append(svg('path', { class: 'facet', d: 'M1.5 9H22.5M7 3.5L9.5 9M17 3.5L14.5 9M9.5 9L12 21.5M14.5 9L12 21.5', fill: 'none', 'stroke-width': '1.1', 'stroke-linejoin': 'round' }));
  } else {
    el.append(svg('polyline', { class: 'crack', points: '11,3 14,8 10,11.5 14,15 11.5,18.5 12,22', fill: 'none', 'stroke-width': '2.4', 'stroke-linejoin': 'miter', 'stroke-linecap': 'butt' }));
  }
  return el;
}
export const SURE_WORD = { low: 'LOW', medium: 'MEDIUM', high: 'HIGH' } as const;

/** The grade mark: the letter in a box, tinted by tier. */
export const gradeTag = (g: string): HTMLElement => h('span', { class: `tg grade-${g.charAt(0)}`, title: `Grade ${g}` }, g);

/** What a trip is for, in the menu's words. */
export const FOCUS_WORD: Record<Focus, string> = { potential: 'Potential', type: 'Type', game: 'Strengths and concerns', comp: 'Comp', character: 'Character' };
/** "Scout sent · Type"; a plain trip (no focus): "Scout sent". */
export const sentText = (focus: Focus | null): string => (focus === null ? 'Scout sent' : `Scout sent · ${FOCUS_WORD[focus]}`);

export type PanelOptions = InterviewOptions & {
  startInterview?: boolean;
  /** The page's own handlers: each returns when the page has redrawn what it needs. */
  onStar: () => Promise<void>;
  /** Send a scout for what he chose to learn. */
  onSend: (focus: Focus) => Promise<void>;
  /** Send a scout for a quick look at another team's man; absent: no button. */
  onLook?: (id: string) => void;
  /** Change what a pending trip is for. */
  onFocus?: (focus: Focus) => Promise<void>;
  /** Take a pending trip off the list. */
  onCancel?: () => Promise<void>;
  /** The Draft button (draft day, the team on the clock); absent: none. */
  onDraft?: () => void;
  /** The close button of the sheet on a phone; absent: none. */
  onClose?: () => void;
  /** The prospect card: full width, no sheet. */
  card?: boolean;
  /** The AI wrote the note for `k`: the worker keeps it. */
  onSaid?: (k: string, text: string) => Promise<void>;
  /** The Ask button (the scout who knows him best): resolves to the few words of why nothing was done, or null when it went through. Absent: no button. */
  onAsk?: () => Promise<string | null>;
};

/** Forgets what the page remembers about asking (a new game, a test). */
export const forgetAsking = (): void => forgetAsked();

/** The Report / Games switch is kept while the game is open. */
const memory: { tab: 'report' | 'games' } = { tab: 'report' };

const num = (value: string | number, label: string): HTMLElement => h('span', { class: 'pp-num' }, h('b', null, String(value)), h('i', null, label));

/** A part of the report as chips: "?" while it is not known yet, a dash when it is known and there is nothing in it. */
function chips(title: string, items: string[], cls: string, known: boolean, wrap = ''): HTMLElement {
  if (!known) return h('div', { class: 'pp-sec pp-unknown' }, h('h2', null, title), h('div', { class: 'pp-q-line faint' }, '?'));
  if (items.length === 0) return h('div', { class: 'pp-sec pp-none' }, h('h2', null, title), h('div', { class: 'pp-q-line faint' }, DASH));
  return h('div', { class: 'pp-sec' }, h('h2', null, title), h('div', { class: `pp-chips ${wrap}`.trim() }, ...items.map((t) => h('span', { class: `chip ${cls}`.trim() }, t))));
}

function reportPart(v: ProspectPanelView, opts: PanelOptions): HTMLElement[] {
  const r = v.row;
  if (!r.scouted || r.range === null || r.sure === null) return [];
  const out: (HTMLElement | null)[] = [
    h('div', { class: 'pp-nums' }, ...(r.club !== null && v.ourRank === null && v.consensus === null ? [] : [num(v.ourRank ?? DASH, 'OUR RANK'), num(v.consensus ?? DASH, 'CONSENSUS')]), num(`${r.range[0]}–${r.range[1]}`, `RANGE · ${SURE_WORD[r.sure]}`)),
  ];
  const rep = v.report;
  if (rep === null) return out as HTMLElement[];
  const k = rep.known;
  out.push(
    h('div', { class: `pp-sec pp-comp${k.comp ? '' : ' pp-unknown'}` }, h('h2', null, 'Comp'),
      !k.comp ? h('div', { class: 'pp-q-line faint' }, '?')
        : rep.comp === null ? h('div', { class: 'pp-q-line faint' }, DASH)
          : h('div', { class: 'pp-comp-name' }, rep.comp.id === null ? h('span', null, rep.comp.name) : h('a', { href: `#/player/${encodeURIComponent(rep.comp.id)}`, class: 'plink' }, rep.comp.name))),
    chips('Strengths', rep.strengths.map((x) => x.label), 'chip-up', k.likes || k.traits),
    chips('Concerns', rep.concerns.map((x) => x.label), 'chip-down', k.worries),
    rep.character === null
      ? h('div', { class: `pp-sec ${k.character ? 'pp-none' : 'pp-unknown'}` }, h('h2', null, 'Character'), h('div', { class: 'pp-q-line faint' }, k.character ? DASH : '?'))
      : chips('Character', rep.character.words, '', true, 'pp-char'),
    rep.said === null && v.letter === null ? null : h('div', { class: 'pp-word' }, h('div', { class: 'pp-quote' }, v.ai != null && v.ai.text === null && isWriting(`${v.row.id}|${v.ai.k}`) ? waitMark() : v.ai?.text ?? v.letter?.text ?? rep.said!.text), h('div', { class: 'pp-by' }, (rep.said?.by ?? v.letter!.by).toUpperCase())),
    rep.said === null && v.letter === null ? null : asking(v, opts),
    scoutsPart(v, opts),
  );
  return out.filter((x): x is HTMLElement => x !== null);
}

/**
 * Who saw him, under column heads: how many times, and (with two scouts or more) the type and the ceiling each one saw.
 * A goalie has no type column: every scout would say Goalie.
 */
function scoutsPart(v: ProspectPanelView, opts: PanelOptions): HTMLElement {
  const views = v.report!.views, each = views.length > 1, type = each && v.row.position !== 'G';
  const cls = `pp-scout${each ? (type ? ' four' : ' three') : ''}`;
  return h('div', { class: 'pp-sec pp-scouts' }, h('h2', null, 'Scouts'),
    h('div', { class: `${cls} pp-scout-head` }, h('span', null, 'SCOUT'), h('span', { class: 'num' }, 'SEEN'), type ? h('span', null, 'TYPE') : null, each ? h('span', null, 'CEILING') : null),
    ...views.map((s) => h('div', { class: cls }, h('span', null, s.scout), h('span', { class: 'muted num' }, `${s.seen}×`),
      type ? h('span', { class: 'muted' }, s.type ?? '?') : null, each ? stars(s.stars, { cls: 'pot' }) : null)),
    rep(v) ? null : asking(v, opts));
}
const rep = (v: ProspectPanelView): boolean => v.report!.said !== null || v.letter !== null;
/** "Ask {last name}" under the scout's words. */
const asking = (v: ProspectPanelView, opts: PanelOptions): HTMLElement | null => (v.ask === null || opts.onAsk === undefined ? null : askButton(v.ask.last, opts.onAsk));

/** "Ask Tremblay", and beside it, once a go is refused, the few words of why. */
function askButton(last: string, ask: () => Promise<string | null>): HTMLElement {
  const status = h('span', { class: 'pp-ask-status muted', role: 'status' });
  const btn = h('button', {
    type: 'button', class: 'tb pp-ask', 'data-act': 'ask',
    onclick: () => { btn.disabled = true; status.textContent = ''; void ask().then((why) => { status.textContent = why ?? ''; }, () => { status.textContent = 'Not done'; }).finally(() => { btn.disabled = false; }); },
  }, `Ask ${last}`);
  return h('div', { class: 'pp-askrow' }, btn, status);
}

function gamesPart(v: ProspectPanelView): HTMLElement[] {
  const goalie = v.row.position === 'G';
  const head = goalie ? ['SA', 'GA', 'SV%'] : ['G', 'A', 'S'];
  const out: HTMLElement[] = [
    h('div', { class: 'pp-nums pp-season' }, ...v.season.map((c) => num(c.v, c.k))),
  ];
  if (v.games.length > 0) {
    out.push(h('div', { class: 'pp-sec' }, h('h2', null, 'Last 7 games'),
      h('div', { class: 'gl gl-h' }, h('span', null, 'DATE'), h('span', null, 'OPP'), ...head.map((t) => h('span', null, t)), h('span', null, 'TOI'), h('span', null, '')),
      ...v.games.map((g) => {
        const hot = goalie ? g.ga <= 1 : g.g + g.a >= 2;
        const cells = goalie ? [g.sa, g.ga, g.sa === 0 ? DASH : pct3((g.sa - g.ga) / g.sa)] : [g.g, g.a, g.s];
        return h('div', { class: 'gl' }, h('span', null, gameDate(g.date)), h('span', { class: 'opp' }, `${g.away ? 'at ' : ''}${g.opponent}`),
          ...cells.map((c, i) => h('span', { class: hot && i < 2 ? 'hot' : null }, String(c))), h('span', null, g.toi),
          h('span', { class: `seen-dot${g.seen ? ' on' : ''}`, 'aria-label': g.seen ? 'Our scout was there' : null, 'aria-hidden': g.seen ? null : 'true' }, '●'));
      }),
      h('div', { class: 'pp-legend mono-line' }, h('span', { class: 'seen-dot on', 'aria-hidden': 'true' }, '●'), ' OUR SCOUT WAS THERE')));
  }
  out.push(h('div', { class: 'pp-sec' }, h('h2', null, 'League'),
    h('div', { class: 'pp-league' }, gradeTag(v.league.grade), h('span', null, v.league.name), h('span', { class: 'muted num' }, `${v.league.ppg} P/GP`))));
  return out;
}

/**
 * Asks Claude for the note of an open panel when none is kept for this state of knowledge. The answer is kept by the worker and shown as text (`textContent`) if a panel of
 * the same man is still on the page; a refusal is remembered for this page session only; anything else leaves the built-in note, and that man and `k` are not asked again.
 */
async function askAi(v: ProspectPanelView, opts: PanelOptions, panel: HTMLElement): Promise<void> {
  const ai = v.ai;
  if (ai == null || ai.text !== null || isRefused()) return;
  const key = `${v.row.id}|${ai.k}`;
  if (flying.has(key) || failed.has(key) || timedOut.has(key)) return;
  const own = v.letter?.text ?? v.report?.said?.text ?? '';
  /** The panels of this man on the page (the open one and any other), where their note still wears the mark. */
  const quotes = (): Element[] => [...new Set<Element>([panel, ...[...document.querySelectorAll('.pp')].filter((el) => el.getAttribute('data-prospect') === v.row.id)])]
    .map((el) => el.querySelector('.pp-quote')).filter((q): q is Element => q !== null);
  const settle = (): void => { for (const q of quotes()) if (hasMark(q)) q.textContent = own; };
  flying.add(key);
  startClock(key, settle);
  try {
    const sample = await sampleOf();
    if (sample === null) { settle(); return; }
    const got = await askScout(sample, ai.prompt);
    if (got === null) { failed.add(key); settle(); return; }
    if ('refused' in got) { setRefused(); settle(); return; }
    await opts.onSaid?.(ai.k, got.text);
    // Too late: the note on screen stays as it is (the worker has the answer for the next time).
    if (timedOut.has(key)) return;
    ai.text = got.text;
    for (const q of quotes()) q.textContent = got.text;
  } catch { failed.add(key); settle(); /* the built-in note stays */ } finally { stopClock(key); flying.delete(key); }
}

/** The panel. `opts.card`: the page's full-width card. */
export function prospectPanel(v: ProspectPanelView, opts: PanelOptions): HTMLElement {
  const r = v.row;
  const gem = v.headline[0]?.startsWith('◆') === true;
  const star = h('button', {
    type: 'button', class: 'tb star-toggle', 'aria-pressed': String(r.starred), 'aria-label': `Save ${r.name}`, 'data-act': 'star',
    onclick: () => { star.disabled = true; void opts.onStar().finally(() => { star.disabled = false; }); },
  }, r.starred ? '★ Saved' : '☆ Save');
  const body = h('div', { class: 'pp-body' });
  const tabs = h('div', { class: 'pp-tabs', role: 'group', 'aria-label': 'Panel' });
  let meeting: HTMLElement | undefined;
  const available = canInterview(v);
  let interviewing = available && opts.startInterview === true;
  const draw = (): void => {
    const active = interviewing ? 'interview' : memory.tab;
    for (const b of tabs.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.getAttribute('data-tab') === active));
    if (interviewing) {
      body.replaceChildren(meeting ??= draftInterview(v, opts));
      const scout = asking(v, opts);
      if (available && scout) body.prepend(scout);
    } else {
      body.replaceChildren(...(memory.tab === 'games' ? gamesPart(v) : report()));
    }
  };
  /** The trip: "Send a scout" with its menu of what to learn; once sent, "Scout sent · focus" with a menu to change it or cancel the trip. */
  const trip = (): HTMLElement[] => {
    if (v.look !== null && opts.onLook !== undefined) return [h('div', { class: 'pp-trip' }, lookButton(r.id, r.name, v.look, opts.onLook))];
    if (!r.sent && !v.canSend) return [];
    const menu = h('div', { class: 'pp-menu', role: 'menu', hidden: true });
    const busy = (b: HTMLButtonElement, go: () => Promise<void>): void => { b.disabled = true; void go().finally(() => { b.disabled = false; }); };
    for (const f of v.sendMenu) {
      menu.append(h('button', { type: 'button', class: `tb${r.sentFor === f ? ' on' : ''}`, role: 'menuitem', 'data-focus': f, onclick: (e: Event) => busy(e.currentTarget as HTMLButtonElement, () => (r.sent ? (opts.onFocus ?? opts.onSend)(f) : opts.onSend(f))) }, FOCUS_WORD[f]));
    }
    if (r.sent && opts.onCancel !== undefined) menu.append(h('button', { type: 'button', class: 'tb', role: 'menuitem', 'data-act': 'cancel-send', onclick: (e: Event) => busy(e.currentTarget as HTMLButtonElement, opts.onCancel!) }, 'Cancel trip'));
    const toggle = (label: string, act: string) => h('button', { type: 'button', class: 'tb pp-send', 'data-act': act, 'aria-haspopup': 'menu', onclick: () => { menu.hidden = !menu.hidden; } }, label);
    return [h('div', { class: 'pp-trip' },
      r.sent ? h('div', { class: 'pp-sent', 'data-act': 'sent' }, sentText(r.sentFor)) : null,
      toggle(r.sent ? 'Change' : 'Send a scout', r.sent ? 'change' : 'send'), menu)];
  };
  const report = (): HTMLElement[] => {
    if (!r.scouted) return [h('div', { class: 'pp-unscouted' }, 'Not scouted'), ...trip()];
    return [...reportPart(v, opts), ...trip()];
  };
  const tab = (key: 'report' | 'games' | 'interview', label: string) => h('button', { type: 'button', class: 'tb', 'data-tab': key, onclick: () => {
    interviewing = key === 'interview';
    if (key !== 'interview') memory.tab = key;
    draw();
  } }, label);
  tabs.append(tab('report', 'Report'), tab('games', 'Games'));
  if (available) tabs.append(tab('interview', 'Interview'));
  else if (!v.real && v.interview?.turns.length) tabs.append(tab('interview', 'Notes'));
  draw();
  const type = r.scouted && !v.real ? r.type ?? '?' : r.type;
  const bio = opts.card ? type : [type, r.position, String(r.age), sizeText(v.bio.height, v.bio.weight), v.bio.shoots, r.team].filter(x => x !== null).join(' · ');
  const root = h('div', { class: `pp${opts.card ? ' card' : ''}`, 'data-prospect': r.id },
    h('div', { class: 'pp-top' },
      h('div', { class: `pp-head mono-line${gem ? ' gem' : ''}` },
        gem ? gemMark('gem', 16, r.gemKind ?? 'Gem') : null,
        h('span', { class: 'pp-head-text' }, (gem ? [v.headline[0]!.replace(/^◆\s*/, ''), ...v.headline.slice(1)] : v.headline).join(' · '))),
      opts.onClose === undefined ? null : h('button', { type: 'button', class: 'tb pp-close', 'data-act': 'close', onclick: opts.onClose }, 'Close')),
    h('div', { class: 'pp-title' },
      h('h2', { class: 'pp-name' }, opts.card ? 'Scouting' : h('a', { href: `#/prospect/${encodeURIComponent(r.id)}`, class: 'plink' }, r.name)),
      v.report?.bust === true ? gemMark('bust', 22, 'Bust') : null,
      star),
    h('div', { class: 'pp-stars' },
      r.stars === null ? h('span', { class: 'pp-q', title: 'Not scouted' }, '?') : stars(r.stars, { cls: `pot pot-${r.sure ?? 'medium'}` }),
      r.role === null ? null : h('span', { class: `tg tier-${r.stars === null ? 2 : r.stars >= 5 ? 5 : r.stars >= 4 ? 4 : r.stars >= 3 ? 3 : 2}` }, r.role),
      v.worth === null ? null : h('span', { class: 'pp-worth num' }, h('b', null, String(v.worth)), h('small', null, 'Value'))),
    bio ? h('div', { class: 'pp-bio muted' }, bio) : null,
    tabs, body,
    v.canDraft && opts.onDraft !== undefined
      ? h('div', { class: 'pp-actions' }, h('button', { type: 'button', class: 'primary big', 'data-act': 'draft-panel', onclick: opts.onDraft }, `Draft ${lastName(r.name)}`)) : null);
  if (v.ai != null && (v.report?.said != null || v.letter != null)) void askAi(v, opts, root);
  return root;
}
