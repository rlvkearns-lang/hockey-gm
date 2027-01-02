/**
 * The page's side of the league engine. Normally the engine runs in a Web Worker (see main.ts for how the worker is
 * made); requests carry ids, progress goes to the caller's callback, errors come back as rejected promises.
 *
 * When no worker can start (the constructor throws, the worker errors or stays silent before its first reply, as a
 * strict content policy or a sandboxed frame can make it), the client falls back to running the same handler on the
 * main thread: it loads the worker module (`./worker`, the only other place `simulateQuick` is reached from) with a
 * dynamic import and replays the requests still waiting. The page then pauses while it sims, and says so.
 */
import type { CompsFile } from '@hockey/data';
import type { Asset, LeagueRules, Terms, CareersFile, ClubPatch, Deal, LeagueFile, PicksFile, ProspectsFile, RecordsFile, SimStop } from '@hockey/league';
import type { Focus } from '@hockey/league';
import type { InterviewVoice } from '@hockey/league';
import { canSpeak, speak, withVoiceTime, type PrivateLine } from './people-voice';
import { forgetTradeDraft } from './trade-draft';
import type { Said } from '@hockey/league';
import type { ClauseView, FrontReply, TalkAiReply, TalkReply, AutoScoutReply, SaidAiReply, DraftReply, FromWorker, MarketReply, Request, ScratchReply, SendScoutReply, LookReply, SimReply, StarReply, Summary, ToWorker, TradeReply, ViewRequest, Views } from './protocol';

type Pending = { req: ToWorker; resolve: (v: unknown) => void; reject: (e: Error) => void; progress?: (done: number, total: number) => void };
export type Mode = 'starting' | 'worker' | 'local';
export type ClientOptions = {
  file: LeagueFile;
  /** The real careers (packages/data/careers.json); handed over with the league file. */
  careers?: CareersFile;
  /** The real draft (packages/data/prospects.json); handed over with the league file. */
  prospects?: ProspectsFile;
  /** The real records (packages/data/records.json); handed over with the league file. */
  records?: RecordsFile;
  /** The past players for comps (packages/data/comps.json); handed over with the league file, held by the worker, never in a save. */
  comps?: CompsFile;
  /** The traded picks of the next three drafts (packages/data/picks.json); handed over with the league file. */
  picks?: PicksFile;
  /** Makes the worker; may throw. Absent: run on the main thread from the start. */
  makeWorker?: () => Worker;
  /** How long the worker may stay silent after start before the fallback takes over. */
  startTimeoutMs?: number;
  /** Told once when the fallback takes over, with the reason. */
  onFallback?: (why: string) => void;
  /** Told once when the worker dies after it has started (the page can only be reloaded then). */
  onDead?: (why: string) => void;
  /** A new game began or a save was loaded (the page forgets what it had chosen in the old one). */
  onGame?: () => void;
  onVoice?: () => void;
  /** A new game or a load has been sent / has settled (its reply came or it failed): the page holds what runs by the clock meanwhile. */
  onGameSent?: () => void;
  onGameEnd?: () => void;
};

export class Client {
  mode: Mode = 'starting';
  private worker: Worker | null = null;
  private local: ((m: ToWorker) => void) | null = null;
  private next = 1;
  private career = 0;
  private voiceSession = new AbortController();
  private writing = new Map<string, Promise<boolean>>();
  private pending = new Map<number, Pending>();
  private heard = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private falling: Promise<void> | null = null;
  /** Set when the worker died after it started: every request is refused with it. */
  private dead: Error | null = null;

