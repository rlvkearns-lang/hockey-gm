/** The in-depth numbers of one player (his page's In depth tab): each with a bar for where it puts him among the men of his position, and his finished seasons. */
import { ord } from '../format';
import { GOALIE_SETS, SKATER_SETS, shown, type Stat } from '../stat-keys';
import type { DeepView, PlayerView } from '../protocol';
import { seasonLabel } from '../career-rows';
import { h } from './dom';
import { statCol, statName } from './stat-line';
import { sortableTable } from './table';

const own = (v: DeepView, key: string): number | null => (key in v.row ? v.row[key]! : ((v.plain as unknown as Record<string, number>)[key] ?? null));

/** A goal-by-shot cell reads "3/41"; everything else in its own form. */
export const deepText = (st: Stat, value: number | null | undefined, row: Record<string, number | null>): string =>
  (/^kg\d$/.test(st.key) ? (value === null || value === undefined ? '—' : `${value}/${row[`ks${st.key[2]}`] ?? 0}`) : shown(st, value));

function line(v: DeepView, st: Stat): HTMLElement {
  const value = own(v, st.key), place = v.places[st.key];
  const share = place === undefined || v.of < 2 ? null : (v.of - place) / (v.of - 1);
  const track = h('span', { class: 'dp-track', 'aria-hidden': 'true' });
  if (share !== null) { const fill = h('i', { class: share >= 0.7 ? 'hi' : share <= 0.3 ? 'lo' : 'mid' }); fill.style.width = `${Math.max(3, Math.round(100 * share))}%`; track.append(fill); }
  return h('div', { class: 'dp-line', title: st.title }, h('span', { class: 'dp-name' }, statName(st)), h('b', { class: 'num' }, deepText(st, value, v.row)), track,
    h('span', { class: 'dp-place num' }, place === undefined || value === null ? '' : ord(place)));
}

export function depthTab(v: PlayerView): HTMLElement | null {
  const d = v.deep;
  if (d === undefined || (d.regular === null && d.playoffs === null && d.past.length === 0)) return null;
  const goalie = v.position === 'G';
  const box = h('div', { class: 'dp' });
  let phase: 'regular' | 'playoffs' = d.regular !== null ? 'regular' : 'playoffs';
  const draw = (): void => {
    const x = d[phase];
    box.replaceChildren();
    if (x !== null) {
      box.append(h('p', { class: 'dp-of muted small' }, [x.of > 0 ? `Place among ${x.of} ${x.kind}` : 'Too few games to be ranked', x.counted === undefined ? '' : `counted over his last ${x.counted} games`].filter(Boolean).join(' · ')),
        h('div', { class: 'dp-sets' }, ...(goalie ? GOALIE_SETS : SKATER_SETS).map((set) => h('section', null, h('h2', null, set.label), ...set.stats.filter((s) => s.key !== 'gp').map((s) => line(x, s))))));
    }
  };
  draw();
  const both = d.regular !== null && d.playoffs !== null;
  const btns = (['regular', 'playoffs'] as const).map((p) => h('button', { type: 'button', 'aria-pressed': String(p === phase), onclick: () => { phase = p; for (const b of btns) b.setAttribute('aria-pressed', String(b === btns[p === 'regular' ? 0 : 1])); draw(); } }, p === 'regular' ? 'Regular season' : 'Playoffs'));
  const keys: [string, string, string, Stat['as']][] = goalie
    ? [['xga', 'xGA', 'Expected goals against', 'd1'], ['gsax', 'GSAx', 'Goals saved above expected', 's1'], ['gsax60', 'GSAx/60', 'Saved above expected per 60', 's2'], ['qs', 'QS', 'Quality starts', 'n'], ['qsp', 'QS%', 'Share of his starts that were quality starts', 'pct']]
    : [['a1', 'A1', 'First assists', 'n'], ['a2', 'A2', 'Second assists', 'n'], ['p60', 'P/60', 'Points per 60 minutes', 'd2'], ['xg', 'xG', 'Expected goals', 'd1'], ['gx', 'G−xG', 'Goals over expected', 's1'], ['cfp', 'CF%', 'Corsi share at five on five', 'pct'], ['cfr', 'CF% REL', 'His Corsi share less his team’s without him', 'spct'], ['xfp', 'xGF%', 'Share of the expected goals at five on five', 'pct'], ['gfp', 'GF%', 'Share of the goals at five on five', 'pct']];
  const past = d.past.length === 0 ? null : h('section', { class: 'dp-past' }, h('h2', null, 'Past seasons'), sortableTable<(typeof d.past)[number]>([
    { key: 'season', label: 'Season', value: (r) => r.year, render: (r) => seasonLabel(r.year), align: 'left', sortable: false },
    { key: 'gp', label: 'GP', title: 'Games played', value: (r) => r.gp, sortable: false },
    ...keys.map(([key, label, title, as]) => statCol<(typeof d.past)[number]>({ key, label, title, as }, (r) => r.row[key], { sortable: false })),
  ], d.past.slice().reverse(), { class: 'compact', scroll: true }));
  return h('div', { class: 'pl-depth' }, both ? h('div', { class: 'seg phase-switch', role: 'group', 'aria-label': 'Season or playoffs' }, ...btns) : null, box, past);
}
