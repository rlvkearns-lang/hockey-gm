/**
 * The page's side of the worker: one request at a time is not required (each has an id), progress goes to the caller's
 * callback, and errors come back as rejected promises with the worker's message. The worker is inlined into the page
 * (`?worker&inline`: it starts from a blob, so the single HTML file needs no other file).
 */
import type { SimStop, ClubPatch } from '@hockey/league';
import SimWorker from './worker?worker&inline';
import type { FromWorker, Request, SimReply, Summary, ViewRequest, Views } from './protocol';

type Pending = { resolve: (v: unknown) => void; reject: (e: Error) => void; progress?: (done: number, total: number) => void };

export class Client {
  private worker: Worker;
  private next = 1;
  private pending = new Map<number, Pending>();

  constructor(worker?: Worker) {
    this.worker = worker ?? new SimWorker();
    this.worker.addEventListener('message', (e: MessageEvent<FromWorker>) => {
      const m = e.data;
      const p = this.pending.get(m.id);
      if (p === undefined) return;
      if (m.type === 'progress') { p.progress?.(m.done, m.total); return; }
      this.pending.delete(m.id);
      if (m.ok) p.resolve(m.data); else p.reject(new Error(m.error));
    });
    this.worker.addEventListener('error', (e) => {
      const err = new Error(`the simulation worker failed: ${e.message || 'it could not start'}`);
      for (const p of this.pending.values()) p.reject(err);
      this.pending.clear();
    });
  }

  private send<T>(req: Request, progress?: (done: number, total: number) => void): Promise<T> {
    const id = this.next++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject, progress });
      this.worker.postMessage({ ...req, id });
    });
  }

  newGame(club: string, seed: number): Promise<Summary> { return this.send({ type: 'new', club, seed }); }
  load(json: string): Promise<Summary> { return this.send({ type: 'load', json }); }
  sim(stop: SimStop, progress?: (done: number, total: number) => void): Promise<SimReply> { return this.send({ type: 'sim', stop }, progress); }
  setClub(club: string, patch: ClubPatch): Promise<Summary> { return this.send({ type: 'setClub', club, patch }); }
  get<K extends ViewRequest['kind']>(view: Extract<ViewRequest, { kind: K }>): Promise<Views[K]> { return this.send({ type: 'get', view }); }
}

let shared: Client | null = null;
/** The page's one client (the worker starts on first use). */
export function client(): Client {
  if (shared === null) shared = new Client();
  return shared;
}
