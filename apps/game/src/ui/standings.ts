/** Standings: by division, the wild card races, or the whole league. Every table sorts; the user's club is marked. */
import type { StandingRow } from '@hockey/league';
import { pct3, signed } from '../format';
import type { StandingsView } from '../protocol';
import type { App } from './app';
import { chip, clubHref, h, shortName, teamHeading } from './dom';
import { sortableTable, type Column } from './table';

const MODES = [['division', 'Division'], ['wildcard', 'Wild card'], ['league', 'League']] as const;

function columns(rank: (r: StandingRow) => number, rankTitle: string): Column<StandingRow>[] {
  return [
    { key: 'rank', label: '#', title: rankTitle, value: rank, ascFirst: true },
    { key: 'club', label: 'Team', value: r => r.name, align: 'left', class: 'club-col',
      render: r => h('span', { class: 'club' },
        h('a', { href: clubHref(r.club), class: 'club clink', title: r.name, 'aria-label': r.name },
          chip(r.club), h('span', { class: 'club-name' },
            h('span', { class: 'st-city' }, shortName(r.club)),
            h('span', { class: 'st-full' }, r.name))),
        r.place !== null ? h('span', { class: 'clinch', title: r.place === 'wildcard' ? 'In a wild-card place' : 'In a playoff place' },
          r.place === 'wildcard' ? 'wc' : '') : null) },
    { key: 'gp', label: 'GP', title: 'Games played', value: (r) => r.gp },
    { key: 'w', label: 'W', title: 'Wins', value: (r) => r.w },
    { key: 'l', label: 'L', title: 'Regulation losses', value: (r) => r.l },
    { key: 'otl', label: 'OT', title: 'Overtime and shootout losses', value: (r) => r.otl },
    { key: 'pts', label: 'PTS', title: 'Points', value: (r) => r.pts, class: 'strong' },
    { key: 'gf', label: 'GF', title: 'Goals for', value: (r) => r.gf },
    { key: 'ga', label: 'GA', title: 'Goals against', value: (r) => r.ga },
    { key: 'diff', label: 'DIFF', title: 'Goal difference', value: (r) => r.diff, render: (r) => signed(r.diff) },
    { key: 'l10', label: 'L10', title: 'Last ten games', value: (r) => r.last10, align: 'right', sortable: false },
    { key: 'strk', label: 'STRK', title: 'Streak', value: (r) => r.streak, align: 'right', sortable: false },
    { key: 'pct', class: 'extra-stat', label: 'P%', title: 'Points percentage', value: (r) => r.pointsPct, render: (r) => pct3(r.pointsPct) },
    { key: 'rw', class: 'extra-stat', label: 'RW', title: 'Regulation wins', value: (r) => r.rw },
    { key: 'row', class: 'extra-stat', label: 'ROW', title: 'Regulation and overtime wins', value: (r) => r.row },
    { key: 'home', class: 'extra-stat', label: 'Home', title: 'Home record', value: (r) => r.home, align: 'right', sortable: false },
    { key: 'away', class: 'extra-stat', label: 'Away', title: 'Away record', value: (r) => r.away, align: 'right', sortable: false },
  ];
}

