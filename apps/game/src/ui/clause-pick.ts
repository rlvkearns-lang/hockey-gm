/** Choosing a clause for an offer, in two sizes: big buttons in a talk, two small lists in a table row. Both hold their room from the start, so a choice moves nothing on the page. */
import { LIST_SIZES } from '@hockey/league';
import type { ClauseKindOffered, ClauseView } from '../protocol';
import { h } from './dom';

export type ClausePick = { el: HTMLElement[]; /** The clause as it would be offered with a deal of `years`; undefined for none. */ get(years: number): ClauseView | undefined; set(c: ClauseView | null): void; /** The deal's length changed. */ years(n: number): void };

const USUAL_LIST = 10;
const LABEL: Record<ClauseKindOffered, string> = { 'M-NTC': 'List', NTC: 'No-trade', NMC: 'No-move' };
const coverText = (n: number, of: number): string => (n >= of ? (of === 1 ? 'The year' : `All ${of} years`) : n === 1 ? 'First year' : `First ${n} years`);
const made = (kind: ClauseKindOffered, list: number, cover: number, years: number): ClauseView => ({ kind, ...(kind === 'M-NTC' ? { list } : {}), ...(cover < years ? { years: cover } : {}) });

/** The big one: no clause or which, then how many teams are on the list and how much of the deal it covers. */
export function clauseButtons(kinds: readonly ClauseKindOffered[], start: number): ClausePick {
  let kind: ClauseKindOffered | '' = '', list = USUAL_LIST, cover = Infinity, length = start;
  const seg = h('div', { class: 'df-seg', role: 'group', 'aria-label': 'Clause' }, ...(['', ...kinds] as const).map((c) => h('button', { type: 'button', 'data-clause': c, onclick: () => { kind = c; show(); } }, c === '' ? 'None' : LABEL[c])));
  const stepper = (name: string, less: string, more: string, by: (d: -1 | 1) => void) => {
    const out = h('output', { 'aria-live': 'polite' }), btn = (label: string, sign: string, d: -1 | 1): HTMLButtonElement => h('button', { type: 'button', class: 'df-step', 'aria-label': label, onclick: () => { by(d); show(); } }, sign);
    const down = btn(less, '\u2212', -1), up = btn(more, '+', 1);
    return { out, down, up, el: h('div', { class: 'df-mini', 'data-set': name }, down, out, up) };
  };
  const at = (): number => LIST_SIZES.indexOf(list);
  const teams = stepper('list', 'Fewer teams', 'More teams', (d) => { list = LIST_SIZES[at() + d] ?? list; });
  const span = stepper('cover', 'Fewer seasons covered', 'More seasons covered', (d) => { const n = Math.min(cover, length) + d; cover = n >= length ? Infinity : Math.max(1, n); });
  const show = (): void => {
    for (const b of seg.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.clause === kind));
    const n = Math.min(cover, length);
    teams.out.textContent = `${list} teams`; teams.down.disabled = at() <= 0; teams.up.disabled = at() >= LIST_SIZES.length - 1;
    span.out.textContent = coverText(n, length); span.down.disabled = n <= 1; span.up.disabled = n >= length;
    teams.el.classList.toggle('off', kind !== 'M-NTC'); span.el.classList.toggle('off', kind === '');
  };
  show();
  return {
    el: [seg, h('div', { class: 'df-minis' }, teams.el, span.el)],
    get: (years) => (kind === '' ? undefined : made(kind, list, cover, years)),
    set: (c) => { kind = c?.kind ?? ''; list = c?.list ?? list; cover = c?.years ?? Infinity; show(); },
    years: (n) => { length = n; if (cover >= n) cover = Infinity; show(); },
  };
}

/** The small one: which clause (a list with its size), and the seasons it covers. */
export function clauseLists(kinds: readonly ClauseKindOffered[], start: number): ClausePick & { value(): { clause: string; cover: string }; restore(v: { clause: string; cover: string }): void } {
  const option = (value: string, text: string): HTMLElement => h('option', { value }, text);
  const which = h('select', { 'aria-label': 'Clause' }, option('', 'No clause'), ...kinds.flatMap((k) => (k === 'M-NTC' ? LIST_SIZES.map((n) => option(`M-NTC:${n}`, `${n}-team list`)) : [option(k, LABEL[k])])));
  const cover = h('select', { 'aria-label': 'Seasons with the clause' });
  const show = (): void => { cover.classList.toggle('off', which.value === ''); };
  const years = (n: number): void => {
    const was = cover.value;
    cover.replaceChildren(option('', coverText(n, n)), ...Array.from({ length: n - 1 }, (_, i) => option(String(n - 1 - i), coverText(n - 1 - i, n))));
    cover.value = was !== '' && Number(was) < n ? was : '';
  };
  const set = (clause: string, covered: string): void => {
    which.value = clause; if (which.selectedIndex < 0) which.value = '';
    cover.value = covered; if (cover.selectedIndex < 0) cover.value = '';
    show();
  };
  which.addEventListener('change', show);
  years(start); show();
  return {
    el: [which, cover],
    get: (n) => { if (which.value === '') return undefined; const [kind, list] = which.value.split(':'); return made(kind as ClauseKindOffered, Number(list ?? 0), cover.value === '' ? n : Number(cover.value), n); },
    set: (c) => set(c === null ? '' : c.kind === 'M-NTC' ? `M-NTC:${c.list}` : c.kind, c?.years === undefined ? '' : String(c.years)),
    years, value: () => ({ clause: which.value, cover: cover.value }), restore: (v) => set(v.clause, v.cover),
  };
}
