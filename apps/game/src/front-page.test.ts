/** The front page, its headline writer and the Inbox: what they say is what happened, and what he read stays read. */
import { isDraftNews } from './format';
import { beforeAll, describe, expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import prospectsJson from '@hockey/data/prospects.json';
import { loadFromJson, saveToJson, type LeagueFile, type LeagueState, type ProspectsFile } from '@hockey/league';
import { FRONTS_CAP, keepFront, storiesOf } from './front-page';
import { backed, readHeadline, writeHeadline } from './headline';
import type { FromWorker, HomeView, InboxView, Request, Summary } from './protocol';
import { createHandler } from './worker';
import { inboxView } from './views-inbox';

const handler = createHandler(undefined, leagueJson as unknown as LeagueFile, undefined, undefined, prospectsJson as unknown as ProspectsFile);
let n = 0;
function call<T>(msg: Request): T {
  let reply: FromWorker | undefined;
  handler.handle({ ...msg, id: ++n } as never, (m) => { if (m.type === 'reply') reply = m; });
  if (reply === undefined || reply.type !== 'reply' || !reply.ok) throw new Error('no reply');
  return reply.data as T;
}
const st = (): LeagueState => handler.state()!;
const inbox = (): InboxView => call({ type: 'get', view: { kind: 'inbox' } });

beforeAll(() => {
  call({ type: 'new', club: 'VAN', seed: 11, injuries: true });
  for (let i = 0; i < 9; i++) call({ type: 'sim', stop: 'nextUserGame' });
}, 60_000);

describe('the front page', () => {
  it('leads with his last game: the winner, and the man in the picture played in it', () => {
    const lead = storiesOf(st())[0]!;
    expect(lead.key).toContain('|game|');
    expect(lead.href).toMatch(/^#\/game\//);
    expect(lead.who).toBeDefined();
    expect(['VAN', lead.vs, lead.team]).toContain(lead.who!.team);
  });
  it('up to four stories, no man in two of them, each with words of its own', () => {
    const all = storiesOf(st());
    expect(all.length).toBeGreaterThan(1);
    expect(all.length).toBeLessThanOrEqual(4);
    const men = all.flatMap((s) => (s.who ? [s.who.id] : []));
    expect(new Set(men).size).toBe(men.length);
    for (const s of all) {
      expect(s.head).not.toMatch(/undefined|NaN|\bclub/);
      expect(s.deck).not.toMatch(/undefined|NaN|\bclub/);
    }
  });
  it('a headline the AI wrote is kept with the save and not asked for again', () => {
    const s = storiesOf(st())[0]!;
    expect(s.ask).toBeDefined();
    const next = loadFromJson(saveToJson(keepFront(st(), s.key, 'A long night in October', 'It got away late.')));
    const again = storiesOf(next).find((x) => x.key === s.key)!;
    expect(again).toMatchObject({ head: 'A long night in October', deck: 'It got away late.' });
    expect(again.ask).toBeUndefined();
  });
  it('the kept headlines are capped', () => {
    const full: LeagueState = { ...st(), fronts: Array.from({ length: FRONTS_CAP }, (_, i) => ({ key: `k${i}`, head: 'Some words here' })) };
    const key = storiesOf(full)[0]!.key;
    const next = keepFront(full, key, 'A long night in October', '');
    expect(next.fronts).toHaveLength(FRONTS_CAP);
    expect(next.fronts!.at(-1)!.key).toBe(key);
    expect(keepFront(full, 'not-on-the-page', 'Some words here', '')).toBe(full);
  });
  it('Home has eight days round today, with the results behind it', () => {
    const v = call<HomeView>({ type: 'get', view: { kind: 'home' } });
    expect(v.strip!.some((g) => g.score !== undefined)).toBe(true);
    expect(v.stories!.length).toBeGreaterThan(1);
  });
});

describe('the headline writer', () => {
  const facts = ['Final: Boston (Bruins) 4, Vancouver (Canucks) 2.', 'David Pastrňák (Boston): two goals and an assist.', 'Vancouver has lost 4 in a row.'];
  it('lets a name or a number through only when the facts have it', () => {
    expect(backed("Pastrnak's two goals sink the Canucks", facts)).toBe(true);
    expect(backed('Canucks lose a fourth straight', facts)).toBe(true);
    expect(backed('Canucks lose a fifth straight', facts)).toBe(false);
    expect(backed('Two goals for Marchand in Boston', facts)).toBe(false);
  });
  it('takes the headline and the line under it, and refuses markup, quotes and what the facts lack', () => {
    expect(readHeadline('Pastrňák does it to the Canucks again\nVancouver has lost four in a row.', facts, true))
      .toEqual({ head: 'Pastrňák does it to the Canucks again', deck: 'Vancouver has lost four in a row.' });
    expect(readHeadline('Canucks fall apart: a night to forget', facts, false)).toBeNull();
    expect(readHeadline('Pastrňák beats Demko and the Canucks', facts, false)).toBeNull();
  });
  it('a second look that does not say yes leaves the plain headline', async () => {
    const say = (second: string) => { let i = 0; return (async () => ({ text: i++ === 0 ? 'Bruins hand Canucks a fourth straight' : second, truncated: false })) as never; };
    expect(await writeHeadline(say('YES'), { prompt: 'p', facts }, false)).toMatchObject({ head: 'Bruins hand Canucks a fourth straight' });
    expect(await writeHeadline(say('NO, not that.'), { prompt: 'p', facts }, false)).toBeNull();
  });
});

describe('the Inbox', () => {
  it('has a row for every man of his who got hurt, new until he opens it', () => {
    const v = inbox();
    const hurt = v.items.filter((i) => i.kind === 'injury');
    const cases = st().health!.cases.filter((c) => c.team === 'VAN');
    expect(cases.length).toBeGreaterThan(0);
    expect(hurt).toHaveLength(cases.length);
    const fresh = hurt.find((i) => i.unread)!;
    const before = v.unread;
    const r = call<{ summary: Summary }>({ type: 'inboxRead', ids: [fresh.id] });
    expect(r.summary.inbox).toBe(before - 1);
    expect(inboxView(loadFromJson(saveToJson(st()))).items.find((i) => i.id === fresh.id)!.unread).toBe(false);
  });
  it('mark all read leaves nothing new', () => {
    const r = call<{ summary: Summary }>({ type: 'inboxRead', ids: [], all: true });
    expect(r.summary.inbox).toBe(0);
    expect(inbox().unread).toBe(0);
  });
  it('calls news of the draft the draft, and a milestone a milestone', () => {
    for (const t of ['Vancouver Canucks win the draft lottery', 'Vancouver Canucks select Leo Berg first overall', 'Vancouver Canucks select Leo Berg (C), round 2, pick 40'])
      expect(isDraftNews('milestone', t)).toBe(true);
    expect(isDraftNews('milestone', 'Filip Chytil reaches 20 goals')).toBe(false);
  });
});
