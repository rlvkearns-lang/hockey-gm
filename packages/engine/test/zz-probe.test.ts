import { it } from 'vitest';
import { listOptions } from '../src/options';
import { isOneTimerPass } from '../src/actions';
import { def, defs, place, stateWith } from './helpers';
it('probe', () => {
  for (const [px,py,lx,ly] of [[20,8,21,-5],[22,4,22,-3],[21,5,22,-3],[23,3,23,-2.5],[20,5,21,-4],[22,3,21,-3]]) {
    const st = stateWith({ carrier: 'home', puckX: px, puckY: py, carrierSlot: 'RW' });
    for (const k of st.skaters) if (k.side === 'away') k.pos = { x: -20, y: k.pos.y };
    place(st, 'home:C', 8, 0); place(st, 'home:LD', 5, 8); place(st, 'home:RD', 5, -8); place(st, 'home:LW', lx, ly);
    const rw = st.skaters.find((k) => k.id === st.carrierId)!;
    const r: any[] = [px,py,lx,ly,isOneTimerPass(st, rw, { x: lx, y: ly })];
    for (const [h,ph] of [[95,50],[45,100]]) {
      const ds = new Map(defs); ds.set('home-LW', { ...def({handEye:h, puckHandling: ph}), id: 'home-LW', position: 'LW' });
      const o = listOptions(st, ds.get('home-RW')!, ds, []).find((x) => x.kind === 'pass' && x.toId === 'home-LW');
      r.push(o?.chance, o?.value);
    }
    console.log(JSON.stringify(r));
  }
});
