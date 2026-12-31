/** People, the offer made in a talk, saying something back to another GM, an offer proposed again, and letting a man go from Contracts. jsdom, the real worker. */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BoardView, ContractsView, Summary, TalkThreadView } from '../protocol';
import { peopleBoard } from './board';
import { contractsPage } from './contracts';
import { talkPage } from './inbox';
import { market } from './market-rig';
import { flush, open, page, rig } from './test-rig';
import { takeCarried } from './trade-card';

vi.mock('../store', async (orig) => ({ ...(await orig<typeof import('../store')>()), autosave: vi.fn() }));

let json = '';
beforeAll(() => {
  const r = rig();
  r.call({ type: 'new', club: 'VAN', seed: 7 });
  for (let i = 0; i < 9; i++) r.call({ type: 'sim', stop: 'week' } as never);
  json = r.call<string>({ type: 'get', view: { kind: 'save' } } as never);
}, 120_000);
beforeEach(() => { document.body.replaceChildren(); });

function ready(from = json) {
  const rg = open(from), app = rg.app as unknown as { summary: Summary; setSummary: (s: Summary) => void };
  app.summary = rg.call<Summary>({ type: 'get', view: { kind: 'summary' } } as never);
  app.setSummary = (s) => { app.summary = s; };
  return rg;
}
type Rig = ReturnType<typeof ready>;
const all = <E extends Element = HTMLElement>(root: ParentNode, sel: string) => [...root.querySelectorAll(sel)] as E[];
const get = <T,>(rg: Rig, view: unknown) => rg.call<T>({ type: 'get', view } as never);
const thread = (rg: Rig, who: string) => get<TalkThreadView>(rg, { kind: 'talkThread', who });

/** Gives a word to the first man who will hear one, and returns whose it was. */
function promised(rg: Rig): string {
  for (const m of get<BoardView>(rg, { kind: 'board' }).men) for (let i = 0; i < 3; i++) {
    const say = thread(rg, m.who).say ?? [], word = say.find((s) => s.promise);
    if (word !== undefined) { rg.call({ type: 'talkSay', who: m.who, key: word.key } as never); return m.who; }
    const next = say.find((s) => !s.pick && !s.offer);
    if (next === undefined) break;
    rg.call({ type: 'talkSay', who: m.who, key: next.key } as never);
  }
  throw new Error('nobody to promise');
}

describe('People', () => {
  it('everybody on the team is there once, with how he seems and where he stands with the GM, and his row opens his talk', async () => {
    const rg = ready(), v = get<BoardView>(rg, { kind: 'board' }), root = await page(peopleBoard, rg.app);
    const team = rg.handler.state()!.clubs.find((c) => c.id === 'VAN')!.players;
    expect(new Set(v.men.map((m) => m.who))).toEqual(new Set(team.map((p) => `player:${p.id}`)));
    expect(all(root, '.pb-row')).toHaveLength(team.length);
    expect(all(root, '.pb-row').map((r) => r.getAttribute('href'))).toEqual(v.men.map((m) => `#/talk/${encodeURIComponent(m.who)}`));
    for (const row of all(root, '.pb-row')) {
      expect(row.querySelector('.pb-mood[aria-label]')).not.toBeNull();
      expect(row.querySelector('.pb-trust')!.getAttribute('aria-label')).toMatch(/^With you: /);
      // How he feels is a mark and his words, never a figure.
      expect(row.textContent).not.toMatch(/-?0\.\d|\d+%/);
    }
    expect(v.men.some((m) => m.words !== undefined)).toBe(true);
  });

  it('a promise is listed with how it is going, marked by his name and under the line it was said in', async () => {
    const rg = ready(), who = promised(rg), v = get<BoardView>(rg, { kind: 'board' }), mine = v.promises.find((p) => p.who === who && p.state === 'open')!;
    expect(mine.note).toBeTruthy();
    const list = await page(peopleBoard, rg.app, ['promises']);
    const row = all(list, '.pb-promise').find((r) => r.querySelector('a')!.getAttribute('href') === `#/talk/${encodeURIComponent(who)}`)!;
    expect(row.textContent).toContain(mine.label);
    expect(row.querySelector('.pr-mark')!.getAttribute('aria-label')).toMatch(/^Still open/);
    expect(row.querySelector('a.btn')!.getAttribute('href')).toBe(mine.act!.href);
    const men = await page(peopleBoard, rg.app);
    expect(all(men, '.pb-row').find((r) => r.getAttribute('href') === `#/talk/${encodeURIComponent(who)}`)!.querySelector('.pb-pr')).not.toBeNull();
    const talk = await page(talkPage, rg.app, [encodeURIComponent(who)]);
    expect(talk.querySelector('.tl-me .tl-word')!.textContent).toContain(mine.label);
  });

  it('the staff stand behind their tab', async () => {
    const rg = ready(), v = get<BoardView>(rg, { kind: 'board' }), root = await page(peopleBoard, rg.app, ['staff']);
    expect(all(root, '.pb-name b').map((x) => x.textContent)).toEqual(v.staff.map((s) => s.name));
    expect(root.querySelector('.pill[aria-current="page"]')!.textContent).toBe('Staff');
  });
});

