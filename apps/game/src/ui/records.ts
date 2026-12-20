/**
 * Records (#/records/<champions|awards|records>): Stanley Cup champions by year, the award winners by year (a picker of the award),
 * and the best ten single seasons and careers in six stats, with this save's own seasons among the NHL's real ones (drawn in the accent).
 */
import type { RecordsView } from '../protocol';
import type { App } from './app';
import { chip, h, playerLink } from './dom';
import { sortableTable, type Column } from './table';

const TABS = [['champions', 'Champions'], ['awards', 'Awards'], ['records', 'Records']] as const;
/** What the page remembers between visits: the award picked and the switch. */
const last: { award: string; career: boolean } = { award: 'hart', career: false };

/** A save's team as its chip, or the NHL's text as given; "EDM,LAK" is two chips. */
function team(t: string, sim: boolean): HTMLElement {
  if (!sim) return h('span', null, t);
  return h('span', { class: 'chips' }, ...t.split(',').filter((x) => x !== '').map((x) => chip(x)));
}
const man = (name: string, id: string | null) => (id === null ? h('span', null, name) : playerLink(id, name));

function historyFilter(out: HTMLElement, placeholder: string) {
  const input = h('input', { type: 'search', placeholder, 'aria-label': placeholder });
  const count = h('span', { class: 'muted', role: 'status' });
  const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const refresh = () => {
    const terms = fold(input.value).trim().split(/\s+/);
    const rows = out.querySelectorAll<HTMLTableRowElement>('tbody tr');
    let matches = 0;
    for (const row of rows) {
      const text = fold([...row.cells].map(cell => cell.textContent).join(' '));
      row.hidden = !terms.every(term => text.includes(term));
      if (!row.hidden) matches++;
    }
    count.textContent = matches ? matches + ' of ' + rows.length : 'No matches';
  };
  input.addEventListener('input', refresh);
  return { controls: h('div', { class: 'rec-search' }, input, count), refresh };
}

function champions(v: RecordsView): HTMLElement {
  type R = RecordsView['champions'][number];
  const cols: Column<R>[] = [
    { key: 'season', label: 'Season', value: (r) => r.season, align: 'left', sortable: false },
    { key: 'team', label: 'Champion', value: (r) => r.team, align: 'left', sortable: false },
    { key: 'finalist', label: 'Finalist', value: (r) => r.finalist ?? '', align: 'left', sortable: false },
  ];
  const table = sortableTable(cols, v.champions, { class: 'compact rec-table', scroll: true, rowClass: (r) => (r.sim ? 'in-save' : '') });
  const filter = historyFilter(table, 'Team or season');
  filter.refresh();
  return h('div', null, filter.controls, table);
}

function awards(v: RecordsView): HTMLElement {
  const out = h('div', { class: 'records-out' });
  const filter = historyFilter(out, 'Name, team or season');
  const pick = h('select', { id: 'rc-award', 'aria-label': 'Award' }, ...v.awards.map((a) => h('option', { value: a.key }, a.label)));
  if (!v.awards.some((a) => a.key === last.award)) last.award = v.awards[0]?.key ?? '';
  pick.value = last.award;
  const show = () => {
    last.award = pick.value;
    const a = v.awards.find((x) => x.key === pick.value)!;
    type Y = (typeof a.years)[number];
    const president = a.key === 'presidents';
    const cols: Column<Y>[] = [
      { key: 'season', label: 'Season', value: (r) => r.season, align: 'left', sortable: false },
      { key: 'winner', label: president ? 'Team' : 'Winner', value: (r) => r.winner, align: 'left', sortable: false, render: (r) => (president ? (r.sim ? team(r.team, true) : r.winner) : man(r.winner, r.id)) },
      ...(president ? [] : [{ key: 'team', label: 'Team', value: (r: Y) => r.team, align: 'left' as const, sortable: false, render: (r: Y) => team(r.team, r.sim) }]),
      ...(a.years.some((y) => y.finalists.length > 0) ? [{ key: 'finalists', label: 'Finalists', value: (r: Y) => r.finalists.join(', '), align: 'left' as const, sortable: false }] : []),
    ];
    out.replaceChildren(sortableTable(cols, a.years, { class: 'compact rec-table', scroll: true, rowClass: (r) => (r.sim ? 'in-save' : '') }));
    filter.refresh();
  };
  pick.addEventListener('change', show);
  show();
  return h('div', null, h('div', { class: 'filters' }, h('label', null, h('span', null, 'Award'), pick)), filter.controls, out);
}

function lists(v: RecordsView): HTMLElement {
  const out = h('div', { class: 'records-lists' });
  const draw = () => {
    out.replaceChildren(...(last.career ? v.career : v.season).map((l) => {
      type S = RecordsView['season'][number]['rows'][number];
      const cols: Column<S>[] = [
        { key: 'rank', label: '#', value: (r) => r.rank, class: 'muted rank', sortable: false },
        { key: 'name', label: 'Player', value: (r) => r.name, align: 'left', sortable: false, render: (r) => man(r.name, r.id) },
        ...(last.career ? [] : [
          { key: 'season', label: 'Season', value: (r: S) => r.season, align: 'left' as const, sortable: false },
          { key: 'team', label: 'Team', value: (r: S) => r.team, align: 'left' as const, sortable: false, render: (r: S) => team(r.team, r.sim) },
        ]),
        { key: 'value', label: l.label, value: (r) => r.value, class: 'strong', sortable: false },
      ];
      return h('section', { class: 'panel' }, h('h2', null, l.label),
        sortableTable(cols, l.rows as S[], { class: 'compact rec-table', scroll: true, rowClass: (r) => (r.sim ? 'in-save' : '') }));
    }));
  };
  const btns = ([['Single season', false], ['Career', true]] as const).map(([label, career]) => h('button', {
    type: 'button', 'aria-pressed': String(last.career === career),
    onclick: () => { if (last.career === career) return; last.career = career; for (const b of btns) b.setAttribute('aria-pressed', String(b.textContent === (career ? 'Career' : 'Single season'))); draw(); },
  }, label));
  draw();
  return h('div', null, h('div', { class: 'seg phase-switch', role: 'group', 'aria-label': 'Single season or career' }, ...btns), out);
}

export async function recordsPage(app: App, root: HTMLElement, args: string[]): Promise<void> {
  const tab = TABS.some(([k]) => k === args[0]) ? args[0]! : 'champions';
  const v: RecordsView = await app.client.get({ kind: 'records' });
  const tabs = h('nav', { class: 'tabs', 'aria-label': 'Records views' }, ...TABS.map(([k, label]) => h('a', { href: `#/records/${k}`, 'aria-current': k === tab ? 'page' : null }, label)));
  root.append(h('div', { class: 'page-head' }, h('h1', null, 'Records'), tabs), tab === 'awards' ? awards(v) : tab === 'records' ? lists(v) : champions(v));
}
