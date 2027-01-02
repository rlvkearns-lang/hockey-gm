/**
 * Free agents (#/free-agents): the pool as a table with a band that carries the day, "Next day", "Sim to the end" and the Auto contracts switch. A row opens the offer form
 * (years, cap hit, what it leaves in cap space) beside the table at 1280 and wider, in a row under the man's below that; in the season (and once the summer is done) a row
 * has "Sign" instead. Filters: position and "Fits my cap". Every command redraws the page from its reply.
 */
import { positionLabel } from '../positions';
import { capM, termsText } from '../format';
import type { FreeAgentRow, FreeAgentsView, MarketReply } from '../protocol';
import { typeAbbr } from '../type-abbr';
import { LOST_WORD, STAND_WORD } from '../views-market';
import { capMeter } from './cap-meter';
import { logoMark } from './logos';
import type { App } from './app';
import { endBadge, offeredBadge } from './badges';
import { clauseLists } from './clause-pick';
import { chip, h, potStars } from './dom';
import { cell, heldCell, marketPlayer, marketVisits, offerForm, refusalLabel, runMarket, spaceCell } from './market';
import { sortableTable, type Column } from './table';

const wide = (): boolean => { try { return window.matchMedia('(min-width: 1280px)').matches; } catch { return false; } };
const GROUP = (position: string): 'F' | 'D' | 'G' => (position === 'G' ? 'G' : position === 'LD' || position === 'RD' ? 'D' : 'F');
const POSITIONS: ['All' | 'F' | 'D' | 'G', string][] = [['All', 'All positions'], ['F', 'Forwards'], ['D', 'Defence'], ['G', 'Goalies']];

/** The page's own filters and the man chosen, kept while the page is open. */
type Pick = { pos: 'All' | 'F' | 'D' | 'G'; fits: boolean; sel: string | null };
type ReturnVisit = {
  pick: Pick; sort: { key: string; desc: boolean };
  draft?: { years: string; hit: string; clause?: { clause: string; cover: string } };
};
const profileReturns = marketVisits<ReturnVisit>();