describe('an offer in a talk', () => {
  it('in the season a man in his last year can be offered his next deal, and his ask signs him', async () => {
    const rg = ready(), v = get<ContractsView>(rg, { kind: 'contracts' });
    expect(v.early).toBeDefined();
    const r = v.expiring.find((x) => x.canOffer && x.closed === null && x.room >= x.ask.capHit)!, who = `player:${r.id}`;
    (rg.app.client as unknown as Record<string, unknown>).offerResign = async (player: string, terms: unknown) => rg.call({ type: 'offerResign', player, terms } as never);
    const root = await page(talkPage, rg.app, [encodeURIComponent(who), 'offer']);
    const years = root.querySelector('.df output')!, start = years.textContent;
    root.querySelector<HTMLButtonElement>(r.ask.years > 1 ? '[aria-label="Fewer years"]' : '[aria-label="More years"]')!.click();
    expect(years.textContent).not.toBe(start);
    root.querySelector<HTMLButtonElement>('[data-act="take-ask"]')!.click();
    expect(years.textContent).toBe(start);
    root.querySelector<HTMLButtonElement>('[data-act="offer"]')!.click();
    await flush();
    await flush();
    expect(get<ContractsView>(rg, { kind: 'contracts' }).expiring.find((x) => x.id === r.id)!.signed).toMatchObject(r.ask);
    expect(all(root, '.tl-text').length).toBeGreaterThanOrEqual(2);
    expect(root.querySelector('.df')).toBeNull();
  });

  it('money that is not a number is asked for again and nothing is sent', async () => {
    const rg = ready(), r = get<ContractsView>(rg, { kind: 'contracts' }).expiring.find((x) => x.canOffer && x.closed === null)!, send = vi.fn();
    (rg.app.client as unknown as Record<string, unknown>).offerResign = send;
    const root = await page(talkPage, rg.app, [encodeURIComponent(`player:${r.id}`), 'offer']);
    root.querySelector<HTMLInputElement>('.df-money input')!.value = 'lots';
    root.querySelector<HTMLButtonElement>('[data-act="offer"]')!.click();
    expect(root.querySelector('.df-note')!.textContent).toBe('Enter a cap hit');
    expect(send).not.toHaveBeenCalled();
  });
});

describe('another GM’s offer', () => {
  /** A morning with an offer open from a GM who will hear something back. */
  function offered(): { rg: Rig; who: string } {
    const rg = ready();
    for (let i = 0; i < 40; i++) {
      const o = rg.handler.state()!.trade!.offers.find((x) => thread(rg, `gm:${x.from}`).say?.some((s) => s.key === 'more'));
      if (o !== undefined) return { rg, who: `gm:${o.from}` };
      rg.call({ type: 'sim', stop: 'day' } as never);
    }
    throw new Error('no offer came');
  }

  it('can be answered with words, and the pieces of his team can be asked for', async () => {
    const { rg, who } = offered(), root = await page(talkPage, rg.app, [encodeURIComponent(who)]), before = all(root, '.tl').length;
    root.querySelector<HTMLButtonElement>('.say-row[data-key="ask"]')!.click();
    const v = thread(rg, who);
    expect(all(root, '.say-pieces button').map((b) => b.textContent)).toEqual(v.pieces!.map((p) => p.text));
    root.querySelector<HTMLButtonElement>('.say-back')!.click();
    root.querySelector<HTMLButtonElement>('.say-row[data-key="more"]')!.click();
    await flush();
    await flush();
    expect(all(root, '.tl').length).toBeGreaterThanOrEqual(before + 2);
  });

  it('once it is off the table it can be put on the Trades page again, filled in', async () => {
    const { rg, who } = offered(), offer = rg.handler.state()!.trade!.offers.find((o) => `gm:${o.from}` === who)!;
    rg.call({ type: 'answerOffer', offer: offer.id, accept: false } as never);
    const went: string[] = [];
    (rg.app as unknown as { go: (x: string) => void }).go = (x) => { went.push(x); };
    const root = await page(talkPage, rg.app, [encodeURIComponent(who)]);
    all<HTMLButtonElement>(root, '[data-act="again"]').at(-1)!.click();
    expect(went).toEqual([`#/trades/${encodeURIComponent(offer.from)}`]);
    const c = takeCarried()!;
    expect(c.team).toBe(offer.from);
    expect(c.gives).toEqual(offer.deal.gets);
    expect(c.gets).toEqual(offer.deal.gives);
  });
});

describe('letting a man go', () => {
  it('Release on the re-signing page asks once more, costs nothing, and he is on the market', async () => {
    const r = market('resign'), root = await page(contractsPage, r.app), before = r.contracts();
    const man = before.expiring.find((x) => x.canRelease)!, row = () => root.querySelector<HTMLElement>(`.expiring tr[data-id="${man.id}"]`);
    row()!.querySelector<HTMLButtonElement>('[data-act="release"]')!.click();
    expect(r.contracts().expiring).toHaveLength(before.expiring.length);
    root.querySelector<HTMLButtonElement>('[data-act="confirm-release"]')!.click();
    await flush();
    await flush();
    const after = r.contracts();
    expect(after.expiring.some((x) => x.id === man.id)).toBe(false);
    expect(after.cap.dead).toBe(before.cap.dead);
    expect(row()).toBeNull();
    expect(r.handler.state()!.freeAgents!.some((f) => f.player.id === man.id)).toBe(true);
  });
});
