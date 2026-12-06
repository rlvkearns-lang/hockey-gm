/**
 * sortableTable(columns, rows): every table on the page. A scrolling wrapper (tables scroll inside it at phone width),
 * numbers right-aligned in tabular figures, and header buttons that sort (numbers high first, text A to Z; a second
 * press reverses). Sorting is stable, so ties keep the order the rows came in.
 */
import { h, type Child } from './dom';

export type Column<R> = {
  key: string;
  label: string;
  /** The header's tooltip (e.g. "Goals" for G). */
  title?: string;
  /** The sort key, and the cell when there is no `render`. */
  value: (row: R) => number | string;
  render?: (row: R) => Child | Child[];
  /** Text columns left, numbers right (default: right unless `value` gives strings for the first row). */
  align?: 'left' | 'right';
  sortable?: boolean;
  /** Sort ascending on the first press (e.g. a rank). */
  ascFirst?: boolean;
  class?: string;
};

export type TableOptions<R> = {
  sort?: { key: string; desc: boolean };
  rowClass?: (row: R) => string;
  empty?: string;
  caption?: string;
  class?: string;
  /**
   * Sorting done elsewhere (the worker): a header press calls this with the new sort and the rows are drawn as given.
   * `sort` then says which column the rows are sorted by.
   */
  onSort?: (key: string, desc: boolean) => void;
  /** Rows under group headings (in the order the groups first appear); a sort reorders inside each group. */
  group?: (row: R) => string;
  groupLabel?: (key: string, count: number) => string;
};

export function sortableTable<R>(columns: Column<R>[], rows: R[], opts: TableOptions<R> = {}): HTMLElement {
  const wrap = h('div', { class: 'table-wrap' });
  if (rows.length === 0 && opts.empty !== undefined) {
    wrap.appendChild(h('p', { class: 'empty' }, opts.empty));
    return wrap;
  }
  const isLeft = (c: Column<R>) => (c.align ?? (rows.length > 0 && typeof c.value(rows[0]!) === 'string' ? 'left' : 'right')) === 'left';
  const left = columns.map(isLeft);
  let sort = opts.sort ?? null;
  const table = h('table', { class: `data ${opts.class ?? ''}`.trim() });
  if (opts.caption !== undefined) table.appendChild(h('caption', null, opts.caption));
  const headRow = h('tr');
  table.appendChild(h('thead', null, headRow));
  const body = h('tbody');
  table.appendChild(body);

  const ths = columns.map((c, i) => {
    const th = h('th', { scope: 'col', 'data-key': c.key, title: c.title, class: [left[i] ? '' : 'num', c.class ?? ''].join(' ').trim() || null });
    if (c.sortable === false) th.textContent = c.label;
    else {
      th.appendChild(h('button', {
        type: 'button', class: 'sort',
        onclick: () => {
          const first = !(c.ascFirst ?? left[i]);
          sort = sort !== null && sort.key === c.key ? { key: c.key, desc: !sort.desc } : { key: c.key, desc: first };
          if (opts.onSort !== undefined) { opts.onSort(sort.key, sort.desc); return; }
          draw();
        },
      }, c.label));
    }
    headRow.appendChild(th);
    return th;
  });

  const draw = () => {
    const order = rows.map((r, i) => [r, i] as const);
    const col = sort === null ? undefined : columns.find((c) => c.key === sort!.key);
    if (col !== undefined && sort !== null && opts.onSort === undefined) {
      const dir = sort.desc ? -1 : 1;
      order.sort(([a, ia], [b, ib]) => {
        const x = col.value(a), y = col.value(b);
        const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y));
        return c * dir || ia - ib;
      });
    }
    columns.forEach((c, i) => {
      if (col !== undefined && c.key === col.key) ths[i]!.setAttribute('aria-sort', sort!.desc ? 'descending' : 'ascending');
      else ths[i]!.removeAttribute('aria-sort');
    });
    const rowOf = (r: R) => {
      const tr = h('tr', { class: opts.rowClass?.(r) || null });
      columns.forEach((c, i) => {
        const cls = [left[i] ? '' : 'num', c.class ?? ''].join(' ').trim() || null;
        const content = c.render ? c.render(r) : c.value(r);
        tr.appendChild(h('td', { class: cls }, ...(Array.isArray(content) ? content : [content])));
      });
      return tr;
    };
    if (opts.group === undefined) { body.replaceChildren(...order.map(([r]) => rowOf(r))); return; }
    const groups = new Map<string, R[]>();
    for (const r of rows) groups.set(opts.group(r), []);
    for (const [r] of order) { const k = opts.group(r); groups.get(k)!.push(r); }
    body.replaceChildren(...[...groups].flatMap(([k, list]) => [
      h('tr', { class: 'group' }, h('th', { colspan: columns.length, scope: 'colgroup' }, opts.groupLabel?.(k, list.length) ?? k)),
      ...list.map(rowOf),
    ]));
  };
  draw();
  wrap.appendChild(table);
  return wrap;
}
