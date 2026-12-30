/** The talks through the worker's requests: who there is, saying something, the assistant's switch, a week that stops for a trade request, and saves. */
import { beforeAll, describe, expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import prospectsJson from '@hockey/data/prospects.json';
import type { LeagueFile, ProspectsFile } from '@hockey/league';
import type { FromWorker, PeopleView, Request, Summary, TalkListView, TalkThreadView } from './protocol';
import { createHandler } from './worker';

function rig() {
  const handler = createHandler(undefined, leagueJson as unknown as LeagueFile, undefined, undefined, prospectsJson as unknown as ProspectsFile);
  let n = 0;
  const call = <T,>(msg: Request): T => {
    let reply: FromWorker | undefined;
    handler.handle({ ...msg, id: ++n } as never, (m) => { if (m.type === 'reply') reply = m; });
    if (reply?.type !== 'reply') throw new Error('no reply');
    if (!reply.ok) throw new Error(reply.error);
    return reply.data as T;
  };
  return { handler, call };
}
type R = ReturnType<typeof rig>;
const people = (r: R) => r.call<PeopleView>({ type: 'get', view: { kind: 'people' } });
const thread = (r: R, who: string) => r.call<TalkThreadView>({ type: 'get', view: { kind: 'talkThread', who } });
const list = (r: R) => r.call<TalkListView>({ type: 'get', view: { kind: 'talkList' } }).threads;
let json = '';
const load = (j = json): R => { const r = rig(); r.call({ type: 'load', json: j }); return r; };
const save = (r: R) => r.call<string>({ type: 'get', view: { kind: 'save' } });

beforeAll(() => {
  const r = rig();
  r.call({ type: 'new', club: 'VAN', seed: 7 });
  for (let i = 0; i < 9; i++) r.call({ type: 'sim', stop: 'week' });
  json = save(r);
}, 120_000);

describe('people', () => {
  it('lists the whole team, the coach first among the staff, and says nothing of how anybody feels', () => {
    const r = load(), v = people(r), mine = r.handler.state()!.clubs.find((c) => c.id === 'VAN')!;
    expect(v.team.map((p) => p.id).sort()).toEqual(mine.players.map((p) => p.id).sort());
    expect(v.staff[0]!.who).toBe('coach:VAN');
    expect(v.staff.length).toBeGreaterThan(3);
    expect(JSON.stringify(v)).not.toMatch(/feel|morale|mood"/);
  });

  it('a man never spoken to can be opened and spoken to; it is on record in the Inbox and in the save', () => {
    const r = load(), p = people(r).team.find((x) => !list(r).some((t) => t.who === `player:${x.id}`))!, who = `player:${p.id}`;
    const open = thread(r, who);
    expect(open).toMatchObject({ name: p.name, lines: [], man: { face: { id: p.id } } });
    const said = r.call<{ summary: Summary }>({ type: 'talkSay', who, key: open.say![0]!.key });
    expect(said.summary.userClub).toBe('VAN');
    expect(thread(r, who).lines.map((l) => l.mine)).toEqual([true, false]);
    expect(thread(r, who).lines[1]!.back).toBe(true);
    expect(list(r).some((t) => t.who === who)).toBe(true);
    const again = load(save(r));
    expect(thread(again, who)).toEqual(thread(r, who));
    expect(r.call<{ refused?: string }>({ type: 'talkSay', who, key: 'nonsense' }).refused).toBe('Not now');
    expect(thread(r, who).lines).toHaveLength(2);
  });

  it('the coach is asked about a man by picking him', () => {
    const r = load(), row = thread(r, 'coach:VAN').say!.find((s) => s.pick)!;
    expect(row).toBeDefined();
    const men = thread(r, 'coach:VAN').men!;
    r.call({ type: 'talkSay', who: 'coach:VAN', key: `man:${men[3]!.id}` });
    expect(thread(r, 'coach:VAN').lines.at(-1)!.prospect!.name).toBe(men[3]!.name);
  });

  it('the assistant’s rounds switch off and on, and stay so in the save', () => {
    const r = load();
    expect(people(r).auto).toBe(true);
    r.call({ type: 'talkAuto', on: false });
    expect(people(load(save(r))).auto).toBe(false);
  });

  it('an older save, made before the talks, gets them when it is loaded', () => {
    const old = JSON.parse(json) as { talk?: { people?: unknown }; state?: { talk?: { people?: unknown } } };
    const talk = (old.state?.talk ?? old.talk)!;
    expect(talk.people).toBeDefined();
    delete talk.people;
    const r = load(JSON.stringify(old));
    expect(r.handler.state()!.talk!.people).toBeDefined();
    expect(() => r.call({ type: 'sim', stop: 'nextUserGame' })).not.toThrow();
  });

  it('words from Claude stand only when they fit the line', () => {
    const r = load(), p = people(r).team.find((x) => (thread(r, `player:${x.id}`).say ?? []).some((s) => s.key === 'how'))!, who = `player:${p.id}`;
    r.call({ type: 'talkSay', who, key: 'how' });
    const line = thread(r, who).lines.at(-1)!;
    expect(line.ai).not.toBeNull();
    r.call({ type: 'talkAi', msg: line.id, k: line.ai!.k, text: 'My wife and I love it here. 40 goals.' });
    expect(thread(r, who).lines.at(-1)!.text).toBe(line.text);
  });
});