export async function standingsPage(app: App, root: HTMLElement, args: string[]): Promise<void> {
  const v: StandingsView = await app.client.get({ kind: 'standings' });
  const me = app.summary?.userClub;
  const nhl = v.format === 'nhl';
  const team = v.rows.find(r => r.club === me);
  // Lead with both divisions of the user's conference, keeping the official tables in their original order.
  const divisions = nhl ? [...v.conferences]
    .sort((a, b) => Number(b.name === team?.conference) - Number(a.name === team?.conference))
    .flatMap(c => c.divisions) : [];
  const local = divisions.indexOf(team?.division ?? '');
  if (local > 0) divisions.unshift(...divisions.splice(local, 1));
  const selected = divisions.find(d => args[0] === encodeURIComponent(d) || args[0] === d)
    ?? (!args[0] && nhl ? team?.division : undefined);
  const mode = MODES.some(([m]) => m === args[0]) && (nhl || args[0] === 'league') ? args[0]! : nhl ? 'division' : 'league';
  const rowClass = (cut: (r: StandingRow) => boolean) => (r: StandingRow) => [r.club === me ? 'mine' : '', cut(r) ? 'cut' : ''].join(' ').trim();
  const tabs = h('nav', { class: 'tabs', 'aria-label': 'Standings views' }, ...divisions.map(div => h('a', { href: '#/standings/' + encodeURIComponent(div), 'aria-current': selected === div ? 'page' : null }, div)),
    ...MODES.filter(([m]) => nhl || m === 'league').map(([m, label]) =>
    h('a', { href: `#/standings/${m}`, 'aria-current': !selected && m === mode ? 'page' : null }, m === 'division' ? 'All divisions' : label)));
  // Keep the view in the current history entry. Each conference table sorts
  // independently, so returning from a team or advancing restores all of them.
  const body = h('div', { class: 'standings' });
  const view = '#/standings/' + (selected ? encodeURIComponent(selected) : mode);
  const options = args.slice(1);
  const orders = new Map<number, string>();
  const remember = () => app.replaceAddress?.(
    [view + (body.classList.contains('expanded') ? '/more' : ''), ...orders.values()].join('/'), root);
  let index = 0;
  function table(cols: Column<StandingRow>[], rows: StandingRow[], cut: (r: StandingRow) => boolean): HTMLElement {
    const id = index++;
    const entry = options.find(part => part.startsWith(id + '-'));
    const [, key, dir] = entry?.split('-') ?? [];
    const valid = key && cols.some(c => c.key === key && c.sortable !== false) && (dir === 'asc' || dir === 'desc');
    const sort = valid ? { key, desc: dir === 'desc' } : undefined;
    if (sort && entry) orders.set(id, entry);
    const wrap = sortableTable(cols, rows, {
      rowClass: rowClass(cut), sort, scroll: true,
      onSorted: (key, desc) => {
        orders.set(id, id + '-' + key + (desc ? '-desc' : '-asc'));
        remember();
      },
    });
    if (sort) requestAnimationFrame(() => {
      // On phones a restored column can be off the right edge. Scroll only
      // the table, leaving the page at the position restored by Back.
      const th = wrap.querySelector<HTMLElement>('th[aria-sort]');
      if (th && th.offsetWidth) wrap.scrollLeft = Math.max(0, th.getBoundingClientRect().right - wrap.getBoundingClientRect().right + 8);
    });
    return wrap;
  }

  if (selected) {
    body.append(table(columns(r => r.divisionRank, 'Division rank'), v.rows.filter(r => r.division === selected),
      r => r.divisionRank === 3));
  } else if (mode === 'league') {
    body.append(table(columns(r => r.leagueRank, 'League rank'), v.rows,
      r => !nhl && r.place !== null && v.rows[r.leagueRank]?.place === null));
  } else {
    for (const conf of v.conferences) {
      const cards: HTMLElement[] = [];
      if (mode === 'division') {
        for (const div of conf.divisions) {
          const rows = v.rows.filter((r) => r.division === div);
          cards.push(h('section', { class: 'panel flush' }, h('h3', null, `${div} Division`), table(columns((r) => r.divisionRank, 'Division rank'), rows, (r) => r.divisionRank === 3)));
        }
      } else {
        for (const div of conf.divisions) {
          const rows = v.rows.filter((r) => r.division === div && r.place === 'division');
          cards.push(h('section', { class: 'panel flush' }, h('h3', null, `${div} Division`), table(columns((r) => r.divisionRank, 'Division rank'), rows, () => false)));
        }
        const wc = v.rows.filter((r) => r.conference === conf.name && r.wildcardRank !== null).sort((a, b) => a.wildcardRank! - b.wildcardRank!);
        // Keep the official order even when the table below is sorted by another column.
        const inside = wc.find(r => r.wildcardRank === 2);
        const outside = wc.find(r => r.wildcardRank === 3);
        const contender = (r: StandingRow, label: string) => h('a', { class: 'st-contender clink', href: clubHref(r.club), title: r.name },
          h('span', { class: 'muted' }, label), chip(r.club),
          h('b', { class: 'num' }, r.pts + ' PTS'), h('span', { class: 'muted num' }, r.gp + ' GP'));
        const race = inside && outside && inside.gp && outside.gp
          ? h('div', { class: 'st-race' }, contender(inside, 'WC2'),
            h('strong', { class: 'num' }, inside.pts === outside.pts ? 'Tied on points' : (inside.pts - outside.pts) + ' pt gap'),
            contender(outside, 'First out'))
          : null;
        cards.push(h('section', { class: 'panel flush' }, h('h3', null, 'Wild card'), race, table(columns((r) => r.wildcardRank ?? 0, 'Wild-card rank'), wc, (r) => r.wildcardRank === 2)));
      }
      body.append(h('h2', { class: 'conf' }, `${conf.name} Conference`), ...cards);
    }
  }
  const metric = (label: string, value: string) => h('span', { class: 'st-metric' },
    h('span', { class: 'muted' }, label), h('b', { class: 'num' }, value));
  const summary = team && body.querySelector('tr.mine') ? h('section', { class: 'panel st-summary', 'aria-label': team.name },
    h('div', { class: 'st-team' }, chip(team.club), h('b', null, team.name)),
    h('div', { class: 'st-numbers' },
      metric('Record', [team.w, team.l, team.otl].join('–')),
      metric('PTS', String(team.pts)),
      metric('League', '#' + team.leagueRank),
      nhl ? metric(team.division, '#' + team.divisionRank) : null),
    h('button', { type: 'button', class: 'mini', onclick: () => {
      const link = body.querySelector<HTMLAnchorElement>('tr.mine a.clink');
      link?.focus({ preventScroll: true });
      link?.scrollIntoView({ block: 'center', inline: 'nearest' });
    } }, 'Find team')) : null;
  const extra = h('button', { type: 'button', class: 'mini' });
  const setExpanded = (expanded: boolean) => {
    body.classList.toggle('expanded', expanded);
    extra.setAttribute('aria-pressed', String(expanded));
    extra.textContent = expanded ? 'Fewer stats' : 'More stats';
    for (const link of tabs.querySelectorAll('a')) {
      link.setAttribute('href', link.hash.replace(/\/more$/, '') + (expanded ? '/more' : ''));
    }
  };
  setExpanded(options.includes('more'));
  extra.addEventListener('click', () => {
    setExpanded(!body.classList.contains('expanded'));
    remember();
  });
  root.append(
    teamHeading('Standings', app.summary), h('div', { class: 'league-views' }, tabs, extra),
    ...(!selected && summary ? [summary] : []),
    body,
    ...(selected && summary ? [summary] : []),
    h('p', { class: 'muted small legend' }, 'Line: playoff cut', nhl ? ' · wc: wild card' : ''),
  );
}