  constructor(private opts: ClientOptions) {
    if (opts.makeWorker === undefined) void this.fallBack('no worker was asked for');
    else {
      try {
        const w = opts.makeWorker();
        this.worker = w;
        w.addEventListener('message', (e: MessageEvent<FromWorker>) => {
          if (!this.heard) { this.heard = true; this.mode = 'worker'; clearTimeout(this.timer); }
          this.deliver(e.data);
        });
        w.addEventListener('error', (e) => {
          e.preventDefault?.();
          if (!this.heard) { void this.fallBack(`the worker failed to start (${e.message || 'error'})`); return; }
          const err = new Error(`the simulation worker failed: ${e.message || 'unknown error'}`);
          this.dead = err;
          try { w.terminate(); } catch { /* ignore */ }
          this.worker = null;
          for (const p of this.pending.values()) p.reject(err);
          this.pending.clear();
          this.opts.onDead?.(err.message);
        });
        this.timer = setTimeout(() => { if (!this.heard) void this.fallBack('the worker did not answer'); }, opts.startTimeoutMs ?? 6000);
      } catch (e) {
        void this.fallBack(`the worker could not be created (${(e as Error).message})`);
      }
    }
    void this.send({ type: 'init', file: opts.file, ...(opts.careers === undefined ? {} : { careers: opts.careers }), ...(opts.prospects === undefined ? {} : { prospects: opts.prospects }), ...(opts.records === undefined ? {} : { records: opts.records }), ...(opts.comps === undefined ? {} : { comps: opts.comps }), ...(opts.picks === undefined ? {} : { picks: opts.picks }) });
  }

  private deliver(m: FromWorker): void {
    const p = this.pending.get(m.id);
    if (p === undefined) return;
    if (m.type === 'progress') { p.progress?.(m.done, m.total); return; }
    this.pending.delete(m.id);
    if (m.ok) p.resolve(m.data); else p.reject(new Error(m.error));
  }

  private fallBack(why: string): Promise<void> {
    if (this.falling !== null) return this.falling;
    clearTimeout(this.timer);
    try { this.worker?.terminate(); } catch { /* ignore */ }
    this.worker = null;
    this.falling = (async () => {
      const { createHandler } = await import('./worker');
      const handler = createHandler(undefined, this.opts.file, this.opts.careers, this.opts.records, this.opts.prospects, this.opts.comps, this.opts.picks);
      // Each request runs on a later task, so the page can paint the status line first.
      this.local = (m) => { setTimeout(() => handler.handle(m, (r) => this.deliver(r)), 0); };
      this.mode = 'local';
      this.opts.onFallback?.(why);
      for (const p of [...this.pending.values()].sort((a, b) => a.req.id - b.req.id)) this.local(p.req);
    })();
    return this.falling;
  }

