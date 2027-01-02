/** Shared by the draft-screen tests: a worker handler over the real league file, a fake app on it, and page helpers. Not part of the page. */
import leagueJson from '@hockey/data/league.json';
import prospectsJson from '@hockey/data/prospects.json';
import compsJson from '@hockey/data/comps.json';
import type { CompsFile } from '@hockey/data';
import { publicRank, TUNING, type LeagueFile, type LeagueState, type ProspectsFile } from '@hockey/league';
import type { DraftReply, FromWorker, Request } from '../protocol';
import { createHandler } from '../worker';
import type { App } from './app';
import { setClubTags } from './dom';

export const FILE = leagueJson as unknown as LeagueFile;
export const PROS = prospectsJson as unknown as ProspectsFile;
export const COMPS = compsJson as unknown as CompsFile;

export function rig() {
  const handler = createHandler(undefined, FILE, undefined, undefined, PROS, COMPS);
  let n = 0;
  const call = <T,>(msg: Request): T => {
    let reply: FromWorker | undefined;
    handler.handle({ ...msg, id: ++n } as never, (m) => { if (m.type === 'reply') reply = m; });
    if (reply === undefined || reply.type !== 'reply' || !reply.ok) throw new Error(reply?.type === 'reply' && !reply.ok ? reply.error : 'no reply');
    return reply.data as T;
  };
  return { call, handler };
}

/** The saves the draft-screen tests start from: mid-season (4 months of scouting), and the closed season (the lottery to turn over). */
export function saves(): { midSeason: string; closed: string } {
  const r = rig();
  r.call({ type: 'new', club: 'VAN', seed: 14 });
  r.call({ type: 'sim', stop: { date: '2027-02-10' } });
  const midSeason = r.call<string>({ type: 'get', view: { kind: 'save' } });
  r.call({ type: 'sim', stop: 'end' });
  return { midSeason, closed: r.call<string>({ type: 'get', view: { kind: 'save' } }) };
}

/**
 * Task 15 (fixture only, the draft voices' tests): the closed season's scouts have no man inside the room at the GM's first pick (each of theirs is a man he is for, out of range), so the save is given one
 * must letter from one scout for a man inside the room there (at most floor(base + share x overall) men left above him on the public list), the nearest the room's edge whose
 * voice comes with a way to ask the AI (the scout whose word on him the report gives), from a scout whose name is in plain letters (a name test below reads it so).
 */
