/**
 * Contracts (#/contracts): the team's cap in a band (the look of the Draft page's clock band), the summer's Expiring men with an offer form on each row, the
 * contracts of the next five seasons with a foot row of totals and a Buy out on every row (the cost first, then Confirm), and the Dead money. Every command
 * redraws the page from its reply; a refusal is a short label by the band, cleared by the next action.
 */
import { capM, termsText } from '../format';
import type { DeadMoney } from '@hockey/league';
import type { ContractRow, ContractsView, ExpiringRow, MarketReply } from '../protocol';
import { SHORT_WORD } from '../views-market';
import type { App } from './app';
import { h, playerLink } from './dom';
import { cell, heldCell, offerForm, problemLabels, refusalLabel, runMarket, spaceCell } from './market';
import { sortableTable, type Column } from './table';

const MAX_YEARS = 7;

/** The band: the cap in four cells, the signed counts, and the switch (and, in the re-signing window, the way on to free agency). */
function band(v: ContractsView, act: (ask: () => Promise<MarketReply>) => void, app: App, note: string | null): HTMLElement[] {
  const auto = v.step === 'season' ? null
    : h('button', { type: 'button', class: 'switch', 'aria-pressed': String(v.auto), 'data-act': 'auto', onclick: () => act(() => app.client.autoContracts(!v.auto)) }, 'Auto contracts');
  return [
    h('div', { class: 'draft-bar' },
      h('div', { class: 'clock' },
        cell('Cap hit', capM(v.cap.hit, 1)), cell('Dead money', capM(v.cap.dead, 1)), v.cap.offers > 0 ? cell('Offers', capM(v.cap.offers, 1)) : null, heldCell(v.step, v.cap.held), spaceCell(v.cap.space), cell('Upper limit', capM(v.cap.upper, 1)),
        cell('Signed', `F ${v.counts.F} · D ${v.counts.D} · G ${v.counts.G}`)),
      h('div', { class: 'draft-actions' }, refusalLabel(note), auto,
        v.step === 'resign' ? h('button', { type: 'button', class: 'primary', 'data-act': 'open-fa', onclick: () => act(() => app.client.marketNext()) }, 'Open free agency') : null)),
    problemLabels(v.step === 'done' ? v.problems : []),
  ].filter((x): x is HTMLElement => x !== null);
}

/** His answer in the row: the new deal, the counter (with a button that takes it into the form), or that he will not talk any more. */
function answer(r: ExpiringRow, step: ContractsView['step'], take: (from: HTMLElement) => void): HTMLElement | string {
  if (r.signed !== null) return h('span', { class: 'answer signed' }, 'Signed · ', termsText(r.signed));
  if (r.refused >= 3 && step === 'resign') return h('span', { class: 'answer' }, 'Will not talk');
  if (r.counter === null) return r.talks ? h('span', { class: 'answer' }, 'Refused') : '';
  return h('span', { class: 'answer counter' }, `${termsText(r.counter)}${r.short === null ? '' : ` · ${SHORT_WORD[r.short]}`}`,
    h('button', { type: 'button', class: 'mini', 'data-act': 'take-counter', onclick: (e: Event) => take(e.currentTarget as HTMLElement) }, 'Use'));
}

function expiringTable(v: ContractsView, act: (ask: () => Promise<MarketReply>) => void, app: App): HTMLElement {
  const open = v.step === 'resign';
  // In free agency the men still listed are the restricted men he kept: they can be offered a deal until the window closes.
  const offers = open || v.step === 'fa';
  const cols: Column<ExpiringRow>[] = [
    { key: 'name', label: 'Player', value: (r) => r.name, align: 'left', class: 'c-name', render: (r) => playerLink(r.id, r.name) },
    { key: 'age', label: 'Age', value: (r) => r.age },
    { key: 'pos', label: 'Pos', value: (r) => r.position, align: 'left', class: 'muted' },
    { key: 'ovr', label: 'OVR', title: 'Overall rating', value: (r) => r.overall, class: 'strong' },
    { key: 'last', label: 'Last', title: 'Last cap hit', value: (r) => r.lastHit ?? 0, render: (r) => (r.lastHit === null ? h('span', { class: 'faint' }, '—') : capM(r.lastHit)) },
    { key: 'status', label: 'Status', value: (r) => r.status, align: 'left', class: 'muted' },
    { key: 'ask', label: 'Asks', value: (r) => r.ask.capHit, align: 'left', render: (r) => termsText(r.ask) },
    ...(offers ? [{
      key: 'offer', label: 'Offer', value: () => 0, sortable: false, align: 'left' as const, class: 'c-offer',
      render: (r: ExpiringRow) => {
        if (r.signed !== null || (open && r.refused >= 3)) return '';
        return offerForm({
          maxYears: MAX_YEARS, start: r.ask,
          buttons: (f) => [h('button', { type: 'button', class: 'mini', 'data-act': 'offer', 'aria-label': `Offer ${r.name}`, onclick: () => { const t = f.check(); if (t !== null) act(() => app.client.offerResign(r.id, t)); } }, 'Offer')],
        }).el;
      },
    }] : []),
    ...(open ? [{
      key: 'rights', label: 'Rights', value: () => 0, sortable: false, align: 'left' as const,
      render: (r: ExpiringRow) => (r.qualified === null || r.signed !== null ? '' : h('button', { type: 'button', class: 'switch mini', 'data-act': 'qualify', 'aria-pressed': String(r.qualified), onclick: () => act(() => app.client.qualify(r.id, !r.qualified)) }, 'Qualify')),
    }] : []),
    {
      key: 'answer', label: 'Answer', value: () => 0, sortable: false, align: 'left', class: 'c-answer',
      render: (r) => answer(r, v.step, (from) => {
        const tr = from.closest('tr');
        const years = tr?.querySelector<HTMLSelectElement>('select[aria-label="Years"]');
        const hit = tr?.querySelector<HTMLInputElement>('input[aria-label="Cap hit in millions"]');
        if (years !== null && years !== undefined && r.counter !== null) years.value = String(r.counter.years);
        if (hit !== null && hit !== undefined && r.counter !== null) hit.value = String(+(r.counter.capHit / 1e6).toFixed(3));
      }),
    },
  ];
  return sortableTable<ExpiringRow>(cols, v.expiring, { class: 'compact contracts-tbl expiring', onRow: (r, tr) => { tr.dataset.id = r.id; } });
}

