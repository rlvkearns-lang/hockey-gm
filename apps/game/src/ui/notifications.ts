import type { SimAlerts } from '../protocol';
import { h, isPlainClick, shortName } from './dom';
import { boxHref } from './games';
import { logoMark } from './logos';

const offerLink = (count: number) => count > 1 ? '#/trades/offers/compare' : '#/trades/offers';

// One summary per advance. These links never acknowledge a message or act on a deal.
export function notifications() {
  const el = h('aside', { class: 'gm-notices', 'aria-label': 'Notifications', 'aria-live': 'polite' });
  let timer: ReturnType<typeof setTimeout> | undefined;
  let previous: HTMLElement | null = null;
  let offerCount = 0;
  const pending = new Map<string, SimAlerts['talks'][number]>();
  const pause = () => clearTimeout(timer);
  const clear = () => { pause(); pending.clear(); el.replaceChildren(); previous = null; };
  const resume = () => {
    pause();
    if (el.childElementCount && !el.contains(document.activeElement) && !el.matches(':hover')) timer = setTimeout(clear, 12000);
  };
  el.addEventListener('mouseenter', pause);
  el.addEventListener('mouseleave', resume);
  el.addEventListener('focusin', e => {
    if (e.relatedTarget instanceof HTMLElement && !el.contains(e.relatedTarget)) previous = e.relatedTarget;
    pause();
  });
  el.addEventListener('focusout', () => queueMicrotask(resume));

  function dismiss(row: Element, restore: boolean) {
    if (row.parentElement !== el) return;
    if (row.getAttribute('data-group') === 'talks') pending.clear();
    const focused = row.contains(document.activeElement);
    row.remove();
    if (focused && restore) (el.querySelector('a') ?? previous)?.focus();
    if (!el.childElementCount) { previous = null; pause(); }
    else if (focused) resume();
  }
  el.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    const row = (e.target as Element).closest('.gm-notice');
    if (row) { e.stopPropagation(); dismiss(row, true); }
  });

  function item(group: 'injuries' | 'offers' | 'talks', title: string, detail: string, href: string, team?: string) {
    const link = h('a', { href }, team ? logoMark(team) : null,
      h('span', null, h('strong', null, title), h('span', null, detail)), h('b', { 'aria-hidden': 'true' }, '›'));
    const row = h('div', { class: 'gm-notice', 'data-group': group }, link,
      h('button', { type: 'button', 'aria-label': 'Dismiss ' + title, onclick: () => dismiss(row, true) }, '×'));
    link.addEventListener('click', e => {
      // Only dismiss for the plain activation handled by the in-game router.
      if (!isPlainClick(e)) return;
      queueMicrotask(() => dismiss(row, false));
    });
    el.append(row);
  }

  // Update the existing controls so a focused link or dismiss button stays put.
  function updateTalks() {
    const row = el.querySelector('[data-group="talks"]');
    const talks = [...pending.values()];
    const first = talks[0];
    if (!first) {
      if (row) dismiss(row, true);
      return;
    }
    const title = talks.length === 1 ? first.name : talks.length + ' talks need a reply';
    const detail = talks.length === 1 ? first.about : talks.map(t => t.name).join(' · ');
    const href = talks.length === 1 ? '#/talk/' + encodeURIComponent(first.who) : '#/talk';
    if (!row) return item('talks', title, detail, href);
    row.querySelector('a')!.setAttribute('href', href);
    row.querySelector('strong')!.textContent = title;
    row.querySelector('span span')!.textContent = detail;
    row.querySelector('button')!.setAttribute('aria-label', 'Dismiss ' + title);
  }

  function readTalk(who: string) {
    if (pending.delete(who)) updateTalks();
  }

  function show({ offers, talks, injuries = [] }: SimAlerts, total: number) {
    clear();
    offerCount = total;
    if (injuries.length === 1) {
      const injury = injuries[0]!;
      item('injuries', injury.name, injury.departed ? 'Injury · Game' : injury.out ? 'Injury · Still out · Game' : 'Injury · Cleared · Game', boxHref(injury.game));
    } else if (injuries.length > 1) {
      const out = injuries.filter(i => i.out).length;
      const cleared = injuries.filter(i => !i.out && !i.departed).length;
      const detail = [out && out + ' still out', cleared && cleared + ' cleared', out ? 'Roster' : 'Calendar'].filter(Boolean).join(' · ');
      item('injuries', injuries.length + ' injuries', detail, out ? '#/roster' : '#/schedule/club/injuries');
    }
    const first = offers[0];
    if (first) {
      item('offers', offers.length === 1 ? 'Trade offer' : offers.length + ' new trade offers',
        offers.length === 1 ? shortName(first.team) : [...new Set(offers.map(o => o.team))].join(' · '),
        offerLink(total), first.team);
    }
    for (const talk of talks) if (!pending.has(talk.who)) pending.set(talk.who, talk);
    updateTalks();
    resume();
  }

  // Summaries have counts only. Once a deal leaves, we no longer know which teams remain.
  function sync(unread: number, offers: number) {
    if (!el.childElementCount) return;
    const trade = el.querySelector('[data-group="offers"]');
    if (trade && offers === 0) dismiss(trade, true);
    else if (trade && offers !== offerCount) {
      trade.querySelector('a')!.setAttribute('href', offerLink(offers));
      if (offers < offerCount || trade.hasAttribute('data-summary')) {
        trade.setAttribute('data-summary', '');
        trade.querySelector('img')?.remove();
        trade.querySelector('strong')!.textContent = 'Trade offers';
        trade.querySelector('span span')!.textContent = offers + ' open';
        trade.querySelector('button')!.setAttribute('aria-label', 'Dismiss trade offers');
      }
    }
    offerCount = offers;
    const talk = el.querySelector('[data-group="talks"]');
    if (talk && unread === 0) dismiss(talk, true);
  }
  return { el, show, sync, readTalk, clear };
}
