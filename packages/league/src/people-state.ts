/** What the save keeps of the GM's dealings with his own people (`talk.people`). The words are in the messages; what a man remembers of the GM is in `talk.memory`. */
import type { Topic } from './people-read';
import { TUNING } from './tuning';

/** Something the GM said he would do. `lineup`: in the next game. `ice`: more of it over ten games. `stay`: not traded this season. `help`: a player before the deadline. `move`: a trade found for him. `deal`: signed again before he is free to leave. `pp`, `pk`, `line`, `net`: the power play, the penalty kill, a line (or pair) up, more starts, over ten games. */
export type PromiseKind = 'lineup' | 'ice' | 'stay' | 'help' | 'move' | 'deal' | 'pp' | 'pk' | 'line' | 'net';
export type ManPromise = {
  id: string; name: string; kind: PromiseKind; date: string; /** The team's games played when it was said. */ at: number; season: string;
  /** `ice`: his minutes a night when it was said; `line`: his line; `net`: his starts in the ten games before. */
  from?: number;
  /** `pp`, `pk`, `line`: the games since in which he had it. */
  had?: number;
  /** The coach has been told. */
  told?: true;
  outcome?: 'kept' | 'broke' | 'off'; settled?: string;
  /** The message it was said in. */
  msg?: number;
};
/** Something learned about a man: a mark and a few words, who said it, and when. */
export type Known = { key: string; label: string; tone: 'good' | 'bad' | 'even'; by: string; date: string };
/** What the coach agreed to do with a man: from the team's games played when it was said, for so many more. */
export type Plan = { id: string; kind: 'up' | 'down' | 'in' | 'out' | 'pp' | 'pk'; at: number; season: string; games: number };
/** A talk going on: what it is about (`man`: the player the coach is being asked about), the day of the last word, how many times it has gone back and forth, and the message he came in with. */
export type Open = { topic: string; date: string; turns: number; knock?: number; man?: string };
export type PeopleState = {
  promises: ManPromise[]; known: Record<string, Known[]>; plans: Plan[]; open: Record<string, Open>;
  /** Since when a man has been unhappy, and when he asked out. */
  low: Record<string, { since: string; asked?: string }>;
  /** The assistant goes round the room on his own. */
  auto: boolean;
  /** When each man last came to the GM. */
  came: { id: string; date: string; topic: Topic | 'request' }[];
};
export const emptyPeople = (): PeopleState => ({ promises: [], known: {}, plans: [], open: {}, low: {}, auto: true, came: [] });

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const str = (x: unknown): x is string => typeof x === 'string' && x !== '';
const day = (x: unknown): x is string => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x);

/** From a save: rows that are not whole are left out, and the lists are cut to their caps. */
export function peopleFromSaved(x: unknown): PeopleState {
  if (!isObj(x)) throw new Error('damaged save: talk has invalid people');
  const list = <T>(v: unknown, ok: (r: Record<string, unknown>) => boolean): T[] => (Array.isArray(v) ? v.filter((r) => isObj(r) && ok(r)) as T[] : []);
  const table = <T>(v: unknown, ok: (r: Record<string, unknown>) => boolean): Record<string, T> => Object.fromEntries(Object.entries(isObj(v) ? v : {}).filter(([, r]) => isObj(r) && ok(r))) as Record<string, T>;
  return {
    promises: list<ManPromise>(x.promises, (r) => str(r.id) && str(r.name) && str(r.kind) && day(r.date) && Number.isInteger(r.at) && str(r.season)).slice(-TUNING.people.promises),
    known: Object.fromEntries(Object.entries(isObj(x.known) ? x.known : {}).map(([id, v]) => [id, list<Known>(v, (r) => str(r.key) && str(r.label) && str(r.by) && day(r.date) && str(r.tone)).slice(-TUNING.people.known)])),
    plans: list<Plan>(x.plans, (r) => str(r.id) && str(r.kind) && Number.isInteger(r.at) && Number.isInteger(r.games) && str(r.season)).slice(-20),
    open: table<Open>(x.open, (r) => str(r.topic) && day(r.date) && Number.isInteger(r.turns)),
    low: table(x.low, (r) => day(r.since)),
    auto: x.auto !== false,
    came: list<PeopleState['came'][number]>(x.came, (r) => str(r.id) && day(r.date) && str(r.topic)).slice(-40),
  };
}
