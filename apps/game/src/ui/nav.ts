/**
 * The persistent chrome, the same on every page: the menu down the left (a bar along the bottom on a phone), and across the top the team's own colour with the page's
 * name, the date, the season and the record, the one thing to do next, and the ways to skip ahead. Hash routes: #/home, #/inbox[/<row>], #/standings[/division|wildcard|league],
 * #/schedule[/YYYY-MM|/YYYY-MM-DD|/day|/club] (the Calendar), #/menu, #/game/<id>, #/new, #/roster, #/lines,
 * #/trades, #/tactics, #/stats, #/playoffs, #/contracts, #/free-agents, #/saves.
 */
import type { SimStop } from '@hockey/league';
import { addDays, inkOn, ord, record, splitClub } from '../format';
import type { Summary, TickersView } from '../protocol';
import { barClock, draftLinkAttrs, railSync } from './draft-clock';
import { clubName, clubTag, h, teamDate } from './dom';
import { icon } from './icons';
import { logoMark } from './logos';
import { leftWord } from './trade-card';
import { tickers } from './tickers';

/** One page of the menu: a top link (group null) or a link under a group heading. */
export type NavItem = { route: string; label: string; group: string | null };
/** The menu, in order: the side menu and the phone's Menu page read this one list, so a page has one name. */
export const NAV: NavItem[] = [
  { route: 'home', label: 'Home', group: null },
  { route: 'inbox', label: 'Inbox', group: null },
  { route: 'schedule', label: 'Calendar', group: null },
  { route: 'lines', label: 'Lineup', group: 'TEAM' },
  { route: 'roster', label: 'Roster', group: 'TEAM' },
  { route: 'contracts', label: 'Contracts', group: 'TEAM' },
  { route: 'people', label: 'People', group: 'TEAM' },
  { route: 'prospects', label: 'Prospects', group: 'TEAM' },
  { route: 'staff', label: 'Staff', group: 'TEAM' },
  { route: 'tactics', label: 'Tactics', group: 'TEAM' },
  { route: 'trades', label: 'Trades', group: 'MOVES' },
  { route: 'free-agents', label: 'Free agents', group: 'MOVES' },
  { route: 'draft', label: 'Draft', group: 'MOVES' },
  { route: 'standings', label: 'Standings', group: 'LEAGUE' },
  { route: 'stats', label: 'Stats', group: 'LEAGUE' },
  { route: 'playoffs', label: 'Playoffs', group: 'LEAGUE' },
  { route: 'history', label: 'History', group: 'LEAGUE' },
  { route: 'saves', label: 'Saves', group: 'MORE' },
  { route: 'settings', label: 'Settings', group: 'MORE' },
];
export const GROUPS: string[] = ['TEAM', 'MOVES', 'LEAGUE', 'MORE'];
/** The five places of the bottom bar. */
export const TABS: { route: string; label: string }[] = [
  { route: 'home', label: 'Home' }, { route: 'inbox', label: 'Inbox' }, { route: 'lines', label: 'Lineup' }, { route: 'trades', label: 'Trades' }, { route: 'menu', label: 'Menu' },
];

/** The number a menu entry carries: what is new in the Inbox, the offers waiting. */
function badge(route: string, s: Summary | null): HTMLElement | null {
  const n = s === null ? 0 : route === 'inbox' ? s.inbox ?? s.unread : route === 'trades' ? s.trade?.offers ?? 0 : 0;
  return n > 0 ? h('span', { class: 'unread-badge', 'aria-label': route === 'inbox' ? `${n} new` : `${n} ${n === 1 ? 'offer' : 'offers'}` }, n > 99 ? '99+' : String(n)) : null;
}

/** Every entry but Saves and Settings needs a game; before one exists it is a greyed label, not a link. */
export function navEntry(n: { route: string; label: string }, s: Summary | null, route: string, cls: string): HTMLElement {
  const text = [icon(n.route), h('span', { class: 'nav-label' }, n.label)];
  if (s === null && n.route !== 'saves' && n.route !== 'settings') return h('span', { class: `${cls} rail-off`, 'aria-disabled': 'true', title: 'Start a game first' }, ...text);
  const a = h('a', { class: cls, href: `#/${n.route}`, 'aria-current': n.route === route ? 'page' : null, ...(n.route === 'draft' ? draftLinkAttrs : {}) }, ...text, badge(n.route, s));
  if (n.route === 'draft') railSync(a);
  return a;
}