export function withEdgeMan(json: string): string {
  const probe = rig();
  probe.call({ type: 'load', json });
  probe.call({ type: 'lotteryReveal', all: true });
  probe.call({ type: 'draftSim', until: 'mine' });
  const st = probe.handler.state()!, d = st.draft!, E = TUNING.talk.draft.early;
  const room = Math.floor(E.base + E.share * d.picks[d.at]!.overall);
  const men = publicRank(st, d.year).filter((id) => st.prospects!.find((p) => p.id === id)!.club === null).slice(0, room + 1).reverse();
  for (const man of men) for (const s of st.scouts!.filter((x) => /^[A-Za-z]+ [A-Za-z' -]+$/.test(x.name))) {
    const name = st.prospects!.find((p) => p.id === man)!.name;
    const j = JSON.parse(json) as { talk: { next: number; messages: Record<string, unknown>[] } };
    const date = j.talk.messages[j.talk.messages.length - 1]!.date;
    j.talk.messages.push({ id: j.talk.next, date, who: s.id, from: 'them', kind: 'trip', prospect: { id: man, name }, feeling: 'must', text: `I keep coming back to ${name}.`, off: true });
    j.talk.next++;
    const out = JSON.stringify(j), r = rig();
    r.call({ type: 'load', json: out });
    r.call({ type: 'lotteryReveal', all: true });
    // His own voice (Task 17: another scout may now doubt the man at the same pick, and that voice is not this one).
    if (r.call<DraftReply>({ type: 'draftSim', until: 'mine' }).board.day!.voices.some((v) => v.prospect.id === man && v.who === s.id && v.ai !== null)) return out;
  }
  throw new Error('no scout speaks, with a way to ask the AI, for a man inside the room');
}

export function open(json: string) {
  const r = rig();
  r.call({ type: 'load', json });
  setClubTags(r.call({ type: 'get', view: { kind: 'clubs' } }));
  const asked: unknown[] = [];
  const sent: Request[] = [];
  const statuses: string[] = [];
  const went: string[] = [];
  const ask = (msg: Request): unknown => { sent.push(msg); return r.call(msg); };
  const app = {
    client: {
      get: async (view: unknown) => { asked.push(view); return r.call({ type: 'get', view } as never); },
      star: async (id: string) => ask({ type: 'star', prospect: id } as never),
      sendScout: async (id: string, focus?: string) => ask({ type: 'sendScout', prospect: id, ...(focus === undefined ? {} : { focus }) } as never),
      setSendFocus: async (id: string, focus: string | null) => ask({ type: 'setSendFocus', prospect: id, focus } as never),
      look: async (id: string) => ask({ type: 'look', prospect: id } as never),
      cancelSend: async (id: string) => ask({ type: 'cancelSend', prospect: id } as never),
      saidAi: async (id: string, k: string, text: string) => ask({ type: 'saidAi', prospect: id, k, text } as never),
      autoScout: async (on: boolean) => ask({ type: 'autoScout', on } as never),
      draftPick: async (prospect: string) => ask({ type: 'draftPick', prospect } as never),
      draftSim: async (until: string) => ask({ type: 'draftSim', until } as never),
      draftAuto: async (on: boolean) => ask({ type: 'draftAuto', on } as never),
      draftStaffPick: async () => ask({ type: 'draftStaffPick' } as never),
      lotteryReveal: async (all = false) => ask({ type: 'lotteryReveal', ...(all ? { all } : {}) } as never),
      talkRead: async (who: string) => ask({ type: 'talkRead', who } as never),
      talkSay: async (who: string, key: string) => ask({ type: 'talkSay', who, key } as never),
      talkAuto: async (on: boolean) => ask({ type: 'talkAuto', on } as never),
      talkHeard: async (ids: number[]) => ask({ type: 'talkHeard', ids } as never),
      talkAnswer: async (msg: number, key: string) => ask({ type: 'talkAnswer', msg, key } as never),
      talkAsk: async (prospect: string) => ask({ type: 'talkAsk', prospect } as never),
      talkAi: async (msg: number, k: string, text: string) => ask({ type: 'talkAi', msg, k, text } as never),
    },
    summary: null, from: null, setSummary() {}, status: (t: string) => { statuses.push(t); }, refresh() {}, go: (hash: string) => { went.push(hash); },
  } as unknown as App;
  return { ...r, app, asked, sent, statuses, went };
}

export const flush = async () => { for (let i = 0; i < 8; i++) await new Promise((res) => setTimeout(res, 0)); };
export const page = async (fn: (a: App, r: HTMLElement, args: string[]) => Promise<void> | void, app: App, args: string[] = []): Promise<HTMLElement> => {
  const root = document.createElement('div');
  document.body.append(root);
  await fn(app, root, args);
  await flush();
  return root;
};
export const rows = (root: HTMLElement) => [...root.querySelectorAll('tbody tr')] as HTMLElement[];
export const select = (root: HTMLElement, label: string) => root.querySelector(`select[aria-label="${label}"]`) as HTMLSelectElement;
export const pick = (s: HTMLSelectElement, v: string) => { s.value = v; s.dispatchEvent(new Event('change')); };
export const click = async (el: Element) => { (el as HTMLElement).click(); await flush(); };
/** The column heads as a person reads them: a drawn head by its sort button's name. */
export const heads = (root: HTMLElement) => [...root.querySelectorAll('thead th')].map((t) => t.querySelector('button.sort')?.getAttribute('aria-label') ?? t.textContent);

/** A save with one man's clause gone, for a test about the price of a trade and not about where he would go. */
export function noClause(json: string, id: string): string {
  const file = JSON.parse(json) as LeagueState & { state?: LeagueState };
  for (const c of (file.state ?? file).clubs) for (const p of c.players) if (p.id === id && p.contract) { p.contract.clause = null; for (const y of p.contract.years) y.clause = null; }
  return JSON.stringify(file);
}
