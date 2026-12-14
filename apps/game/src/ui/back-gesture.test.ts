import { afterEach, describe, expect, it } from 'vitest';
import { canScrollX, edgeBack, startBackGesture, wheelStep } from './back-gesture';

type Acc = { x: number; t: number };
const run = (events: { dx: number; dy?: number; t: number }[], acc: Acc = { x: 0, t: -Infinity }) => {
  const fired: { at: number; dir: -1 | 1 }[] = [];
  for (const e of events) {
    const r = wheelStep(acc, { deltaX: e.dx, deltaY: e.dy ?? 0, timeStamp: e.t });
    acc = r.acc;
    if (r.fire !== null) fired.push({ at: e.t, dir: r.fire });
  }
  return fired;
};
/** A recorded-looking swipe: a ramp of small events 16 ms apart. */
const swipe = (sign: 1 | -1, start: number) => [4, 9, 15, 22, 28, 30, 26, 20, 14, 9, 5, 3].map((d, i) => ({ dx: sign * d, dy: 1, t: start + i * 16 }));

describe('wheelStep', () => {
  it('fires back once when the run reaches -120, and not again for the rest of the swipe', () => {
    const fired = run(swipe(-1, 1000).concat(swipe(-1, 1200)));
    expect(fired.length).toBe(1);
    expect(fired[0]!.dir).toBe(-1);
  });
  it('fires forward at +120', () => { expect(run(swipe(1, 50).map((e) => ({ ...e, dx: e.dx * 2 }))).map((f) => f.dir)).toEqual([1]); });
  it('does not fire again within 600 ms, and does after', () => {
    const big = (t: number) => ({ dx: -130, dy: 0, t });
    expect(run([big(1000), big(1300), big(1599)]).length).toBe(1);
    expect(run([big(1000), big(1650)]).length).toBe(2);
  });
  it('a mostly vertical run never fires', () => {
    const ev = Array.from({ length: 40 }, (_, i) => ({ dx: -20, dy: 15, t: 1000 + i * 16 }));
    expect(run(ev)).toEqual([]);
  });
  it('a pause over 200 ms resets the sum', () => {
    expect(run([{ dx: -80, t: 1000 }, { dx: -80, t: 1250 }])).toEqual([]);
    expect(run([{ dx: -80, t: 1000 }, { dx: -80, t: 1150 }]).length).toBe(1);
  });
  it('slow small events that never add up inside the window do not fire', () => {
    expect(run(Array.from({ length: 30 }, (_, i) => ({ dx: -10, t: 1000 + i * 250 })))).toEqual([]);
  });
});

describe('canScrollX', () => {
  const wide = (left: number) => {
    const root = document.createElement('div');
    const wrap = document.createElement('div');
    wrap.style.overflowX = 'auto';
    const cell = document.createElement('td');
    wrap.append(cell);
    root.append(wrap);
    document.body.append(root);
    Object.defineProperty(wrap, 'scrollWidth', { value: 900 });
    Object.defineProperty(wrap, 'clientWidth', { value: 300 });
    wrap.scrollLeft = left;
    return { root, wrap, cell };
  };
  afterEach(() => document.body.replaceChildren());
  it('a wide table scrolled to the middle can scroll both ways', () => {
    const { root, cell } = wide(200);
    expect(canScrollX(cell, -1, root)).toBe(true);
    expect(canScrollX(cell, 1, root)).toBe(true);
  });
  it('at its left end it cannot go back, and at its right end it cannot go forward', () => {
    const a = wide(0);
    expect(canScrollX(a.cell, -1, a.root)).toBe(false);
    expect(canScrollX(a.cell, 1, a.root)).toBe(true);
    document.body.replaceChildren();
    const b = wide(600);
    expect(canScrollX(b.cell, 1, b.root)).toBe(false);
    expect(canScrollX(b.cell, -1, b.root)).toBe(true);
  });
  it('plain text, null and an element that does not overflow are false', () => {
    const root = document.createElement('div');
    const p = document.createElement('p');
    root.append(p);
    document.body.append(root);
    expect(canScrollX(p, -1, root)).toBe(false);
    expect(canScrollX(null, 1, root)).toBe(false);
    p.style.overflowX = 'auto';
    expect(canScrollX(p, 1, root)).toBe(false);
  });
});

describe('the edge swipe', () => {
  it('from the left edge, far enough, quick enough, mostly sideways: back', () => {
    expect(edgeBack({ x: 10, y: 300, t: 0 }, { x: 140, y: 320, t: 300 })).toBe(true);
  });
  it('starting away from the edge, too short, too slow or mostly vertical: not', () => {
    expect(edgeBack({ x: 60, y: 300, t: 0 }, { x: 200, y: 300, t: 300 })).toBe(false);
    expect(edgeBack({ x: 10, y: 300, t: 0 }, { x: 70, y: 300, t: 200 })).toBe(false);
    expect(edgeBack({ x: 10, y: 300, t: 0 }, { x: 140, y: 300, t: 700 })).toBe(false);
    expect(edgeBack({ x: 10, y: 300, t: 0 }, { x: 120, y: 500, t: 300 })).toBe(false);
  });
});