/** Where the team stands: the place in the division, the playoff round, or the end of the season. */
function whereText(s: Summary): string {
  if (s.phase === 'offseason') return 'Off-season';
  if (s.phase === 'done') return s.champion !== null ? `Season over · ${splitClub(clubName(s.champion)).nick} win` : 'Season over';
  if (s.phase === 'playoffs') return `Playoffs, round ${s.round} of ${s.rounds}${s.userAlive ? '' : ' · out'}`;
  return s.record.gp > 0 ? `${ord(s.divisionRank)} ${clubTag(s.userClub)?.division ?? ''}` : '';
}

/** Where a game opens: on the lottery or the draft when one is in hand, else Home. */
export const opensOn = (s: Pick<Summary, 'summer'>): string => (s.summer === 'lottery' ? '#/lottery' : s.summer === 'draft' ? '#/draft' : '#/home');

export type TopBar = { el: HTMLElement; rail: HTMLElement; bbar: HTMLElement; placeSocial(host: HTMLElement | null): void; page(title: string): void; update(s: Summary | null, route: string): void; setTickers(v: TickersView | null): void; stop(): void; progress(done: number, total: number | null): void; setBusy(b: boolean): void };

/** The stop the big button makes: his next game, else the nearest end of what is being played. */
const FIRST: SimStop[] = ['nextUserGame', 'roundEnd', 'seasonEnd', 'end'];

