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
  /** A drawn head in place of the label's text (marks): the label is then the sort button's title and accessible name. */
  head?: () => Node;
  /** The cell's tooltip (the whole text of a cell cut to one line); null or absent: none. */
  cellTitle?: (row: R) => string | null;
  /** Text columns left, numbers right (default: right unless `value` gives strings for the first row). */
  align?: 'left' | 'right';
  sortable?: boolean;
  /** Rows with no value in this column (a man with no contract): they sort after the others, whichever way the sort goes. */
  last?: (row: R) => boolean;
  /** Sort ascending on the first press (e.g. a rank). */
  ascFirst?: boolean;
  class?: string;
  /**
   * Stays put while the rest of the table scrolls sideways: its width in px. Only the leading columns can; they keep their
   * background. At phone width only the column that also has the class `stick-name` stays (see index.html).
   */
  stick?: number;
};

export type TableOptions<R> = {
  sort?: { key: string; desc: boolean };
  rowClass?: (row: R) => string;
  /** Called with each row's element as it is made (a page adds an address or a click to it). */
  onRow?: (row: R, tr: HTMLElement) => void;
  empty?: string;
  caption?: string;
  class?: string;
  /**
   * Sorting done elsewhere (the worker): a header press calls this with the new sort and the rows are drawn as given.
   * `sort` then says which column the rows are sorted by.
   */
  onSort?: (key: string, desc: boolean) => void;
  /** Told the new sort after the table has sorted itself (so a page that redraws the table can start it in the same order). */
  onSorted?: (key: string, desc: boolean) => void;
  /** Rows under group headings (in the order the groups first appear); a sort reorders inside each group. */
  /** Show the cue that the table scrolls sideways (a shadow on the edge that has more behind it) at every width. */
  scroll?: boolean;
  group?: (row: R) => string;
  groupLabel?: (key: string, count: number) => string;
};

export function sortableTable<R>(columns: Column<R>[], rows: R[], opts: TableOptions<R> = {}): HTMLElement {
  const wrap = h('div', { class: `table-wrap${opts.scroll ? ' xscroll' : ''}` });
  if (rows.length === 0 && opts.empty !== undefined) {
    wrap.appendChild(h('p', { class: 'empty' }, opts.empty));
    return wrap;
  }
  const isLeft = (c: Column<R>) => (c.align ?? (rows.length > 0 && typeof c.value(rows[0]!) === 'string' ? 'left' : 'right')) === 'left';
  const left = columns.map(isLeft);
  // Sticky leading columns: each sits at the sum of the widths before it; the last one carries the edge.
  const stickLeft: (number | null)[] = [];
  let acc = 0, leading = true;
  const lastStick = columns.reduce((n, c, i) => (c.stick !== undefined ? i : n), -1);
  columns.forEach((c) => { if (leading && c.stick !== undefined) { stickLeft.push(acc); acc += c.stick; } else { leading = false; stickLeft.push(null); } });
  const stuck = (i: number, el: HTMLElement) => {
    if (stickLeft[i] === null) return;
    const w = columns[i]!.stick!;
    el.style.left = `${stickLeft[i]}px`; el.style.width = el.style.minWidth = el.style.maxWidth = `${w}px`;
  };
  const cls = (i: number, ...more: (string | undefined)[]) => [...more, stickLeft[i] !== null ? `stick${i === lastStick ? ' stick-last' : ''}` : ''].filter((x) => x).join(' ') || null;
  let sort = opts.sort ?? null;
  const table = h('table', { class: `data ${opts.class ?? ''}`.trim() });
  if (opts.caption !== undefined) table.appendChild(h('caption', null, opts.caption));
  const headRow = h('tr');
  table.appendChild(h('thead', null, headRow));
  const body = h('tbody');
  table.appendChild(body);

  const ths = columns.map((c, i) => {
    const th = h('th', { scope: 'col', 'data-key': c.key, title: c.title, class: cls(i, left[i] ? '' : 'num', c.class) });
    stuck(i, th);
    if (c.sortable === false) { if (c.head !== undefined) th.append(c.head()); else th.textContent = c.label; } else {
      th.appendChild(h('button', {
        type: 'button', class: 'sort', title: c.head === undefined ? null : c.label, 'aria-label': c.head === undefined ? null : c.label,
        onclick: () => {
          const first = !(c.ascFirst ?? left[i]);
          sort = sort !== null && sort.key === c.key ? { key: c.key, desc: !sort.desc } : { key: c.key, desc: first };
          if (opts.onSort !== undefined) { opts.onSort(sort.key, sort.desc); return; }
          draw();
          opts.onSorted?.(sort.key, sort.desc);
        },
      }, c.head === undefined ? c.label : c.head()));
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
        const la = col.last?.(a) === true, lb = col.last?.(b) === true;
        if (la !== lb) return la ? 1 : -1;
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
        const content = c.render ? c.render(r) : c.value(r);
        const td = h('td', { class: cls(i, left[i] ? '' : 'num', c.class), title: c.cellTitle?.(r) ?? null }, ...(Array.isArray(content) ? content : [content]));
        stuck(i, td);
        tr.appendChild(td);
      });
      opts.onRow?.(r, tr);
      return tr;
    };
    if (opts.group === undefined) { body.replaceChildren(...order.map(([r]) => rowOf(r))); return; }
    const groups = new Map<string, R[]>();
    for (const r of rows) groups.set(opts.group(r), []);
    for (const [r] of order) { const k = opts.group(r); groups.get(k)!.push(r); }
    body.replaceChildren(...[...groups].flatMap(([k, list]) => [
      h('tr', { class: 'group' }, h('th', { colspan: columns.length, scope: 'colgroup' }, h('span', { class: 'glabel' }, opts.groupLabel?.(k, list.length) ?? k))),
      ...list.map(rowOf),
    ]));
  };
  draw();
  wrap.appendChild(table);
  return wrap;
}