describe('startBackGesture', () => {
  const calls: string[] = [];
  let stop = () => {};
  const setup = () => {
    calls.length = 0;
    const root = document.createElement('div');
    document.body.append(root);
    stop = startBackGesture(root, { onBack: () => calls.push('back'), onForward: () => calls.push('forward') });
    return root;
  };
  afterEach(() => { stop(); document.body.replaceChildren(); });
  const key = (target: EventTarget, init: KeyboardEventInit) => target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));

  it('Alt + ArrowLeft goes back and Alt + ArrowRight forward', () => {
    const root = setup();
    key(root, { key: 'ArrowLeft', altKey: true });
    key(root, { key: 'ArrowRight', altKey: true });
    key(root, { key: 'ArrowLeft' });
    expect(calls).toEqual(['back', 'forward']);
  });
  it('not while a text field has the focus', () => {
    const root = setup();
    const input = document.createElement('input');
    root.append(input);
    input.focus();
    key(input, { key: 'ArrowLeft', altKey: true });
    expect(calls).toEqual([]);
  });
  it('a wheel run fires back once, and the event is cancelled only when it fired', () => {
    const root = setup();
    const evs = [-30, -30, -30, -30, -30].map((dx) => { const e = new WheelEvent('wheel', { deltaX: dx, deltaY: 0, bubbles: true, cancelable: true }); root.dispatchEvent(e); return e; });
    expect(calls).toEqual(['back']);
    expect(evs.map((e) => e.defaultPrevented)).toEqual([false, false, false, true, false]);
  });
  it('over a wide table that can still scroll that way, nothing fires', () => {
    const root = setup();
    const wrap = document.createElement('div');
    wrap.style.overflowX = 'auto';
    Object.defineProperty(wrap, 'scrollWidth', { value: 900 });
    Object.defineProperty(wrap, 'clientWidth', { value: 300 });
    wrap.scrollLeft = 200;
    root.append(wrap);
    for (let i = 0; i < 10; i++) wrap.dispatchEvent(new WheelEvent('wheel', { deltaX: -40, deltaY: 0, bubbles: true, cancelable: true }));
    expect(calls).toEqual([]);
  });
  it('a wheel with ctrl (a pinch) or shift held never fires', () => {
    const root = setup();
    for (const init of [{ ctrlKey: true }, { shiftKey: true }]) {
      for (let i = 0; i < 6; i++) root.dispatchEvent(new WheelEvent('wheel', { deltaX: -40, deltaY: 0, bubbles: true, cancelable: true, ...init }));
    }
    expect(calls).toEqual([]);
  });
  it('a swipe that began on a table keeps belonging to it when the table reaches its end; a pause ends that', () => {
    const root = setup();
    const wrap = document.createElement('div');
    wrap.style.overflowX = 'auto';
    Object.defineProperty(wrap, 'scrollWidth', { value: 900 });
    Object.defineProperty(wrap, 'clientWidth', { value: 300 });
    wrap.scrollLeft = 90;
    root.append(wrap);
    const send = (at: number) => { const e = new WheelEvent('wheel', { deltaX: -40, deltaY: 0, bubbles: true, cancelable: true }); Object.defineProperty(e, 'timeStamp', { value: at }); wrap.dispatchEvent(e); };
    send(1000); // the table can still scroll back
    wrap.scrollLeft = 0; // it has reached its left end
    for (let i = 1; i <= 6; i++) send(1000 + i * 20);
    expect(calls).toEqual([]);
    for (let i = 0; i < 4; i++) send(2000 + i * 20); // a new swipe after a pause
    expect(calls).toEqual(['back']);
  });
  it('a touch from the left edge goes back; one from the middle does not', () => {
    const root = setup();
    const touch = (type: string, x: number, y: number) => {
      const e = new Event(type, { bubbles: true });
      const list = [{ clientX: x, clientY: y }];
      Object.defineProperty(e, type === 'touchend' ? 'changedTouches' : 'touches', { value: list });
      Object.defineProperty(e, 'changedTouches', { value: list });
      root.dispatchEvent(e);
    };
    touch('touchstart', 8, 300); touch('touchend', 150, 310);
    touch('touchstart', 150, 300); touch('touchend', 300, 300);
    expect(calls).toEqual(['back']);
  });
  it('the stopper removes the listeners', () => {
    const root = setup();
    stop();
    key(root, { key: 'ArrowLeft', altKey: true });
    expect(calls).toEqual([]);
  });
});
