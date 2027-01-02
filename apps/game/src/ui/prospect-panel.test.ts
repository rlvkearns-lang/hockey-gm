/** The Draft page as a scouting page: the Scouting and Stats tables, the Show filter, the panel (report, comp, games, send a scout, draft), the picks strip, real prospects, words. */
import { beforeAll, describe, expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import prospectsJson from '@hockey/data/prospects.json';
import compsJson from '@hockey/data/comps.json';
import type { CompsFile } from '@hockey/data';
import { type LeagueFile, type ProspectsFile } from '@hockey/league';
import type { DraftBoardView, FromWorker, ProspectPanelView, Request } from '../protocol';
import { createHandler } from '../worker';
import type { App } from './app';
import { setClubTags } from './dom';
import { draftPage } from './draft';
import { prospectPanel } from './prospect-panel';
import { prospectPage } from './prospect';
import { prospectsPage } from './prospects';

const FILE = leagueJson as unknown as LeagueFile;
const PROS = prospectsJson as unknown as ProspectsFile;
const COMPS = compsJson as unknown as CompsFile;

function rig() {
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
let closed = '', midSeason = '';
beforeAll(() => {
  const r = rig();
  r.call({ type: 'new', club: 'VAN', seed: 7 });
  r.call({ type: 'sim', stop: { date: '2027-02-10' } });
  midSeason = r.call<string>({ type: 'get', view: { kind: 'save' } });
  r.call({ type: 'sim', stop: 'end' });
  closed = r.call<string>({ type: 'get', view: { kind: 'save' } });
}, 120000);

function open(json: string) {
  const r = rig();
  r.call({ type: 'load', json });
  setClubTags(r.call({ type: 'get', view: { kind: 'clubs' } }));
  const asked: unknown[] = [];
  const app = {
    client: {
      get: async (view: unknown) => { asked.push(view); return r.call({ type: 'get', view } as never); },
      interview: async (prospect: string, key: string, check?: boolean) =>
        r.call<ProspectPanelView>({ type: 'interview', prospect, key, check }),
      startDraft: async () => r.call({ type: 'startDraft' }),
      star: async (id: string) => r.call({ type: 'star', prospect: id } as never),
      sendScout: async (id: string, focus?: string) => r.call({ type: 'sendScout', prospect: id, ...(focus === undefined ? {} : { focus }) } as never),
      setSendFocus: async (id: string, focus: string | null) => r.call({ type: 'setSendFocus', prospect: id, focus } as never),
      cancelSend: async (id: string) => r.call({ type: 'cancelSend', prospect: id } as never),
      draftPick: async (prospect: string) => r.call({ type: 'draftPick', prospect } as never),
      draftSim: async (until: string) => r.call({ type: 'draftSim', until } as never),
      draftAuto: async (on: boolean) => r.call({ type: 'draftAuto', on } as never),
      lotteryReveal: async (all = false) => r.call({ type: 'lotteryReveal', ...(all ? { all } : {}) } as never),
    },
    summary: null, from: null, setSummary() {}, status() {}, refresh() {},
  } as unknown as App;
  return { ...r, app, asked };
}
const flush = async () => { for (let i = 0; i < 8; i++) await new Promise((res) => setTimeout(res, 0)); };
const page = async (fn: (a: App, r: HTMLElement, args: string[]) => Promise<void> | void, app: App, args: string[] = []): Promise<HTMLElement> => {
  const root = document.createElement('div');
  document.body.append(root);
  await fn(app, root, args);
  await flush();
  return root;
};
const rows = (root: HTMLElement) => [...root.querySelectorAll('tbody tr')] as HTMLElement[];
const select = (root: HTMLElement, label: string) => root.querySelector(`select[aria-label="${label}"]`) as HTMLSelectElement;
const pick = (s: HTMLSelectElement, v: string) => { s.value = v; s.dispatchEvent(new Event('change')); };
const click = async (el: Element) => { (el as HTMLElement).click(); await flush(); };
const heads = (root: HTMLElement) => [...root.querySelectorAll('thead th')].map((t) => t.textContent);

describe('the scouting table after four months', () => {
  it('Show: Gems, Scouted and Scout\'s word keep the rows that are named, and only those', async () => {
    const { app } = open(midSeason);
    const root = await page(draftPage, app);
    const all = rows(root).length;
    pick(select(root, 'Show'), 'scouted');
    const scouted = rows(root);
    expect(scouted.length).toBeGreaterThan(10);
    expect(scouted.length).toBeLessThan(all);
    expect(scouted.every((r) => r.querySelector('.rbar:not(.unknown)') !== null && r.querySelector('td.c-seen')!.textContent !== '—')).toBe(true);
    pick(select(root, 'Show'), 'gems');
    expect(rows(root).length).toBeGreaterThan(0);
    expect(rows(root).every((r) => r.querySelector('svg.mark-gem') !== null)).toBe(true);
    pick(select(root, 'Show'), 'busts');
    expect(rows(root).every((r) => r.querySelector('svg.mark-bust') !== null)).toBe(true);
    pick(select(root, 'Show'), 'word');
    expect(rows(root).length).toBeGreaterThan(0);
    expect(rows(root).length).toBeLessThan(all);
    expect(rows(root).every((r) => r.querySelector('.m-word') !== null)).toBe(true);
    const mark = rows(root)[0]!.querySelector('.m-word')!;
    expect(mark.textContent).toBe('“'); expect(mark.getAttribute('title')).toBe('A scout’s word'); expect(mark.getAttribute('aria-label')).toBe('A scout’s word');
    pick(select(root, 'Show'), 'all');
    expect(rows(root)).toHaveLength(all);
    expect([...select(root, 'Show').options].map((o) => o.textContent)).toEqual(['Everyone', 'Saved', 'Gems', 'Busts', 'Scouted', 'Scout’s word']);
    expect([...select(root, 'Show').options].map((o) => o.value)).toEqual(['all', 'saved', 'gems', 'busts', 'scouted', 'word']);
  });
  it('a scouted row has coloured stars, a range bar with a tick and its two numbers, and how often he was seen', async () => {
    const { app } = open(midSeason);
    const root = await page(draftPage, app);
    pick(select(root, 'Show'), 'scouted');
    const r = rows(root)[0]!;
    expect(r.querySelector('.stars')).not.toBeNull();
    expect(r.querySelector('td.c-st .stars')!.className).toMatch(/pot-(low|medium|high)/);
    expect(r.querySelector('.rbar u')).not.toBeNull();
    expect(r.querySelector('td.c-range .rtxt')!.textContent).toMatch(/^\d+–\d+$/);
    expect(r.querySelector('td.c-seen')!.textContent).toMatch(/^\d+×$/);
  });
  it('the Stats switch shows G, A, P, S, +/-, PIM, P/GP and the league\'s grade', async () => {
    const { app } = open(midSeason);
    const root = await page(draftPage, app);
    await click(root.querySelector('button[data-view="stats"]')!);
    expect(heads(root)).toEqual(['Rk', 'Player', 'Pos', 'Type', 'Lg', 'Level', 'GP', 'G', 'A', 'P', 'S', '+/−', 'PIM', 'P/GP', 'SV%']);
    const sk = rows(root).find((r) => r.querySelector('td:nth-child(3)')!.textContent !== 'G' && r.querySelector('td:nth-child(7)')!.textContent !== '—')!;
    expect(sk.querySelector('td:nth-child(6) .tg')!.textContent).toMatch(/^[ABCD]/);
    expect(sk.querySelector('td:nth-child(14)')!.textContent).toMatch(/^\d\.\d\d$/);
    expect(sk.querySelector('td:nth-child(11)')!.textContent).toMatch(/^\d+$/);
    await click(root.querySelector('button[data-view="scouting"]')!);
    expect(heads(root)).toContain('Ceiling');
  });
  it('choosing a row asks for his panel and draws it; the report and the games switch', async () => {
    const { app, asked } = open(midSeason);
    const root = await page(draftPage, app);
    pick(select(root, 'Show'), 'scouted');
    const r = rows(root)[2]!;
    const id = r.dataset.id!;
    await click(r.querySelector('a.plink')!);
    expect(asked).toContainEqual({ kind: 'prospectPanel', id });
    const pp = root.querySelector('.pp')!;
    expect(pp.getAttribute('data-prospect')).toBe(id);
    expect(pp.querySelector('.pp-name')!.textContent).toBe(r.querySelector('a.plink')!.textContent);
    expect(r.classList.contains('sel')).toBe(true);
    expect(pp.querySelector('.pp-nums')!.textContent).toMatch(/OUR RANK/);
    expect(pp.querySelector('.pp-nums')!.textContent).toMatch(/CONSENSUS/);
    expect(pp.querySelector('.pp-nums')!.textContent).toMatch(/RANGE · (LOW|MEDIUM|HIGH)/);
    await click(pp.querySelector('button[data-tab="games"]')!);
    expect(root.querySelectorAll('.pp .gl:not(.gl-h)').length).toBe(7);
    expect(root.querySelector('.pp .pp-league')!.textContent).toMatch(/P\/GP/);
    expect(root.querySelector('.pp .pp-legend')!.textContent).toMatch(/OUR SCOUT WAS THERE/);
    await click(root.querySelector('.pp button[data-tab="report"]')!);
    // Kept while the game is open: a new visit draws the same man.
    const again = await page(draftPage, app);
    expect(again.querySelector('.pp')!.getAttribute('data-prospect')).toBe(id);
  });
  it('a gem\'s panel carries the gem line; a scout\'s note sits in its own box signed with his name', async () => {
    const { app } = open(midSeason);
    const root = await page(draftPage, app);
    pick(select(root, 'Show'), 'word');
    await click(rows(root)[0]!.querySelector('a.plink')!);
    const word = root.querySelector('.pp .pp-word')!;
    const said = (await app.client.get({ kind: 'prospectPanel', id: root.querySelector('.pp')!.getAttribute('data-prospect')! })).report!.said!;
    expect(word.querySelector('.pp-quote')!.textContent).toBe(said.text);
    expect(word.querySelector('.pp-by')!.textContent).toBe(said.by.toUpperCase());
    expect(root.querySelector('.pp .pp-note')).toBeNull();
    pick(select(root, 'Show'), 'gems');
    await click(rows(root)[0]!.querySelector('a.plink')!);
    expect(root.querySelector('.pp-head svg.mark-gem')).not.toBeNull();
    expect(root.querySelector('.pp-head .pp-head-text')!.textContent).toMatch(/^[A-Z ]+ · \d+ SPOTS HIGHER · SEEN \d+×/);
  });
  it('the Scouts list has column heads: scout and seen, plus type and ceiling with two scouts; a goalie has no type column', async () => {
    const { app } = open(midSeason);
    const root = await page(draftPage, app);
    pick(select(root, 'Show'), 'scouted');
    pick(select(root, 'Position'), 'All');
    const seen = { one: false, two: false, goalie: false };
    for (const r of rows(root).slice(0, 60)) {
      if (seen.one && seen.two && seen.goalie) break;
      await click(r.querySelector('a.plink')!);
      const box = root.querySelector('.pp .pp-scouts');
      if (box === null) continue;
      const head = [...box.querySelectorAll('.pp-scout-head span')].map((x) => x.textContent);
      const lines = [...box.querySelectorAll('.pp-scout:not(.pp-scout-head)')];
      const goalie = r.querySelector('td.c-pos')!.textContent === 'G';
      if (lines.length === 1) { expect(head).toEqual(['SCOUT', 'SEEN']); seen.one = true; }
      else if (goalie) { expect(head).toEqual(['SCOUT', 'SEEN', 'CEILING']); seen.goalie = true; }
      else { expect(head).toEqual(['SCOUT', 'SEEN', 'TYPE', 'CEILING']); seen.two = true; }
      for (const l of lines) expect(l.children.length).toBe(head.length);
    }
    expect(seen.one || seen.two).toBe(true);
  });
  it('Send a scout on the board sends the command and the button reads Scout sent', async () => {
    const { app, handler } = open(midSeason);
    const root = await page(draftPage, app);
    pick(select(root, 'Show'), 'all');
    pick(select(root, 'Position'), 'All');
    const r = rows(root).find((x) => x.querySelector('.rbar.unknown') !== null)!;
    const id = r.dataset.id!;
    await click(r.querySelector('a.plink')!);
    expect(root.querySelector('.pp-head')!.textContent).toBe('NOT SCOUTED');
    await click(root.querySelector('.pp [data-act="send"]')!);
    // The button opens a menu of what to learn; the trip is sent when one is chosen.
    expect(handler.state()!.sent ?? []).not.toContain(id);
    expect([...root.querySelectorAll('.pp-menu [data-focus]')].map((b) => b.textContent)).toEqual(['Potential', 'Type', 'Strengths and concerns', 'Comp', 'Character']);
    await click(root.querySelector('.pp-menu [data-focus="type"]')!);
    expect(handler.state()!.sent).toContain(id);
    expect(handler.state()!.sentFor).toEqual({ [id]: 'type' });
    expect(root.querySelector('.pp [data-act="sent"]')!.textContent).toBe('Scout sent · Type');
    expect(root.querySelector('.pp [data-act="send"]')).toBeNull();
    expect(r.querySelector('.m-sent')!.textContent).toBe('Scout sent · Type');
  });
});

describe('the comp line', () => {
  const view = (comp: { id: string | null; name: string } | null): ProspectPanelView => ({
    row: { id: 'p1', name: 'A Name', position: 'C', age: 18, country: 'CAN', team: 'T', league: 'OHL', grade: 'B', gp: 10, g: 1, a: 2, p: 3, savePct: null, s: 1, plusMinus: 0, pim: 0, rank: 5, type: 'Playmaker', stars: 3, range: [70, 80], role: 'Top-six forward', now: 60, sure: 'medium', seen: 3, scouted: true, gem: false, gemKind: null, bust: false, call: null, word: false, sent: false, club: null, picked: null, starred: false, mine: false, real: false, comp: null, ourRank: 4, sentFor: null },
    headline: ['SEEN 3×'], ourRank: 4, consensus: 5, real: false, bio: { height: 72, weight: 180, shoots: 'L' }, games: [], season: [], league: { name: 'OHL', grade: 'B', ppg: '0.30' }, canSend: false, canDraft: false, look: null, worth: null, sendMenu: ['potential', 'type'], ai: null, letter: null, ask: null,
    report: { by: 'S', type: 'Playmaker', character: { words: ['a', 'b'] }, take: 4, comp, views: [{ scout: 'S', type: 'Playmaker', stars: 3, seen: 3 }], known: { type: true, traits: true, likes: true, worries: true, comp: true, character: true },
      strengths: [], concerns: [], standing: null, said: null, bust: false, facts: null },
  });
  const opts = { onStar: async () => {}, onSend: async () => {}, card: true };
  it('Likes, Worries and the character note are no longer drawn; strengths and concerns are chips', () => {
    const v = view(null);
    v.report!.strengths = [{ tag: 'hands', label: 'Hands' }, { tag: 'mind', label: 'Mind' }];
    v.report!.concerns = [{ tag: 'physical', label: 'Physical' }];
    const el = prospectPanel(v, opts);
    expect([...el.querySelectorAll('.pp-sec h2')].map((x) => x.textContent)).toEqual(['Comp', 'Strengths', 'Concerns', 'Character', 'Scouts']);
    expect([...el.querySelectorAll('span.chip.chip-up')].map((x) => x.textContent)).toEqual(['Hands', 'Mind']);
    expect([...el.querySelectorAll('span.chip.chip-down')].map((x) => x.textContent)).toEqual(['Physical']);
    expect([...el.querySelectorAll('.pp-char span.chip')].map((x) => x.textContent)).toEqual(['a', 'b']);
    expect(el.querySelector('.pp-note')).toBeNull();
    expect(el.querySelector('.li')).toBeNull();
  });
  it('a note holding markup is shown as text', () => {
    const v = view(null);
    v.report!.said = { by: 'Ann Lee', feeling: 'fine', text: 'He is <b>good</b>.' };
    const el = prospectPanel(v, opts);
    expect(el.querySelector('.pp-quote b')).toBeNull();
    expect(el.querySelector('.pp-quote')!.textContent).toBe('He is <b>good</b>.');
    expect(el.querySelector('.pp-by')!.textContent).toBe('ANN LEE');
  });
  it('a league player is a link to his page', () => {
    const el = prospectPanel(view({ id: '8471675', name: 'Sidney Crosby' }), opts);
    const a = el.querySelector('.pp-comp a')!;
    expect(el.querySelector('.pp-comp h2')!.textContent).toBe('Comp');
    expect(a.textContent).toBe('Sidney Crosby');
    expect(a.getAttribute('href')).toBe('#/player/8471675');
  });
  it('a past player is plain text', () => {
    const el = prospectPanel(view({ id: null, name: 'Joe Sakic' }), opts);
    expect(el.querySelector('.pp-comp a')).toBeNull();
    expect(el.querySelector('.pp-comp-name')!.textContent).toBe('Joe Sakic');
  });
  it('a comp that is known and none was found reads a dash; one not known yet reads ?', () => {
    const none = prospectPanel(view(null), opts).querySelector('.pp-comp')!;
    expect(none.textContent).toBe('Comp—');
    const v = view(null);
    v.report!.known.comp = false;
    expect(prospectPanel(v, opts).querySelector('.pp-comp')!.textContent).toBe('Comp?');
  });
});

describe('real prospects', () => {
  it('with thirty viewings show numbers and no written part on the Prospects page and the card', async () => {
    const { app, handler } = open(midSeason);
    const st = handler.state()!;
    const real = st.prospects!.find((p) => /^\d+$/.test(p.id) && p.club !== null)!;
    st.viewings = { ...st.viewings, [real.id]: [30, ...(st.scouts ?? []).slice(1).map(() => 0)] };
    const list = await page(prospectsPage, app, [real.club!]);
    const row = rows(list).find((r) => r.dataset.id === real.id)!;
    expect(row.querySelector('.rbar:not(.unknown)')).not.toBeNull();
    expect(row.querySelector('.m-word, .m-gem')).toBeNull();
    await click(row.querySelector('a.plink')!);
    const check = (root: HTMLElement) => {
      const pp = root.querySelector('.pp')!;
      expect(pp.querySelector('.pp-nums')).not.toBeNull();
      for (const sel of ['.pp-chips', '.pp-comp', '.pp-word', '.pp-char', '.li', '.pp-scouts']) expect(pp.querySelector(sel), sel).toBeNull();
      expect(pp.textContent).not.toMatch(/Likes|Worries|Character|Comp/);
    };
    check(list);
    check(await page(prospectPage, app, [real.id]));
  });
});

describe('the picks strip and draft day', () => {
  it('lists the GM\'s pick numbers once the lottery is turned over and nothing before', async () => {
    const { app, call } = open(closed);
    let root = await page(draftPage, app);
    expect(root.querySelector('[data-picks]')).toBeNull();
    await app.client.lotteryReveal();
    root = await page(draftPage, app);
    expect(root.querySelector('[data-picks]')).toBeNull();
    await app.client.lotteryReveal(true);
    root = await page(draftPage, app);
    const b = call<DraftBoardView>({ type: 'get', view: { kind: 'draftBoard' } });
    const strip = root.querySelector('[data-picks]')!;
    expect(b.picks.length).toBeGreaterThan(0);
    expect(strip.textContent).toBe(`Your picks ${b.picks.join(' · ')}`);
    root = await page(draftPage, app);
    expect(root.querySelector('[data-picks]')!.textContent).toBe(strip.textContent);
  });
  it('the panel has "Draft {last name}" when the GM is on the clock, and it makes the pick', async () => {
    const { app, call, handler } = open(closed);
    await app.client.lotteryReveal(true);
    const root = await page(draftPage, app);
    await click(root.querySelector('[data-act="sim-mine"], [data-act="sim-end"]')!);
    const clock = handler.state()!.draft!;
    expect(clock.picks[clock.at]!.club).toBe('VAN');
    const r = rows(root)[3]!;
    await click(r.querySelector('a.plink')!);
    const btn = root.querySelector<HTMLButtonElement>('.pp [data-act="draft-panel"]')!;
    const last = r.querySelector('a.plink')!.textContent!.split(' ').slice(1).join(' ');
    expect(btn.textContent).toBe(`Draft ${last}`);
    const id = r.dataset.id!;
    await click(btn);
    expect(handler.state()!.draft!.picks.find((p) => p.prospect === id)!.club).toBe('VAN');
    expect(call<DraftBoardView>({ type: 'get', view: { kind: 'draftBoard' } }).rows.some((x) => x.id === id)).toBe(false);
  });
  it('without the GM on the clock the panel has no Draft button', async () => {
    const { app } = open(closed);
    const root = await page(draftPage, app);
    await click(rows(root)[0]!.querySelector('a.plink')!);
    expect(root.querySelector('[data-act="draft-panel"]')).toBeNull();
  });
});

describe('words', () => {
  it('no screen says club, in text, labels or titles', async () => {
    const { app } = open(midSeason);
    const root = await page(draftPage, app);
    pick(select(root, 'Show'), 'word');
    await click(rows(root)[0]!.querySelector('a.plink')!);
    const id = rows(root)[0]!.dataset.id!;
    const all = [root, await page(prospectPage, app, [id]), await page(prospectsPage, app, ['VAN'])];
    await click(root.querySelector('button[data-view="stats"]')!);
    await click(root.querySelector('.pp button[data-tab="games"]')!);
    all.push(root);
    for (const r of all) {
      expect(r.textContent).not.toMatch(/club/i);
      for (const el of r.querySelectorAll('[aria-label], [title]')) expect((el.getAttribute('aria-label') ?? '') + (el.getAttribute('title') ?? '')).not.toMatch(/club/i);
    }
  });
});

describe('draft interviews', () => {
  it('keeps the exchange on the board and profile without changing a report or the source save', async () => {
    const { call } = open(midSeason);
    const board = call<DraftBoardView>({ type: 'get', view: { kind: 'draftBoard' } });
    const player = board.rows.find(r => !r.real && !r.scouted)!;
    const view = call<ProspectPanelView>({ type: 'get', view: { kind: 'prospectPanel', id: player.id } });
    expect(view.interviewYear).toBe(board.year);
    expect(view.report).toBeNull();
    const save = () => call<string>({ type: 'get', view: { kind: 'save' } });
    const before = save();
    // Keep the source untouched. Only the copy that receives the answers may
    // differ, and only in its private transcript. Reopen it before the profile.
    const copy = open(before);
    const panel = (card: boolean, v = view) => prospectPanel(v, {
      card, onAsk: async () => null, onStar: async () => {}, onSend: async () => {},
      onInterview: key => copy.app.client.interview(player.id, key),
    });
    const pickTab = (root: HTMLElement) => click(root.querySelector('[data-tab="interview"]')!);
    const first = panel(false);
    await pickTab(first);
    expect(first.querySelector('.pp-ask')).toBeNull();
    const question = first.querySelector('.draft-interview button')!;
    await click(question);
    const reply = first.querySelector('.interview-reply')!.textContent!;
    expect(reply).toContain(player.name);
    expect(reply).toContain(question.textContent);
    const next = first.querySelector('.draft-interview button')!;
    await click(next);
    const saved = copy.call<string>({ type: 'get', view: { kind: 'save' } });
    const written = JSON.parse(saved);
    expect(written.talk.interviews).toHaveLength(1);
    expect(written.talk.interviews[0].turns).toHaveLength(2);
    delete written.talk.interviews;
    expect(JSON.stringify(written)).toEqual(before);
    const loaded = open(saved);
    const again = loaded.call<ProspectPanelView>({ type: 'get', view: { kind: 'prospectPanel', id: player.id } });
    expect(again.report).toBeNull();
    expect(again.row.interviewed).toBe(true);
    expect(again.interview?.turns).toEqual(view.interview?.turns);
    const profile = panel(true, again);
    await pickTab(profile);
    expect(profile.querySelector('details')!.textContent).toContain(reply);
    expect(profile.querySelector('.interview-reply')!.textContent).toContain(next.textContent);
    expect(profile.querySelector('.draft-interview')!.textContent).not.toMatch(/null|undefined|OVR|potential/i);
    expect(save()).toEqual(before);
  });

  it('keeps the interview private and only asks the assigned scout on a separate click', async () => {
    const { app, call } = open(midSeason);
    const board = call<DraftBoardView>({ type: 'get', view: { kind: 'draftBoard' } });
    const id = board.rows.find(r => !r.real && r.scouted)!.id;
    const view = call<ProspectPanelView>({ type: 'get', view: { kind: 'prospectPanel', id } });
    const sent: string[] = [];
    const routes: string[] = [];
    app.go = hash => { routes.push(hash); };
    app.client.talkAsk = async prospect => {
      sent.push(prospect);
      return call({ type: 'talkAsk', prospect });
    };
    const profile = async () => {
      const root = await page(prospectPage, app, [id]);
      await click(root.querySelector('[data-tab="interview"]')!);
      return root;
    };
    const root = await profile();
    await click(root.querySelector('.draft-interview button')!);
    const reply = root.querySelector('.interview-reply')!.textContent;
    expect(sent).toEqual([]);
    const ask = root.querySelector('.pp-ask')!;
    expect(ask.textContent).toBe('Ask ' + view.ask!.last);
    await click(ask);
    expect(sent).toEqual([id]);
    expect(routes).toEqual(['#/talk/' + encodeURIComponent(view.ask!.who)]);
    const back = await profile();
    expect(back.querySelector('.interview-reply')!.textContent).toBe(reply);
    expect(sent).toEqual([id]);
    app.client.talkAsk = async () => ({ summary: app.summary!, refused: 'On a trip' });
    await click(back.querySelector('.pp-ask')!);
    expect(back.querySelector('.pp-ask-status')!.textContent).toBe('On a trip');
    expect(back.querySelector('.interview-reply')!.textContent).toBe(reply);
    expect(routes).toHaveLength(1);
    const noCallback = prospectPanel(view, { onStar: async () => {}, onSend: async () => {} });
    await click(noCallback.querySelector('[data-tab="interview"]')!);
    expect(noCallback.querySelector('.pp-ask')).toBeNull();
  });

  it('checks the subject once with the named scout, rejects a stale request and updates the trip on both panels', async () => {
    const { app, call, handler } = open(midSeason);
    const routes: string[] = [];
    app.go = hash => { routes.push(hash); };
    const board = call<DraftBoardView>({ type: 'get', view: { kind: 'draftBoard' } });
    const id = board.rows.find(r => !r.real && !r.scouted && !r.sent)!.id;
    const a = await page(prospectPage, app, [id]);
    await click(a.querySelector('[data-tab=interview]')!);
    const first = a.querySelector<HTMLButtonElement>('[data-act=question]')!;
    first.click();
    first.click();
    await flush();
    const view = call<ProspectPanelView>({ type: 'get', view: { kind: 'prospectPanel', id } });
    expect(view.interview!.turns).toHaveLength(1);
    const turn = view.interview!.turns[0]!;
    expect(a.querySelector('time')!.textContent).toBe(turn.date);
    const check = view.interview!.check!;
    const send = a.querySelector<HTMLButtonElement>('[data-act=check-interview]')!;
    expect(send.textContent).toBe(check.label);
    expect(routes).toEqual([]);
    expect(handler.state()!.sent ?? []).not.toContain(id);

    const b = await page(prospectPage, app, [id]);
    await click(b.querySelector('[data-tab=interview]')!);
    await click(send);
    expect(routes).toEqual(['#/talk/' + encodeURIComponent(check.who)]);
    expect(handler.state()!.sentFor?.[id]).toBe(turn.focus);
    const messages = () => handler.state()!.talk!.messages.filter(m => m.interviewCheck && m.prospect?.id === id);
    expect(messages()).toHaveLength(1);
    expect(messages()[0]?.who).toBe(check.who);
    expect(messages()[0]?.text).toContain(turn.subject);
    expect(messages()[0]?.text).not.toContain(turn.reply);
    await click(b.querySelector('[data-act=check-interview]')!);
    expect(b.querySelector('.draft-interview [role=status]')!.textContent).toBe('Scout unavailable');
    expect(routes).toHaveLength(1);
    expect(messages()).toHaveLength(1);
    for (const root of [a, b]) {
      expect(root.querySelector('[data-act=check-interview]')).toBeNull();
      expect(root.querySelector('.interview-reply')!.textContent).toContain(turn.reply);
      await click(root.querySelector('[data-tab=report]')!);
      expect(root.querySelector('[data-act=sent]')).not.toBeNull();
    }
  });

  it('uses actual goalie shots and opponents, never giving a drafted or real prospect a scripted voice', async () => {
    const { call } = open(midSeason);
    const board = call<DraftBoardView>({ type: 'get', view: { kind: 'draftBoard' } });
    const goalie = board.rows.find(r => r.position === 'G' && !r.real && r.gp > 0)!;
    const view = call<ProspectPanelView>({ type: 'get', view: { kind: 'prospectPanel', id: goalie.id } });
    const panel = (v: ProspectPanelView) => prospectPanel(v, { onStar: async () => {}, onSend: async () => {} });
    const root = panel(view);
    await click(root.querySelector('[data-tab="interview"]')!);
    const questions = root.querySelector('.draft-interview')!.textContent!;
    expect(view.games.some(g => g.sa && questions.includes(g.sa + ' shots against ' + g.opponent))).toBe(true);
    expect(panel({ ...view, real: true }).querySelector('[data-tab="interview"]')).toBeNull();
    expect(panel({ ...view, row: { ...view.row, club: 'VAN' } }).querySelector('[data-tab="interview"]')).toBeNull();
  });
});

describe('pre-draft meetings', () => {
  it('lets you interview until the draft opens without starting pick one, then only read the notes', async () => {
    const { forgetSelections } = await import('./prospects');
    const { lotteryPage } = await import('./lottery');
    const { clearClock } = await import('../draft-clock');
    const { runningSeconds, rivalNow, syncDraftClock } = await import('./draft-clock');
    clearClock();
    forgetSelections();
    syncDraftClock(null);
    try {
      const { app, call, handler } = open(closed);
      const draft = () => handler.state()!.draft!;
      const address = 'a[href="#/draft/interviews"]';
      const board = await page(draftPage, app);
      // The meetings are the combine's, a step of its own between the lottery and the draft.
      expect(board.querySelector(address)).toBeNull();
      const lottery = await page(lotteryPage, app);
      const early = await page(draftPage, app, ['interviews']);
      expect(early.querySelector('a[href="#/lottery"]')).not.toBeNull();
      expect(early.querySelector('.clock,.picks-strip,[data-act=draft]')).toBeNull();
      const candidate = rows(early)[0]!;
      await click(candidate.querySelector('a.plink')!);
      const question = early.querySelector('.draft-interview button')!;
      await click(question);
      expect(candidate.querySelector('.met-prospect')).not.toBeNull();
      await click(lottery.querySelector('[data-act=reveal-all]')!);
      expect(lottery.querySelector('[data-act=to-combine]')).not.toBeNull();
      const ready = await page(draftPage, app, ['interviews']);
      expect(ready.querySelector('.pre-draft-link')!.textContent).toBe('Start draft');
      expect(ready.querySelector('.interview-reply')!.textContent).toContain(question.textContent);
      const follow = ready.querySelector('.draft-interview button')!;
      await click(follow);
      expect(runningSeconds()).toBeNull();
      expect(rivalNow()).toBeNull();
      expect(draft().at).toBe(0);
      const live = await page(draftPage, app);
      expect(live.querySelector(address)).toBeNull();
      const savedAtFirstPick = call<string>({ type: 'get', view: { kind: 'save' } });
      const resumed = open(savedAtFirstPick);
      forgetSelections();
      clearClock();
      syncDraftClock(null);
      const back = await page(prospectPage, resumed.app, [candidate.dataset.id!]);
      await click(back.querySelector('[data-tab=interview]')!);
      expect(back.querySelector('.interview-reply')!.textContent).toContain(follow.textContent);
      expect(back.querySelector('.draft-interview button')).toBeNull();
      expect((await page(lotteryPage, resumed.app)).querySelector(address)).toBeNull();
      expect((await page(lotteryPage, app)).querySelector(address)).toBeNull();
      await click(live.querySelector('tr[data-id="' + candidate.dataset.id + '"] a.plink')!);
      const notes = live.querySelector('[data-tab=interview]')!;
      expect(notes.textContent).toBe('Notes');
      await click(notes);
      expect(live.querySelector('.interview-reply')!.textContent).toContain(follow.textContent);
      expect(live.querySelector('.draft-interview button')).toBeNull();
      expect((await page(draftPage, app, ['interviews'])).querySelector('.pre-draft-head')).toBeNull();
      call({ type: 'draftSim', until: 'next' });
      forgetSelections();
      const active = call<DraftBoardView>({ type: 'get', view: { kind: 'draftBoard' } });
      const another = active.rows.find(row => !row.real && row.id !== candidate.dataset.id)!;
      const profile = await page(prospectPage, app, [another.id]);
      expect(profile.querySelector('[data-tab=interview]')).toBeNull();
    } finally {
      clearClock();
      syncDraftClock(null);
      forgetSelections();
    }
  }, 30000);
});
