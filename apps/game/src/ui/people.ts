/** New talk (#/talk/new): everybody the GM can sit down with. His own team by face, his staff, and the other GMs. */
import type { Face, KnownRow, PeopleView } from '../protocol';
import { autosave } from '../store';
import type { App } from './app';
import { h } from './dom';
import { logoMark } from './logos';
import { knownItem, manFace, playerTalkHref, portrait } from './talk';

const talkHref = (who: string): string => `#/talk/${encodeURIComponent(who)}`;
type Tab = 'Team' | 'Staff' | 'GMs';
const tabs = new WeakMap<App, Tab>();

export async function peoplePane(app: App, root: HTMLElement): Promise<void> {
  const v: PeopleView = await app.client.get({ kind: 'people' }), team = app.summary?.userClub ?? '';
  const body = h('div', { class: 'pp-list' }), group = h('div', { class: 'in-filters', role: 'group', 'aria-label': 'Who' });
  const man = (p: Face & { new?: true; known?: KnownRow }): HTMLElement => h('a', { class: `pp-man${p.new ? ' unread' : ''}`, href: playerTalkHref(p.id) }, manFace(team, p, 'in-face'),
    h('span', { class: 'pp-name' }, p.name, p.new ? h('i', { class: 'in-new', 'aria-label': 'New' }) : null), p.known === undefined ? h('span', { class: 'pp-pos' }, p.position) : knownItem(p.known, true));
  const person = (href: string, face: HTMLElement, name: string, job: string, fresh?: true): HTMLElement => { face.className = 'in-face'; return h('a', { class: `pp-man${fresh ? ' unread' : ''}`, href }, face, h('span', { class: 'pp-name' }, name, fresh ? h('i', { class: 'in-new', 'aria-label': 'New' }) : null), h('span', { class: 'pp-pos' }, job)); };
  const draw = (): void => {
    const tab = tabs.get(app) ?? 'Team';
    const all: Tab[] = v.gms.length > 0 ? ['Team', 'Staff', 'GMs'] : ['Team', 'Staff'];
    group.replaceChildren(...all.map((t) => h('button', { type: 'button', 'aria-pressed': String(t === tab), onclick: () => { tabs.set(app, t); draw(); group.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus(); } }, t)));
    if (tab === 'Team') {
      const auto = h('button', { type: 'button', class: 'pp-auto', role: 'switch', 'aria-checked': String(v.auto), onclick: async () => {
        auto.disabled = true;
        const r = await app.client.talkAuto(!v.auto);
        v.auto = !v.auto;
        app.setSummary(r.summary);
        if (app.summary !== null) void autosave(app.summary);
        auto.disabled = false;
        auto.setAttribute('aria-checked', String(v.auto));
      } }, h('span', null, 'Assistant checks in with the players'), h('i', { 'aria-hidden': 'true' }));
      body.replaceChildren(h('div', { class: 'pp-grid' }, ...v.team.map(man)), auto);
    } else if (tab === 'Staff') body.replaceChildren(h('div', { class: 'pp-grid' }, ...v.staff.map((s) => person(talkHref(s.who), portrait(s.who, s.name), s.name, s.job, s.new))));
    else body.replaceChildren(h('div', { class: 'pp-grid' }, ...v.gms.map((g) => person(`#/trades/${encodeURIComponent(g.team)}`, h('span', null, logoMark(g.team, 'm') ?? g.team), g.name, g.teamName))));
  };
  draw();
  root.append(h('div', { class: 'talk-head' }, h('p', { class: 'back' }, h('a', { href: '#/inbox' }, '‹ ', 'Inbox')), h('div', { class: 'thread-head' }, h('h1', null, 'New talk'))), group, body);
}
