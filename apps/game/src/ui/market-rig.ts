/** Shared by the contracts and free-agent screen tests: the closed season, a worker handler on it, and an app whose client carries the market's commands. Not part of the page. */
import type { ContractsView, FreeAgentsView, MarketReply, Request, Summary, TalkReply } from '../protocol';
import type { App } from './app';
import { setClubTags } from './dom';
import { rig, saves } from './test-rig';

let closed: string | null = null;
/** The closed season of a new game (VAN, seed 7), simmed once for the whole test file. */
export const closedSeason = (): string => { closed ??= saves().closed; return closed; };

/** Where the summer stands: 'resign' (the draft is made, day 1 of the window) or 'fa' (the window is closed after its five days, free agency day 1). */
export function market(at: 'resign' | 'fa' = 'resign', json: string = closedSeason()) {
  const r = rig();
  r.call({ type: 'load', json });
  setClubTags(r.call({ type: 'get', view: { kind: 'clubs' } }));
  r.call({ type: 'lotteryReveal', all: true });
  r.call({ type: 'draftSim', until: 'end' });
  // The window is five days: four days on, then the last press closes it.
  if (at === 'fa') for (let i = 0; i < 5; i++) r.call({ type: 'marketNext' });
  const sent: Request[] = [];
  const went: string[] = [];
  const statuses: string[] = [];
  const ask = async <T,>(msg: Request): Promise<T> => { sent.push(msg); return r.call<T>(msg); };
  const m = (msg: Request) => ask<MarketReply>(msg);
  const app = {
    client: {
      get: async (view: unknown) => r.call({ type: 'get', view } as never),
      offerResign: (player: string, terms: unknown, clause?: string) => m({ type: 'offerResign', player, terms, ...(clause === undefined ? {} : { clause }) } as never),
      talkRead: (who: string) => ask<TalkReply>({ type: 'talkRead', who }),
      talkResign: (player: string, say: string) => m({ type: 'talkResign', player, say } as never),
      qualify: (player: string, on: boolean) => m({ type: 'qualify', player, on }),
      buyOut: (player: string) => m({ type: 'buyOut', player }),
      bid: (player: string, terms: unknown) => m({ type: 'bid', player, terms } as never),
      withdrawBid: (player: string) => m({ type: 'withdrawBid', player }),
      autoContracts: (on: boolean) => m({ type: 'autoContracts', on }),
      marketNext: () => m({ type: 'marketNext' }),
      marketSim: () => m({ type: 'marketSim' }),
      signFreeAgent: (player: string) => m({ type: 'signFreeAgent', player }),
    },
    from: null, setSummary() {}, status: (t: string) => { statuses.push(t); }, refresh() {}, go: (hash: string) => { went.push(hash); },
    startSeason: async () => { went.push('start'); },
  } as unknown as App;
  const sum = () => r.call<Summary>({ type: 'get', view: { kind: 'summary' } });
  Object.defineProperty(app, 'summary', { get: sum });
  const contracts = () => r.call<ContractsView>({ type: 'get', view: { kind: 'contracts' } });
  const pool = () => r.call<FreeAgentsView>({ type: 'get', view: { kind: 'freeAgents' } });
  return { ...r, app, sent, went, statuses, sum, contracts, pool };
}
