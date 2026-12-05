import type { ContactAmounts, ContactRecord, GameEvent, PlayerDef } from '@hockey/engine';

const ORDINAL = ['', '1st', '2nd', '3rd'];

export const clockText = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** For example `18:27 1st`; `clock` is the seconds left in the period. */
export const whenText = (e: Pick<GameEvent, 'clock' | 'period'>): string => `${clockText(e.clock)} ${ORDINAL[e.period] ?? `P${e.period}`}`;

export type EventKind = 'pass' | 'lineChange' | 'goal' | 'other';
export const kindOf = (e: GameEvent): EventKind => (e.type === 'pass' || e.type === 'lineChange' || e.type === 'goal' ? e.type : 'other');

/** Bookkeeping events for a viewer's animation and director, not lines for people to read. A `contact` is listed only when a man fell or the puck came loose; the rings and lines show the rest. */
const NOT_LISTED: readonly GameEvent['type'][] = ['release', 'contestStart', 'contestEnd', 'engagement', 'contact'];
export const listed = (e: GameEvent): boolean => (e.type === 'contact' ? e.detail.fellA || e.detail.fellB || e.detail.puckLoose : !NOT_LISTED.includes(e.type));

const TAKEAWAY_HOW = { poke: 'with a poke check', battle: 'in a battle', contact: 'after knocking it off him' } as const;
const TURNOVER_HOW = {
  hit: 'with a hit', poke: 'with a poke check', pokeLoose: 'knocking it loose with a poke check', battle: 'in a battle',
  battleLoose: 'in a battle, the puck squirting loose', intercepted: 'by intercepting a pass', deflected: 'by deflecting a pass',
  contact: 'knocking it off his stick in a contact',
} as const;
const BATTLE_HOW = { protect: 'He kept the puck', pinned: 'He pinned him on the boards', stick: 'He won it with his stick', scramble: 'In the scramble', support: 'His teammate came to help', netFront: '' } as const;
const HIT_DEGREE = { knockdown: ' and put him down', stagger: ' and staggered him', bump: ' (a bump)' } as const;
const ENGAGE_HOW = { heldPosition: 'held his spot', foughtThrough: 'fought through', spunOff: 'spun off', released: 'they came apart', contest: 'it became a battle', whistle: 'the whistle went' } as const;
/** What a lineChange changed (penalties round: a deployment for the situation, or a special-teams unit). */
const UNIT_TEXT = { forwards: 'forward line', defence: 'defence pair', lines: 'to its lines', powerPlay: 'power-play unit', penaltyKill: 'penalty-kill unit', overtime: 'overtime trio' } as const;
const OUT_WHERE = { glass: 'over the glass', netting: 'into the netting', bench: 'into a bench' } as const;
const CALL_TEXT = {
  tripping: 'tripping', hooking: 'hooking', slashing: 'slashing', highSticking: 'high-sticking', holding: 'holding', interference: 'interference',
  roughing: 'roughing', boarding: 'boarding', crossChecking: 'cross-checking', delayOfGame: 'delay of game',
} as const;
const SAVE_HOW = { pad: 'with the pad', glove: 'with the glove', blocker: 'with the blocker', butterfly: 'in the butterfly' } as const;

/** What a contact did to one man, in order: put down, spun, knocked off line, staggered, winded, lost the puck. */
function effectsOf(fell: boolean, x: ContactAmounts, lostPuck: boolean): string[] {
  const out: string[] = [];
  if (fell) out.push('put down');
  if (Math.abs(x.turn) >= 2) out.push('spun');
  if (Math.hypot(x.dvx, x.dvy) >= 2) out.push('knocked off line');
  if (x.bal >= 0.35 && !fell) out.push('staggered'); // a man put down is not also said to stagger
  if (x.wind >= 0.2) out.push('winded');
  if (lostPuck) out.push('lost the puck');
  return out;
}

/** Who carried the puck in a contact: only a carrier has grip to lose, else the man who fell, else nobody known. */
function carrierOf(c: ContactRecord): 'a' | 'b' | null {
  if (!c.puckLoose) return null;
  if (c.amountsA.grip > 0 && c.amountsB.grip <= 0) return 'a';
  if (c.amountsB.grip > 0 && c.amountsA.grip <= 0) return 'b';
  if (c.fellA !== c.fellB) return c.fellA ? 'a' : 'b';
  return null;
}

/** A contact in plain words, for example "Carver ran into Ingram: Ingram spun, lost the puck" or "Carver and Ingram came together: Ingram put down, winded". */
export function contactWords(c: ContactRecord, name: (id: string) => string): string {
  const car = carrierOf(c);
  const men = [
    { id: c.a, bal: c.amountsA.bal, fx: effectsOf(c.fellA, c.amountsA, car === 'a') },
    { id: c.b, bal: c.amountsB.bal, fx: effectsOf(c.fellB, c.amountsB, car === 'b') },
  ].sort((x, y) => y.bal - x.bal);
  const parts = men.filter((m) => m.fx.length > 0).map((m) => `${name(m.id)} ${m.fx.join(', ')}`);
  if (c.puckLoose && car === null) parts.push('the puck came loose');
  const head = c.driver === null ? `${name(c.a)} and ${name(c.b)} came together` : `${name(c.driver)} ran into ${name(c.driver === c.a ? c.b : c.a)}`;
  return parts.length === 0 ? head : `${head}: ${parts.join('; ')}`;
}

