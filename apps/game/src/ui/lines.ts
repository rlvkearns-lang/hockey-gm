/**
 * Lines (#/lines): the user club's forward lines, defence pairs, power-play, penalty-kill and overtime units and the
 * starting goalie, as chips moved by click or by drag. Click a slot to pick it up, then a second slot (the two swap) or
 * a man in the group's tray (he takes the slot, the man he replaces goes to the tray); click the picked one again or
 * press Escape to put it down. A drag from a slot or a tray man onto a slot does the same. Each group can be left to the
 * coach (his current choice shows in grey). A change is sent at once and counts from the next game. The league checks
 * every change: a refusal shows its message and the lines stay as they were.
 */
import { keepCardTaps } from './profile-taps';
import type { ClubPatch } from '@hockey/league';
import type { LineGroup, LineGroupKey, LineOption, LinesView } from '../protocol';
import { playerThumbnail } from './portrait';
import { injuryHistory, medicalRow } from './medical-list';
import { initialName, money, toi, yrs } from '../format';
import { autosave } from '../store';
import type { App } from './app';
import { shortBench } from './roster';
import { roleLink } from './talk';
import { handMark, handWords, h, playerHref, playerLink, potStars, teamHeading, teamTabs } from './dom';
import { swipeOf, type Touch } from './swipe';
import { isLineGroup, lineupOf, patchOf, lockSlot, placePlayer, shown, swapSlots, trayIds, unlockSlot, type Moved, type Own, type SlotRef } from './lines-model';

/** What is picked up: a slot, or a man in a group's tray. */
type Picked = { kind: 'slot'; ref: SlotRef } | { kind: 'tray'; group: LineGroupKey; id: string };

/** Lines and pairs share one line-up (a man is in it once), so a move may cross between them; a unit group is its own. */
const together = (a: LineGroupKey, b: LineGroupKey) => a === b || (isLineGroup(a) && isLineGroup(b));
const isD = (pos: string) => pos === 'LD' || pos === 'RD';
const DRAG_PX = 6, HOLD_MS = 260, TOUCH_SLOP_PX = 9;
/** A finger still on a chip this long after the press, within the slop: the pick-up is called off and the player card shows (player-card.ts listens for `CHIP_HOLD`). */
export const TOUCH_CARD_MS = 650;
export const CHIP_HOLD = 'chip-hold';

/** What the chips' last row shows: the season's numbers or the contract. Remembered in localStorage (`hockey-gm.chips`). */
type Side = 'stats' | 'contract';
const SIDE_KEY = 'hockey-gm.chips';
function readSide(): Side {
  try { return localStorage.getItem(SIDE_KEY) === 'contract' ? 'contract' : 'stats'; } catch { return 'stats'; }
}
function writeSide(s: Side): void {
  try { localStorage.setItem(SIDE_KEY, s); } catch { /* storage blocked: the choice lasts for this visit */ }
}

// Keep the choice through page changes and Advance even when the browser blocks storage.
const DETAILS_KEY = 'hockey-gm.line-details';
const detailsByApp = new WeakMap<App, boolean>();
function readDetails(app: App): boolean {
  const current = detailsByApp.get(app);
  if (current !== undefined) return current;
  try { return localStorage.getItem(DETAILS_KEY) === 'true'; } catch { return false; }
}
function writeDetails(app: App, expanded: boolean): void {
  detailsByApp.set(app, expanded);
  try { localStorage.setItem(DETAILS_KEY, String(expanded)); } catch { /* remembered for this visit */ }
}

/** Remember the Stats choice across Advance and profile visits for this team's season. */
type Phase = 'regular' | 'playoffs';
// Only actual shared shifts count. A line that was broken up remains a
// comparison while its players are still available to this GM.
export function fiveOnFive(v: LinesView, phase: Phase): HTMLDetailsElement | null {
  const units = v.together?.[phase];
  if (!units?.length) return null;
  const players = new Map(v.skaters.map(p => [p.id, p]));
  const current = new Map(v.groups.filter(g => isLineGroup(g.key)).flatMap(g =>
    g.units.map(u => [u.slots.map(s => s.playing).sort().join('|'), u.label] as const)));
  const rows = units.filter(u => u.ids.every(id => players.has(id))).map(u => {
    const label = current.get(u.ids.join('|'));
    const names = u.ids.flatMap((id, i) => {
      const p = players.get(id)!;
      return [i ? ' · ' : '', playerLink(id, initialName(p.name), p.position)];
    });
    return h('tr', null, h('th', { scope: 'row' }, label && h('b', null, label + ' '), ...names),
      h('td', null, toi(u.seconds)), h('td', null, u.attemptsFor + '–' + u.attemptsAgainst),
      h('td', null, u.goalsFor + '–' + u.goalsAgainst));
  });
  if (!rows.length) return null;
  return h('details', { class: 'unit-results' },
    h('summary', null, '5-on-5 · ' + (phase === 'regular' ? 'Regular season' : 'Playoffs') + ' · 10+ min'),
    h('div', { class: 'table-wrap' }, h('table', { class: 'compact' },
      h('thead', null, h('tr', null, h('th', null, 'On ice together'), h('th', null, 'TOI'),
        h('th', null, 'Attempts F–A'), h('th', null, 'Goals F–A'))),
      h('tbody', null, ...rows))));
}

