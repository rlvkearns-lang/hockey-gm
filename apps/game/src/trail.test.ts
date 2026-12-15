import { describe, expect, it } from 'vitest';
import { dropStep, emptyTrail, remember, rename, replaceTop, step, visit } from './trail';

const wheres = (t: { list: { where: string }[] }) => t.list.map((s) => s.where);

describe('the trail of screens', () => {
  it('a new screen is appended and becomes the current step', () => {
    const t = visit(visit(emptyTrail(), 'home'), 'standings');
    expect(wheres(t)).toEqual(['home', 'standings']);
    expect(t.at).toBe(1);
  });
  it('the same screen as the current step changes nothing', () => {
    const t = visit(visit(emptyTrail(), 'home'), 'standings');
    expect(visit(t, 'standings')).toBe(t);
  });
  it('a redirect replaces the current step, or starts the trail when it is empty', () => {
    expect(wheres(replaceTop(emptyTrail(), 'new'))).toEqual(['new']);
    const t = replaceTop(visit(visit(emptyTrail(), 'home'), 'standings'), 'roster');
    expect(wheres(t)).toEqual(['home', 'roster']);
    expect(t.at).toBe(1);
  });
  it('a replace that would make two neighbours the same screen merges them', () => {
    const t = replaceTop(visit(visit(emptyTrail(), 'home'), 'new'), 'home');
    expect(wheres(t)).toEqual(['home']);
    expect(t.at).toBe(0);
    expect(step(t, -1)).toBeNull();
  });
  it('a replace that makes no neighbours equal is a plain replace, and drops what was ahead', () => {
    let t = visit(visit(visit(emptyTrail(), 'home'), 'new'), 'x');
    t = step(t, -1)!.trail;
    t = replaceTop(t, 'y');
    expect(wheres(t)).toEqual(['home', 'y']);
  });
  it('no two neighbours are ever the same, whatever is visited or replaced', () => {
    let t = emptyTrail();
    const ops = ['a', 'b', 'a', 'a', 'c', 'b', 'c', 'a'];
    ops.forEach((w, i) => { t = i % 3 === 2 ? replaceTop(t, w) : visit(t, w); });
    for (let i = 1; i < t.list.length; i++) expect(t.list[i]!.where).not.toBe(t.list[i - 1]!.where);
    expect(t.list[t.at]).toBeDefined();
  });
  it('steps back and forward, and is null at either end', () => {
    let t = visit(visit(visit(emptyTrail(), 'home'), 'standings'), 'club/VAN');
    expect(step(t, 1)).toBeNull();
    const b = step(t, -1)!;
    expect(b.where).toBe('standings');
    t = b.trail;
    const b2 = step(t, -1)!;
    expect(b2.where).toBe('home');
    expect(step(b2.trail, -1)).toBeNull();
    const f = step(b2.trail, 1)!;
    expect(f.where).toBe('standings');
    expect(f.trail.at).toBe(1);
    expect(step(emptyTrail(), -1)).toBeNull();
  });
  it('a visit after stepping back drops what was ahead', () => {
    let t = visit(visit(visit(emptyTrail(), 'home'), 'standings'), 'club/VAN');
    t = step(step(t, -1)!.trail, -1)!.trail;
    t = visit(t, 'stats');
    expect(wheres(t)).toEqual(['home', 'stats']);
    expect(step(t, 1)).toBeNull();
  });
  it('keeps at most 50 steps, the oldest dropped', () => {
    let t = emptyTrail();
    for (let i = 0; i < 60; i++) t = visit(t, `p/${i}`);
    expect(t.list.length).toBe(50);
    expect(t.list[0]!.where).toBe('p/10');
    expect(t.list[49]!.where).toBe('p/59');
    expect(t.at).toBe(49);
  });
  it('remembers the scroll of the current step and gives it back on the way back', () => {
    let t = visit(emptyTrail(), 'standings');
    t = remember(t, 340);
    t = visit(t, 'club/VAN');
    t = remember(t, 20);
    const b = step(t, -1)!;
    expect(b.trail.list[b.trail.at]!.scroll).toBe(340);
    expect(step(b.trail, 1)!.trail.list[1]!.scroll).toBe(20);
  });
  it('does not change the trail it was given', () => {
    const t = visit(emptyTrail(), 'home');
    const before = JSON.stringify(t);
    visit(t, 'x'); remember(t, 5); replaceTop(t, 'y'); step(t, -1);
    expect(JSON.stringify(t)).toBe(before);
  });
  it('dropStep takes out a stale step and positions on the screen shown, steps ahead kept', () => {
    let t = emptyTrail();
    for (const w of ['home', 'standings', 'offseason', 'home', 'stats']) t = visit(t, w);
    t.at = 2; // a step back has landed on the stale one, from the second Home
    const d = dropStep(t, -1);
    expect(wheres(d)).toEqual(['home', 'standings', 'home', 'stats']);
    expect(d.list[d.at]!.where).toBe('home');
    expect(step(d, -1)!.where).toBe('standings');
    expect(step(d, 1)!.where).toBe('stats');
  });
  it('dropStep merges two equal steps that meet at the hole, keeping the one that is shown', () => {
    let t = emptyTrail();
    for (const w of ['home', 'offseason', 'home']) t = visit(t, w);
    t.at = 1;
    const d = dropStep(t, -1);
    expect(wheres(d)).toEqual(['home']);
    expect(d.at).toBe(0);
    expect(step(d, -1)).toBeNull();
    // and going forward
    t = emptyTrail();
    for (const w of ['home', 'offseason', 'home', 'stats']) t = visit(t, w);
    t.at = 1;
    const f = dropStep(t, 1);
    expect(wheres(f)).toEqual(['home', 'stats']);
    expect(f.list[f.at]!.where).toBe('home');
    expect(step(f, 1)!.where).toBe('stats');
  });

  it('a screen that renames itself keeps its place and what is ahead; a neighbour that is now the same screen is merged', () => {
    let t = visit(visit(visit(emptyTrail(), 'home'), 'trades/ANA'), 'player/1');
    t = step(t, -1)!.trail;
    const r = rename(t, 'trades/CHI');
    expect(wheres(r)).toEqual(['home', 'trades/CHI', 'player/1']);
    expect(r.at).toBe(1);
    // The step before is the same screen: one step, so Back is never a dead press.
    const m = rename(visit(visit(visit(emptyTrail(), 'home'), 'trades/CHI'), 'trades/ANA'), 'trades/CHI');
    expect(wheres(m)).toEqual(['home', 'trades/CHI']);
    expect(m.at).toBe(1);
    expect(step(m, -1)!.where).toBe('home');
    // The step ahead is the same screen.
    let a = visit(visit(visit(emptyTrail(), 'home'), 'trades/ANA'), 'trades/CHI');
    a = step(a, -1)!.trail;
    const n = rename(a, 'trades/CHI');
    expect(wheres(n)).toEqual(['home', 'trades/CHI']);
    expect(n.at).toBe(1);
    expect(rename(emptyTrail(), 'x')).toEqual(emptyTrail());
  });
  it('a step keeps what boot stores on it when its scroll is remembered', () => {
    const t = visit(emptyTrail(), 'player/1');
    t.list[0] = { ...t.list[0]!, from: { hash: '#/roster', label: 'Roster' } };
    expect(remember(t, 40).list[0]).toEqual({ where: 'player/1', scroll: 40, from: { hash: '#/roster', label: 'Roster' } });
  });
});
