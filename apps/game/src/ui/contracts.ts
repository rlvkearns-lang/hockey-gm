/**
 * Contracts (#/contracts): the team's cap in a band (the look of the Draft page's clock band), through the re-signing days the Expiring men (mood, wants, Talk with what can
 * be said, Qualify for a restricted man, an offer form with an optional clause and his answer under it) and "Signed around the league", the contracts of the next five seasons
 * (position, name, potential, overall, age, clause box, a cap hit a season with the end box, the dead-money rows and a foot row of totals) with a Buy out on every row (the
 * cost first, then Confirm). Every command redraws the page from its reply; a refusal is a short label by the band, cleared by the next action.
 */
import { positionLabel } from '../positions';
import { capM, termsText } from '../format';
import type { ContractRow, ContractsView, ExpiringRow, MarketReply } from '../protocol';
import { SHORT_WORD } from '../views-market';
import { capMeter } from './cap-meter';
import { logoMark } from './logos';
import type { App } from './app';
import { chip, h, potStars } from './dom';
import { clauseBadge, endBadge, offeredBadge } from './badges';
import { clauseLists } from './clause-pick';
import { cell, heldCell, marketPlayer, marketVisits, offerForm, problemLabels, refusalLabel, runMarket, spaceCell } from './market';
import { sortableTable, type Column } from './table';
import { playerTalkHref } from './talk';

type SheetState = {
  details: boolean;
  payroll: { key: string; desc: boolean };
  expiring?: { key: string; desc: boolean };
};

type OfferDraft = { years: string; hit: string; clause?: { clause: string; cover: string } };
type ReturnVisit = {
  state: SheetState; talking: Talking;
  drafts: Map<string, OfferDraft>;
};
const profileReturns = marketVisits<ReturnVisit>();

const MAX_YEARS = 7;
/** The widths POS and NAME keep while the seasons scroll. */
const POS_W = 76;
const NAME_W = 160;

/** The band: the cap in four cells, the signed counts, and the switch (and, in the re-signing window, the way on to free agency). */
function band(v: ContractsView, act: (ask: () => Promise<MarketReply>) => void, app: App, note: string | null): HTMLElement[] {
  const auto = v.step === 'season' ? null
    : h('button', { type: 'button', class: 'switch', 'aria-pressed': String(v.auto), 'data-act': 'auto', onclick: () => act(() => app.client.autoContracts(!v.auto)) }, 'Auto contracts');
  return [
    h('div', { class: 'draft-bar market-summary' },
      app.summary ? logoMark(app.summary.userClub, 'l') : null,
      h('div', { class: 'clock' },
        cell('Cap hit', capM(v.cap.hit, 1)), cell('Dead money', capM(v.cap.dead, 1)), v.cap.offers > 0 ? cell('Offers', capM(v.cap.offers, 1)) : null, heldCell(v.step, v.cap.held), spaceCell(v.cap.space), cell('Upper limit', capM(v.cap.upper, 1)),
        v.early === undefined ? null : cell(`${v.early.next} space`, capM(v.early.space, 1), v.early.space < 0 ? 'neg' : ''),
        cell('Signed', `F ${v.counts.F} · D ${v.counts.D} · G ${v.counts.G}`),
        v.step === 'resign' ? cell('Summer', `Re-signing · Day ${v.day} of ${v.days}`) : null),
      h('div', { class: 'draft-actions' }, refusalLabel(note), auto,
        v.step !== 'resign' ? null
          : v.day < v.days ? h('button', { type: 'button', class: 'primary', 'data-act': 'resign-next', onclick: () => act(() => app.client.marketNext()) }, 'Next day')
            : h('button', { type: 'button', class: 'primary', 'data-act': 'open-fa', onclick: () => act(() => app.client.marketNext()) }, 'Open free agency'))),
    capMeter(v.cap.upper, v.cap.space),
    problemLabels(v.step === 'done' ? v.problems : []),
  ].filter((x): x is HTMLElement => x !== null);
}

const MOOD_RANK: Record<ExpiringRow['mood'], number> = { Cold: 0, Cool: 1, Open: 2, Warm: 3, Keen: 4 };
const yearsText = (n: number): string => (n === 1 ? '1 yr' : `${n} yrs`);