  private send<T>(req: Request, progress?: (done: number, total: number) => void): Promise<T> {
    const id = this.next++;
    const msg = { ...req, id } as ToWorker;
    if (this.dead !== null) return Promise.reject(this.dead);
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { req: msg, resolve: resolve as (v: unknown) => void, reject, progress });
      if (this.local !== null) this.local(msg);
      else if (this.worker !== null) this.worker.postMessage(msg);
      // Otherwise the fallback is loading and replays it.
    });
  }

  private game(req: Request): Promise<Summary> {
    this.career++;
    // Discard pending permission, writing and verification work together.
    // A late first draft must not send the old record again from another save.
    this.voiceSession.abort();
    this.voiceSession = new AbortController();
    this.writing.clear();
    this.opts.onGameSent?.();
    forgetTradeDraft(); // a new game or a load: the deal the GM was building belonged to the one before
    return this.send<Summary>(req).then((s) => { this.opts.onGame?.(); return s; }).finally(() => { this.opts.onGameEnd?.(); });
  }
  newGame(club: string, seed: number, keep = false, injuries = false, rules?: LeagueRules): Promise<Summary> { return this.game({ type: 'new', club, seed, keep, injuries, ...(rules === undefined ? {} : { rules }) }); }
  /** Settings: the rules of this league from now on. */
  rules(change: LeagueRules): Promise<Summary> { return this.send({ type: 'rules', change }); }
  load(json: string): Promise<Summary> { return this.game({ type: 'load', json }); }
  sim(stop: SimStop, progress?: (done: number, total: number) => void): Promise<SimReply> { return this.send({ type: 'sim', stop, archiveSpecialTeams: true }, progress); }
  nextSeason(): Promise<Summary> { return this.send({ type: 'nextSeason' }); }
  setClub(club: string, patch: ClubPatch): Promise<Summary> { return this.send({ type: 'setClub', club, patch }); }
  scratch(player: string, scratched: boolean): Promise<ScratchReply> { return this.send({ type: 'scratch', player, scratched }); }
  reviewFilm(player: string, key: string): Promise<Summary> { return this.send({ type: 'reviewFilm', player, key }); }
  askFilm(player: string, key: string): Promise<Summary> { return this.send({ type: 'askFilm', player, key }); }
  askCoach(player: string, key: string): Promise<Summary> { return this.send({ type: 'askCoach', player, key }); }
  promiseRole(player: string, key: string): Promise<void> { return this.send({ type: 'promiseRole', player, key }); }
  startDraft(): Promise<Summary> { return this.send({ type: 'startDraft' }); }
  async interview(prospect: string, key: string, check = false): Promise<Views['prospectPanel']> {
    const career = this.career;
    if (!check && canSpeak()) {
      const turn = await this.send<InterviewVoice | undefined>({ type: 'interviewVoice', prospect, key });
      if (career !== this.career) throw new Error('Game changed');
      if (turn) {
        // Don't record the question twice. Check for a recycled answer before
        // the one authoritative interview turn, within the original deadline.
        const text = await withVoiceTime(signal => speak(turn.facts, signal, async draft => {
          const repeated = await this.send<boolean>({ type: 'interviewRepeat', prospect, key, k: turn.k, text: draft });
          return repeated ? 'repeat' : 'keep';
        }), this.voiceSession.signal);
        if (career !== this.career) throw new Error('Game changed');
        // Even a fallback belongs to the original moment. A stale follow-up
        // must not become a new interview on a later day.
        return this.send({ type: 'interview', prospect, key, generated: { k: turn.k, text: text ?? '' } });
      }
    }
    return this.send({ type: 'interview', prospect, key, check });
  }
  star(prospect: string): Promise<StarReply> { return this.send({ type: 'star', prospect }); }
  sendScout(prospect: string, focus?: Focus): Promise<SendScoutReply> { return this.send({ type: 'sendScout', prospect, ...(focus === undefined ? {} : { focus }) }); }
  setSendFocus(prospect: string, focus: Focus | null): Promise<SendScoutReply> { return this.send({ type: 'setSendFocus', prospect, focus }); }
  look(prospect: string): Promise<LookReply> { return this.send({ type: 'look', prospect }); }
  cancelSend(prospect: string): Promise<SendScoutReply> { return this.send({ type: 'cancelSend', prospect }); }
  autoScout(on: boolean): Promise<AutoScoutReply> { return this.send({ type: 'autoScout', on }); }
  saidAi(id: string, k: string, text: string): Promise<SaidAiReply> { return this.send({ type: 'saidAi', prospect: id, k, text }); }
  inboxRead(ids: string[], all?: true): Promise<TalkReply> { return this.send({ type: 'inboxRead', ids, ...(all ? { all } : {}) }); }
  front(key: string, head: string, deck: string): Promise<FrontReply> { return this.send({ type: 'front', key, head, deck }); }
  talkRead(who: string): Promise<TalkReply> { return this.send({ type: 'talkRead', who }); }
  talkHeard(ids: number[]): Promise<TalkReply> { return this.send({ type: 'talkHeard', ids }); }
  talkAnswer(msg: number, key: string): Promise<TalkReply> { return this.send({ type: 'talkAnswer', msg, key }); }
  talkAsk(prospect: string): Promise<TalkReply> { return this.send({ type: 'talkAsk', prospect }); }
  talkSay(who: string, key: string): Promise<TalkReply> { return this.send({ type: 'talkSay', who, key }); }
  talkAuto(on: boolean): Promise<TalkReply> { return this.send({ type: 'talkAuto', on }); }
  talkAi(msg: number, k: string, text: string): Promise<TalkAiReply> { return this.send({ type: 'talkAi', msg, k, text }); }
  draftPick(prospect: string): Promise<DraftReply> { return this.send({ type: 'draftPick', prospect }); }
  draftSim(until: 'mine' | 'end' | 'next'): Promise<DraftReply> { return this.send({ type: 'draftSim', until }); }
  draftAuto(on: boolean): Promise<DraftReply> { return this.send({ type: 'draftAuto', on }); }
  draftStaffPick(): Promise<DraftReply> { return this.send({ type: 'draftStaffPick' }); }
  lotteryReveal(all = false): Promise<DraftReply> { return this.send({ type: 'lotteryReveal', ...(all ? { all } : {}) }); }
  offerResign(player: string, terms: Terms, clause?: ClauseView): Promise<MarketReply> { return this.send({ type: 'offerResign', player, terms, ...(clause === undefined ? {} : { clause }) }); }
  letGo(player: string): Promise<MarketReply> { return this.send({ type: 'letGo', player }); }
  talkResign(player: string, say: Said): Promise<MarketReply> { return this.send({ type: 'talkResign', player, say }); }
  qualify(player: string, on: boolean): Promise<MarketReply> { return this.send({ type: 'qualify', player, on }); }
  buyOut(player: string): Promise<MarketReply> { return this.send({ type: 'buyOut', player }); }
  bid(player: string, terms: Terms, clause?: ClauseView): Promise<MarketReply> { return this.send({ type: 'bid', player, terms, ...(clause === undefined ? {} : { clause }) }); }
  withdrawBid(player: string): Promise<MarketReply> { return this.send({ type: 'withdrawBid', player }); }
  autoContracts(on: boolean): Promise<MarketReply> { return this.send({ type: 'autoContracts', on }); }
  marketNext(): Promise<MarketReply> { return this.send({ type: 'marketNext' }); }
  marketSim(): Promise<MarketReply> { return this.send({ type: 'marketSim' }); }
  signFreeAgent(player: string): Promise<MarketReply> { return this.send({ type: 'signFreeAgent', player }); }
  pickDeals(pick: { year: number; round: number; original: string }): Promise<TradeReply> { return this.send({ type: 'pickDeals', pick }); }
  proposeTrade(deal: Deal): Promise<TradeReply> { return this.send({ type: 'proposeTrade', deal }); }
  whatItTakes(player: string, keep?: number): Promise<TradeReply> { return this.send({ type: 'whatItTakes', player, keep }); }
  askWaive(player: string, to: string): Promise<TradeReply> { return this.send({ type: 'askWaive', player, to }); }
  whoMoving(team: string): Promise<TradeReply> { return this.send({ type: 'whoMoving', team }); }
  findTrade(assets: Asset[]): Promise<TradeReply> { return this.send({ type: 'findTrade', assets }); }
  answerOffer(offer: number, accept: boolean): Promise<TradeReply> { return this.send({ type: 'answerOffer', offer, accept }); }
  tradeBlock(player: string, on: boolean): Promise<TradeReply> { return this.send({ type: 'tradeBlock', player, on }); }
  // No calls during simulation. Write in conversation order before showing a
  // private preview or opening its thread. A simultaneous visit shares the work.
  private async personalReplies(who?: string): Promise<void> {
    const career = this.career;
    let changed = false;
    const skip: number[] = [];
    await withVoiceTime(async signal => {
      while (!signal.aborted && career === this.career && canSpeak()) {
        const batch = (await this.send<PrivateLine[]>({ type: 'privateLines', who, skip })).slice(0, 3);
        if (!batch.length || signal.aborted || career !== this.career) return;
        const results = await Promise.all(batch.map(line => {
          const prior = this.writing.get(line.k);
          if (prior) return prior;
          // A host can ignore cancellation. Settle the shared task too, so
          // returning to the thread cannot wait on the same timed-out call.
          // The worker arbitrates collisions between simultaneous replies.
          // Only an otherwise valid duplicate gets one more attempt.
          const task = withVoiceTime(turn => speak(line.context, turn, async text => {
            const { kept, repeated } = await this.talkAi(line.msg, line.k, text);
            if (kept) changed = true;
            return kept ? 'keep' : repeated ? 'repeat' : 'discard';
          }), signal).then(Boolean);
          this.writing.set(line.k, task);
          return task;
        }));
        for (const line of batch) skip.push(line.msg);
        if (!results.some(Boolean) && !canSpeak()) return;
      }
    }, this.voiceSession.signal);
    if (career !== this.career) throw new Error('Game changed');
    if (changed) this.opts.onVoice?.();
  }

  async get<K extends ViewRequest['kind']>(view: Extract<ViewRequest, { kind: K }>): Promise<Views[K]> {
    const request: ViewRequest = view;
    if (canSpeak()) {
      if (request.kind === 'talkList' || request.kind === 'inbox') await this.personalReplies();
      if (request.kind === 'talkThread' && /^(player|coach):/.test(request.who)) await this.personalReplies(request.who);
    }
    return this.send({ type: 'get', view });
  }
}

let shared: Client | null = null;
/** The page's one client, set by boot. */
export function client(): Client {
  if (shared === null) throw new Error('the page has not started');
  return shared;
}
export function useClient(c: Client | null): void { shared = c; }
