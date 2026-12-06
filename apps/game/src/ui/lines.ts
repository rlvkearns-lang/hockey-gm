/**
 * Lines (#/lines): the user club's forward lines, defence pairs, power-play, penalty-kill and overtime units and the
 * starting goalie, a select per slot. Each group can be left to the coach (his current choice shows in the slots).
 * A change is sent at once and counts from the next game; picking a man already in another slot of the same line-up
 * (or unit) swaps the two. The league checks every change: a refusal shows its message and the lines stay as they were.
 */
import type { ClubPatch } from '@hockey/league';
import type { LineGroup, LineGroupKey, LineOption, LinesView } from '../protocol';
import { autosave } from '../store';
import type { App } from './app';
import { h, playerLink, section, teamTabs } from './dom';

const HELP: Record<LineGroupKey, string> = {
  forwards: 'Four lines of three (left wing, centre, right wing). The top line plays the most even-strength minutes, the fourth the least.',
  defence: 'Three pairs (left, right). The top pair plays the most.',
  powerPlay: 'Two units of five; the first gets most of each power play.',
  penaltyKill: 'Two units of four.',
  overtime: 'Three trios for 3-on-3 overtime in the regular season.',
};

const label = (o: LineOption) => `${o.name} · ${o.position} ${o.overall} · ${o.points} pts${o.scratched ? ' · scratched' : ''}`;

