/** The hover card on a prospect's name (any `a.plink` to `#/prospect/ID`): the facts, and what the staff knows. jsdom, fake timers. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LeagueFile } from '@hockey/league';
import leagueJson from '@hockey/data/league.json';
import type { DraftBoardView, FromWorker, PlayerCard, ProspectPanelView, Request } from '../protocol';
import { createHandler } from '../worker';
import { h, playerLink, setClubTags } from './dom';
import { prospectHref } from './prospects';
import { playerCards, type PlayerCards } from './player-card';

const FILE = leagueJson as unknown as LeagueFile;
const handler = createHandler(undefined, FILE);
let n = 0;
const call = <T,>(msg: Request): T => {
  let reply: FromWorker | undefined;
  handler.handle({ ...msg, id: ++n } as never, (m) => { if (m.type === 'reply') reply = m; });
  if (reply === undefined || reply.type !== 'reply') throw new Error('no reply');
  if (!reply.ok) throw new Error(reply.error);
  return reply.data as T;
};
call({ type: 'new', club: 'VAN', seed: 7 });
setClubTags(call({ type: 'get', view: { kind: 'clubs' } } as never));
const board = call<DraftBoardView>({ type: 'get', view: { kind: 'draftBoard' } } as never);
const skater = board.rows.find((r) => r.position !== 'G')!;
const panel = (id: string) => call<ProspectPanelView>({ type: 'get', view: { kind: 'prospectPanel', id } } as never);

describe('the prospect card', () => {
  let pc: PlayerCards;
  let ask: ReturnType<typeof vi.fn<(id: string) => Promise<PlayerCard>>>;
  let askProspect: ReturnType<typeof vi.fn<(id: string) => Promise<ProspectPanelView>>>;
  let answer: (id: string) => ProspectPanelView;
  let a: HTMLElement;
  const card = () => document.querySelector('.pc-card');
  const at = (ms: number) => vi.advanceTimersByTimeAsync(ms);
  const over = async (el: HTMLElement) => { el.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); await at(350); await at(0); };

  beforeEach(async () => {
    location.hash = '';
    await new Promise((r) => setTimeout(r, 5));
    vi.useFakeTimers();
    document.body.replaceChildren();
    answer = panel;
    ask = vi.fn(() => Promise.reject(new Error('not a player')));
    askProspect = vi.fn((id: string) => Promise.resolve(answer(id)));
    pc = playerCards({ ask, askProspect });
    a = h('a', { href: prospectHref(skater.id), class: 'plink' }, skater.name);
    document.body.append(h('main', null, a, ' ', playerLink('1', 'Player 1')));
  });
  afterEach(() => { pc.stop(); vi.useRealTimers(); document.body.replaceChildren(); });

  it('a prospect link asks for the prospect, never for a player; unscouted: the facts and Not scouted', async () => {
    await over(a);
    expect(askProspect).toHaveBeenCalledWith(skater.id);
    expect(ask).not.toHaveBeenCalled();
    const c = card()!;
    const v = panel(skater.id);
    expect(c.querySelector('.pc-name-link')!.textContent).toBe(skater.name);
    expect(c.querySelector('.pc-name-link')!.getAttribute('href')).toBe(prospectHref(skater.id));
    expect(c.querySelector('.pc-meta')!.textContent).toContain(`${skater.position} · ${v.bio.shoots} · ${skater.age}y`);
    expect(c.textContent).toContain(skater.team);
    expect(c.textContent).toContain(skater.league);
    expect(c.textContent).toContain('Not scouted');
    expect(c.querySelector('.stars')).toBeNull();
    expect(c.textContent).not.toMatch(/club/i);
  });

  it('scouted: stars in their colour, the range, the type, times seen and the comp; "?" while the type is not known', async () => {
    const base = panel(skater.id);
    const scouted = (type: string | null): ProspectPanelView => ({
      ...base, ourRank: 4, consensus: 9,
      row: { ...base.row, scouted: true, seen: 6, stars: 4, range: [74, 86], sure: 'medium', type, now: 61, role: 'Top six' },
      report: base.report === null ? null : { ...base.report },
    });
    answer = () => ({ ...scouted('Sniper'), report: { comp: { id: null, name: 'Sam Example' } } as never });
    await over(a);
    let c = card()!;
    expect(c.querySelector('.stars.pot-medium')).not.toBeNull();
    expect(c.textContent).toContain('74–86');
    expect(c.textContent).toContain('Sniper');
    expect(c.textContent).toContain('SEEN 6×');
    expect(c.textContent).toContain('Sam Example');
    expect(c.textContent).not.toContain('Not scouted');
    pc.invalidate();
    answer = () => scouted(null);
    await over(a);
    c = card()!;
    expect(c.querySelector('.pc-type')!.textContent).toBe('?');
  });

  it('a drafted prospect shows who holds him and his pick; the season line is the panel\'s cells', async () => {
    const base = panel(skater.id);
    answer = () => ({ ...base, row: { ...base.row, rank: null, club: 'SJS', picked: { year: 2027, round: 1, overall: 6 } }, season: [{ k: 'GP', v: '31' }, { k: 'G', v: '12' }, { k: 'A', v: '20' }, { k: 'P', v: '32' }] });
    await over(a);
    const c = card()!;
    expect(c.querySelector('.pc-pick')!.textContent).toContain('R1 · 6 · 2027');
    expect(c.querySelector('.pc-pick .chip, .pc-pick .club, .pc-pick [class*="chip"]')).not.toBeNull();
    expect(c.textContent).toContain('31 GP · 12 G · 20 A · 32 P');
  });

  it('without a way to ask for prospects a prospect link shows no card and asks for nothing', async () => {
    pc.stop();
    pc = playerCards({ ask });
    await over(a);
    expect(card()).toBeNull();
    expect(ask).not.toHaveBeenCalled();
  });
});
