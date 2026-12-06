/** The page: boots the worker, restores the autosave, draws the top bar and routes the hash to a page. */
import type { SimStop } from '@hockey/league';
import { client } from './client';
import type { Summary } from './protocol';
import { autosave, loadAutosave, storageAvailable } from './store';
import type { App, Page } from './ui/app';
import { boxScorePage } from './ui/box-score';
import { clear, h, setClubTags } from './ui/dom';
import { homePage } from './ui/home';
import { topBar } from './ui/nav';
import { newGamePage } from './ui/new-game';
import { placeholderPage, savesPage } from './ui/saves';
import { schedulePage } from './ui/schedule';
import { standingsPage } from './ui/standings';

const ROUTES: Record<string, Page> = {
  new: newGamePage,
  home: homePage,
  standings: standingsPage,
  schedule: schedulePage,
  game: boxScorePage,
  roster: placeholderPage('Roster', 'Roster and lines come next: the roster with ratings and season lines, and lines, pairs, units and the goalie set by picking players into slots.'),
  stats: placeholderPage('Stats', 'League stats come next: skaters and goalies, sortable, by club and position.'),
  playoffs: placeholderPage('Playoffs', 'The playoff bracket comes next.'),
  saves: savesPage,
};
const NEEDS_NO_GAME = new Set(['new', 'saves']);

const main = h('main', { id: 'main', tabindex: -1 });
const statusEl = h('div', { class: 'status', role: 'status', 'aria-live': 'polite' });
const noticeEl = h('div', { class: 'notice', hidden: true });

function parse(): { route: string; args: string[] } {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter((x) => x !== '');
  return { route: parts[0] ?? '', args: parts.slice(1) };
}

let statusTimer: ReturnType<typeof setTimeout> | undefined;
const app: App = {
  client: client(),
  summary: null,
  storage: false,
  busy: false,
  setSummary(s: Summary | null) { app.summary = s; bar.update(s, parse().route); },
  refresh: () => { void route(); },
  status(text: string) {
    statusEl.textContent = text;
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => { statusEl.textContent = ''; }, 6000);
  },
};

const bar = topBar((stop) => { void sim(stop); });

async function sim(stop: SimStop): Promise<void> {
  if (app.busy || app.summary === null) return;
  app.busy = true;
  bar.setBusy(true);
  bar.progress(0, 1);
  try {
    const r = await app.client.sim(stop, (done, total) => bar.progress(done, total));
    app.setSummary(r.summary);
    app.status(r.played === 0 ? 'Nothing left to play.' : `Played ${r.played} game${r.played === 1 ? '' : 's'} in ${r.ms < 1000 ? `${r.ms} ms` : `${(r.ms / 1000).toFixed(1)} s`}.`);
    void autosave(r.summary);
  } catch (e) {
    app.status(`The sim stopped: ${(e as Error).message}`);
  } finally {
    app.busy = false;
    bar.setBusy(false);
    bar.progress(0, null);
    await route();
  }
}

let drawing = 0;
async function route(): Promise<void> {
  const { route: r, args } = parse();
  if (app.summary === null && !NEEDS_NO_GAME.has(r)) { if (r !== 'new') { location.replace('#/new'); return; } }
  if (app.summary !== null && (r === '' || ROUTES[r] === undefined)) { location.replace('#/home'); return; }
  const page = ROUTES[r] ?? newGamePage;
  bar.update(app.summary, r);
  const n = ++drawing;
  const root = h('div', { class: `page page-${r}` });
  try {
    await page(app, root, args);
  } catch (e) {
    root.replaceChildren(h('h1', null, 'Something went wrong'), h('p', null, (e as Error).message), h('p', null, h('a', { href: '#/home' }, 'Back to home')));
  }
  if (n !== drawing) return;
  const keepScroll = r === 'home' || r === 'standings';
  clear(main);
  main.append(root);
  document.title = r === 'game' ? 'Box score · Hockey GM' : 'Hockey GM';
  if (!keepScroll) window.scrollTo(0, 0);
}

async function boot(): Promise<void> {
  document.body.append(
    h('a', { class: 'skip', href: '#main', onclick: (e: Event) => { e.preventDefault(); main.focus(); } }, 'Skip to content'),
    bar.el, noticeEl, main, statusEl);
  bar.update(null, '');
  main.append(h('p', { class: 'muted loading' }, 'Loading the league…'));
  try {
    setClubTags(await app.client.get({ kind: 'clubs' }));
  } catch (e) {
    clear(main);
    main.append(h('h1', null, 'The game could not start'), h('p', null, (e as Error).message), h('p', null, 'This page runs its simulation in a Web Worker; the browser may be blocking it.'));
    return;
  }
  app.storage = await storageAvailable();
  if (!app.storage) {
    noticeEl.hidden = false;
    noticeEl.append(h('span', null, 'This browser does not let the page store anything here, so your game is not saved automatically. Use Saves → Export to keep it.'),
      h('button', { type: 'button', class: 'link', onclick: () => { noticeEl.hidden = true; } }, 'Dismiss'));
  }
  const auto = await loadAutosave();
  if (auto !== null) {
    try { app.summary = await app.client.load(auto.json); } catch { app.summary = null; }
  }
  window.addEventListener('hashchange', () => { void route(); });
  await route();
}

void boot();
