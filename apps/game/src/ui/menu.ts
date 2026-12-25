import { settingsButton } from './settings';
/** The Menu page (#/menu): the groups as headings with their links as rows. The phone's way to every page; wide screens reach it by its address. */
import type { Page } from './app';
import { h, teamHeading } from './dom';
import { GROUPS, NAV, navEntry } from './nav';

export const menuPage: Page = (app, root) => {
  const s = app.summary;
  const head = teamHeading('Menu', s);
  head.append(settingsButton());
  root.append(head,
    ...GROUPS.map((g) => h('section', { class: 'menu-group' },
      h('h2', null, g),
      h('ul', { class: 'menu-list' }, NAV.filter((n) => n.group === g).map((n) => h('li', null, navEntry(n, s, '', 'menu-row')))))));
};