const phaseByApp = new WeakMap<App, { club: string; season?: string; seed?: number; phase: Phase }>();
/** A profile detour keeps just the open benches from the current Lineup visit. */
const benchesByApp = new WeakMap<App, { from: App['from']; summary: App['summary']; open: Set<LineGroupKey> }>();
/** The chip's last row, as parts: "12 GP", "4 G", "7 A"; a goalie's "9 GP", "6 W", ".917"; the contract's "$7.5M", "3 yrs", "UFA". */
function lastParts(o: LineOption, side: Side, phase: Phase = 'regular'): string[] {
  if (side === 'contract' && o.recall) return ['Emergency recall'];
  if (side === 'contract') return o.contract === null ? ['—'] : [money(o.contract.capHit), yrs(o.contract.yearsLeft), o.contract.expiry];
  if (phase === 'playoffs') {
    const s = o.playoffs;
    if (s === null) return ['—'];
    return o.position === 'G' ? [`${s.gp} GP`, `${s.wins} W`, ...(s.svPct === '' ? [] : [s.svPct])] : [`${s.gp} GP`, `${s.g} G`, `${s.a} A`, `${s.g + s.a} P`];
  }
  return o.position === 'G' ? [`${o.gp} GP`, `${o.wins} W`, ...(o.svPct === '' ? [] : [o.svPct])] : [`${o.gp} GP`, `${o.g} G`, `${o.a} A`, `${o.g + o.a} P`];
}

