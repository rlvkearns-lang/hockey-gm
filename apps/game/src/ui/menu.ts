import type { Page } from './app';
import { h, teamHeading } from './dom';
import { GROUPS, NAV, navEntry } from './nav';

/** The phone's Menu: the side menu's list, whole. */
export const menuPage: Page = (app, root) => {
  const s = app.summary;
  root.append(teamHeading('Menu', s));
  for (const group of [null, ...GROUPS]) {
    root.append(h('section', { class: 'menu-group' }, group === null ? null : h('h2', null, group),
      h('ul', { class: 'menu-list' }, NAV.filter(n => n.group === group).map(n => h('li', null, navEntry(n, s, '', 'menu-row'))))));
  }
};
