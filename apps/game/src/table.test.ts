import { describe, expect, it } from 'vitest';
import { sortableTable, type Column } from './ui/table';

type Row = { name: string; g: number; pct: number };
const rows: Row[] = [
  { name: 'Ann', g: 3, pct: 0.5 },
  { name: 'Cy', g: 10, pct: 0.25 },
  { name: 'Bo', g: 7, pct: 0.75 },
];
const columns: Column<Row>[] = [
  { key: 'name', label: 'Player', value: (r) => r.name, align: 'left' },
  { key: 'g', label: 'G', title: 'Goals', value: (r) => r.g },
  { key: 'pct', label: 'Pct', value: (r) => r.pct, render: (r) => r.pct.toFixed(2) },
];
const names = (el: HTMLElement) => [...el.querySelectorAll('tbody tr')].map((tr) => tr.querySelector('td')!.textContent);

describe('sortableTable', () => {
  it('renders a scrolling wrapper with a header and a row per item, numbers right-aligned', () => {
    const el = sortableTable(columns, rows);
    expect(el.classList.contains('table-wrap')).toBe(true);
    expect(el.querySelectorAll('thead th').length).toBe(3);
    expect(el.querySelectorAll('tbody tr').length).toBe(3);
    expect(el.querySelector('th[title="Goals"]')).not.toBeNull();
    expect(el.querySelector('tbody td:nth-child(2)')!.classList.contains('num')).toBe(true);
    expect(el.querySelector('tbody td:nth-child(1)')!.classList.contains('num')).toBe(false);
    expect(el.querySelector('tbody tr td:nth-child(3)')!.textContent).toBe('0.50');
    expect(names(el)).toEqual(['Ann', 'Cy', 'Bo']);
  });

  it('sorts by a header button: numbers high first, text A to Z, a second press reverses', () => {
    const el = sortableTable(columns, rows);
    const button = (i: number) => el.querySelectorAll<HTMLButtonElement>('thead th button')[i]!;
    button(1).click();
    expect(names(el)).toEqual(['Cy', 'Bo', 'Ann']);
    expect(el.querySelectorAll('thead th')[1]!.getAttribute('aria-sort')).toBe('descending');
    button(1).click();
    expect(names(el)).toEqual(['Ann', 'Bo', 'Cy']);
    expect(el.querySelectorAll('thead th')[1]!.getAttribute('aria-sort')).toBe('ascending');
    button(0).click();
    expect(names(el)).toEqual(['Ann', 'Bo', 'Cy']);
    expect(el.querySelectorAll('thead th')[1]!.hasAttribute('aria-sort')).toBe(false);
  });

  it('takes an initial sort, a row class and an empty message; unsortable columns have no button', () => {
    const el = sortableTable(columns.map((c) => (c.key === 'name' ? { ...c, sortable: false } : c)), rows, { sort: { key: 'pct', desc: true }, rowClass: (r) => (r.name === 'Bo' ? 'mine' : '') });
    expect(names(el)).toEqual(['Bo', 'Ann', 'Cy']);
    expect(el.querySelector('tr.mine td')!.textContent).toBe('Bo');
    expect(el.querySelectorAll('thead th')[0]!.querySelector('button')).toBeNull();
    const empty = sortableTable(columns, [], { empty: 'No games yet' });
    expect(empty.textContent).toContain('No games yet');
  });

  it('group headings: rows fall under their group, a sort reorders inside each group only', () => {
    const grouped: Row[] = [{ name: 'Ann', g: 3, pct: 0 }, { name: 'Bo', g: 7, pct: 0 }, { name: 'Cy', g: 10, pct: 0 }, { name: 'Di', g: 1, pct: 0 }];
    const el = sortableTable(columns, grouped, { group: (r) => (r.g >= 7 ? 'HIGH' : 'LOW'), groupLabel: (k, n) => `${k} · ${n}` });
    const order = () => [...el.querySelectorAll('tbody tr')].map((tr) => (tr.classList.contains('group') ? `#${tr.textContent}` : tr.querySelector('td')!.textContent));
    expect(order()).toEqual(['#LOW · 2', 'Ann', 'Di', '#HIGH · 2', 'Bo', 'Cy']);
    (el.querySelector('th[data-key="g"] button') as HTMLElement).click();
    expect(order()).toEqual(['#LOW · 2', 'Ann', 'Di', '#HIGH · 2', 'Cy', 'Bo']);
    expect(el.querySelector('tr.group th')!.getAttribute('colspan')).toBe('3');
  });

  it('rows a column marks as `last` (no value) sort after the others in both directions', () => {
    const data: (Row & { none?: boolean })[] = [{ name: 'Ann', g: 3, pct: 0, none: false }, { name: 'None', g: -1, pct: 0, none: true }, { name: 'Bo', g: 7, pct: 0, none: false }];
    const cols: Column<Row & { none?: boolean }>[] = [columns[0]!, { key: 'g', label: 'G', value: (r) => r.g, last: (r) => r.none === true }];
    const el = sortableTable(cols, data);
    const button = el.querySelectorAll<HTMLButtonElement>('thead th button')[1]!;
    button.click();
    expect(names(el)).toEqual(['Bo', 'Ann', 'None']);
    button.click();
    expect(names(el)).toEqual(['Ann', 'Bo', 'None']);
  });
});