export function topBar(onSim: (stop: SimStop) => void, onStart: () => void): TopBar {
  const crest = h('a', { class: 'tb-crest', href: '#/home', 'aria-label': 'Home' });
  const title = h('span', { class: 'tb-page' });
  const meta = h('span', { class: 'tb-meta' });
  const sims = h('div', { class: 'sim', role: 'group', 'aria-label': 'Simulate' });
  const fill = h('div', { class: 'fill' });
  const bar = h('div', { class: 'progress', role: 'progressbar', 'aria-label': 'Simulating', 'aria-valuemin': 0, 'aria-valuemax': 100, hidden: true }, fill);
  const tk = tickers();
  const advance = h('details', { class: 'advance' }, h('summary', null, 'Skip ahead'), h('div', { class: 'advance-body' }, sims));
  const next = h('div', { class: 'sim quick-play' });
  const controls = h('div', { class: 'sim-controls' }, advance, next);
  advance.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !advance.open) return;
    e.stopPropagation(); // Leave the picked player in Lineup alone.
    advance.open = false;
    advance.querySelector('summary')?.focus();
  });
  advance.addEventListener('focusout', e => {
    if (e.relatedTarget instanceof Node && !advance.contains(e.relatedTarget)) advance.open = false;
  });
  sims.addEventListener('click', () => { advance.open = false; });
  // The posts live on Home; on any other page they wait here, unseen.
  const parked = h('div', { hidden: true }, tk.band);
  const el = h('header', { class: 'topbar' }, h('div', { class: 'bar' }, crest, h('div', { class: 'tb-where' }, title, meta), controls), bar, parked);
  const railNav = h('nav', { class: 'nav rail-nav', 'aria-label': 'Pages' });
  const rail = h('div', { class: 'rail' }, h('a', { class: 'wordmark', href: '#/home' }, 'Hockey GM'), railNav);
  const bbar = h('nav', { class: 'bbar', 'aria-label': 'Main' });
  let buttons: HTMLButtonElement[] = [];

  function drawRail(s: Summary | null, at: string): void {
    // The lottery page sits under the menu's Draft entry (it has no entry of its own).
    const route = at === 'lottery' ? 'draft' : at === 'talk' ? 'inbox' : at === 'records' ? 'history' : at;
    railNav.replaceChildren(
      h('div', { class: 'rail-group' }, NAV.filter((n) => n.group === null).map((n) => navEntry(n, s, route, 'rail-top'))),
      ...GROUPS.map((g) => h('div', { class: 'rail-group', role: 'group', 'aria-label': g }, h('span', { class: 'rail-head', 'aria-hidden': 'true' }, g),
        NAV.filter((n) => n.group === g).map((n) => navEntry(n, s, route, 'rail-sub')))));
  }

  /** The summer's one next step: the lottery, the draft, the re-signing days, free agency, then the season. */
  function summerStep(s: Summary, route: string): HTMLElement {
    const link = (href: string, step: string, here: string, ...text: (string | HTMLElement)[]): HTMLElement =>
      h('a', { class: 'btn primary', href, 'data-step': step, 'aria-current': route === here ? 'page' : null }, ...text);
    if (s.summer === 'lottery') return link('#/lottery', 'lottery', 'lottery', 'Draft lottery');
    if (s.summer === 'draft' && s.combine) return link('#/draft/interviews', 'combine', route === 'lottery' ? 'lottery' : 'draft', 'Combine');
    if (s.summer === 'draft') return link('#/draft', 'draft', 'draft', 'Draft', barClock());
    if (s.summer === 'resign') return link('#/contracts', 'resign', 'contracts', 'Re-signing');
    if (s.summer === 'fa') return link('#/free-agents', 'fa', 'free-agents', `Free agency \u00B7 Day ${s.faDay ?? 1}`);
    // Ready, but not legal: the reason, and the page that fixes it.
    if (s.problem !== undefined) return link('#/contracts', 'problem', 'contracts', s.problem);
    const btn = h('button', { type: 'button', class: 'primary', 'data-start': '', onclick: () => onStart() }, `Start ${s.nextSeason}`);
    buttons.push(btn);
    return btn;
  }

  return {
    el, rail, bbar,
    page(text) { title.textContent = text; },
    update(s, route) {
      tk.setSummary(s);
      sims.replaceChildren();
      next.replaceChildren();
      buttons = [];
      crest.replaceChildren(...(s === null ? [] : [logoMark(s.userClub, 'm', inkOn(clubTag(s.userClub)?.colour ?? '#000000') === '#fff' ? 'dark' : 'light') ?? s.userClub]));
      crest.title = s === null ? '' : clubName(s.userClub);
      const t = s?.trade ?? null, deadline = t !== null && t.deadline !== null && t.daysLeft !== null ? `Deadline ${t.deadline} \u00B7 ${leftWord(t.daysLeft)}` : '';
      meta.replaceChildren(...(s === null ? ['No game yet'] : [
        h('span', { class: 'bar-date' }, teamDate(s.date)), h('span', { class: 'brand-season' }, s.season),
        h('span', { class: 'brand-rec' }, record(s.record.w, s.record.l, s.record.otl)), whereText(s) ? h('span', { class: 'tb-place' }, whereText(s)) : '',
        deadline ? h('span', { class: 'bar-deadline' }, deadline) : '',
      ]));
      if (s !== null) {
        if (s.phase === 'offseason' && s.nextSeason !== null) next.append(summerStep(s, route));
        const first = FIRST.find((f) => s.stops.some((b) => b.stop === f));
        for (const b of s.stops) {
          if (b.stop === 'seasonEnd' && s.phase === 'regular' && s.trade?.open && s.trade.daysLeft !== null && s.trade.daysLeft > 0) {
            // Use the same date stop as Calendar so pending decisions still interrupt the sim.
            const date = addDays(s.date, s.trade.daysLeft);
            const toDeadline = h('button', { type: 'button', 'data-stop': 'deadline', onclick: () => onSim({ date }) }, 'Sim to deadline');
            buttons.push(toDeadline);
            sims.append(toDeadline);
          }
          const btn = h('button', {
            type: 'button', class: b.stop === first ? 'primary' : '', 'data-stop': b.stop, 'aria-label': b.label,
            onclick: () => { advance.open = false; onSim(b.stop); },
          }, b.stop === 'nextUserGame' ? ['Play', h('span', null, ' next game')] : b.label);
          buttons.push(btn);
          (b.stop === first ? next : sims).append(btn);
        }
      }
      advance.hidden = !sims.childElementCount;
      advance.open = false;
      next.hidden = !next.childElementCount;
      drawRail(s, route);
      const at = route === 'talk' ? 'inbox' : route;
      const here = TABS.some((x) => x.route === at) ? at : 'menu';
      bbar.replaceChildren(...TABS.map((x) => {
        const inside = [icon(x.route), h('span', null, x.label)];
        return s === null && x.route !== 'menu'
          ? h('span', { class: 'bbar-tab rail-off', 'aria-disabled': 'true', title: 'Start a game first' }, ...inside)
          : h('a', { class: 'bbar-tab', href: `#/${x.route}`, 'aria-current': x.route === here ? 'page' : null }, ...inside, badge(x.route, s));
      }));
    },
    placeSocial(host) { tk.moveBand(host ?? parked); },
    setTickers: (v) => tk.setView(v),
    stop: () => tk.stop(),
    progress(done, total) {
      if (total === null) { bar.hidden = true; fill.style.width = '0'; return; }
      const p = total <= 0 ? 0 : Math.min(100, Math.round((100 * done) / total));
      bar.hidden = false;
      bar.setAttribute('aria-valuenow', String(p));
      fill.style.width = `${p}%`;
    },
    setBusy(b) {
      for (const btn of buttons) btn.disabled = b;
      el.classList.toggle('busy', b);
    },
  };
}
