/**
 * The persistent top bar (club chip and record, the date, the sim buttons as the phase allows, a progress bar while a
 * sim runs) and the nav. Hash routes: #/home, #/standings[/division|wildcard|league], #/schedule[/YYYY-MM-DD|/club],
 * #/game/<id>, #/new, and the pages the next task fills (#/roster, #/stats, #/playoffs, #/saves).
 */
import type { SimStop } from '@hockey/league';
import { dateLong, dateShort, record } from '../format';
import type { Summary } from '../protocol';
import { chip, clubName, h } from './dom';

export const NAV: { route: string; label: string }[] = [
  { route: 'home', label: 'Home' },
  { route: 'standings', label: 'Standings' },
  { route: 'schedule', label: 'Schedule' },
  { route: 'roster', label: 'Roster' },
  { route: 'stats', label: 'Stats' },
  { route: 'playoffs', label: 'Playoffs' },
  { route: 'saves', label: 'Saves' },
];

const ord = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;

function phaseText(s: Summary): string {
  if (s.phase === 'done') return s.champion !== null ? `${clubName(s.champion)} win the championship` : '';
  if (s.phase === 'playoffs') return `Playoffs, round ${s.round} of ${s.rounds}${s.userAlive ? '' : ` (${s.userClub} out)`}`;
  return `${s.season} regular season`;
}

export type TopBar = { el: HTMLElement; update(s: Summary | null, route: string): void; progress(done: number, total: number | null): void; setBusy(b: boolean): void };

export function topBar(onSim: (stop: SimStop) => void): TopBar {
  const club = h('a', { class: 'brand', href: '#/home' });
  const date = h('div', { class: 'bar-date' });
  const sims = h('div', { class: 'sim', role: 'group', 'aria-label': 'Simulate' });
  const fill = h('div', { class: 'fill' });
  const bar = h('div', { class: 'progress', role: 'progressbar', 'aria-label': 'Simulating', 'aria-valuemin': 0, 'aria-valuemax': 100, hidden: true }, fill);
  const nav = h('nav', { class: 'nav', 'aria-label': 'Pages' });
  const el = h('header', { class: 'topbar' },
    h('div', { class: 'bar' }, club, date, sims),
    bar,
    nav,
  );
  let buttons: HTMLButtonElement[] = [];
  return {
    el,
    update(s, route) {
      club.replaceChildren();
      date.replaceChildren();
      sims.replaceChildren();
      buttons = [];
      if (s === null) {
        club.append(h('span', { class: 'brand-title' }, 'Hockey GM'));
        date.append(h('span', { class: 'muted' }, 'No game yet'));
      } else {
        const rank = s.phase === 'regular' && s.record.gp > 0 ? ` · ${ord(s.divisionRank)} in division` : '';
        club.append(chip(s.userClub), h('span', { class: 'brand-text' },
          h('span', { class: 'brand-name' }, clubName(s.userClub)),
          h('span', { class: 'brand-rec' }, `${record(s.record.w, s.record.l, s.record.otl)}, ${s.record.pts} pts${rank}`)));
        date.append(s.phase === 'done' ? h('span', { class: 'bar-day' }, 'Season over') : h('span', { class: 'bar-day' }, h('span', { class: 'long' }, dateLong(s.date)), h('span', { class: 'short' }, dateShort(s.date))), h('span', { class: 'bar-phase' }, phaseText(s)));
        for (const b of s.stops) {
          const btn = h('button', { type: 'button', class: b.stop === 'nextUserGame' ? 'primary' : '', 'data-stop': b.stop, onclick: () => onSim(b.stop) }, b.label);
          buttons.push(btn);
          sims.append(btn);
        }
      }
      nav.replaceChildren(...NAV.map((n) => (s === null && n.route !== 'saves'
        ? h('span', { class: 'off', 'aria-disabled': 'true', title: 'Start a game first' }, n.label)
        : h('a', { href: `#/${n.route}`, 'aria-current': n.route === route ? 'page' : null }, n.label))));
    },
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