/** His answer in the row: the new deal, that he will not talk, the terms he is thinking over, the counter (with a button that takes it into the form), or that he refused. */
function answer(r: ExpiringRow, take: (from: HTMLElement) => void): HTMLElement | string {
  if (r.signed !== null) return h('span', { class: 'answer signed' }, 'Signed · ', termsText(r.signed), ...(r.signedClause === null ? [] : [' ', offeredBadge(r.signedClause)!]));
  if (r.closed === 'fa') return h('span', { class: 'answer' }, 'Will not talk');
  if (r.closed === 'today') return h('span', { class: 'answer' }, 'Will not talk today');
  if (r.thinking !== null) return h('span', { class: 'answer thinking' }, `Thinking · ${termsText(r.thinking)}`, ...(r.thinking.clause === null ? [] : [' ', offeredBadge(r.thinking.clause)!]));
  if (r.counter === null) return r.talks ? h('span', { class: 'answer' }, 'Refused') : '';
  return h('span', { class: 'answer counter' }, `${termsText(r.counter)}${r.short === null ? '' : r.counterClause !== null ? ' ' : ` · ${SHORT_WORD[r.short]}`}`, offeredBadge(r.counterClause),
    h('button', { type: 'button', class: 'mini', 'data-act': 'take-counter', onclick: (e: Event) => take(e.currentTarget as HTMLElement) }, 'Use'));
}

/** What the page remembers across its redraws: the men whose Talk panel is open. */
type Talking = Set<string>;

