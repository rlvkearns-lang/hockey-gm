import { inkOn } from './format';
import { initAppearance, settingsPage } from './ui/settings';
import { notifications } from './ui/notifications';
import { loudBox, wanted } from './ui/loud';
/**
 * The page: starts the league engine (a worker, or the in-thread fallback), restores the autosave, draws the top bar
 * and routes the hash to a page. `boot` builds everything inside one call, so the tests can boot a page per test.
 */
import type { CompsFile } from '@hockey/data';
import type { CareersFile, LeagueFile, PicksFile, ProspectsFile, RecordsFile, SimStop } from '@hockey/league';
import { Client, useClient } from './client';
import type { Summary } from './protocol';
import { autosave, loadAutosave, resetStorageCheck, storageAvailable } from './store';
import type { App, Page } from './ui/app';
import { boxScorePage } from './ui/box-score';
import { clear, clubTag, clubName, h, isPlainClick, setClubTags } from './ui/dom';
import { homePage } from './ui/home';
import { menuPage } from './ui/menu';
import { NAV, topBar } from './ui/nav';
import { newGamePage } from './ui/new-game';
import { offseasonPage } from './ui/offseason';
import { linesPage } from './ui/lines';
import { playerPage } from './ui/player';
import { playerCards } from './ui/player-card';
import { playoffsPage } from './ui/playoffs';
import { clubPage, rosterPage } from './ui/roster';
import { savesPage } from './ui/saves';
import { statsPage } from './ui/stats';
import { tacticsPage } from './ui/tactics';
import { schedulePage } from './ui/schedule';
import { historyPage } from './ui/history';
import { draftPage } from './ui/draft';
import { contractsPage } from './ui/contracts';
import { freeAgentsPage } from './ui/free-agents';
import { lotteryPage } from './ui/lottery';
import { forgetSelections, prospectsPage } from './ui/prospects';
import { forgetStaffForm, staffPage } from './ui/staff';
import { peopleBoard } from './ui/board';
import { inboxPage, talkPage } from './ui/inbox';
import { tradesPage } from './ui/trades';
import { clearClock } from './draft-clock';
import { dropRivalWait, holdForGame, releaseGame, showClock, startDraftClock, syncFromWorker } from './ui/draft-clock';
import { prospectPage } from './ui/prospect';
import { standingsPage } from './ui/standings';
import { startBackGesture } from './ui/back-gesture';
import { dropStep, emptyTrail, remember, rename, replaceTop, step, visit, type Trail } from './trail';