const metres = (d: number): string => ` from ${d.toFixed(1)} m`;

/** One plain-English line for an event, for people who do not read code (null for bookkeeping events; see `listed`). */
export function describe(e: GameEvent, defs: Map<string, PlayerDef>, abbr: Record<'home' | 'away', string>): string | null {
  const name = (id: string | null): string => (id === null ? 'someone' : defs.get(id)?.name ?? id);
  const me = `${name(e.playerId)}${e.side === null ? '' : ` (${abbr[e.side]})`}`;
  const other = name(e.otherId);
  const body = ((): string | null => {
    switch (e.type) {
      case 'faceoff': return `Faceoff: ${me} won the draw against ${other}`;
      case 'pass': return e.detail.kind === 'dump' ? `${me} dumped the puck in` : `${me} passed to ${other}`;
      case 'shot': return `Shot: ${me}${metres(e.detail.distance)}`;
      case 'save': return `Save: ${me} stopped ${other}'s shot ${SAVE_HOW[e.detail.pose]}`;
      case 'stop': return `${me} stopped the puck ${SAVE_HOW[e.detail.pose]} (${other} had let it go; no shot)`;
      case 'goal': {
        const assists = e.assistIds.length === 0 ? 'unassisted' : `assisted by ${e.assistIds.map(name).join(' and ')}`;
        return `GOAL! ${me} scores${metres(e.detail.distance)}, ${assists}`;
      }
      case 'miss': return `Shot wide: ${me}${metres(e.detail.distance)}`;
      case 'post': return `${me} hit the post`;
      case 'block': return `${me} blocked ${other}'s shot`;
      case 'tip': return `Tip: ${me} deflected ${other}'s shot`;
      case 'hit': {
        const line = e.detail.result === 'absorbed' ? `Hit: ${other} took a hit from ${me} and stayed on his feet`
          : e.detail.result === 'bounced' ? `Hit: ${me} bounced off ${other}` : `Hit: ${me} hit ${other}${HIT_DEGREE[e.detail.degree ?? 'knockdown']}`;
        const c = e.detail.contact;
        if (c === undefined) return line;
        // What the contact did: the man hit first (without his name), then the hitter if he too was shaken.
        const fx = (id: string | null): string[] => (c.a === id ? effectsOf(c.fellA, c.amountsA, carrierOf(c) === 'a') : c.b === id ? effectsOf(c.fellB, c.amountsB, carrierOf(c) === 'b') : []);
        const hit = fx(e.otherId), hitter = fx(e.playerId);
        const words = [hit.join(', '), hitter.length > 0 ? `${name(e.playerId)} ${hitter.join(', ')}` : ''].filter((w) => w !== '').join('; ');
        return words === '' ? line : `${line}: ${words}`;
      }
      case 'turnover': return `Turnover: ${me} won the puck off ${other} ${TURNOVER_HOW[e.detail.how]}`;
      case 'takeaway': return `Takeaway: ${me} took the puck from ${other} ${TAKEAWAY_HOW[e.detail.how]}`;
      case 'giveaway': return `Giveaway: ${me} lost the puck (${other} picked off his pass)`;
      case 'engagement': {
        const pair = `${name(e.detail.a)} and ${name(e.detail.b)}`;
        const how = ENGAGE_HOW[e.detail.result];
        return e.playerId === null ? `${pair} battled for position (${e.detail.kind}): ${how}` : `${me} had inside position on ${other} (${e.detail.kind}): ${how}`;
      }
      case 'battle': {
        const kind = e.detail.how === 'netFront' ? 'Net-front battle' : 'Board battle';
        const how = BATTLE_HOW[e.detail.how];
        return `${kind}: ${me} beat ${other}${how ? '. ' + how : ''}`;
      }
      case 'offside': return `Offside: ${me}`;
      case 'icing': return `Icing: ${me}`;
      case 'outOfPlay': return `Whistle: the puck went ${OUT_WHERE[e.detail.where]} (last played by ${me})`;
      case 'penalty': {
        const mins = e.detail.minutes === 4 ? 'double minor' : 'two minutes';
        return `Penalty: ${me}, ${mins} for ${CALL_TEXT[e.detail.call]}${e.detail.victim === null ? '' : ` on ${other}`}`;
      }
      case 'penaltyEnd': return e.detail.reason === 'goal' ? `${me} is out of the box: the power-play goal ends his penalty` : `${me} is out of the box`;
      case 'freeze': return e.detail.cause === 'trapped'
        ? `Whistle: the puck was trapped along the boards between ${name(e.playerId)} and ${other}`
        : `Whistle: ${me} covered the puck`;
      case 'lineChange': return `${e.side === null ? '' : abbr[e.side]} changed ${UNIT_TEXT[e.detail.unit]}`;
      case 'periodEnd': return `End of period ${e.detail.period}`;
      case 'contact': return listed(e) ? contactWords(e.detail, name as (id: string) => string) : null;
      case 'release': case 'contestStart': case 'contestEnd': return null;
    }
  })();
  return body === null ? null : `${whenText(e)} — ${body}`;
}