function expiringTable(v: ContractsView, act: (ask: () => Promise<MarketReply>) => void, app: App, talking: Talking, state: SheetState, drafts?: Map<string, OfferDraft>): HTMLElement {
  const open = v.step === 'resign' || v.early !== undefined, people = v.people === true;
  // Sorting rebuilds the rows. Move the original controls, including any applied counter or validation message.
  const editors = new Map<string, HTMLElement>(), picks = new Map<string, ReturnType<typeof clauseLists>>();
  // In free agency the men still listed are the restricted men he kept: they can be offered a deal until the window closes.
  const offers = open || v.step === 'fa';
  const off = v.auto && v.step === 'resign';
  /** His answer, under the offer form (or alone when no form is shown). */
  const answerOf = (r: ExpiringRow): HTMLElement | string => answer(r, (from) => {
    const tr = from.closest('tr');
    const years = tr?.querySelector<HTMLSelectElement>('select[aria-label="Years"]');
    const hit = tr?.querySelector<HTMLInputElement>('input[aria-label="Cap hit in millions"]');
    if (years !== null && years !== undefined && r.counter !== null) years.value = String(r.counter.years);
    if (hit !== null && hit !== undefined && r.counter !== null) hit.value = String(+(r.counter.capHit / 1e6).toFixed(3));
    const clause = picks.get(r.id);
    if (r.counter !== null) clause?.years(r.counter.years);
    clause?.set(r.counterClause);
  });
  const cols: Column<ExpiringRow>[] = [
    { key: 'name', label: 'Player', value: (r) => r.name, align: 'left', class: 'c-name', render: (r) => marketPlayer(r) },
    { key: 'age', label: 'Age', value: (r) => r.age },
    { key: 'pos', label: 'Pos', value: positionLabel, align: 'left', class: 'muted' },
    { key: 'ovr', label: 'OVR', title: 'Overall rating', value: (r) => r.overall, class: 'strong' },
    { key: 'last', label: 'Last', title: 'Last cap hit', value: (r) => r.lastHit ?? 0, render: (r) => (r.lastHit === null ? h('span', { class: 'faint' }, '—') : capM(r.lastHit)) },
    { key: 'status', label: 'Status', value: (r) => r.status, align: 'left', render: (r) => endBadge(r.status) },
    ...(open ? [{
      key: 'mood', label: 'Mood', value: (r: ExpiringRow) => MOOD_RANK[r.mood], align: 'left' as const,
      render: (r: ExpiringRow) => (r.signed !== null ? '' : h('span', { class: `mood${r.mood === 'Cold' || r.mood === 'Cool' ? ' mood-low' : r.mood === 'Warm' || r.mood === 'Keen' ? ' mood-high' : ''}` }, r.mood)),
    }, {
      key: 'wants', label: 'Wants', value: () => 0, sortable: false, align: 'left' as const,
      render: (r: ExpiringRow) => (r.signed !== null ? '' : r.wants === null ? h('span', { class: 'wants faint' }, '?')
        : h('span', { class: 'wants' }, ...r.wants.map((w) => h('span', { class: 'badge chip-want' }, w)), r.prefer === null ? null : h('span', { class: 'badge chip-want' }, yearsText(r.prefer)))),
    }] : []),
    {
      key: 'ask', label: 'Asks', value: (r) => r.ask.capHit, align: 'left',
      render: (r) => h('span', { class: 'ask' }, termsText(r.ask), r.askMove === 0 ? null : h('span', { class: `ask-move ${r.askMove < 0 ? 'down' : 'up'}`, title: 'Moved by the talks' }, `${r.askMove < 0 ? '▼' : '▲'} ${Math.abs(r.askMove)}%`)),
    },
    ...(open ? [{
      key: 'talk', label: 'Talk', value: () => 0, sortable: false, align: 'left' as const,
      render: (r: ExpiringRow) => (r.signed !== null ? '' : h('div', { class: 'talk-cell' },
        h('button', { type: 'button', class: 'mini', 'data-act': 'talk', 'aria-label': `Talk to ${r.name}`, disabled: off || r.closed !== null, onclick: (e: Event) => toggleTalk(e.currentTarget as HTMLElement, r) }, 'Talk'),
        // Too cold to talk about a deal is not too cold to talk.
        people && r.closed !== null ? h('a', { class: 'btn mini', 'data-act': 'thread', 'aria-label': `Sit down with ${r.name}`, href: playerTalkHref(r.id) }, 'Sit down with him') : null,
        r.qualified === null ? null : h('button', { type: 'button', class: 'switch mini', 'data-act': 'qualify', 'aria-pressed': String(r.qualified), onclick: () => act(() => app.client.qualify(r.id, !r.qualified)) }, 'Qualify'))),
    }] : []),
    ...(offers ? [{
      key: 'offer', label: 'Offer', value: () => 0, sortable: false, align: 'left' as const, class: 'c-offer',
      render: (r: ExpiringRow) => {
        const editor = editors.get(r.id);
        if (editor) return editor;
        const said = answerOf(r);
        if (r.signed !== null || (open && r.closed !== null)) return said === '' ? '' : h('div', { class: 'offer-cell' }, said);
        const clause = r.clauses.length === 0 ? null : clauseLists(r.clauses, r.ask.years);
        const form = offerForm({
          maxYears: MAX_YEARS, start: r.ask, extra: clause?.el ?? [], unit: false,
          buttons: (f) => [h('button', { type: 'button', class: 'mini', 'data-act': 'offer', 'aria-label': `Offer ${r.name}`, disabled: off || !r.canOffer, onclick: () => {
            const t = f.check();
            if (t !== null) act(() => app.client.offerResign(r.id, t, clause?.get(t.years)));
          } }, 'Offer')],
        });
        const draft = drafts?.get(r.id);
        if (draft) {
          form.years.value = draft.years;
          form.hit.value = draft.hit;
          clause?.years(Number(draft.years));
          if (draft.clause) clause?.restore(draft.clause);
        }
        form.years.addEventListener('change', () => clause?.years(Number(form.years.value)));
        if (clause !== null) picks.set(r.id, clause);
        const cell = h('div', { class: 'offer-cell' }, h('div', { class: 'offer-wrap' }, form.el), said);
        editors.set(r.id, cell);
        return cell;
      },
    }] : []),
    ...(v.expiring.some((r) => r.canRelease) ? [{
      key: 'release', label: '', value: () => 0, sortable: false, align: 'left' as const,
      render: (r: ExpiringRow) => (r.canRelease !== true || r.signed !== null ? '' : h('button', { type: 'button', class: 'mini', 'data-act': 'release', 'aria-label': `Release ${r.name}`, onclick: (e: Event) => releaseRow(e.currentTarget as HTMLElement, r) }, 'Release')),
    }] : []),
  ];
  const width = cols.length;
  const byId = new Map(v.expiring.map((r) => [r.id, r] as const));

  /** Letting him go cannot be taken back: asked once more under his row. */
  function releaseRow(btn: HTMLElement, r: ExpiringRow): void {
    const tr = btn.closest('tr')!;
    tr.parentElement?.querySelector('tr.release-row')?.remove();
    const row = h('tr', { class: 'release-row' }, h('td', { colspan: width }, h('div', { class: 'buyout' },
      h('span', { class: 'buyout-text' }, `${r.name} · No cost`),
      h('button', { type: 'button', class: 'mini primary', 'data-act': 'confirm-release', onclick: () => act(() => app.client.letGo(r.id)) }, 'Release'),
      h('button', { type: 'button', class: 'mini', 'data-act': 'keep', onclick: () => { row.remove(); btn.focus(); } }, 'Cancel'))));
    tr.after(row);
    row.querySelector<HTMLButtonElement>('[data-act="keep"]')?.focus({ preventScroll: true });
    row.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }

  /** The Talk panel under a man's row: one button for each thing that can be said. */
  function talkRow(r: ExpiringRow): HTMLElement {
    return h('tr', { class: 'talk-row', 'data-for': r.id }, h('td', { colspan: width },
      h('div', { class: 'talk' }, ...r.say.map((s) => h('button', {
        type: 'button', class: 'mini', 'data-act': `say-${s.key}`, disabled: off || !r.canTalk || !s.on,
        onclick: () => act(() => app.client.talkResign(r.id, s.key)),
      }, s.label)), people ? h('a', { class: 'btn mini', 'data-act': 'thread', 'aria-label': `Sit down with ${r.name}`, href: playerTalkHref(r.id) }, 'Sit down with him') : null)));
  }
  function showTalk(tr: HTMLElement, r: ExpiringRow): void {
    talking.add(r.id);
    tr.parentElement?.querySelector(`tr.talk-row[data-for="${r.id}"]`)?.remove();
    tr.after(talkRow(r));
  }
  function closeTalk(tr: HTMLElement | null): void {
    if (tr === null) return;
    const id = tr.dataset.id;
    if (id === undefined) return;
    talking.delete(id);
    tr.parentElement?.querySelector(`tr.talk-row[data-for="${id}"]`)?.remove();
  }
  function toggleTalk(btn: HTMLElement, r: ExpiringRow): void {
    const tr = btn.closest('tr') as HTMLElement;
    if (talking.has(r.id)) closeTalk(tr); else showTalk(tr, r);
  }
  // A panel left open stays open when the rows are drawn again (from a reply, or after a sort).
  const reopen = (): void => {
    for (const id of [...talking]) {
      const r = byId.get(id);
      const tr = table.querySelector<HTMLElement>(`tr[data-id="${id}"]`);
      if (r === undefined || tr === null || !open || r.signed !== null || r.closed !== null) talking.delete(id);
      else showTalk(tr, r);
    }
  };
  const table = sortableTable<ExpiringRow>(cols, v.expiring, {
    class: 'compact contracts-tbl expiring', sort: state.expiring,
    onSorted: (key, desc) => { state.expiring = { key, desc }; reopen(); },
    onRow: (r, tr) => {
      tr.dataset.id = r.id;
      // Mood, Talk and Offer are phase-dependent. Keep the layout and short
      // labels attached to their own fields when those columns disappear.
      cols.forEach(({ key, label }, i) => {
        const td = tr.children[i] as HTMLElement;
        td.classList.add('c-' + key);
        if (['age', 'ovr', 'last', 'ask', 'wants'].includes(key)) td.dataset.label = label;
      });
    },
  });
  reopen();
  return table;
}