const reducedMotion = (): boolean => {
  try { return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
};

const ROUTES: Record<string, Page> = {
  new: newGamePage,
  home: homePage,
  standings: standingsPage,
  schedule: schedulePage,
  game: boxScorePage,
  roster: (app, root, args) => rosterPage(app, root, args),
  club: clubPage,
  lines: linesPage,
  tactics: tacticsPage,
  player: playerPage,
  stats: statsPage,
  history: historyPage,
  // The page's name before it held the seasons and drafts: old links still open.
  records: historyPage,
  draft: draftPage,
  contracts: contractsPage,
  'free-agents': freeAgentsPage,
  lottery: lotteryPage,
  prospects: prospectsPage,
  staff: staffPage,
  talk: talkPage,
  people: peopleBoard,
  inbox: (app, root, args) => inboxPage(app, root, args),
  trades: tradesPage,
  prospect: prospectPage,
  playoffs: playoffsPage,
  settings: settingsPage,
  saves: savesPage,
  offseason: offseasonPage,
  menu: menuPage,
};
/** The nav item a route sits under. */
const NAV_OF: Record<string, string> = { game: 'schedule', offseason: 'home', talk: 'inbox', records: 'history' };
/** Player profiles keep the section they were opened from, including nested trade pickers. */
function navFor(route: string, from: { hash: string } | null | undefined): string {
  const origin = from?.hash.split('/')[1];
  if (route === 'prospect') return origin === 'prospects' ? 'prospects' : 'draft';
  const section = route === 'player' && origin ? origin : route;
  return NAV_OF[section] ?? section;
}
const TITLES: Record<string, string> = {
  home: 'Home', standings: 'Standings', schedule: 'Calendar', game: 'Box score', roster: 'Roster', club: 'Team', lines: 'Lineup', inbox: 'Inbox', tactics: 'Tactics', menu: 'Menu',
  player: 'Player', stats: 'Stats', history: 'History', records: 'History', playoffs: 'Playoffs', settings: 'Settings', saves: 'Saves', new: 'New game', offseason: 'Off-season', draft: 'Draft', lottery: 'Draft lottery', prospects: 'Prospects', prospect: 'Prospect', staff: 'Staff', talk: 'Inbox', people: 'People', trades: 'Trades', contracts: 'Contracts', 'free-agents': 'Free agents',
};
const NEEDS_NO_GAME = new Set(['new', 'saves', 'menu', 'settings']);

export type BootOptions = { file: LeagueFile; careers?: CareersFile; prospects?: ProspectsFile; records?: RecordsFile; comps?: CompsFile; picks?: PicksFile; makeWorker?: () => Worker; startTimeoutMs?: number; root?: HTMLElement };

/** Starts the page in `root` (document.body). Returns a function that stops it (tests). */
export async function boot(opts: BootOptions): Promise<() => void> {

  const main = h('main', { id: 'main', tabindex: -1 });
  const statusEl = h('div', { class: 'status', role: 'status', 'aria-live': 'polite' });
  // The status line is in the page flow under the top bar (a page may take it into its own row, as Lines does).
  const statusHome = h('div', { class: 'status-home' }, statusEl);
  /** The home takes room only while there is something to say. */
  const syncStatusHome = () => statusHome.classList.toggle('has-status', statusEl.parentElement === statusHome && statusEl.textContent !== '');
  const setStatusText = (text: string) => {
    statusEl.textContent = text;
    statusEl.classList.toggle('sr-only', /^Played \d+ games? in /.test(text));
    syncStatusHome();
  };
  const noticeEl = h('div', { class: 'notice', hidden: true });
  const notices = notifications();
  const loud = loudBox();
  const engineEl = h('div', { class: 'notice engine', role: 'status', hidden: true });
  resetStorageCheck();
  let restoring = false;
  const engine = new Client({
    file: opts.file, careers: opts.careers, prospects: opts.prospects, records: opts.records, comps: opts.comps, picks: opts.picks, makeWorker: opts.makeWorker, startTimeoutMs: opts.startTimeoutMs,
    onFallback: () => {
      engineEl.hidden = false;
      engineEl.textContent = 'No background worker: the page pauses while it plays.';
    },
    // A new game or a loaded save forgets the draft clock; the autosave read when the page opens does not (a reload keeps the clock).
    // A load or new game that fails or is refused leaves the game as it was: the clock reads draft day from the worker again and goes on.
    onVoice: () => { if (app.summary) void autosave(app.summary); },
    onGameSent: holdForGame, onGameEnd: () => { releaseGame(); void syncFromWorker(app); },
    onGame: () => { forgetSelections(); forgetStaffForm(); dropRivalWait(); if (!restoring) { clearClock(); trail = emptyTrail(); stepping = null; } },
    onDead: () => {
      engineEl.hidden = false;
      engineEl.replaceChildren(h('span', null, 'The simulation stopped. '), h('button', { type: 'button', class: 'reload', onclick: () => { location.reload(); } }, 'Reload'));
    },
  });
  useClient(engine);
  /** The hover card: one set of listeners on the document for every player link and Lineup chip. */
  const cards = playerCards({ ask: (id) => engine.get({ kind: 'playerCard', id }), askProspect: (id) => engine.get({ kind: 'prospectPanel', id }) });

  /** The address the page shows; `shown` stands in when the host will not let the address change. */
  let shown: string | null = null;
  /** Set once the host has refused to change the address: stop asking (each refusal is logged as an error). */
  let stuck = false;
  function parse(): { route: string; args: string[] } {
    const parts = (shown ?? location.hash).replace(/^#\/?/, '').split('/').filter((x) => x !== '');
    return { route: parts[0] ?? '', args: parts.slice(1) };
  }

  let statusTimer: ReturnType<typeof setTimeout> | undefined;
  const app: App = {
    client: engine,
    summary: null,
    storage: false,
    busy: false,
    from: null,
    onTalkRead: notices.readTalk,
    setSummary(s: Summary | null) {
      const prior = app.summary;
      app.summary = s;
      if (s?.loud !== undefined && !stopped) loud.show(wanted(s.loud, s.userClub));
      else if (s === null || prior?.userClub !== s.userClub || prior.seed !== s.seed || prior.date !== s.date) loud.close();
      if (!s || !prior || s.userClub !== prior.userClub || s.seed !== prior.seed ||
          s.season !== prior.season || s.date !== prior.date || ['saves', 'new'].includes(parse().route)) notices.clear();
      else notices.sync(s.unread, s.trade?.offers ?? 0);
      const primary = s && clubTag(s.userClub)?.colour;
      const palette = document.documentElement.style;
      if (s && primary) document.documentElement.dataset.teamTheme = s.userClub;
      else delete document.documentElement.dataset.teamTheme;
      if (primary) {
        palette.setProperty('--team', primary);
        palette.setProperty('--team-ink', inkOn(primary));
      } else {
        palette.removeProperty('--team');
        palette.removeProperty('--team-ink');
      }
      cards.invalidate(); const r = parse().route; bar.update(s, navFor(r, app.from)); void syncTickers(); void syncFromWorker(app); },
    refresh: () => { void route(); },
    sim: (stop) => sim(stop),
    startSeason: () => startSeason(),
    go(hash: string) {
      const previous = location.hash;
      if (!stuck) { try { location.hash = hash; } catch { /* the host refused */ } }
      if (location.hash !== hash) { stuck = true; shown = hash; void route(); return true; }
      if (previous !== hash) {
        requestedHash = location.hash;
        return true;
      }
    },
    replaceAddress(hash: string, owner: HTMLElement) {
      // The address says which team the Trades page shows, so Back from a player's page lands on the deal as he left it.
      // Only the page on screen may say it, and only when no other draw is under way; during its own draw it is kept
      // until the draw has taken its step on the trail.
      if (owner === drawingRoot) { pendingAddress = { owner, hash }; return; }
      if (drawingRoot === null && owner === shownRoot) setAddress(hash);
    },
    statusEl,
    status(text: string) {
      setStatusText(text);
      clearTimeout(statusTimer);
      statusTimer = setTimeout(() => setStatusText(''), 6000);
    },
  };

  const bar = topBar((stop) => { void sim(stop); }, () => { void startSeason(); });

  /** The tickers follow the state: asked for after every change of the summary (the worker owns the state). */
  let tickerAsk = 0;
  async function syncTickers(): Promise<void> {
    const n = ++tickerAsk;
    if (app.summary === null) { bar.setTickers(null); return; }
    try {
      const v = await app.client.get({ kind: 'tickers' });
      if (n === tickerAsk && !stopped) bar.setTickers(v);
    } catch { /* the tickers stay as they were */ }
  }
  let stopped = false;

  async function sim(stop: SimStop): Promise<void> {
    if (app.busy || app.summary === null) return;
    notices.clear();
    app.busy = true;
    cards.hide();
    bar.setBusy(true);
    bar.progress(0, 1);
    let box: string | null = null;
    const wasOffseason = app.summary.phase === 'offseason';
    const monthBefore = app.summary.date.slice(0, 7);
    try {
      const r = await app.client.sim(stop, (done, total) => bar.progress(done, total));
      app.setSummary(r.summary);
      if (r.alerts && !stopped) {
        // What the big alert tells him is not told again in the strip.
        const told = new Set(wanted(r.summary.loud ?? [], r.summary.userClub).flatMap((a) => (a.kind === 'hurt' || a.kind === 'over') && a.face !== undefined ? [a.face.id] : []));
        const injuries = r.alerts.injuries?.filter((i) => !told.has(i.id));
        notices.show({ ...r.alerts, ...(injuries === undefined ? {} : { injuries }) }, r.summary.trade?.offers ?? 0);
      }
      app.status(r.played === 0 ? (r.summary.phase === 'done' ? 'Season over' : '') : `Played ${r.played} game${r.played === 1 ? '' : 's'}.`);
      void autosave(r.summary);
      // Play next game: he has just played it, so show its box score. The other buttons stay where they are.
      if (stop === 'nextUserGame' && r.game !== undefined) box = `#/game/${encodeURIComponent(r.game)}`;
      // Sim to a date from the calendar: the calendar on the month of the new day, nothing selected. From Home: Home stays.
      if (typeof stop === 'object' && (stuck ? shown ?? '' : location.hash).startsWith('#/schedule')) box = '#/schedule';
      // Day, Week and the rest from the calendar's month view: when the date has moved into another month, the calendar follows it.
      if (typeof stop !== 'object' && /^#\/schedule(\/\d{4}-\d\d)?$/.test(stuck ? shown ?? '' : location.hash) && r.summary.date.slice(0, 7) !== monthBefore) box = '#/schedule';
      // The final has just ended: the summer opens by itself, once.
      // With a draft to run it opens on the step that is next: the lottery page, then the Draft page.
      if (r.summary.phase === 'offseason' && !wasOffseason) box = r.summary.summer === 'lottery' ? '#/lottery' : r.summary.summer === 'draft' ? '#/draft' : '#/offseason';
    } catch (e) {
      app.status(`The sim stopped: ${(e as Error).message}`);
    } finally {
      app.busy = false;
      bar.setBusy(false);
      bar.progress(0, null);
      if (box !== null) app.go(box);
      await route();
    }
  }

  /** Begins the next season (the off-season's button, on the bar and on its page) and goes Home. */
  async function startSeason(): Promise<void> {
    if (app.busy || app.summary === null || app.summary.phase !== 'offseason') return;
    app.busy = true;
    bar.setBusy(true);
    try {
      const s = await app.client.nextSeason();
      app.setSummary(s);
      void autosave(s);
      app.go('#/home');
    } catch (e) {
      app.status(/the draft is not finished/.test((e as Error).message) ? 'Finish the draft first' : `The season did not start: ${(e as Error).message}`);
    } finally {
      app.busy = false;
      bar.setBusy(false);
      await route();
    }
  }

  /** The trail of screens the page keeps itself (the host may not let `history` work). */
  let trail: Trail = emptyTrail();
  /** Set by a step along the trail: the draw that follows is not recorded again, puts the scroll back and slides. */
  let stepping: { where: string; dir: -1 | 1; scroll: number } | null = null;
  function stepTrail(dir: -1 | 1): void {
    if (app.busy || stopped) return;
    let t = remember(trail, window.scrollY);
    let s = step(t, dir);
    // A step onto a screen that now redirects (the off-season page once the next season has started) is taken out of the trail and skipped.
    while (s !== null && redirectFor(s.where.split('/')[0] ?? '') !== null) { t = dropStep(s.trail, dir); s = step(t, dir); }
    if (s === null) { trail = t; return; }
    const scroll = s.trail.list[s.trail.at]?.scroll ?? 0;
    trail = s.trail;
    if (s.where === drawn) return; // already the screen shown: nothing to draw, so no flag to leave behind
    stepping = { where: s.where, dir, scroll };
    app.go(`#/${s.where}`);
  }

  /** The step behind `where` once it is on screen: the step before the current one when it is already the current one (a redraw) or is being stepped to, else the current one (a visit). */
  function backOf(where: string, stepped: boolean): { hash: string; label: string } {
    const list = trail.list, behind = stepped || where === drawn ? list[trail.at - 1] : list[trail.at];
    const first = behind?.where.split('/')[0] ?? '';
    // Another thread, the New game screen or nothing behind: the list.
    if (behind === undefined || first === 'new' || first === '' || ROUTES[first] === undefined || (first === 'talk' && behind.where.includes('/'))) return { hash: '#/inbox', label: 'Inbox' };
    return { hash: `#/${behind.where}`, label: first === 'club' ? (behind.where.split('/')[1] === app.summary?.userClub ? 'Team' : clubName(decodeURIComponent(behind.where.split('/')[1] ?? ''))) : NAV.find((n) => n.route === first)?.label ?? TITLES[first] ?? first };
  }

  /** Where an address would be sent instead (no game: New game; a game: Home for an unknown or closed page), or null. */
  const redirectFor = (r: string): string | null => {
    if (app.summary === null) return NEEDS_NO_GAME.has(r) ? null : 'new';
    return r === '' || ROUTES[r] === undefined || (r === 'offseason' && app.summary.phase !== 'offseason') ? 'home' : null;
  };

  /** The root of the page inside its draw, the root on screen, and an address its draw asked for. */
  let drawingRoot: HTMLElement | null = null;
  /** The arrows from team to team leave him where he was on the page, with the arrow still in hand. */
  let flip: { y: number; step: string } | null = null;
  main.addEventListener('click', (e) => {
    const a = e.target instanceof Element ? e.target.closest<HTMLElement>('a[data-keep-scroll]') : null;
    flip = a !== null && isPlainClick(e) ? { y: window.scrollY, step: a.dataset.step ?? '' } : null;
  }, true);
  let shownRoot: HTMLElement | null = null;
  let pendingAddress: { owner: HTMLElement; hash: string } | null = null;
  /** The page on screen names itself in the address: `replaceState` fires no hashchange; the screen drawn, its trail step and the back link follow it. */
  function setAddress(hash: string): void {
    if (stuck || location.hash === hash) return;
    const before = location.hash;
    try { history.replaceState(history.state, '', hash); } catch { return; }
    const where = hash.replace(/^#\/?/, '');
    drawn = where;
    trail = rename(trail, where);
    if (app.from !== null && app.from !== undefined && app.from.hash === before) app.from = { ...app.from, hash };
  }

  let drawing = 0;
  async function route(): Promise<void> {
    let { route: r, args } = parse();
    let redirected = false;
    // Redirects draw the target at once: some hosts (an opaque-origin frame) refuse to change the address, and then no
    // hashchange would ever come.
    const redirect = (to: string) => {
      if (!stuck) { try { location.replace(`#/${to}`); } catch { /* keep the address */ } }
      if (location.hash !== `#/${to}`) { stuck = true; shown = `#/${to}`; }
      r = to; args = []; redirected = true;
    };
    const to = redirectFor(r);
    if (to !== null) redirect(to);
    // At the combine the draft has not opened: its address leads there (the button on that page opens the draft).
    if (r === 'draft' && args.length === 0 && app.summary?.combine) { redirect('draft/interviews'); r = 'draft'; args = ['interviews']; }
    const page = ROUTES[r] ?? newGamePage;
    if (r !== 'player' && r !== 'prospect' && r !== 'new') {
      const label = r === 'club' ? 'Roster' : NAV.find((n) => n.route === r)?.label ?? TITLES[r] ?? r;
      // Keep open benches and unsent terms through a profile detour.
      // A fresh visit gets its own identity.
      const hash = `#/${[r, ...args].join('/')}`;
      if ((r !== 'contracts' && r !== 'free-agents' && r !== 'lines') || app.from?.hash !== hash) app.from = { hash, label };
    }
    const where = [r, ...args].join('/');
    const man = r === 'player' || r === 'prospect';
    // A step back (or forward) onto a player's page: its back link names the page it named when he was there.
    if (man && stepping !== null && stepping.where === where) { const f = trail.list[trail.at]?.from; if (f !== undefined) app.from = f; }
    bar.update(app.summary, navFor(r, app.from));
    // A Talk thread's way back: the step behind it on the trail (a thread opened from a page names that page), else the list.
    app.back = r === 'talk' && args.length > 0 ? backOf(where, stepping !== null && stepping.where === where) : null;
    const n = ++drawing;
    const root = h('div', { class: `page page-${r === 'records' ? 'history' : r}` });
    statusHome.append(statusEl);
    drawingRoot = root;
    pendingAddress = null;
    try {
      await page(app, root, args);
    } catch (e) {
      root.replaceChildren(h('h1', null, 'Something went wrong'), h('p', null, (e as Error).message), h('p', null, h('a', { href: '#/home' }, 'Back to home')));
    }
    if (n !== drawing) return;
    drawingRoot = null;
    // A redraw of the same page (after a sim or a change on it) keeps the scroll and the focus; a new page starts at
    // the top with the focus on its heading, so a screen reader announces it.
    const moved = where !== drawn;
    const keepScroll = !moved || r === 'home' || r === 'standings';
    cards.hide();
    // The flag belongs to the draw of the screen it names; any other draw (a link clicked meanwhile) is an ordinary visit.
    const stepped = stepping !== null && stepping.where === where ? stepping : null;
    const leftover = stepping !== null && stepped === null;
    const flipped = moved ? flip : null;
    flip = null;
    stepping = null;
    if (stepped === null) {
      // The scroll of the screen being left is kept; a redirect (no game: the New game screen) or a start from the
      // New game screen takes the place of its step, so no dead step is left behind. A redraw of the same screen adds nothing.
      if (moved && !leftover) trail = remember(trail, window.scrollY);
      const top = trail.list[trail.at]?.where;
      trail = redirected && (trail.at < 0 || top === 'new') || (top === 'new' && where !== 'new' && app.summary !== null) ? replaceTop(trail, where) : visit(trail, where);
    }
    if (man) { const cur = trail.list[trail.at]; if (cur !== undefined) { const list = trail.list.slice(); list[trail.at] = { ...cur, from: app.from ?? null }; trail = { ...trail, list }; } }
    clear(main);
    main.append(root);
    bar.placeSocial(root.querySelector('.home-jumps'));
    // The bar says which page this is: a page's own heading that says only that is kept for screen readers.
    const own = root.querySelector('h1');
    // A page that is one of two under an address names itself (the combine).
    const name = own?.dataset.title !== undefined ? own.textContent! : TITLES[r] ?? '';
    bar.page(name);
    if (own !== null && own.textContent === name) own.classList.add('sr-only');
    showClock(); // the call band follows the page: gone on the Draft page, back off it
    syncStatusHome(); // a page that took the status line into its own row leaves the home empty
    document.title = `${name || 'Hockey GM'} · Hockey GM`;
    if (stepped !== null) { try { window.scrollTo(0, stepped.scroll); } catch { /* not every host scrolls */ } }
    else if (flipped !== null) {
      root.querySelector<HTMLElement>(`a[data-keep-scroll][data-step="${flipped.step}"]`)?.focus({ preventScroll: true });
      try { window.scrollTo(0, flipped.y); } catch { /* not every host scrolls */ }
    } else if (!keepScroll) {
      try {
        window.scrollTo(0, 0);
        // A new conversation starts at its latest message, once both panes are mounted.
        // Back/Forward restore the previous position instead, even when it was zero.
        root.querySelector('[data-open-at-end]')?.lastElementChild?.scrollIntoView?.({ block: 'end' });
      } catch { /* not every host scrolls */ }
    }
    if (stepped !== null && !reducedMotion()) {
      // Back enters from the left, forward from the right (the CSS drops the motion under reduced motion).
      const cls = stepped.dir < 0 ? 'slide-back' : 'slide-fwd';
      root.classList.add(cls);
      root.addEventListener('animationend', () => root.classList.remove(cls), { once: true });
    }
    if (moved && drawn !== null) {
      const h1 = root.querySelector('h1');
      if (h1 !== null) {
        h1.setAttribute('tabindex', '-1');
        // The new header is usable while the worker loads the page. Keep
        // focus in Advance or Tickers if the user got there in the meantime.
        if (loud.el.hidden && !bar.el.querySelector('.advance:is([open], :focus-within)')) {
          try { h1.focus({ preventScroll: true }); } catch { /* ignore */ }
        }
      }
    }
    drawn = where;
    loud.moved('#/' + where);
    shownRoot = root;
    // The address the page asked for while it drew, now that its step is on the trail.
    const asked = pendingAddress as { owner: HTMLElement; hash: string } | null; // set by the page while it drew
    pendingAddress = null;
    if (asked !== null && asked.owner === root) setAddress(asked.hash);
  }
  let drawn: string | null = null;
  let requestedHash: string | null = null;

  const onHash = () => {
    shown = null;
    const linked = requestedHash === location.hash;
    requestedHash = null;
    // Reuse the original source step on native Back. Adding it again would
    // make the next in-game Back reopen the profile instead of leaving the list.
    const profileBack = (drawn?.startsWith('player/') || drawn?.startsWith('prospect/')) &&
      (location.hash.startsWith('#/trades/add/') || (!linked && location.hash === app.from?.hash));
    const log = drawn?.startsWith('game/') && location.hash.startsWith('#/player/') && location.hash.endsWith('/game-log');
    // Back from a teammate or club restores the profile's original return
    // link. Explicitly choosing that player on the roster starts a new visit.
    const teamReturn = !linked && location.hash.startsWith('#/player/') &&
      (drawn?.startsWith('club/') || drawn?.startsWith('player/'));
    const prospectReturn = !linked && location.hash.startsWith('#/prospect/') &&
      (drawn?.startsWith('club/') || drawn?.startsWith('talk/'));
    // A pick's original team opens a roster, where the GM may also visit
    // special teams. Native Back should unwind each of those visits once.
    const rosterReturn = !linked && drawn?.startsWith('club/') &&
      (location.hash.startsWith('#/club/') || /^#\/trades(?:\/|$)/.test(location.hash));
    if (stepping === null && (profileBack || log || teamReturn || prospectReturn || rosterReturn) &&
        trail.list[trail.at - 1]?.where === location.hash.slice(2)) {
      stepTrail(-1);
    }
    void route();
  };
  // In-page links go through app.go, so they work where the host will not change the address.
  const onClick = (e: MouseEvent) => {
    const a = (e.target as Element | null)?.closest?.('a[href^="#/"]');
    if (a === null || a === undefined || !isPlainClick(e)) return;
    e.preventDefault();
    const href = a.getAttribute('href')!;
    // A page's own back link that points at the step right behind this one steps back, as a swipe does: no new step is added.
    if (a.closest('p.back') !== null && !app.busy && trail.at > 0 && trail.list[trail.at - 1]?.where === href.replace(/^#\/?/, '')) { stepTrail(-1); return; }
    app.go(href);
  };
  let stopGesture = () => {};
  async function start(): Promise<void> {
    (opts.root ?? document.body).append(
      h('a', { class: 'skip', href: '#main', onclick: (e: Event) => { e.preventDefault(); main.focus(); } }, 'Skip to content'),
      bar.rail, bar.el, notices.el, engineEl, noticeEl, statusHome, main, bar.bbar, loud.el);
    bar.update(null, '');
    main.append(h('p', { class: 'muted loading' }, 'Loading the league…'));
    try {
      setClubTags(await app.client.get({ kind: 'clubs' }));
    } catch (e) {
      clear(main);
      main.append(h('h1', null, 'The game could not start'), h('p', null, (e as Error).message), h('p', null, 'Try reloading the page.'));
      return;
    }
    app.storage = await storageAvailable();
    if (!app.storage) {
      noticeEl.hidden = false;
      noticeEl.append(h('span', null, 'No autosave here. '), h('a', { href: '#/saves' }, 'Keep it from Saves.'),
        h('button', { type: 'button', class: 'link', onclick: () => { noticeEl.hidden = true; } }, 'Dismiss'));
    }
    const auto = await loadAutosave();
    if (auto !== null) {
      restoring = true;
      try { app.setSummary(await app.client.load(auto.json)); } catch { app.setSummary(null); } finally { restoring = false; }
    }
    window.addEventListener('hashchange', onHash);
    document.addEventListener('click', onClick);
    stopGesture = startBackGesture(opts.root ?? document.body, { onBack: () => stepTrail(-1), onForward: () => stepTrail(1) });
    await route();
  }

  const stopAppearance = initAppearance();
  const stopClock = startDraftClock(app);
  await start();
  return () => { stopped = true; notices.clear(); loud.close(); stopAppearance(); stopGesture(); stopClock(); cards.stop(); bar.stop(); window.removeEventListener('hashchange', onHash); document.removeEventListener('click', onClick); useClient(null); };
}