function contractsTable(v: ContractsView, app: App, act: (ask: () => Promise<MarketReply>) => void): HTMLElement {
  const buy = v.canBuyOut;
  const cols: Column<ContractRow>[] = [
    { key: 'name', label: 'Player', value: (r) => r.name, align: 'left', class: 'c-name', render: (r) => playerLink(r.id, r.name) },
    { key: 'age', label: 'Age', value: (r) => r.age },
    { key: 'pos', label: 'Pos', value: (r) => r.position, align: 'left', class: 'muted' },
    { key: 'ovr', label: 'OVR', title: 'Overall rating', value: (r) => r.overall, class: 'strong' },
    ...v.seasons.map((s, i): Column<ContractRow> => ({
      key: `s${i}`, label: s, value: (r) => r.hits[i] ?? 0, last: (r) => r.hits[i] === null, render: (r) => (r.hits[i] === null ? h('span', { class: 'faint' }, '—') : capM(r.hits[i]!)),
    })),
    { key: 'status', label: 'Status', value: (r) => r.expiry, align: 'left', class: 'muted' },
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
        h('button', { type: 'button', class: 'mini', 'data-act': 'cancel', onclick: () => row.remove() }, 'Cancel'));
      const row = h('tr', { class: 'buyout-row' }, h('td', { colspan: width }, box));
      tr.after(row);
    }).catch((e: Error) => app.status(`Not shown: ${e.message}`));
  }
  const table = sortableTable<ContractRow>(cols, v.rows, { class: 'compact contracts-tbl contracts', sort: { key: 's0', desc: true }, onRow: (r, tr) => { tr.dataset.id = r.id; } });
  const foot = h('tr', null, h('th', { colspan: 4, class: 'l' }, 'Total'), ...v.totals.map((t) => h('td', { class: 'num' }, capM(t, 1))), buy ? h('td', null) : null, h('td', null));
  table.querySelector('table')?.append(h('tfoot', null, foot));
  return table;
}

function deadTable(list: DeadMoney[]): HTMLElement {
  const cols: Column<DeadMoney>[] = [
    { key: 'name', label: 'Player', value: (r) => r.name, align: 'left', render: (r) => playerLink(r.id, r.name) },
    { key: 'hit', label: 'Cap hit', value: (r) => r.hit, render: (r) => capM(r.hit) },
    { key: 'through', label: 'Through', value: (r) => r.through, align: 'left' },
  ];
  return sortableTable<DeadMoney>(cols, list, { class: 'compact dead-tbl' });
}

export async function contractsPage(app: App, root: HTMLElement): Promise<void> {
  let note: string | null = null;
  let busy = false;
  const paint = (v: ContractsView): void => {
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
    const expiring = v.expiring.length === 0 ? null : h('section', { class: 'panel' }, h('h2', null, `Expiring · ${v.expiring.length}`), expiringTable(v, act, app));
    root.replaceChildren(...[
      h('div', { class: 'page-head' }, h('div', { class: 'head-title' }, h('h1', null, 'Contracts'), h('span', { class: 'draft-year num' }, v.seasons[0] ?? ''))),
      ...band(v, act, app, note),
      expiring,
      h('section', { class: 'panel' }, h('h2', null, `Contracts · ${v.rows.length}`), contractsTable(v, app, act)),
      v.dead.length === 0 ? null : h('section', { class: 'panel' }, h('h2', null, 'Dead money'), deadTable(v.dead)),
    ].filter((x): x is HTMLElement => x !== null));
    if (y > 0) { try { window.scrollTo(0, y); } catch { /* not every host scrolls */ } }
  };
  paint(await app.client.get({ kind: 'contracts' }));
}
