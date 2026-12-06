/**
 * Tactics (#/tactics): the engine's tactic choices for the user club, each choice with a line on what it does in the
 * stats sim today (the worker writes these from the sim's own numbers, and says "no effect yet" where the sim does not
 * read a choice). A change is sent at once and counts from the next game.
 */
import type { SimTeam } from '@hockey/sim';
import type { TacticChoice, TacticsView } from '../protocol';
import { autosave } from '../store';
import type { App } from './app';
import { h, section, teamTabs } from './dom';

type Tactics = SimTeam['tactics'];

export async function tacticsPage(app: App, root: HTMLElement): Promise<void> {
  let v: TacticsView = await app.client.get({ kind: 'tactics' });
  const body = h('div', { class: 'tactics' });
  const alert = h('div', { class: 'alert', role: 'alert', hidden: true });
  root.append(h('div', { class: 'page-head' }, h('h1', null, 'Tactics'), teamTabs('tactics')),
    h('p', { class: 'muted small' }, 'Changes count from the next game. Each choice says what goes up and what it costs in the season sim today; the greyed choices are not played by the quick sim yet.'), alert, body);

  const current = (): Tactics => v.own ?? v.defaults;
  const valueOf = (c: TacticChoice): string => (current() as unknown as Record<string, string | undefined>)[c.key] ?? c.default;

  async function send(t: Tactics | null, done: string): Promise<void> {
    try {
      const s = await app.client.setClub(v.club, { tactics: t });
      app.setSummary(s);
      void autosave(s);
      alert.hidden = true;
      app.status(done);
    } catch (e) {
      alert.hidden = false;
      alert.replaceChildren(h('b', null, 'Not saved: '), (e as Error).message);
    }
    v = await app.client.get({ kind: 'tactics' });
    draw();
  }

  function choice(c: TacticChoice): HTMLElement {
    const now = valueOf(c);
    return h('fieldset', { class: 'panel tactic', 'data-tactic': c.key },
      h('legend', null, c.label),
      h('p', { class: 'muted small' }, c.help),
      ...c.options.map((o) => {
        // A choice the quick sim does not read yet is shown, but cannot be picked (unless it is already set).
        const off = !o.active && o.value !== now;
        const input = h('input', { type: 'radio', name: `t-${c.key}`, value: o.value, checked: o.value === now, disabled: off });
        input.addEventListener('change', () => {
          if (!input.checked) return;
          void send({ ...current(), [c.key]: o.value } as Tactics, `${c.label}: ${o.label}. Counts from the next game.`);
        });
        return h('label', { class: `choice${o.value === now ? ' on' : ''}${off ? ' off' : ''}` }, input,
          h('span', null, h('b', null, o.label), o.value === c.default ? h('span', { class: 'muted' }, ' (default)') : null,
            h('span', { class: `effect${o.active ? '' : ' none'}` }, o.effect)));
      }));
  }

  function shift(): HTMLElement {
    const s = current().shiftSeconds;
    const input = (k: 'forwards' | 'defence') => {
      const el = h('input', { type: 'number', min: 20, max: 120, step: 5, value: s[k], id: `shift-${k}`, inputmode: 'numeric', disabled: true });
      el.addEventListener('change', () => {
        const n = Math.round(Number(el.value));
        void send({ ...current(), shiftSeconds: { ...current().shiftSeconds, [k]: n } }, `Shift length for ${k}: ${n} s.`);
      });
      return h('label', { class: 'shift', for: `shift-${k}` }, k === 'forwards' ? 'Forwards ' : 'Defence ', el, ' s');
    };
    return h('fieldset', { class: 'panel tactic' }, h('legend', null, 'Shift length'),
      h('div', { class: 'row' }, input('forwards'), input('defence')),
      h('p', { class: 'effect none' }, v.shiftNote));
  }

  function draw(): void {
    const a = document.activeElement as HTMLInputElement | null;
    const key = a !== null && body.contains(a) ? (a.id ? `#${a.id}` : a.name ? `input[name="${a.name}"][value="${a.value}"]` : null) : null;
    body.replaceChildren(
      section('Whose tactics', h('p', null, v.own === null ? 'The coach\'s (the defaults the sim was calibrated with).' : 'Yours.'),
        h('button', { type: 'button', id: 'coach-tactics', disabled: v.own === null, onclick: () => { void send(null, 'Back to the coach\'s tactics.'); } }, 'Use the coach\'s tactics')),
      h('div', { class: 'tactics-grid' }, ...v.choices.map(choice), shift()));
    if (key !== null) (body.querySelector(key) as HTMLElement | null)?.focus();
  }
  draw();
}
