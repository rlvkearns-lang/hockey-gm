/**
 * The Staff page (#/staff): the team's seven scouts (region, this season's viewings, men seen, trips next month and the games they are owed as "n of m"), the season's three figures and the
 * Auto scouting switch. Under each scout his trips for next month (the man as a prospect link, what the trip is to learn as a small select, Cancel) and "Send a scout",
 * which opens a form in place: the undrafted class of his region (our staff's order first, then the consensus; type to filter by name) and the part to learn.
 * Labels and numbers only. Every change goes to the worker and the page is drawn again from its view; the open form and its filter are module state, never saved.
 */
import type { Focus } from '@hockey/league';
import type { StaffPageView, StaffPickerView } from '../protocol';
import { sampleOf } from '../ai-voice';
import { autosave } from '../store';
import type { App } from './app';
import { h } from './dom';
import { FOCUS_WORD } from './prospect-panel';
import { prospectHref } from './prospects';

type Picker = StaffPickerView['rows'][number];
/** The form that is open (one at a time): the scout, his list, the filter typed and the man chosen. */
const form: { scout: string | null; list: Picker[]; filter: string; chosen: string | null; learn: string | null } = { scout: null, list: [], filter: '', chosen: null, learn: null };
/** A new game or a loaded save: no form is open any more. */
export const forgetStaffForm = (): void => { form.scout = null; form.list = []; form.filter = ''; form.chosen = null; form.learn = null; };
const FOCI: Focus[] = ['potential', 'type', 'game', 'comp', 'character'];
const NONE = 'none';

function figure(value: number, label: string): HTMLElement { return h('span', { class: 'pp-num' }, h('b', null, String(value)), h('i', null, label)); }

export async function staffPage(app: App, root: HTMLElement): Promise<void> {
  let view = await app.client.get({ kind: 'staff' });
  /** The host has no `sample`: the AI switch shows off and says so until it is tried again (a setting that is on in the save is left on). */
  let unavailable = view.aiVoices && (await sampleOf()) === null;
  if (form.scout !== null && !view.scouts.some((s) => s.id === form.scout)) form.scout = null;

  /** The open form's list, read again (a trip sent or cancelled changes who is in it); a man no longer in it is no longer chosen. */
  const reread = async (): Promise<void> => {
    if (form.scout === null) return;
    form.list = (await app.client.get({ kind: 'staffPicker', scout: form.scout })).rows;
    if (form.chosen !== null && !form.list.some((m) => m.id === form.chosen)) { form.chosen = null; form.learn = null; }
  };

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
      line.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(m, true); } });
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

  const draw = (): void => {
    const rows = view.scouts.flatMap((s) => {
      const send = !s.canPick ? null : h('button', {
        type: 'button', class: 'tb staff-send', 'data-act': 'send', disabled: !view.canSend,
        'aria-expanded': String(form.scout === s.id),
        onclick: () => { if (form.scout === s.id) { form.scout = null; draw(); } else void openForm(s); },
      }, 'Send a scout');
      return [
        h('tr', { class: 'staff-scout', 'data-scout': s.id },
          h('td', { class: 'staff-name' }, s.name, h('span', { class: 'staff-sub' }, s.region),
            h('div', { class: 'staff-voice' }, h('span', null, s.voice), s.talk === null ? null : h('span', null, s.talk))),
          h('td', { class: 'staff-region' }, s.region),
          h('td', { class: 'num' }, String(s.views)), h('td', { class: 'num' }, String(s.players)),
          h('td', { class: 'num' }, String(s.trips.length)),
          h('td', { class: s.owed > s.month ? 'num staff-over' : 'num', 'data-games': String(s.owed) }, `${s.owed} of ${s.month}`)),
        h('tr', { class: 'staff-trips', 'data-trips': s.id },
          h('td', { colspan: 6 }, h('div', { class: 'staff-detail' },
            ...s.trips.map(tripLine),
            send,
            send !== null && form.scout === s.id ? sendForm(s) : null))),
      ];
    });
    const sw = h('button', {
      type: 'button', class: 'switch', 'aria-pressed': String(view.auto), 'data-act': 'auto',
      onclick: (e: Event) => { (e.currentTarget as HTMLButtonElement).disabled = true; void act(() => app.client.autoScout(!view.auto)); },
    }, 'Auto scouting');
    const ai = h('button', {
      type: 'button', class: 'switch', 'aria-pressed': String(view.aiVoices && !unavailable), 'data-act': 'ai',
      onclick: async (e: Event) => {
        const b = e.currentTarget as HTMLButtonElement;
        b.disabled = true;
        if (!view.aiVoices || unavailable) {
          // Turning it on needs the host's `sample`: without it the switch stays off and says so.
          if ((await sampleOf()) === null) { unavailable = true; draw(); return; }
          unavailable = false;
          if (view.aiVoices) { draw(); return; }                          // on in the save already: nothing to tell the worker
        }
        void act(() => app.client.aiVoices(!view.aiVoices));
      },
    }, unavailable ? 'Not available' : 'AI voices');
    root.replaceChildren(
      h('div', { class: 'page-head' }, h('h1', null, 'Staff'), sw, ai),
      h('div', { class: 'pp-nums staff-nums' }, figure(view.season.views, 'VIEWINGS'), figure(view.season.players, 'PLAYERS SEEN'), figure(view.season.gems, 'GEMS')),
      h('div', { class: 'table-wrap' }, h('table', { class: 'data staff' },
        h('thead', null, h('tr', null, h('th', null, 'SCOUT'), h('th', { class: 'staff-region' }, 'REGION'), h('th', { class: 'num' }, 'VIEWINGS'), h('th', { class: 'num' }, 'PLAYERS'), h('th', { class: 'num' }, 'TRIPS'), h('th', { class: 'num' }, 'GAMES'))),
        h('tbody', null, ...rows))));
  };
  draw();
}