export async function linesPage(app: App, root: HTMLElement): Promise<void> {
  let v: LinesView = await app.client.get({ kind: 'lines' });
  const body = h('div', { class: 'lines' });
  const alert = h('div', { class: 'alert', role: 'alert', hidden: true });
  root.append(
    h('div', { class: 'page-head' }, h('h1', null, 'Lines'), teamTabs('lines')),
    h('p', { class: 'muted small' }, 'Pick a man for each slot, or leave a group to the coach. Changes count from the next game. Picking a man who is already in another slot of the same line-up swaps the two.'),
    alert, body);

  const byId = () => new Map([...v.skaters, ...v.goalies].map((o) => [o.id, o]));

  /** The owner's choices as they stand (a copy to edit). */
  type Own = Record<LineGroupKey, { coach: boolean; units: string[][] }>;
  const own = (): Own => Object.fromEntries(v.groups.map((g) => [g.key, { coach: g.coach, units: g.units.map((u) => u.slots.map((s) => s.own)) }])) as Own;

  function patchOf(o: Own, goalie: string | null): ClubPatch {
    const lines = o.forwards.coach && o.defence.coach ? null : {
      forwards: o.forwards.coach ? [] : o.forwards.units as [string, string, string][],
      defence: o.defence.coach ? [] : o.defence.units as [string, string][],
      goalie: '',
    };
    const kinds = ['powerPlay', 'penaltyKill', 'overtime'] as const;
    const units = kinds.every((k) => o[k].coach) ? null : {
      powerPlay: o.powerPlay.coach ? [] : o.powerPlay.units, penaltyKill: o.penaltyKill.coach ? [] : o.penaltyKill.units, overtime: o.overtime.coach ? [] : o.overtime.units,
    };
    return { lines, units, goalie };
  }

  async function send(patch: ClubPatch, done: string): Promise<boolean> {
    let refused: Error | null = null;
    try {
      const s = await app.client.setClub(v.club, patch);
      app.setSummary(s);
      void autosave(s);
    } catch (e) {
      refused = e as Error;
    }
    // Redraw from the lines as kept first, so a refused pick is never on screen beside the message. Nothing is thrown
    // out of here (the callers do not wait): a failed redraw still ends in a message.
    let redrawn = true;
    try {
      v = await app.client.get({ kind: 'lines' });
      draw();
    } catch {
      redrawn = false;
    }
    if (refused === null && redrawn) {
      alert.hidden = true;
      app.status(done);
      return true;
    }
    const parts: (string | Node)[] = refused !== null
      ? [h('b', null, 'Not saved: '), refused.message, redrawn ? '. Your lines are as they were.' : '. Your lines are as they were, but the page could not update the lines: reload it to see them.']
      : [h('b', null, 'Saved, '), 'but the page could not update the lines: reload it to see them.'];
    alert.replaceChildren(...parts);
    alert.hidden = false;
    return refused === null;
  }

  function slotSelect(g: LineGroup, ui: number, si: number): HTMLSelectElement {
    const slot = g.units[ui]!.slots[si]!;
    const opts = byId();
    const playing = opts.get(slot.playing);
    const sel = h('select', {
      'aria-label': `${g.label}, ${g.units[ui]!.label}, ${slot.label}`, 'data-group': g.key, 'data-unit': ui, 'data-slot': si, disabled: g.coach,
    });
    sel.append(h('option', { value: '' }, playing ? `Coach's pick: ${playing.name} (${playing.position})` : "Coach's pick"));
    const fwd = v.skaters.filter((o) => o.position !== 'LD' && o.position !== 'RD'), def = v.skaters.filter((o) => o.position === 'LD' || o.position === 'RD');
    const group = (name: string, list: LineOption[]) => h('optgroup', { label: name }, ...list.map((o) => h('option', { value: o.id, class: o.scratched ? 'scratched' : null }, label(o))));
    // A line slot offers its own group first and the other under "out of position" (allowed, and marked); a unit
    // slot (power play, kill, overtime) takes anyone.
    sel.append(...(g.key === 'defence' ? [group('Defence', def), group('Out of position: forwards', fwd)]
      : g.key === 'forwards' ? [group('Forwards', fwd), group('Out of position: defencemen', def)]
        : [group('Forwards', fwd), group('Defence', def)]));
    sel.value = g.coach ? '' : slot.own;
    sel.addEventListener('change', () => {
      const o = own();
      const units = o[g.key].units;
      const old = units[ui]![si]!, pick = sel.value;
      // The pool a man may appear in once: the whole line-up (lines and pairs), or one unit.
      const pools: [LineGroupKey, number][] = g.key === 'forwards' || g.key === 'defence'
        ? [...o.forwards.units.map((_, i) => ['forwards', i] as [LineGroupKey, number]), ...o.defence.units.map((_, i) => ['defence', i] as [LineGroupKey, number])]
        : [[g.key, ui]];
      if (pick !== '') {
        for (const [k, i] of pools) {
          if (o[k].coach) continue;
          const u = o[k].units[i]!;
          for (let j = 0; j < u.length; j++) if (u[j] === pick && !(k === g.key && i === ui && j === si)) u[j] = old;
        }
      }
      units[ui]![si] = pick;
      const pp = opts.get(pick)?.position ?? '';
      const isD = pp === 'LD' || pp === 'RD';
      const offNote = pick !== '' && ((g.key === 'forwards' && isD) || (g.key === 'defence' && !isD)) ? `, out of position (${isD ? 'a defenceman at forward' : 'a forward on defence'})` : '';
      const man = pick === '' ? 'the coach' : `${opts.get(pick)?.name ?? pick} (${pp})${offNote}`;
      void send(patchOf(o, v.goalie.own), `${g.units[ui]!.label} ${slot.label}: ${man}. Counts from the next game.`);
    });
    return sel;
  }

  function groupPanel(g: LineGroup): HTMLElement {
    const box = h('input', { type: 'checkbox', checked: g.coach, 'data-coach': g.key, id: `coach-${g.key}` });
    box.addEventListener('change', () => {
      const o = own();
      o[g.key].coach = box.checked;
      // Taking a group over starts from the coach's current choice.
      if (!box.checked) o[g.key].units = g.units.map((u) => u.slots.map((s) => s.playing));
      void send(patchOf(o, v.goalie.own), box.checked ? `${g.label}: left to the coach.` : `${g.label}: yours now (starting from the coach's choice).`);
    });
    const grid = h('div', { class: `slots slots-${g.key}` }, ...g.units.map((u, ui) => h('div', { class: 'unit' },
      h('span', { class: 'unit-label' }, u.label),
      ...u.slots.map((s, si) => h('label', { class: `slot${s.off ? ' off' : ''}` },
        h('span', { class: 'slot-pos' }, s.label), slotSelect(g, ui, si), s.off ? h('span', { class: 'oop' }, 'Out of position') : null)))));
    return h('section', { class: `panel group${g.coach ? ' coach' : ''}`, 'data-group': g.key },
      h('div', { class: 'group-head' }, h('h2', null, g.label), h('label', { class: 'coach-toggle', for: `coach-${g.key}` }, box, ' Coach decides')),
      h('p', { class: 'muted small' }, HELP[g.key]),
      grid);
  }

  function goaliePanel(): HTMLElement {
    const opts = byId();
    const starter = opts.get(v.goalie.starter), backup = v.goalie.backup ? opts.get(v.goalie.backup) : undefined;
    const sel = h('select', { id: 'goalie', 'aria-label': 'Starting goalie' },
      h('option', { value: '' }, `Coach rotates: ${starter?.name ?? '—'} starts${backup ? `, ${backup.name} on back-to-backs and one game in ${v.goalie.backupEvery}` : ''}`),
      ...v.goalies.map((o) => h('option', { value: o.id }, `${o.name} · ${o.overall}${o.scratched ? ' · scratched' : ''}`)));
    sel.value = v.goalie.own ?? '';
    sel.addEventListener('change', () => {
      const g = sel.value === '' ? null : sel.value;
      void send({ goalie: g }, g === null ? 'The coach picks the starter again.' : `${opts.get(g)?.name ?? g} starts every game he can.`);
    });
    return h('section', { class: 'panel group', 'data-group': 'goalie' }, h('h2', null, 'Starting goalie'),
      h('p', { class: 'muted small' }, 'Pick a starter to play every game, or let the coach rest him on back-to-backs.'), h('label', { class: 'slot wide' }, sel));
  }

  function draw(): void {
    const groups = v.groups.map(groupPanel);
    const allCoach = v.groups.every((g) => g.coach) && v.goalie.own === null;
    const reset = h('button', {
      type: 'button', id: 'all-coach', disabled: allCoach,
      onclick: () => { void send({ lines: null, units: null, goalie: null }, 'The coach decides everything again.'); },
    }, 'Let the coach decide everything');
    const notes = v.notes.length === 0 ? null : h('div', { class: 'note' }, h('b', null, 'For the next game the coach changed: '), h('ul', { class: 'plain' }, ...v.notes.map((n) => h('li', null, n))));
    // Keep the keyboard where it was: the redraw replaces every control.
    const a = document.activeElement as HTMLElement | null;
    const key = a !== null && body.contains(a)
      ? a.dataset.coach !== undefined ? `[data-coach="${a.dataset.coach}"]` : a.dataset.slot !== undefined ? `select[data-group="${a.dataset.group}"][data-unit="${a.dataset.unit}"][data-slot="${a.dataset.slot}"]` : a.id ? `#${a.id}` : null
      : null;
    const scratched = v.skaters.filter((o) => o.scratched);
    body.replaceChildren(
      h('div', { class: 'row' }, reset, h('a', { class: 'btn', href: '#/roster' }, 'Scratch or dress on the roster')),
      notes ?? '',
      scratched.length === 0 ? '' : h('p', { class: 'small' }, h('b', null, 'Scratched: '), ...scratched.flatMap((o, i) => [i > 0 ? ', ' : '', playerLink(o.id, o.name, o.position)])),
      groups[0]!,
      h('div', { class: 'lines-grid' }, groups[1]!, goaliePanel()),
      h('div', { class: 'lines-grid three' }, ...groups.slice(2)));
    if (key !== null) (body.querySelector(key) as HTMLElement | null)?.focus();
  }
  draw();
}