export async function linesPage(app: App, root: HTMLElement, args: string[] = []): Promise<void> {
  const previous = benchesByApp.get(app);
  const restore = previous && app.from && previous.from === app.from && previous.summary === app.summary;
  const benches = new Set<LineGroupKey>(restore ? previous.open : []);
  const visit = { from: app.from, summary: app.summary, open: benches };
  benchesByApp.set(app, visit);
  let v: LinesView = await app.client.get({ kind: 'lines' });
  const body = h('div', { class: 'lines' });
  keepCardTaps(body, '.chip', '.chip-name[data-go]');
  const alert = h('div', { class: 'alert', role: 'alert', hidden: true });
  const head = teamHeading('Lineup', app.summary);
  head.classList.add('lineup-head');
  head.append(teamTabs('lines'));
  root.append(head, alert, body);

  const byId = () => new Map([...v.skaters, ...v.goalies].map((o) => [o.id, o]));

  let side: Side = readSide();
  const sideBtn = (s: Side, label: string) => h('button', { type: 'button', 'aria-pressed': 'false', onclick: () => setSide(s) }, label);
  const sideBtns: [Side, HTMLElement][] = [['stats', sideBtn('stats', 'Stats')], ['contract', sideBtn('contract', 'Contract')]];
  const markSide = () => { for (const [s, b] of sideBtns) b.setAttribute('aria-pressed', String(s === side)); };
  function setSide(s: Side): void {
    if (s === side) return;
    side = s;
    writeSide(s);
    markSide();
    if (phaseSeg !== null) phaseSeg.hidden = side === 'contract';
    draw();
  }
  markSide();
  head.append(h('div', { class: 'seg chips-switch', role: 'group', 'aria-label': 'Chip shows' }, ...sideBtns.map(([, b]) => b)));
  const { season, seed } = app.summary ?? {};
  const saved = phaseByApp.get(app);
  const phaseChoice = saved && saved.club === v.club && saved.season === season && saved.seed === seed ? saved.phase : null;
  let phase: Phase = !v.hasPlayoffs ? 'regular' : phaseChoice ?? (v.inPlayoffs ? 'playoffs' : 'regular');
  const phaseBtn = (p: Phase, label: string) => h('button', { type: 'button', 'aria-pressed': String(p === phase), onclick: () => {
    if (p === phase) return;
    phase = p;
    phaseByApp.set(app, { club: v.club, season, seed, phase });
    for (const [q, b] of phaseBtns) b.setAttribute('aria-pressed', String(q === phase));
    draw();
  } }, label);
  const phaseBtns: [Phase, HTMLElement][] = [['playoffs', phaseBtn('playoffs', 'Playoffs')], ['regular', phaseBtn('regular', 'Regular season')]];
  const phaseSeg = v.hasPlayoffs ? h('div', { class: 'seg chips-phase', role: 'group', 'aria-label': 'Season or playoffs', hidden: side === 'contract' }, ...phaseBtns.map(([, b]) => b)) : null;
  if (phaseSeg !== null) head.append(phaseSeg);

  // Reuse the current history entry so a profile round trip and Advance
  // restore the unit, while a fresh Lineup link still opens Even strength.
  const units = [
    ['even', 'Even strength', 'Even'], ['powerPlay', 'Power play', 'PP'], ['penaltyKill', 'Penalty kill', 'PK'],
    ['scratches', 'Scratches', 'Scratches'], ['overtime', 'Overtime', 'OT'], ['all', 'All', 'All'],
  ] as const;
  let unitView = units.find(([id]) => id === args[0])?.[0] ?? 'even';
  let expanded = readDetails(app);
  const details = h('button', {
    type: 'button', class: 'line-details', 'aria-pressed': String(expanded), title: 'Full names, stats, age, hand, style and potential',
    onclick: () => {
      if (busy) return;
      expanded = !expanded;
      writeDetails(app, expanded);
      details.setAttribute('aria-pressed', String(expanded));
      draw();
    },
  }, 'Details');
  head.append(details);
  const switcher = h('div', { class: 'profile-nav', role: 'group', 'aria-label': 'Lineup units' });
  for (const [id, name, short] of units) {
    const button = h('button', { type: 'button', 'aria-pressed': String(id === unitView), 'aria-label': name, 'data-short': short, title: name, onclick: () => {
      if (busy || unitView === id) return;
      picked = null;
      unitView = id;
      app.replaceAddress?.(id === 'even' ? '#/lines' : `#/lines/${id}`, root);
      visit.from = app.from;
      for (const sibling of switcher.children) sibling.setAttribute('aria-pressed', String(sibling === button));
      draw();
      button.focus({ preventScroll: true });
    } }, h('span', null, name));
    switcher.append(button);
  }
  // The temporary call-up fills a hole for one night at a time. Keep
  // the slot open when taking control, so his return isn't a stale lock.
  const permanent = (id: string) => v.skaters.some(p => p.id === id && p.recall) ? '' : id;
  // Changes elsewhere shouldn't override the starter's job on clearance.
  const savedGoalie = () => v.goalie.returning ?? v.goalie.own;
  const control = h('select', { 'data-line-control': '', 'aria-label': 'Lineup control' },
    h('option', { value: 'coach' }, 'Coach'),
    h('option', { value: 'shared' }, 'Shared'),
    h('option', { value: 'manual' }, 'Manual'));
  const handBack = (): ClubPatch => ({
    lines: null, units: null, goalie: null, locks: {},
    ...(v.control && v.control !== 'coach' ? { lineControl: 'coach' as const } : {}),
  });
  control.onchange = () => {
    const mode = control.value;
    control.value = v.control ?? 'coach';
    if (busy || mode === control.value) return;
    picked = null;
    if (mode === 'coach') void send(handBack(), 'All lines: coach');
    else if (mode === 'shared') void send({ lineControl: 'shared' }, 'Shared lineup');
    else if (mode === 'manual') {
      // Only take over the groups still delegated. Keep an existing
      // personal choice, the chosen starter or the existing rotation.
      const next = lineupOf(v);
      for (const { key, coach } of v.groups) {
        if (coach) next.own[key] = { coach: false, units: next.playing[key].map(row => row.map(permanent)) };
      }
      void send({ ...patchOf(next.own, savedGoalie()), lineControl: 'manual' }, 'Manual lineup');
    }
  };
  body.before(h('label', { class: 'line-authority' }, 'Lineup control', control));
  // Keep the controls mounted while the skater and goalie panels redraw.
  const reset = h('button', {
    type: 'button', id: 'all-coach', title: 'Let the coach decide everything', 'aria-label': 'Reset all to coach',
    onclick: () => { if (busy) return; picked = null; void send(handBack(), 'All lines: coach'); },
  }, 'Reset all', h('span', null, ' to coach'));
  head.append(h('div', { class: 'lines-bar' }, switcher, reset, app.statusEl));
  let lineup = lineupOf(v);
  let picked: Picked | null = null;

  /** True from the moment a change is sent until the page has redrawn from the league's answer: chips take no moves meanwhile. */
  let busy = false;
  // A bench player can appear in other units too. Remember the exact destination until the save redraws.
  let placement: SlotRef | null = null;

  async function send(patch: ClubPatch, done: string): Promise<boolean> {
    busy = true;
    try { return await sendNow(patch, done); } finally { busy = false; placement = null; }
  }
  async function sendNow(patch: ClubPatch, done: string): Promise<boolean> {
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

  const slotAt = (r: SlotRef) => v.groups.find((g) => g.key === r.group)!.units[r.unit]!.slots[r.slot]!;
  const slotName = (r: SlotRef) => `${v.groups.find((g) => g.key === r.group)!.units[r.unit]!.label} ${slotAt(r).label}`;
  const offNote = (group: LineGroupKey, id: string) => {
    const pos = byId().get(id)?.position ?? '';
    return id !== '' && ((group === 'forwards' && isD(pos)) || (group === 'defence' && pos !== '' && !isD(pos))) ? `, out of position (${isD(pos) ? 'a defenceman at forward' : 'a forward on defence'})` : '';
  };
  const manText = (group: LineGroupKey, id: string) => { const o = byId().get(id); return o === undefined ? 'the coach' : `${o.name} (${o.position})${offNote(group, id)}`; };

  /** Applies a move: the new line-up goes to the league; what is picked is put down. */
  function commit(m: Moved | null, done: string): void {
    picked = null;
    draw();
    if (m !== null) void send(patchOf(m.own, savedGoalie(), m.locks), done);
  }
  function swap(a: SlotRef, b: SlotRef): void {
    const A = shown(lineup, a), B = shown(lineup, b);
    // In a group the coach decides only the man moved is locked (where he lands); the other is the coach's to place.
    commit(swapSlots(lineup, a, b), lineup.own[b.group].coach ? `Locked: ${slotName(b)}: ${manText(b.group, A)}` : `${slotName(a)}: ${manText(a.group, B)} · ${slotName(b)}: ${manText(b.group, A)}`);
  }
  function place(s: SlotRef, id: string): void {
    const move = placePlayer(lineup, s, id);
    if (move) placement = s;
    commit(move, `${lineup.own[s.group].coach ? 'Locked: ' : ''}${slotName(s)}: ${manText(s.group, id)}`);
  }

  const refOf = (el: HTMLElement): SlotRef => ({ group: el.dataset.group as LineGroupKey, unit: Number(el.dataset.unit), slot: Number(el.dataset.slot) });
  const isSlot = (el: HTMLElement) => el.dataset.slot !== undefined;
  const isTray = (el: HTMLElement) => el.dataset.tray !== undefined;
  const sameRef = (a: SlotRef, b: SlotRef) => a.group === b.group && a.unit === b.unit && a.slot === b.slot;

  /** From a chip to a slot chip: a swap, or a tray man placed. Returns false when the two do not go together. */
  function move(from: HTMLElement, to: HTMLElement): boolean {
    // Both chips must still be on the page and usable: a redraw in between made any other pair stale.
    if (busy || !from.isConnected || !to.isConnected || (from as HTMLButtonElement).disabled) return false;
    if (from.dataset.recall || to.dataset.recall || !isSlot(to) || (to as HTMLButtonElement).disabled) return false;
    const target = refOf(to);
    if (isSlot(from)) {
      const src = refOf(from);
      if (sameRef(src, target) || !together(src.group, target.group)) return false;
      swap(src, target);
      return true;
    }
    if (isTray(from) && together(from.dataset.tray as LineGroupKey, target.group)) { place(target, from.dataset.player!); return true; }
    return false;
  }

  /** A click on a chip: pick it up, put it down, or move the picked one onto it. */
  function click(chip: HTMLElement): void {
    if (chip.dataset.recall) return;
    const me: Picked | null = isSlot(chip) ? { kind: 'slot', ref: refOf(chip) } : isTray(chip) ? { kind: 'tray', group: chip.dataset.tray as LineGroupKey, id: chip.dataset.player! } : null;
    if (me === null) return;
    const now = picked;
    const isPicked = (p: Picked | null) => p !== null && ((p.kind === 'slot' && me.kind === 'slot' && sameRef(p.ref, me.ref)) || (p.kind === 'tray' && me.kind === 'tray' && p.group === me.group && p.id === me.id));
    if (isPicked(now)) { picked = null; draw(); return; }
    if (now !== null) {
      const from = now.kind === 'slot' ? slotChip(now.ref) : trayChip(now.group, now.id);
      // Two slots swap; a slot and a man from the tray, in either order, place him.
      const ok = from === null ? false : now.kind === 'slot' ? (me.kind === 'slot' ? move(from, chip) : move(chip, from)) : me.kind === 'slot' ? move(from, chip) : false;
      if (ok) return;
    }
    picked = me;
    draw();
  }
  const slotChip = (r: SlotRef) => body.querySelector<HTMLElement>(`.chip[data-group="${r.group}"][data-unit="${r.unit}"][data-slot="${r.slot}"]`);
  const trayChip = (g: LineGroupKey, id: string) => body.querySelector<HTMLElement>(`.chip[data-tray="${g}"][data-player="${id}"]`);

  /** Position, overall and age: "C 79 · 24y". */
  const faceMeta = (o: LineOption) => [
    h('span', { class: 'chip-extra' }, o.position + ' '), h('strong', null, o.overall),
    h('span', { class: 'chip-extra' }, ' · ', handMark(o.position, o.shoots), ` · ${o.age}y`),
  ];
  /** What the chip's last row says, for a screen reader: "12 GP, 4 G, 7 A" or "$7.5M, 3 yrs, UFA". */
  const ariaOf = (o: LineOption) => {
    const parts = lastParts(o, side, phase);
    if (o.position === 'G' && side === 'stats') {
      const totals = phase === 'playoffs' ? o.playoffs : o;
      // Replace the card's unlabelled save percentage with both named rates.
      if (totals) parts[2] = `SV% ${totals.svPct || '—'} · GAA ${totals.gaa || '—'}`;
    }
    return `${o.recall ? 'Emergency recall, ' : ''}${o.position} ${o.overall}, ${handWords(o.position, o.shoots)}, age ${o.age}, ${parts.join(', ')}`;
  };
  // Size the card to its tallest readout. Only the selected one is visible or announced.
  const readout = (o: LineOption, mode: Phase | 'contract') => {
    const selected = mode === (side === 'contract' ? side : phase);
    const parts = mode === 'contract' ? lastParts(o, 'contract') : lastParts(o, 'stats', mode);
    const hidden = selected ? null : 'true';
    if (mode === 'contract' || parts[0] === '—') {
      return h('span', { class: selected ? 'line-text chip-last' : 'line-text', 'aria-hidden': hidden }, parts.join(' · '));
    }
    const goalie = o.position === 'G';
    const totals = mode === 'playoffs' ? o.playoffs : o;
    const cell = (value: string, label: string) => h('span', { class: 'line-stat' },
      h('strong', null, value), h('small', null, label));
    const stats = h('span', { class: selected ? 'stat-parts chip-last' : 'stat-parts' }, ...parts.flatMap((part, index) => {
      const [value, label] = part.split(' ');
      return [index ? h('span', { hidden: true }, ' · ') : null, cell(value!, label ? ' ' + label : '')];
    }));
    return h('span', { class: goalie ? 'line-totals keeper' : 'line-totals', 'aria-hidden': hidden }, stats,
      goalie && parts.length < 3 ? cell('—', 'SV%') : null,
      goalie ? cell(totals?.gaa || '—', 'GAA') : null);
  };
  const statRow = (o: LineOption) => h('span', { class: 'line-readout' },
    readout(o, 'regular'), v.hasPlayoffs ? readout(o, 'playoffs') : null, readout(o, 'contract'));
  const chipName = (o: LineOption | undefined, fallback: string, compact: boolean) => {
    if (!o) return h('span', { class: 'chip-name' }, fallback);
    return h('span', { class: 'chip-name', 'data-go': o.id, title: o.name }, compact ? initialName(o.name) : o.name);
  };
  const portrait = (o: LineOption) => playerThumbnail(v.club, o.nhlId, 'line-portrait');
  const chipFace = (o: LineOption | undefined, fallback: string, compact: boolean, ...tags: (Node | null)[]) => [
    o ? portrait(o) : null,
    h('span', { class: o && !compact ? 'chip-row full-face' : 'chip-row' }, chipName(o, fallback, compact), o === undefined ? null : h('span', { class: 'chip-meta' }, ...faceMeta(o)), ...tags),
    o?.style || o?.potential ? h('span', { class: 'chip-sub' }, h('span', { class: 'chip-style' }, o.style ?? ''), o.potential ? potStars(o.potential.stars, o.potential, 'chip-pot') : null) : null,
    o === undefined ? null : statRow(o),
  ];

  function slotChip$(g: LineGroup, ui: number, si: number): HTMLButtonElement {
    const slot = g.units[ui]!.slots[si]!;
    const o = byId().get(slot.playing);
    const ref: SlotRef = { group: g.key, unit: ui, slot: si };
    const on = picked?.kind === 'slot' && sameRef(picked.ref, ref);
    return h('button', {
      type: 'button', class: `chip${on ? ' picked' : ''}${slot.off ? ' off' : ''}${slot.lock !== '' && slot.lock === slot.playing ? ' locked' : ''}`,
      'aria-label': `${g.label}, ${g.units[ui]!.label}, ${slot.label}: ${o ? `${o.name}, ${ariaOf(o)}` : 'empty'}${slot.lock !== '' && slot.lock === slot.playing ? ', locked' : ''}`,
      'aria-pressed': on ? 'true' : 'false',
      'data-recall': o?.recall ? 'true' : null, 'aria-disabled': o?.recall ? 'true' : null,
      'data-group': g.key, 'data-unit': ui, 'data-slot': si, 'data-player': slot.playing, 'data-own': slot.own, 'data-lock': slot.lock,
    }, ...chipFace(o, '—', isLineGroup(g.key) && !expanded));
  }

  function trayChip$(g: LineGroup, o: LineOption): HTMLButtonElement {
    const on = picked?.kind === 'tray' && picked.group === g.key && picked.id === o.id;
    return h('button', {
      type: 'button', class: `chip tray-chip${o.scratched ? ' scratched' : ''}${on ? ' picked' : ''}`,
      'aria-label': `${o.name}, ${ariaOf(o)}${o.scratched ? ', scratched' : ''}, on the bench for ${g.label}`,
      'aria-pressed': on ? 'true' : 'false', 'data-tray': g.key, 'data-player': o.id,
    }, ...chipFace(o, o.id, false, o.scratched ? h('span', { class: 'chip-tag' }, 'Scratched') : null));
  }

  /** The lock mark beside a chip in a group the coach decides: pressed = locked; clicking toggles. */
  function lockButton(g: LineGroup, ui: number, si: number): HTMLButtonElement {
    const slot = g.units[ui]!.slots[si]!, locked = slot.lock !== '';
    const reserved = v.injured?.find(p => p.id === slot.lock);
    return h('button', {
      type: 'button', class: `lock${locked ? ' on' : ''}`, 'aria-label': `${locked ? 'Unlock' : 'Lock'}: ${g.units[ui]!.label} ${slot.label}`, 'aria-pressed': locked ? 'true' : 'false',
      title: reserved ? `Reserved for ${reserved.name}` : null,
      'data-lock-group': g.key, 'data-lock-unit': ui, 'data-lock-slot': si, disabled: !locked && (slot.playing === '' || byId().get(slot.playing)?.recall === true),
    }, h('span', { class: 'lock-mark', 'aria-hidden': 'true' }));
  }

  function groupPanel(g: LineGroup): HTMLElement {
    const box = h('input', { type: 'checkbox', checked: g.coach, 'data-coach': g.key, id: `coach-${g.key}` });
    box.addEventListener('change', () => {
      if (busy) { box.checked = g.coach; return; }
      const next: Own = JSON.parse(JSON.stringify(lineup.own)) as Own;
      // Taking a group over drops its locks (it is all the owner's); handing it back starts with none.
      const locks = Object.fromEntries(Object.entries(lineup.locks).filter(([k]) => !k.startsWith(`${g.key}:`)));
      next[g.key].coach = box.checked;
      // Taking a group over starts from the coach's current choice.
      if (!box.checked) next[g.key].units = g.units.map((u) => u.slots.map((s) => permanent(s.playing)));
      picked = null;
      const patch = patchOf(next, savedGoalie(), locks);
      if (box.checked && v.control === 'manual') patch.lineControl = 'shared';
      void send(patch, box.checked ? `${g.label}: coach` : `${g.label}: yours`);
    });
    const wings: Record<string, string> = { LW: 'Left wing', C: 'Centre', RW: 'Right wing' };
    const grid = h('div', { class: `slots slots-${g.key}` }, ...g.units.map((u, ui) => h('div', { class: 'unit' },
      h('span', { class: 'unit-label', title: u.label }, isLineGroup(g.key)
        ? String(ui + 1).padStart(2, '0') : u.label),
      ...u.slots.map((s, si) => h('div', { class: `slot${s.off ? ' off' : ''}` },
        h('span', { class: 'slot-pos' }, g.key === 'forwards'
          ? [h('span', { class: 'wing-label' }, wings[s.label] ?? s.label),
            h('span', { class: 'pos-code' }, s.label)] : s.label), h('div', { class: 'slot-body' }, slotChip$(g, ui, si), g.coach ? lockButton(g, ui, si) : null), s.off ? h('span', { class: 'oop' }, 'Out of position') : null)))));
    const opts = byId();
    const bench = trayIds(lineup, v, g.key).map((id) => opts.get(id)!);
    const tray = bench.length === 0 ? null : h('div', { class: `tray${isLineGroup(g.key) ? '' : ' tray-compact'}`, role: 'group', 'aria-label': `${g.label}: on the bench` }, ...bench.map((o) => trayChip$(g, o)));
    // The picked bench man's Scratch / Dress button, beside the tray.
    const pickedMan = picked?.kind === 'tray' && picked.group === g.key ? opts.get(picked.id) : undefined;
    const benchPanel = tray && isLineGroup(g.key)
      ? h('details', { class: 'line-bench', open: benches.has(g.key) || !!pickedMan },
          h('summary', null, 'Bench · ' + bench.length), tray, pickedMan ? scratchButton(pickedMan) : null)
      : null;
    return h('section', { class: `panel group${g.coach ? ' coach' : ''}`, 'data-group': g.key },
      h('div', { class: 'group-head' }, h('h2', null, g.label), h('label', { class: 'coach-toggle', for: `coach-${g.key}` }, box, ' Coach decides')),
      grid, benchPanel ?? tray, benchPanel || pickedMan === undefined ? null : scratchButton(pickedMan));
  }

  /** Sits the picked bench man out, or dresses him again: the client call, status message and refresh the roster's button had. */
  function scratchButton(o: LineOption, cls = 'tray-scratch'): HTMLButtonElement {
    const out = !o.scratched;
    return h('button', {
      type: 'button', class: `mini ${cls}`, 'data-scratch': o.id, 'aria-label': `${out ? 'Scratch' : 'Dress'} ${o.name} (${o.position})`,
      onclick: async (e: Event) => {
        if (busy) return;
        const btn = e.currentTarget as HTMLButtonElement;
        const focused = document.activeElement === btn;
        busy = true;
        btn.disabled = true;
        try {
          const res = await app.client.scratch(o.id, out);
          app.setSummary(res.summary);
          void autosave(res.summary);
          const short = shortBench(res.dressed);
          app.status((out
            ? `${o.name} (${o.position}) scratched.${res.freed.length > 0 ? ` His place (${res.freed.join(', ')}) is the coach's to fill.` : ''}`
            : `${o.name} (${o.position}) is available again.`) + (short === null ? '' : ` ${short}.`));
          // Refresh the cards in place to preserve focus on the action.
          try { v = await app.client.get({ kind: 'lines' }); }
          catch { if (body.isConnected) app.refresh(); return; }
          picked = null;
          alert.hidden = true;
          draw(focused ? btn : undefined);
        } catch (err) {
          app.status(`Not changed: ${(err as Error).message}`);
          btn.disabled = false;
          if (focused && document.activeElement === document.body) btn.focus();
        } finally { busy = false; }
      },
    }, out ? 'Scratch' : 'Dress');
  }

  function goaliePanel(): HTMLElement {
    const opts = byId();
    const starter = opts.get(v.goalie.starter), backup = v.goalie.backup ? opts.get(v.goalie.backup) : undefined;
    // The supplied backup belongs to the coach's rotation only.
    const role = (o: LineOption) => {
      if (o.scratched) return 'Scratched';
      if (o.id === (v.goalie.own ?? v.goalie.starter)) return 'Starter';
      if (v.goalie.own === null && o.id === v.goalie.backup) return 'Backup';
      return '';
    };
    const choose = (id: string | null, o: LineOption | undefined) => h('button', {
      type: 'button', class: `chip goalie-chip${id === null ? ' rotate' : ''}`, 'data-goalie': id ?? '', 'aria-pressed': v.goalie.own === id ? 'true' : 'false',
      'aria-label': o ? [o.name, role(o), ariaOf(o)].filter(Boolean).join(', ') : null,
      'aria-disabled': o?.scratched || o?.recall ? 'true' : null,
      onclick: (e: Event) => {
        // The delegated chip handler opens the profile. Don't also set a starter.
        if (busy || o?.scratched || o?.recall || (e.target as Element).closest('.chip-name[data-go]')) return;
        picked = null;
        void send({ goalie: id }, id === null ? 'Starter: coach rotates' : `Starter: ${o?.name ?? id}`);
      },
    }, id === null
      ? [h('span', { class: 'chip-row' }, h('span', { class: 'chip-name' }, 'Coach rotates')), h('span', { class: 'chip-style' }, `${starter?.name ?? '—'} starts${backup ? `, ${backup.name} one in ${v.goalie.backupEvery}` : ''}`)]
      : [...chipFace(o, id!, !expanded),
          o && role(o) ? h('span', { class: 'keeper-role' }, role(o)) : null]);
    // Sitting a goalie out or dressing him: only with a third goalie or a scratched one (two dressed goalies leave nothing to choose).
    const row = (o: LineOption) => {
      const chip = choose(o.id, o);
      if (o.scratched) chip.classList.add('scratched');
      return !o.recall && (v.goalies.length > 2 || o.scratched) ? h('div', { class: 'goalie-row' }, chip, scratchButton(o, 'goalie-scratch')) : chip;
    };
    return h('section', { class: 'panel group', 'data-group': 'goalie' }, h('h2', null, 'Goaltenders'),
      h('div', { class: 'goalies', role: 'group', 'aria-label': 'Starting goalie', style: `--goalie-count:${v.goalies.length}` },
        choose(null, undefined), ...v.goalies.map(row)));
  }

  function scratches(): HTMLElement {
    const out = [...v.skaters, ...v.goalies].filter((o) => o.scratched);
    return h('section', { class: 'scratch-list' },
      h('div', { class: 'group-head' }, h('h2', null, 'Scratches · ' + out.length), h('a', { href: '#/roster' }, 'Team ›')),
      ...out.map((o) => h('div', { class: 'scratch-row' },
        h('span', { class: 'scratch-player' }, portrait(o), playerLink(o.id, o.name)), h('span', { class: 'chip-meta' }, ...faceMeta(o)), statRow(o), scratchButton(o, 'dress'))));
  }

  function restoreFocus(a: HTMLElement): void {
    if (a.dataset.scratch !== undefined || a.matches('summary')) {
      const group = a.closest<HTMLElement>('section.group')?.dataset.group;
      const panel = body.querySelector(group ? `section[data-group="${group}"]` : '.scratch-list');
      const id = a.dataset.scratch;
      // Escape removes the bench action. A successful Dress can also remove a goalie action.
      const target = (id === undefined ? null : panel?.querySelector<HTMLElement>(`[data-scratch="${id}"]`)
        ?? panel?.querySelector<HTMLElement>(`[data-player="${id}"], [data-goalie="${id}"]`))
        ?? panel?.querySelector<HTMLElement>('summary')
        ?? panel?.querySelector<HTMLElement>('[data-coach], [data-scratch]')
        ?? switcher.querySelector<HTMLElement>('[aria-pressed=true]');
      target?.focus();
      return;
    }
    const key = a.dataset.coach !== undefined ? `[data-coach="${a.dataset.coach}"]`
      : a.dataset.lockSlot !== undefined ? `button.lock[data-lock-group="${a.dataset.lockGroup}"][data-lock-unit="${a.dataset.lockUnit}"][data-lock-slot="${a.dataset.lockSlot}"]`
      : a.dataset.slot !== undefined ? `.chip[data-group="${a.dataset.group}"][data-unit="${a.dataset.unit}"][data-slot="${a.dataset.slot}"]`
      : a.dataset.tray !== undefined ? `.chip[data-tray="${a.dataset.tray}"][data-player="${a.dataset.player ?? ''}"]`
      : a.dataset.goalie !== undefined ? `.chip[data-goalie="${a.dataset.goalie}"]` : a.id ? `#${a.id}` : null;
    const target = key === null ? null : body.querySelector<HTMLElement>(key);
    if (target) target.focus({ preventScroll: true });
    else if (isTray(a) && placement) {
      const slot = slotChip(placement);
      if (slot && slot.dataset.player === a.dataset.player && !slot.closest('[hidden]')) slot.focus();
    }
  }

  function rememberBenches(): void {
    for (const bench of body.querySelectorAll<HTMLDetailsElement>('details.line-bench')) {
      const group = bench.closest<HTMLElement>('section.group')!.dataset.group as LineGroupKey;
      if (bench.open) benches.add(group);
      else benches.delete(group);
    }
  }
  body.addEventListener('toggle', rememberBenches, true);

  let reportOpen = args[0] === 'injuries';
  function report(recalls: LineOption[]) {
    const out = v.injured ?? [];
    if (!out.length && !recalls.length) return null;
    const existing = body.querySelector<HTMLDetailsElement>('.medical-list');
    if (existing) reportOpen = existing.open;
    const caption = out.length ? out.length + ' injured' : 'Injury report';
    return h('details', { class: 'medical-list', open: reportOpen },
      h('summary', null, h('span', null, caption), recalls.length ? ' · ' + recalls.length + (recalls.length === 1 ? ' recall' : ' recalls') : null),
      ...out.map(p => medicalRow(p.id, p.name, p.medical, true)),
      ...recalls.map(p => h('div', { class: 'medical-row' }, playerLink(p.id, p.name, p.position),
        h('span', null, 'Emergency recall'), h('span', null, p.position))),
      injuryHistory());
  }

  function draw(disabledAction?: HTMLButtonElement): void {
    details.disabled = unitView !== 'even' && unitView !== 'all';
    body.classList.toggle('compact-lines', !expanded);
    lineup = lineupOf(v);
    // A save can finish before the browser dispatches a bench's toggle event.
    rememberBenches();
    visit.summary = app.summary;
    const groups = v.groups.map(groupPanel);
    const allCoach = v.groups.every((g) => g.coach) && v.goalie.own === null && Object.keys(lineup.locks).length === 0;
    control.value = v.control ?? (allCoach ? 'coach' : 'shared');
    reset.disabled = allCoach && control.value === 'coach';
    const notes = v.notes.length === 0 ? null : h('div', { class: 'note' }, h('b', null, 'For the next game the coach changed: '), h('ul', { class: 'plain' }, ...v.notes.map((n) => h('li', null, n))));
    // Disabling Scratch/Dress can blur it. If the user has moved on, follow their current focus.
    const active = document.activeElement;
    const focus = active instanceof HTMLElement && body.contains(active) ? active : active === document.body ? disabledAction : undefined;
    const recalls = [...v.skaters, ...v.goalies].filter(o => o.recall);
    const scratched = v.skaters.filter((o) => o.scratched);
    const even = h('div', { class: 'even-board', hidden: unitView !== 'even' && unitView !== 'all' },
      groups[0]!, groups[1]!, goaliePanel());
    const special = h('div', { class: unitView === 'all' ? 'lines-grid three' : 'unit-view' });
    for (const group of groups.slice(2)) {
      const visible = unitView === 'all' || unitView === group.dataset.group;
      special.append(h('div', { hidden: !visible }, group));
    }
    const results = side === 'stats' && (unitView === 'even' || unitView === 'all') ? fiveOnFive(v, phase) : null;
    if (results && body.querySelector<HTMLDetailsElement>('details.unit-results')?.open) results.open = true;
    body.replaceChildren(
      notes ?? '',
      report(recalls) ?? '',
      ...v.skaters.flatMap(p => p.roleStatus ? [roleLink(p, true)!] : []),
      unitView === 'scratches' ? scratches() : scratched.length === 0 ? '' : h('p', { class: 'small' }, h('b', null, 'Scratched: '), ...scratched.flatMap((o, i) => [i > 0 ? ', ' : '', playerLink(o.id, o.name, o.position)])),
      even, special, results ?? '');
    if (focus) restoreFocus(focus);
  }

  // Swipe: a quick sideways flick anywhere on the lines area flips the side. Not during or after a chip drag or a hold.
  let swipeFrom: Touch | null = null, dragged = false;
  body.addEventListener('touchstart', (e) => {
    dragged = false;
    const t = e.touches[0];
    // A touch that starts at the left edge is the page's swipe back, not a flick of the lines.
    swipeFrom = e.touches.length === 1 && t !== undefined && t.clientX > 24 ? { x: t.clientX, y: t.clientY, t: e.timeStamp } : null;
  }, { passive: true });
  body.addEventListener('touchend', (e) => {
    const from = swipeFrom, t = e.changedTouches[0];
    swipeFrom = null;
    if (from === null || t === undefined || dragged) return;
    const end: Touch = { x: t.clientX, y: t.clientY, t: e.timeStamp };
    if (end.t - from.t >= HOLD_MS || swipeOf(from, end) === null) return;
    // The flick is not a click on the chip it ends on.
    ignoreClick = true;
    setTimeout(() => { ignoreClick = false; }, 400);
    if (e.cancelable) e.preventDefault();
    setSide(side === 'stats' ? 'contract' : 'stats');
  });
  body.addEventListener('touchcancel', () => { swipeFrom = null; });

  // Click (and Enter or Space on a focused chip, which the browser turns into a click).
  let ignoreClick = false;
  body.addEventListener('click', (e) => {
    const chip = (e.target as Element).closest<HTMLElement>('.chip');
    if (chip === null || ignoreClick) return;
    // A man's name opens his page, unless a chip is picked up: then the click puts it down here, as anywhere else on the chip.
    const name = (e.target as Element).closest<HTMLElement>('.chip-name[data-go]');
    if (name !== null && (picked === null || chip.hasAttribute('data-goalie'))) { location.hash = playerHref(name.dataset.go!); return; }
    if (busy || (chip as HTMLButtonElement).disabled) return;
    click(chip);
  });
  // The lock mark: lock the man the slot shows, or give the slot back to the coach.
  body.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('button.lock');
    if (b === null || busy || b.disabled) return;
    const r: SlotRef = { group: b.dataset.lockGroup as LineGroupKey, unit: Number(b.dataset.lockUnit), slot: Number(b.dataset.lockSlot) };
    picked = null;
    const m = b.getAttribute('aria-pressed') === 'true' ? unlockSlot(lineup, r) : lockSlot(lineup, r);
    if (m === null) return;
    draw();
    void send(patchOf(m.own, savedGoalie(), m.locks), b.getAttribute('aria-pressed') === 'true' ? `${slotName(r)}: coach` : `${slotName(r)}: locked`);
  });
  body.addEventListener('contextmenu', (e) => { if ((e.target as Element).closest('.chip') !== null) e.preventDefault(); });
  // Escape puts the picked one down.
  const onKey = (e: KeyboardEvent) => {
    if (!body.isConnected) { document.removeEventListener('keydown', onKey); return; }
    if (e.key === 'Escape' && picked !== null) { picked = null; draw(); }
  };
  document.addEventListener('keydown', onKey);
  // Leaving the page takes the listener with it.
  const onLeave = () => { document.removeEventListener('keydown', onKey); window.removeEventListener('hashchange', onLeave); };
  window.addEventListener('hashchange', onLeave);

  // Drag: pointer events, so a mouse and a finger do the same. A mouse drags after a few pixels; a finger after a short
  // hold (a swipe before that is the page scrolling). While a chip is dragged the page does not scroll.
  body.addEventListener('pointerdown', (e) => {
    const chip = (e.target as Element).closest<HTMLButtonElement>('.chip');
    if (chip === null || busy || chip.dataset.recall || chip.disabled || (!isSlot(chip) && !isTray(chip))) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const touch = e.pointerType !== 'mouse';
    // No text is selected from the first press, before the drag has begun.
    if (!touch) document.body.classList.add('chip-down');
    const st = { x: e.clientX, y: e.clientY, started: false, ghost: null as HTMLElement | null, over: null as HTMLElement | null, timer: 0, cardTimer: 0 };
    const targetAt = (x: number, y: number): HTMLElement | null => {
      const t = document.elementFromPoint(x, y)?.closest<HTMLElement>('.chip[data-slot]') ?? null;
      return t !== null && !(t as HTMLButtonElement).disabled && t !== chip && (isTray(chip) ? together(chip.dataset.tray as LineGroupKey, t.dataset.group as LineGroupKey) : together(chip.dataset.group as LineGroupKey, t.dataset.group as LineGroupKey)) ? t : null;
    };
    const begin = () => {
      st.started = true;
      dragged = true;
      chip.classList.add('dragging');
      document.body.classList.add('chip-dragging');
      const r = chip.getBoundingClientRect();
      st.ghost = chip.cloneNode(true) as HTMLElement;
      st.ghost.classList.add('chip-ghost');
      st.ghost.style.width = `${r.width}px`;
      document.body.append(st.ghost);
      track(st.x, st.y);
    };
    const track = (x: number, y: number) => {
      if (st.ghost !== null) st.ghost.style.transform = `translate(${x + 8}px, ${y + 8}px)`;
      const t = targetAt(x, y);
      if (t !== st.over) { st.over?.classList.remove('drop'); t?.classList.add('drop'); st.over = t; }
    };
    const stop = () => {
      window.clearTimeout(st.timer);
      window.clearTimeout(st.cardTimer);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('touchmove', onTouchMove);
      st.over?.classList.remove('drop');
      st.ghost?.remove();
      chip.classList.remove('dragging');
      document.body.classList.remove('chip-dragging', 'chip-down');
    };
    const onMove = (m: PointerEvent) => {
      if (m.pointerId !== e.pointerId) return;
      st.x = m.clientX; st.y = m.clientY;
      if (!st.started) {
        const far = Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY);
        if (!touch && far > DRAG_PX) begin();
        else if (touch && far > TOUCH_SLOP_PX) stop();
        else return;
      }
      // A drag that has left the slop is not a hold: no card for this press.
      if (touch && Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) > TOUCH_SLOP_PX) window.clearTimeout(st.cardTimer);
      if (st.started) track(m.clientX, m.clientY);
    };
    const onUp = (u: PointerEvent) => {
      if (u.pointerId !== e.pointerId) return;
      const was = st.started, over = targetAt(u.clientX, u.clientY);
      stop();
      if (!was) return;
      // The click that follows a drag is not a click.
      ignoreClick = true;
      setTimeout(() => { ignoreClick = false; }, 0);
      if (over === null || !move(chip, over)) { picked = null; draw(); }
    };
    const onCancel = (c: PointerEvent) => { if (c.pointerId === e.pointerId) stop(); };
    const onTouchMove = (t: TouchEvent) => { if (st.started && t.cancelable) t.preventDefault(); };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    if (touch) {
      window.addEventListener('touchmove', onTouchMove, { passive: false });
      st.timer = window.setTimeout(begin, HOLD_MS);
      // A man's chip held still: put the chip down where it was (nothing swapped) and let the card show.
      if (chip.dataset.player) st.cardTimer = window.setTimeout(() => {
        stop();
        // The lift is not a tap on the chip, whether or not the card gets drawn: no click for 400 ms after the finger goes up.
        ignoreClick = true;
        const release = () => {
          window.removeEventListener('pointerup', release);
          window.removeEventListener('pointercancel', release);
          window.setTimeout(() => { ignoreClick = false; }, 400);
        };
        window.addEventListener('pointerup', release);
        window.addEventListener('pointercancel', release);
        chip.dispatchEvent(new CustomEvent(CHIP_HOLD, { bubbles: true, detail: { x: st.x, y: st.y } }));
      }, TOUCH_CARD_MS);
    }
  });
  draw();
}