/** Other teams' re-signings of this window, newest day first. */
function leagueTable(list: ContractsView['signedLeague']): HTMLElement {
  type S = ContractsView['signedLeague'][number];
  const cols: Column<S>[] = [
    { key: 'day', label: 'Day', value: (r) => r.day },
    { key: 'name', label: 'Player', value: (r) => r.name, align: 'left', class: 'c-name' },
    { key: 'team', label: 'Team', value: (r) => r.team, align: 'left', render: (r) => chip(r.team) },
    { key: 'years', label: 'Years', value: (r) => r.years },
    { key: 'hit', label: 'Cap hit', value: (r) => r.capHit, render: (r) => capM(r.capHit) },
  ];
  return sortableTable<S>(cols, list, { class: 'compact contracts-tbl league-signed' });
}

/** The tones the player page draws a potential in, as the certainty `potStars` takes. */
const SURE_OF = { low: 'low', mid: 'medium', high: 'high', locked: null } as const;

function contractsTable(v: ContractsView, app: App, state: SheetState, act: (ask: () => Promise<MarketReply>) => void): HTMLElement {
  const buy = v.canBuyOut;
  /** The first season after his deal ends: where the box goes. */
  const endAt = (r: ContractRow): number => r.hits.filter((x) => x !== null).length;
  const cols: Column<ContractRow>[] = [
    { key: 'pos', label: 'POS', value: positionLabel, align: 'left', class: 'muted', stick: POS_W },
    { key: 'name', label: 'NAME', value: (r) => r.name, align: 'left', class: 'c-name stick-name', render: (r) => marketPlayer(r), stick: NAME_W },
    { key: 'pot', class: 'pay-detail', label: 'POT', title: 'Potential', align: 'left', value: (r) => r.potential?.stars ?? 0, render: (r) => (r.potential === null ? '' : potStars(r.potential.stars, { locked: r.potential.tone === 'locked', sure: SURE_OF[r.potential.tone] })) },
    { key: 'ovr', class: 'pay-detail strong', label: 'OVR', title: 'Overall rating', value: (r) => r.overall },
    { key: 'age', class: 'pay-detail', label: 'AGE', value: (r) => r.age },
    { key: 'clause', class: 'pay-detail', label: 'CLAUSE', value: (r) => r.clause ?? '', align: 'left', last: (r) => r.clause === null, render: (r) => clauseBadge(r.clause, r.list) ?? '' },
    ...v.seasons.map((s, i): Column<ContractRow> => ({
      key: `s${i}`, class: 'pay-year', label: s, value: (r) => r.hits[i] ?? 0, last: (r) => r.hits[i] === null,
      render: (r) => (r.hits[i] !== null ? capM(r.hits[i]!) : endAt(r) === i ? endBadge(r.expiry) : ''),
    })),
    ...(buy ? [{
      key: 'buy', label: '', value: () => 0, sortable: false, align: 'left' as const,
      render: (r: ContractRow) => h('button', { type: 'button', class: 'mini', 'data-act': 'buyout', 'aria-label': `Buy out ${r.name}`, onclick: (e: Event) => confirmRow(e.currentTarget as HTMLElement, r) }, 'Buy out'),
    }] : []),
  ];
  const width = cols.length;
  /** The cost, then Confirm and Cancel, in a row under the man's. */
  function confirmRow(btn: HTMLElement, r: ContractRow): void {
    const tr = btn.closest('tr')!;
    tr.parentElement?.querySelector('tr.buyout-row')?.remove();
    void app.client.get({ kind: 'buyOutCost', player: r.id }).then((c) => {
      const box = h('div', { class: 'buyout' },
        h('span', { class: 'buyout-text' }, `${r.name} · ${capM(c.hit)} a season through ${c.through}`),
        h('button', { type: 'button', class: 'mini primary', 'data-act': 'confirm', onclick: () => act(() => app.client.buyOut(r.id)) }, 'Confirm'),
        h('button', { type: 'button', class: 'mini', 'data-act': 'cancel', onclick: () => { row.remove(); btn.focus(); } }, 'Cancel'));
      const row = h('tr', { class: 'buyout-row' }, h('td', { colspan: width }, box));
      tr.after(row);
      // The trigger is at the far edge of the five-year table. Keep the cost in
      // view there and focus the safe action for keyboard navigation.
      row.querySelector<HTMLButtonElement>('[data-act="cancel"]')?.focus({ preventScroll: true });
      row.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    }).catch((e: Error) => app.status(`Not shown: ${e.message}`));
  }
  const table = sortableTable<ContractRow>(cols, v.rows, {
    class: 'compact contracts-tbl contracts', scroll: true, sort: state.payroll,
    onSorted: (key, desc) => { state.payroll = { key, desc }; },
    onRow: (r, tr) => { tr.dataset.id = r.id; },
  });
  // Tab can leave part of a heading under the pinned name or beyond the right edge.
  table.addEventListener('focusin', ({ target }) => {
    if (target instanceof HTMLElement && target.matches('th button:focus-visible, [data-act="buyout"]:focus-visible')) {
      target.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    }
  });
  /** Dead money and kept salary follow the players (they are not sorted), then the total of each season. */
  const stuck = (cls: string, w: number, left: number, ...kids: (string | HTMLElement)[]): HTMLElement => {
    const td = h('td', { class: cls }, ...kids);
    td.style.left = `${left}px`; td.style.width = td.style.minWidth = td.style.maxWidth = `${w}px`;
    return td;
  };
  const deadRows = v.dead.map((d) => h('tr', { class: 'dead-row' },
    stuck('stick muted', POS_W, 0, d.kept ? 'Kept' : 'Buy-out'),
    stuck('stick stick-name stick-last c-name', NAME_W, POS_W, d.name),
    h('td', { colspan: 4, class: 'pay-detail' }), ...d.hits.map((x) => h('td', { class: 'num' }, x === null ? '' : capM(x))), buy ? h('td', null) : null));
  const foot = h('tr', { class: 'total-row' },
    stuck('stick', POS_W, 0),
    h('th', { class: 'pay-total stick-name stick-last', scope: 'row', style: `left:${POS_W}px` }, 'Total'),
    h('td', { colspan: 4, class: 'pay-detail' }),
    ...v.totals.map((t) => h('td', { class: 'num' }, capM(t, 1))), buy ? h('td', null) : null);
  table.querySelector('table')?.append(h('tfoot', null, ...deadRows, foot));
  return table;
}