export async function freeAgentsPage(app: App, root: HTMLElement): Promise<void> {
  const resume = profileReturns.claim(app);
  let view: FreeAgentsView = await app.client.get({ kind: 'freeAgents' });
  const returning = resume();
  const pick: Pick = returning?.pick ?? { pos: 'All', fits: false, sel: null };
  const selected = pick.sel;
  let draft = returning?.draft;
  let note: string | null = null;
  let busy = false;
  let sort = returning?.sort ?? { key: 'ovr', desc: true };
  let editor: HTMLElement | undefined;
  let clauses: ReturnType<typeof clauseLists> | null = null;
  let observer: ResizeObserver | undefined;
  profileReturns.remember(app, root, () => {
    if (busy) return;
    const years = editor?.querySelector('select'), hit = editor?.querySelector('input');
    return {
      pick: { ...pick }, sort,
      draft: years && hit ? { years: years.value, hit: hit.value, ...(clauses === null ? {} : { clause: clauses.value() }) } : undefined,
    };
  });

  const mineTeam = (): string | null => app.summary?.userClub ?? null;

  /** The offer form of one man: his line, what he asks, years and cap hit, the space it leaves, and the buttons. */
  function formOf(r: FreeAgentRow, act: (ask: () => Promise<MarketReply>) => void): HTMLElement {
    const own = r.from !== null && r.from === mineTeam();
    const start = r.mine?.terms ?? r.ask;
    const left = h('span', { class: 'offer-left num' });
    const clause = r.clauses.length === 0 ? null : clauseLists(r.clauses, Math.min(own ? 7 : 6, start.years));
    clause?.set(r.mine?.clause ?? null);
    clauses = clause;
    const form = offerForm({
      maxYears: own ? 7 : 6, start, cls: 'fa-offer', extra: clause?.el ?? [],
      buttons: (f) => [
        h('button', { type: 'button', class: 'mini primary', 'data-act': 'offer', disabled: !view.canBid || r.barred, onclick: () => { const t = f.check(); if (t !== null) act(() => app.client.bid(r.id, t, clause?.get(t.years))); } }, 'Offer'),
        r.mine === null ? null : h('button', { type: 'button', class: 'mini', 'data-act': 'withdraw', onclick: () => act(() => app.client.withdrawBid(r.id)) }, 'Withdraw'),
      ].filter((x): x is HTMLButtonElement => x !== null),
    });
    // Apply raw entries only to the same player if still available in the fresh pool.
    if (draft && selected === r.id) {
      form.years.value = draft.years;
      form.hit.value = draft.hit;
      clause?.years(Number(draft.years));
      if (draft.clause) clause?.restore(draft.clause);
    }
    form.years.addEventListener('change', () => clause?.years(Number(form.years.value)));
    const space = (): void => {
      const after = r.room - form.terms().capHit;
      left.textContent = `Space after ${capM(after, 1)}`;
      left.classList.toggle('neg', after < 0);
    };
    form.hit.addEventListener('input', space);
    space();
    return h('div', { class: 'offer-form', 'data-man': r.id },
      h('div', { class: 'of-head' }, marketPlayer(r), h('span', { class: 'muted num' }, `${positionLabel(r)} · ${r.age} · ${r.overall}`)),
      h('div', { class: 'of-ask' }, h('span', { class: 'clock-k' }, 'Asks'), h('span', { class: 'num' }, termsText(r.ask))),
      form.el, left, r.barred ? h('span', { class: 'refusal' }, 'Barred') : null);
  }

  const paint = (): void => {
    let y = 0;
    try { y = window.scrollY; } catch { /* no window */ }
    const v = view;
    const act = (ask: () => Promise<MarketReply>, after?: (r: MarketReply) => boolean): void => {
      if (busy) return;
      busy = true;
      note = null;
      void runMarket(app, ask, (r) => {
        note = r.refused ?? null;
        // A reply can change the available cap, terms or eligibility.
        editor = undefined;
        view = r.freeAgents;
        if (r.refused === undefined && after?.(r) === true) return;
        paint();
      }).finally(() => { busy = false; });
    };
    const toOffseason = (r: MarketReply): boolean => { if (r.summary.summer === 'ready') { app.go('#/offseason'); return true; } return false; };
    const fa = v.step === 'fa';
    const auto = h('button', { type: 'button', class: 'switch', 'aria-pressed': String(v.auto), 'data-act': 'auto', onclick: () => act(() => app.client.autoContracts(!v.auto)) }, 'Auto contracts');
    const bandEl = h('div', { class: 'draft-bar market-summary' },
      app.summary ? logoMark(app.summary.userClub, 'l') : null,
      h('div', { class: 'clock' }, fa ? cell('Free agency', `Day ${v.day} of ${v.days}`) : null, v.cap.offers > 0 ? cell('Offers', capM(v.cap.offers, 1)) : null, heldCell(v.step, v.cap.held), spaceCell(v.cap.space)),
      h('div', { class: 'draft-actions' }, refusalLabel(note),
        fa ? [
          h('button', { type: 'button', class: 'primary', 'data-act': 'next-day', onclick: () => act(() => app.client.marketNext(), toOffseason) }, 'Next day'),
          h('button', { type: 'button', 'data-act': 'sim-end', onclick: () => act(() => app.client.marketSim(), () => { app.go('#/offseason'); return true; }) }, 'Sim to the end'),
        ] : v.step === 'resign' ? h('a', { class: 'btn primary', href: '#/contracts', 'data-act': 'to-contracts' }, 'Re-signing') : null,
        v.step === 'season' ? null : auto));

    const shown = v.rows.filter((r) => (pick.pos === 'All' || GROUP(r.position) === pick.pos) && (!pick.fits || r.fits));
    if (!v.canBid || !shown.some((r) => r.id === pick.sel && r.lost === null)) pick.sel = null;
    if (pick.sel === null && wide() && shown.length > 0 && v.canBid) pick.sel = shown.find((r) => r.lost === null)?.id ?? null;

    const grows = v.rows.some((r) => r.potential !== null);
    const cols: Column<FreeAgentRow>[] = [
      { key: 'name', label: 'Player', value: (r) => r.name, align: 'left', class: 'c-name', render: (r) => marketPlayer(r) },
      { key: 'age', class: 'c-age', label: 'Age', value: (r) => r.age },
      { key: 'pos', label: 'Pos', value: positionLabel, align: 'left', class: 'c-pos muted' },
      { key: 'type', class: 'c-type', label: 'Type', value: (r) => r.type ?? '', align: 'left', last: (r) => r.type === null, render: (r) => (r.type === null ? '' : h('span', { title: r.type }, typeAbbr(r.type) ?? r.type)) },
      { key: 'ovr', label: 'OVR', title: 'Overall rating', value: (r) => r.overall, class: 'c-ovr strong' },
      ...(grows ? [{ key: 'pot', class: 'c-pot', label: 'POT', title: 'Potential', value: (r: FreeAgentRow) => r.potential?.stars ?? 0, render: (r: FreeAgentRow) => (r.potential === null ? '' : potStars(r.potential.stars, r.potential)) }] : []),
      { key: 'status', class: 'c-status', label: 'Status', value: (r) => r.lost ? 'Signed' : 'UFA', align: 'left', sortable: false,
        render: (r) => r.lost ? 'Signed' : endBadge('UFA') },
      { key: 'from', class: 'c-from', label: 'From', value: (r) => r.from ?? '', align: 'left', render: (r) => (r.from === null ? '—' : chip(r.from)) },
      {
        key: 'ask', label: 'Asks', class: 'c-ask', value: (r) => r.ask.capHit, last: (r) => r.lost !== null, align: 'left',
        render: (r) => r.lost ? '—' : !v.canBid ? termsText(r.ask) :
          h('button', { type: 'button', class: 'fa-terms', 'aria-label': `Offer terms for ${r.name}, asks ${termsText(r.ask)}`,
            onclick: () => choose(r) }, termsText(r.ask)),
      },
      { key: 'offers', class: 'c-offers', label: 'Offers', title: 'Teams with an offer to him', value: (r) => r.offers, render: (r) => (r.offers === 0 ? h('span', { class: 'faint' }, '—') : r.offers) },
      {
        key: 'mine', label: 'Mine', value: (r) => r.mine?.terms.capHit ?? (r.lost === null ? 0 : -1), align: 'left', class: 'c-mine',
        render: (r) => (r.lost !== null ? h('span', { class: 'lost' }, `${r.lost.to} · ${termsText(r.lost.terms)} · ${LOST_WORD[r.lost.reason]}`)
          : r.mine === null ? '' : h('span', null, termsText(r.mine.terms), r.mine.clause === null ? null : ' ', offeredBadge(r.mine.clause), r.mine.stand === null ? '' : ` · ${STAND_WORD[r.mine.stand]}`)),
      },
      ...(v.canSign ? [{
        key: 'sign', class: 'c-sign', label: '', value: () => 0, sortable: false, align: 'left' as const,
        render: (r: FreeAgentRow) => (r.lost !== null ? '' : h('button', { type: 'button', class: 'mini primary', 'data-act': 'sign', disabled: !r.fits || r.barred, 'aria-label': `Sign ${r.name}`, onclick: () => act(() => app.client.signFreeAgent(r.id)) }, 'Sign')),
      }] : []),
    ];

    const side = h('aside', { class: 'pb-side', 'aria-label': 'Offer' });
    const table = h('div', { class: 'pb-table' });
    // Keep the same inputs when sorting, filtering or rotating the screen.
    // Only a different player or a new market reply needs a fresh form.
    let beside = wide();
    function place(): void {
      table.querySelector('tr.fa-form-row')?.remove();
      side.replaceChildren();
      let selected: HTMLElement | undefined;
      for (const tr of table.querySelectorAll<HTMLElement>('tr[data-id]')) {
        const active = tr.dataset.id === pick.sel;
        if (active) selected = tr;
        tr.classList.toggle('sel', active);
        tr.setAttribute('aria-selected', String(active));
        tr.querySelector('.fa-terms')?.setAttribute('aria-expanded', String(active));
      }
      const r = shown.find((x) => x.id === pick.sel);
      if (!selected || !r || r.lost !== null || !v.canBid) {
        editor = undefined;
        return;
      }
      if (editor?.dataset.man !== r.id) editor = formOf(r, act);
      if (beside) side.replaceChildren(h('div', { class: 'pp' }, editor));
      else selected.after(h('tr', { class: 'fa-form-row' }, h('td', { colspan: cols.length }, editor)));
    }
    function choose(r: FreeAgentRow): void {
      if (!v.canBid || r.lost !== null) return;
      pick.sel = pick.sel === r.id && !beside ? null : r.id;
      place();
      editor?.scrollIntoView?.({ block: 'nearest' });
    }
    observer?.disconnect();
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => {
        if (table.isConnected && beside !== wide()) {
          beside = wide();
          place();
        }
      });
      observer.observe(table);
    }
    table.append(sortableTable<FreeAgentRow>(cols, shown, {
      class: 'compact fa', sort,
      onSorted: (key, desc) => { sort = { key, desc }; place(); },
      rowClass: (r) => `${r.mine !== null ? 'mine ' : ''}${r.lost !== null ? 'lost-row' : ''}`.trim(),
      onRow: (r, tr) => {
        tr.dataset.id = r.id;
        if (r.lost === null && v.canBid) tr.tabIndex = 0;
        tr.addEventListener('click', (e) => { if (!(e.target as HTMLElement).closest('a, button, input, select')) choose(r); });
        tr.addEventListener('keydown', (e) => {
          if ((e.key !== 'Enter' && e.key !== ' ') || e.target !== tr) return;
          e.preventDefault();
          choose(r);
          editor?.querySelector('select')?.focus();
        });
      },
      empty: 'No one.',
    }));
    place();

    const posSel = h('select', { 'aria-label': 'Position' }, ...POSITIONS.map(([val, label]) => h('option', { value: val }, label)));
    posSel.value = pick.pos;
    posSel.addEventListener('change', () => { pick.pos = posSel.value as Pick['pos']; paint(); });
    const fits = h('input', { type: 'checkbox', 'data-act': 'fits', checked: pick.fits });
    fits.addEventListener('change', () => { pick.fits = fits.checked; paint(); });
    root.replaceChildren(
      h('div', { class: 'page-head' }, h('div', { class: 'head-title' }, h('h1', { class: 'sr-only' }, 'Free agents'), h('span', { class: 'draft-year num' }, String(v.rows.filter((r) => r.lost === null).length)))),
      bandEl, capMeter(v.cap.upper, v.cap.space),
      h('div', { class: 'board pboard fa-board' },
        h('div', { class: 'pb-controls' }, h('div', { class: 'filters' }, posSel, h('label', { class: 'check' }, fits, 'Fits my cap'))),
        side, table));
    if (y > 0) { try { window.scrollTo(0, y); } catch { /* not every host scrolls */ } }
  };
  paint();
  draft = undefined;
}
