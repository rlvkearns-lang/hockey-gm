/** Table columns and strips made from the game's one list of stats (stat-keys.ts), so a number has the same name, place and form on every page. */
import { shown, type Stat } from '../stat-keys';
import type { Column } from './table';

/** One stat as a table column; `value` null: nothing to show (the cell is blank and sorts last). */
export function statCol<R>(st: Stat, value: (r: R) => number | null | undefined, more: Partial<Column<R>> = {}): Column<R> {
  const none = (r: R): boolean => { const v = value(r); return v === null || v === undefined; };
  return {
    key: st.key, label: st.label, title: st.title, value: (r) => value(r) ?? 0,
    render: (r) => (none(r) ? '' : shown(st, value(r))),
    ...(st.key === 'p' || st.key === 'w' ? { class: 'strong' } : {}), ...(st.key === 'gaa' ? { ascFirst: true } : {}), ...more,
  };
}
/** The plain name of a stat, without the explanation after it. */
export const statName = (st: Stat): string => st.title.split(':')[0]!;
