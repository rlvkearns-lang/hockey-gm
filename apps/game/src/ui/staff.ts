/**
 * The Staff page (#/staff): the team's seven scouts (region, this season's viewings, men seen, trips next month and the games they are owed as "n of m"), the season's three figures and the
 * Auto scouting switch. Under each scout his trips for next month (the man as a prospect link, what the trip is to learn as a small select, Cancel) and "Send a scout",
 * which opens a form in place: the undrafted class of his region (our staff's order first, then the consensus; type to filter by name) and the part to learn.
 * Labels and numbers only. Every change goes to the worker and the page is drawn again from its view; the open form and its filter are module state, never saved.
 */
import type { Focus } from '@hockey/league';
import type { StaffCall, StaffPageView, StaffPickerView } from '../protocol';
import { monthDay } from '../format';
import { autosave } from '../store';
import type { App } from './app';
import { chip, h, playerHref, teamHeading } from './dom';
import { FOCUS_WORD, gemMark } from './prospect-panel';
import { prospectHref } from './prospects';

type Picker = StaffPickerView['rows'][number];
/** The form that is open (one at a time): the scout, his list, the filter typed and the man chosen. */
const form: { scout: string | null; list: Picker[]; filter: string; chosen: string | null; learn: string | null } = { scout: null, list: [], filter: '', chosen: null, learn: null };
/** A new game or a loaded save: no form is open any more. */
export const forgetStaffForm = (): void => { form.scout = null; form.list = []; form.filter = ''; form.chosen = null; form.learn = null; opened.clear(); };
/** The scouts whose calls are open (module state, never saved). */
const opened = new Set<string>();
const SVG = 'http://www.w3.org/2000/svg';
const svg = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string>): SVGElementTagNameMap[K] => {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
};
const FOCI: Focus[] = ['potential', 'type', 'game', 'comp', 'character'];
const NONE = 'none';

function figure(value: number, label: string): HTMLElement { return h('span', { class: 'pp-num' }, h('b', null, String(value)), h('i', null, label)); }
/** The season's men the staff likes far above the lists: the count over the game's drawn stone, never the word (its label is "Liked", as the stone says on a call). */
function gems(value: number): HTMLElement {
  const mark = gemMark('gem', 16, 'Liked');
  mark.querySelector('title')?.remove();
  return h('span', { class: 'pp-num gems' }, h('b', null, String(value)), h('i', { class: 'gems-mark' }, mark));
}

