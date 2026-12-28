import type { SimAlerts } from '../protocol';
import { h, shortName } from './dom';
import { logoMark } from './logos';

const offerLink = (count: number) => count > 1 ? '#/trades/offers/compare' : '#/trades/offers';

// One summary per advance. These links never acknowledge a message or act on a deal.
export function notifications() {
  const el = h('aside', { class: 'gm-notices', 'aria-label': 'Notifications', 'aria-live': 'polite' });
  let timer: ReturnType<typeof setTimeout> | undefined;
  let previous: HTMLElement | null = null;
  let offerCount = 0;
  const pause = () => clearTimeout(timer);
  const clear = () => { pause(); el.replaceChildren(); previous = null; };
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
    const focused = restore && row.contains(document.activeElement);
    row.remove();
    if (focused) (el.querySelector('a') ?? previous)?.focus();
    if (!el.childElementCount) previous = null;
    resume();
  }
  el.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    const row = (e.target as Element).closest('.gm-notice');
    if (row) { e.stopPropagation(); dismiss(row, true); }
  });

  function item(group: 'offers' | 'talks', title: string, detail: string, href: string, team?: string) {
    const row = h('div', { class: 'gm-notice', 'data-group': group },
      h('a', { href, onclick: () => queueMicrotask(() => dismiss(row, false)) }, team ? logoMark(team) : null,
        h('span', null, h('strong', null, title), h('span', null, detail)), h('b', { 'aria-hidden': 'true' }, '›')),
      h('button', { type: 'button', 'aria-label': 'Dismiss ' + title, onclick: () => dismiss(row, true) }, '×'));
    el.append(row);
  }

  function show({ offers, talks }: SimAlerts, total: number) {
    clear();
    offerCount = total;
    const first = offers[0];
    if (first) {
      item('offers', offers.length === 1 ? 'Trade offer' : offers.length + ' new trade offers',
        offers.length === 1 ? shortName(first.team) : [...new Set(offers.map(o => o.team))].join(' · '),
        offerLink(total), first.team);
    }
    const talk = talks[0];
    if (talk) {
      item('talks', talks.length === 1 ? talk.name : talks.length + ' talks need a reply',
        talks.length === 1 ? talk.about : talks.map(t => t.name).join(' · '),
        talks.length === 1 ? '#/talk/' + encodeURIComponent(talk.who) : '#/talk');
    }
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
  return { el, show, sync, clear };
}