export async function contractsPage(app: App, root: HTMLElement): Promise<void> {
  const resume = profileReturns.claim(app);
  const view = await app.client.get({ kind: 'contracts' });
  const returning = resume();
  // Keep the order and visible columns when a market reply repaints the page.
  const state: SheetState = returning?.state ?? { details: false, payroll: { key: 's0', desc: true } };
  let note: string | null = null;
  let busy = false;
  const talking: Talking = returning?.talking ?? new Set();
  profileReturns.remember(app, root, () => {
    if (busy) return;
    const drafts = new Map<string, OfferDraft>();
    for (const tr of root.querySelectorAll<HTMLElement>('.expiring tr[data-id]')) {
      const years = tr.querySelector<HTMLSelectElement>('select[aria-label="Years"]');
      const hit = tr.querySelector<HTMLInputElement>('input[aria-label="Cap hit in millions"]');
      const clause = tr.querySelector<HTMLSelectElement>('select[aria-label="Clause"]'), cover = tr.querySelector<HTMLSelectElement>('select[aria-label="Seasons with the clause"]');
      if (tr.dataset.id && years && hit) drafts.set(tr.dataset.id, { years: years.value, hit: hit.value, ...(clause && cover ? { clause: { clause: clause.value, cover: cover.value } } : {}) });
    }
    return { state: { ...state }, talking: new Set(talking), drafts };
  });
  // A market reply always uses the worker's fresh terms, even when the offer was refused.
  const paint = (v: ContractsView, drafts?: Map<string, OfferDraft>): void => {
    let y = 0;
    try { y = window.scrollY; } catch { /* no window */ }
    const act = (ask: () => Promise<MarketReply>): void => {
      if (busy) return;
      busy = true;
      note = null;
      void runMarket(app, ask, (r) => {
        note = r.refused ?? null;
        if (r.refused === undefined && r.summary.summer === 'fa' && v.step === 'resign') app.go('#/free-agents');
        else paint(r.contracts);
      }).finally(() => { busy = false; });
    };
    const expiring = v.expiring.length === 0 ? null : h('section', { class: 'panel renewals' }, h('h2', null, `Expiring · ${v.expiring.length}`), expiringTable(v, act, app, talking, state, drafts));
    const sheet = contractsTable(v, app, state, act);
    const toggle = h('button', {
      type: 'button', class: 'mini', 'aria-pressed': String(state.details),
      'aria-label': 'Player details', title: 'Potential, overall, age and clause',
      onclick: () => {
        state.details = !state.details;
        toggle.setAttribute('aria-pressed', String(state.details));
        sheet.scrollLeft = 0;
      },
    }, 'Details');
    root.replaceChildren(...[
      h('div', { class: 'page-head' }, h('div', { class: 'head-title' }, h('h1', { class: 'sr-only' }, 'Contracts'), h('span', { class: 'draft-year num' }, v.seasons[0] ?? ''))),
      ...band(v, act, app, note),
      expiring,
      v.signedLeague.length === 0 ? null : h('section', { class: 'panel' }, h('h2', null, `Signed around the league · ${v.signedLeague.length}`), leagueTable(v.signedLeague)),
      h('section', { class: 'payroll' },
        h('div', { class: 'pay-heading' }, h('h2', null, `Contracts · ${v.rows.length}`), toggle),
        sheet),
    ].filter((x): x is HTMLElement => x !== null));
    if (y > 0) { try { window.scrollTo(0, y); } catch { /* not every host scrolls */ } }
  };
  paint(view, returning?.drafts);
}