export async function staffPage(app: App, root: HTMLElement): Promise<void> {
  let view = await app.client.get({ kind: 'staff' });
  /** The open form's list, read again (a trip sent or cancelled changes who is in it); a man no longer in it is no longer chosen. */
  const reread = async (): Promise<void> => {
    const scout = form.scout;
    if (scout === null) return;
    if (!view.canSend || !view.scouts.some(s => s.id === scout && s.canPick)) { form.scout = null; return; }
    const { rows } = await app.client.get({ kind: 'staffPicker', scout });
    if (form.scout !== scout) return;
    form.list = rows;
    const chosen = rows.find(m => m.id === form.chosen);
    if (!chosen) form.chosen = null;
    if (form.learn !== null && !chosen?.menu.includes(form.learn as Focus)) form.learn = null;
  };
  // A trip may have changed on the prospect page while this form was open.
  await reread();

  /** Runs one command, keeps the save in step, and draws the page again from a fresh view. */
  const act = async (go: () => Promise<unknown>, after?: () => void): Promise<void> => {
    try {
      await go();
      after?.();
      if (app.summary !== null) void autosave(app.summary);
      view = await app.client.get({ kind: 'staff' });
      if (form.scout !== null) await reread();
    } catch (e) {
      app.status(`Not done: ${(e as Error).message}`);
    }
    draw();
  };

  const tripLine = (t: StaffPageView['scouts'][number]['trips'][number]): HTMLElement => {
    const sel = h('select', { 'aria-label': `Focus for ${t.name}`, 'data-trip': t.id },
      h('option', { value: NONE }, 'None'), ...FOCI.map((f) => h('option', { value: f }, FOCUS_WORD[f])));
    sel.value = t.focus ?? NONE;
    sel.addEventListener('change', () => { sel.disabled = true; void act(() => app.client.setSendFocus(t.id, sel.value === NONE ? null : (sel.value as Focus))); });
    return h('div', { class: 'staff-trip', 'data-trip': t.id },
      h('a', { class: 'plink', href: prospectHref(t.id) }, t.name), sel,
      h('button', { type: 'button', class: 'tb', 'data-act': 'cancel', onclick: (e: Event) => { (e.currentTarget as HTMLButtonElement).disabled = true; void act(() => app.client.cancelSend(t.id)); } }, 'Cancel'));
  };

  /** "Send a scout": the list of men with a filter box, then the part to learn and Send. */
  const sendForm = (scout: StaffPageView['scouts'][number]): HTMLElement => {
    const input = h('input', { type: 'search', 'aria-label': 'Filter by name', placeholder: 'Name', value: form.filter, autocomplete: 'off' });
    const learn = h('select', { 'aria-label': 'Learn' });
    const go = h('button', { type: 'button', class: 'primary', 'data-act': 'send-go', disabled: true }, 'Send');
    const lines: HTMLElement[] = [];
    const unchoose = (): void => {
      form.chosen = null; form.learn = null;
      for (const l of lines) l.setAttribute('aria-selected', 'false');
      learn.replaceChildren(); learn.disabled = true; go.disabled = true;
    };
    const choose = (m: Picker, fresh: boolean): void => {
      if (fresh && form.chosen !== m.id) form.learn = null;
      form.chosen = m.id;
      for (const l of lines) l.setAttribute('aria-selected', String(l.getAttribute('data-id') === m.id));
      learn.replaceChildren(...m.menu.map((f) => h('option', { value: f }, FOCUS_WORD[f])));
      if (form.learn !== null && m.menu.includes(form.learn as Focus)) learn.value = form.learn;
      learn.disabled = false; go.disabled = false;
    };
    for (const m of form.list) {
      const line = h('div', { class: 'staff-pick', 'data-id': m.id, role: 'option', tabindex: 0, 'aria-selected': String(form.chosen === m.id) },
        h('span', { class: 'num sp-rank' }, String(m.rank)),
        h('span', { class: 'sp-name' }, h('a', { class: 'plink', href: prospectHref(m.id) }, m.name)),
        h('span', { class: 'sp-pos muted' }, m.position),
        h('span', { class: 'sp-ours num', title: 'Our rank' }, m.ourRank === null ? '' : `OUR ${m.ourRank}`),
        h('span', { class: 'sp-known muted' }, m.known.length === 0 ? '?' : m.known.map((k) => FOCUS_WORD[k]).join(' · ')));
      line.addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('a') === null) choose(m, true); });
      line.addEventListener('keydown', (e) => {
        if (e.target !== line) return;
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(m, true); }
      });
      lines.push(line);
    }
    learn.addEventListener('change', () => { form.learn = learn.value; });
    const refilter = (): void => {
      const q = form.filter.trim().toLowerCase();
      form.list.forEach((m, i) => { lines[i]!.hidden = q !== '' && !m.name.toLowerCase().includes(q); });
      const at = form.list.findIndex((m) => m.id === form.chosen);
      if (at >= 0 && lines[at]!.hidden) unchoose();
    };
    input.addEventListener('input', () => { form.filter = input.value; refilter(); });
    learn.disabled = true;
    go.addEventListener('click', () => {
      const id = form.chosen;
      if (id === null || learn.value === '') return;
      go.disabled = true;
      void act(() => app.client.sendScout(id, learn.value as Focus), () => { form.scout = null; form.chosen = null; form.learn = null; });
    });
    refilter();
    const kept = form.list.find((m) => m.id === form.chosen);
    if (kept !== undefined) choose(kept, false);
    return h('div', { class: 'staff-form', 'data-scout': scout.id },
      h('div', { class: 'staff-form-bar' }, input,
        h('button', { type: 'button', class: 'tb', 'data-act': 'close-form', onclick: () => { form.scout = null; draw(); } }, 'Close')),
      h('div', { class: 'staff-picks', role: 'listbox', 'aria-label': 'Men to send a scout to' },
        form.list.length === 0 ? h('div', { class: 'staff-none faint' }, '—')
          : [h('div', { class: 'staff-pick-head' }, h('span', { class: 'num' }, 'RK'), h('span', null, 'NAME'), h('span', null, 'POS'), h('span', null, ''), h('span', null, 'KNOWN')), ...lines]),
      h('div', { class: 'staff-learn' }, h('label', null, h('span', null, 'Learn'), learn), go));
  };

  const openForm = async (scout: StaffPageView['scouts'][number]): Promise<void> => {
    try {
      const p = await app.client.get({ kind: 'staffPicker', scout: scout.id });
      form.scout = scout.id; form.list = p.rows; form.filter = ''; form.chosen = null; form.learn = null;
    } catch (e) { app.status(`Not done: ${(e as Error).message}`); }
    draw();
  };

  /** The stone with no tooltip of its own: the page shows the shape, never a word for it. */
  const feel = (m: SVGSVGElement, label: string): SVGSVGElement => { m.querySelector('title')?.remove(); m.setAttribute('aria-label', label); return m; };
  /** How it turned out, drawn: a green tick when he was right, a red cross when he was wrong. */
  const tick = (mark: 'good' | 'bad'): SVGSVGElement => {
    const el = svg('svg', { class: `mark call-tick ${mark}`, 'data-mark': mark, width: '16', height: '16', viewBox: '0 0 16 16', role: 'img', 'aria-label': mark === 'good' ? 'Right' : 'Wrong' });
    el.append(svg('path', { d: mark === 'good' ? 'M2.5 8.5L6.5 12.5L13.5 3.5' : 'M3 3L13 13M13 3L3 13', fill: 'none', stroke: 'currentColor', 'stroke-width': '2.2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
    return el;
  };
  /**
   * One call: the mark for how he felt (a gem for must and for, a cracked stone for bust, nothing else), the man, where he went, what he is now, and a green tick or red cross once it came good or went bad;
   * under it his own words in the letter that feeling stood in, set as text (a call kept before calls kept words has none).
   */
  const callLine = (c: StaffCall): HTMLElement => h('div', { class: 'call' },
    h('span', { class: 'call-feel' }, c.feeling === 'must' || c.feeling === 'for' ? feel(gemMark('gem', 16, 'Liked'), 'Liked') : c.feeling === 'bust' ? feel(gemMark('bust', 16, 'Doubted'), 'Doubted') : null),
    h('span', { class: 'call-man' },
      c.profile ? h('a', { class: 'plink', href: c.profile.kind === 'player' ? playerHref(c.profile.id) : prospectHref(c.profile.id) }, c.name) : c.name,
      h('span', { class: 'call-pick' }, c.pick),
      c.letterDate
        ? h('time', { class: 'call-date', datetime: c.letterDate }, `Letter · ${monthDay(c.letterDate)}, ${c.letterDate.slice(0, 4)}`) : null),
    h('span', { class: 'call-now num' }, c.nowTeam === null ? null : chip(c.nowTeam), c.now ?? (c.nowTeam === null ? 'Not in the league' : 'Prospect')),
    c.mark === null ? h('span', null) : tick(c.mark),
    c.said === undefined ? null : h('span', { class: 'call-said' }, c.said));

  const draw = (): void => {
    const rows = view.scouts.flatMap((s) => {
      const calls = s.calls.length > 0, open = calls && opened.has(s.id);
      const toggle = (): void => { if (opened.has(s.id)) opened.delete(s.id); else opened.add(s.id); draw(); };
      const send = !s.canPick ? null : h('button', {
        type: 'button', class: 'tb staff-send', 'data-act': 'send', disabled: !view.canSend,
        'aria-expanded': String(form.scout === s.id),
        onclick: () => { if (form.scout === s.id) { form.scout = null; draw(); } else void openForm(s); },
      }, 'Send a scout');
      return [
        h('tr', { class: `staff-scout${calls ? ' has-calls' : ''}`, 'data-scout': s.id, ...(calls ? { onclick: (e: Event) => { if ((e.target as HTMLElement).closest('a, button') === null) toggle(); } } : {}) },
          h('td', { class: 'staff-name' },
            calls ? h('button', { type: 'button', class: 'call-open', 'data-act': 'calls', 'aria-expanded': String(open), 'aria-label': `${s.name} calls`, onclick: toggle }, h('span', { 'aria-hidden': 'true' }, open ? '\u25BE' : '\u25B8'), s.name) : s.name,
            h('span', { class: 'staff-sub' }, s.region)),
          h('td', { class: 'staff-region' }, s.region),
          h('td', { class: 'num' }, String(s.views)), h('td', { class: 'num' }, String(s.players)),
          h('td', { class: 'num' }, String(s.trips.length)),
          h('td', { class: s.owed > s.month ? 'num staff-over' : 'num', 'data-games': String(s.owed),
            style: `--assigned: ${s.month > 0 ? Math.min(100, 100 * s.owed / s.month) : s.owed > 0 ? 100 : 0}%` }, `${s.owed} of ${s.month}`)),
        h('tr', { class: 'staff-trips', 'data-trips': s.id },
          h('td', { colspan: 6 }, h('div', { class: 'staff-detail' },
            ...s.trips.map(tripLine),
            send,
            send !== null && form.scout === s.id ? sendForm(s) : null))),
        open ? h('tr', { class: 'staff-calls', 'data-calls': s.id }, h('td', { colspan: 6 }, h('div', { class: 'calls' }, ...s.calls.map(callLine)))) : null,
      ].filter((x): x is HTMLTableRowElement => x !== null);
    });
    const sw = h('button', {
      type: 'button', class: 'switch', 'aria-pressed': String(view.auto), 'data-act': 'auto',
      onclick: (e: Event) => { (e.currentTarget as HTMLButtonElement).disabled = true; void act(() => app.client.autoScout(!view.auto)); },
    }, 'Auto scouting');
    root.replaceChildren(
      teamHeading('Staff', app.summary),
      h('div', { class: 'pp-nums staff-nums' }, figure(view.season.views, 'VIEWINGS'), figure(view.season.players, 'PLAYERS SEEN'), gems(view.season.gems), sw),
      h('div', { class: 'table-wrap' }, h('table', { class: 'data staff' },
        h('thead', null, h('tr', null, h('th', null, 'SCOUT'), h('th', { class: 'staff-region' }, 'REGION'), h('th', { class: 'num' }, 'VIEWINGS'), h('th', { class: 'num' }, 'PLAYERS'), h('th', { class: 'num' }, 'TRIPS'), h('th', { class: 'num' }, 'GAMES'))),
        h('tbody', null, ...rows))));
  };
  draw();
}
