import { bodyRadius, FACEOFF_DOTS, RINK, type ContestKind, type ContestState, type GameState, type PlayerDef, type Side, type Vec2 } from '@hockey/engine';

const MARGIN = 2;
const TIRED_BELOW = 0.45;
/** Skaters are drawn this many times their true radius (at least `minRadiusPx`, scaled by body size) so numbers can be read. */
const EXAGGERATE = 2.2;

export type Palette = {
  home: string; away: string; ice: string; boards: string; centreLine: string; blueLine: string; goalLine: string;
  crease: string; net: string; contestLine: string; labelBg: string; labelText: string; outline: string; puck: string; puckRing: string;
  /** Balance ring tones, the knock arrow, the contact line and the check line. */
  ringOk: string; ringOff: string; ringDown: string; knock: string; contact: string; check: string;
};

export const LIGHT: Palette = {
  home: '#d62839', away: '#1b64d6', ice: '#eef6fb', boards: '#7b8794', centreLine: '#d6404e', blueLine: '#3a74c9', goalLine: '#d6404e',
  crease: 'rgba(80,150,230,0.35)', net: '#555', contestLine: '#1b2330', labelBg: 'rgba(255,255,255,0.92)', labelText: '#111',
  outline: 'rgba(0,0,0,0.55)', puck: '#000', puckRing: '#fff',
  ringOk: '#2f9e44', ringOff: '#e08a00', ringDown: '#c92a2a', knock: '#111', contact: '#8e24aa', check: '#c2410c',
};

export const DARK: Palette = {
  home: '#ff5a5f', away: '#4d9bff', ice: '#1d2a38', boards: '#8fa0b5', centreLine: '#ff6b6b', blueLine: '#5aa0ff', goalLine: '#ff6b6b',
  crease: 'rgba(90,160,255,0.30)', net: '#b8c4d4', contestLine: '#e8ecf2', labelBg: 'rgba(18,22,29,0.92)', labelText: '#e8ecf2',
  outline: 'rgba(255,255,255,0.85)', puck: '#000', puckRing: '#fff',
  ringOk: '#5fd47a', ringOff: '#ffb340', ringDown: '#ff6b6b', knock: '#f4f7fb', contact: '#d98cf0', check: '#ff9a5c',
};

export type DrawOptions = {
  dark?: boolean;
  /** Smallest skater radius in canvas pixels (for a 0.4 m skater); keeps numbers legible on a small canvas. */
  minRadiusPx?: number;
  /** Balance rings, knock arrows, contact lines and check lines (default true). */
  contact?: boolean;
};

/** The arc of a skater's balance ring: the share of a full circle drawn, 0 when down, 1 when whole; and its colour key. */
export function balanceRing(bal: number): { share: number; tone: 'ok' | 'off' | 'down' } {
  const share = Math.min(1, Math.max(0, bal));
  return { share, tone: bal <= 0 ? 'down' : bal >= 0.6 ? 'ok' : 'off' };
}

/** A contact line's width in rink metres from its impulse: 0.08 at 0, 0.35 at 600 kg m/s and above. */
export function contactWidth(impulse: number): number {
  return 0.08 + 0.27 * Math.min(1, Math.max(0, impulse) / 600);
}

const KIND_NAMES: Record<ContestKind, string> = {
  boardBattle: 'Board battle',
  looseRace: 'Loose-puck race',
  hit: 'Hit',
  pokeCheck: 'Poke check',
  netFront: 'Net-front battle',
};

/** Pixel size of a canvas that shows the whole rink at `scale` pixels per metre, with a small margin. */
export function rinkSize(scale: number): { w: number; h: number } {
  return { w: scale * (2 * RINK.halfLength + 2 * MARGIN), h: scale * (2 * RINK.halfWidth + 2 * MARGIN) };
}

const surname = (name: string): string => name.trim().split(/\s+/).slice(-1)[0] ?? name;

/** For example `Board battle · pin · Osgood leading` (no leader yet: `Loose-puck race · race`). */
export function labelFor(c: ContestState, defs: Map<string, PlayerDef>): string {
  const kind = KIND_NAMES[c.kind];
  const parts = [kind, c.stage];
  if (c.leader !== null) parts.push(`${surname(defs.get(c.leader)?.name ?? c.leader)} leading`);
  return parts.join(' · ');
}

function rinkPath(ctx: CanvasRenderingContext2D, px: (x: number) => number, py: (y: number) => number, scale: number): void {
  const hl = RINK.halfLength, hw = RINK.halfWidth, r = RINK.cornerRadius;
  ctx.beginPath();
  ctx.moveTo(px(-hl + r), py(-hw));
  ctx.arcTo(px(hl), py(-hw), px(hl), py(-hw + r), r * scale);
  ctx.arcTo(px(hl), py(hw), px(hl - r), py(hw), r * scale);
  ctx.arcTo(px(-hl), py(hw), px(-hl), py(hw - r), r * scale);
  ctx.arcTo(px(-hl), py(-hw), px(-hl + r), py(-hw), r * scale);
  ctx.closePath();
}

function drawRink(ctx: CanvasRenderingContext2D, px: (x: number) => number, py: (y: number) => number, scale: number, pal: Palette): void {
  rinkPath(ctx, px, py, scale);
  ctx.fillStyle = pal.ice;
  ctx.fill();
  ctx.save();
  rinkPath(ctx, px, py, scale);
  ctx.clip();
  const vline = (x: number, colour: string, w: number): void => {
    ctx.strokeStyle = colour;
    ctx.lineWidth = w * scale;
    ctx.beginPath();
    ctx.moveTo(px(x), py(-RINK.halfWidth));
    ctx.lineTo(px(x), py(RINK.halfWidth));
    ctx.stroke();
  };
  vline(0, pal.centreLine, 0.3);
  vline(-RINK.blueLineX, pal.blueLine, 0.3);
  vline(RINK.blueLineX, pal.blueLine, 0.3);
  vline(-RINK.goalLineX, pal.goalLine, 0.1);
  vline(RINK.goalLineX, pal.goalLine, 0.1);
  ctx.strokeStyle = pal.blueLine;
  ctx.lineWidth = 0.1 * scale;
  ctx.beginPath();
  ctx.arc(px(0), py(0), 4.5 * scale, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = pal.centreLine;
  for (const d of [FACEOFF_DOTS.centre, ...FACEOFF_DOTS.neutral, ...FACEOFF_DOTS.end]) {
    ctx.beginPath();
    ctx.arc(px(d.x), py(d.y), (d === FACEOFF_DOTS.centre ? 0.3 : 0.25) * scale, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  for (const end of [1, -1]) {
    // Crease: half circle in front of the goal line.
    ctx.fillStyle = pal.crease;
    ctx.beginPath();
    ctx.arc(px(end * RINK.goalLineX), py(0), RINK.creaseRadius * scale, end === 1 ? Math.PI / 2 : -Math.PI / 2, end === 1 ? (3 * Math.PI) / 2 : Math.PI / 2);
    ctx.closePath();
    ctx.fill();
    // Net frame behind the goal line.
    ctx.strokeStyle = pal.net;
    ctx.lineWidth = 0.08 * scale;
    ctx.strokeRect(px(end === 1 ? RINK.goalLineX : -RINK.goalLineX - RINK.netDepth), py(-RINK.netHalfWidth), RINK.netDepth * scale, 2 * RINK.netHalfWidth * scale);
  }
  rinkPath(ctx, px, py, scale);
  ctx.strokeStyle = pal.boards;
  ctx.lineWidth = 0.2 * scale;
  ctx.stroke();
}

/** A line per contact touching now and a dashed line per check, over the discs so overlapping men still show them. */
function drawContactLines(ctx: CanvasRenderingContext2D, state: GameState, scale: number, pal: Palette, px: (x: number) => number, py: (y: number) => number): void {
  const at = new Map<string, { x: number; y: number }>();
  for (const s of state.skaters) if (s.onIce) at.set(s.id, s.pos);
  ctx.lineCap = 'round';
  for (const c of state.contacts) {
    if (c.lastTick < state.tick - 1) continue;
    const pa = at.get(c.a), pb = at.get(c.b);
    if (pa === undefined || pb === undefined) continue;
    ctx.strokeStyle = pal.contact;
    ctx.lineWidth = Math.max(1.5, contactWidth(c.impulse) * scale);
    ctx.beginPath();
    ctx.moveTo(px(pa.x), py(pa.y));
    ctx.lineTo(px(pb.x), py(pb.y));
    ctx.stroke();
  }
  ctx.setLineDash([Math.max(4, 0.6 * scale), Math.max(3, 0.4 * scale)]);
  for (const k of state.checks) {
    const ph = at.get(k.hitterId), pt = at.get(k.targetId);
    if (ph === undefined || pt === undefined) continue;
    ctx.strokeStyle = pal.check;
    ctx.lineWidth = Math.max(1.5, 0.12 * scale);
    ctx.beginPath();
    ctx.moveTo(px(ph.x), py(ph.y));
    ctx.lineTo(px(pt.x), py(pt.y));
    ctx.stroke();
  }
  ctx.setLineDash([]);
}

/** Balance rings, knock arrows and wind dots round each skater. Drawn under the discs. */
function drawContact(ctx: CanvasRenderingContext2D, state: GameState, defs: Map<string, PlayerDef>, scale: number, pal: Palette,
  px: (x: number) => number, py: (y: number) => number, radiusPx: (trueR: number) => number): void {
  for (let i = 0; i < state.skaters.length; i++) {
    const s = state.skaters[i]!;
    const b = state.bodies[i];
    if (!s.onIce || b === undefined) continue;
    const r = radiusPx(bodyRadius(defs.get(s.id)?.weightKg ?? 85));
    const x = px(s.pos.x), y = py(s.pos.y);
    const ring = balanceRing(b.bal);
    ctx.strokeStyle = ring.tone === 'ok' ? pal.ringOk : ring.tone === 'off' ? pal.ringOff : pal.ringDown;
    ctx.lineWidth = Math.max(2, r * 0.22);
    ctx.beginPath();
    ctx.arc(x, y, r * 1.5, -Math.PI / 2, -Math.PI / 2 + ring.share * Math.PI * 2);
    if (ring.share > 0) ctx.stroke();
    const jl = Math.hypot(b.jolt.x, b.jolt.y);
    if (jl >= 0.5) {
      const len = (jl / 4) * scale, ux = b.jolt.x / jl, uy = b.jolt.y / jl;
      const ex = x + ux * len, ey = y + uy * len, hs = Math.max(4, r * 0.4);
      ctx.strokeStyle = pal.knock;
      ctx.lineWidth = Math.max(2, r * 0.2);
      ctx.beginPath();
      ctx.moveTo(x, y); ctx.lineTo(ex, ey);
      ctx.moveTo(ex - ux * hs - uy * hs * 0.6, ey - uy * hs + ux * hs * 0.6); ctx.lineTo(ex, ey);
      ctx.lineTo(ex - ux * hs + uy * hs * 0.6, ey - uy * hs - ux * hs * 0.6);
      ctx.stroke();
    }
    if (b.wind < 0.5) {
      ctx.fillStyle = pal.ringOff;
      ctx.beginPath();
      ctx.arc(x + r * 1.1, y - r * 1.1, Math.max(2.5, r * 0.28), 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/** Draw the rink and everything on it. `scale` is pixels per metre; the canvas should be `rinkSize(scale)`. */
export function draw(ctx: CanvasRenderingContext2D, state: GameState, defs: Map<string, PlayerDef>, scale: number, opts: DrawOptions = {}): void {
  const pal = opts.dark ? DARK : LIGHT;
  const minR = opts.minRadiusPx ?? 0;
  const { w, h } = rinkSize(scale);
  const px = (x: number): number => w / 2 + x * scale;
  const py = (y: number): number => h / 2 + y * scale;
  const teamColour = (side: Side): string => pal[side];
  /** On-screen radius: exaggerated, never below minR (scaled by body size so light and heavy skaters still differ). */
  const radiusPx = (trueR: number): number => Math.max(EXAGGERATE * trueR * scale, (minR * trueR) / 0.4);
  ctx.clearRect(0, 0, w, h);
  drawRink(ctx, px, py, scale, pal);

  const pos = new Map<string, Vec2>();
  for (const s of state.skaters) if (s.onIce) pos.set(s.id, s.pos);
  pos.set(state.goalies.home.id, state.goalies.home.pos);
  pos.set(state.goalies.away.id, state.goalies.away.pos);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineCap = 'round';
  for (const c of state.contests) {
    const ps = c.participants.map((id) => pos.get(id)).filter((p): p is Vec2 => p !== undefined);
    ctx.strokeStyle = pal.contestLine;
    ctx.lineWidth = Math.max(2, 0.12 * scale);
    for (let i = 0; i < ps.length; i++) {
      for (let j = i + 1; j < ps.length; j++) {
        ctx.beginPath();
        ctx.moveTo(px(ps[i]!.x), py(ps[i]!.y));
        ctx.lineTo(px(ps[j]!.x), py(ps[j]!.y));
        ctx.stroke();
      }
    }
  }

  for (const side of ['home', 'away'] as const) {
    const g = state.goalies[side];
    const half = Math.max(1.6 * 0.55 * scale, minR * 1.25);
    ctx.fillStyle = teamColour(side);
    ctx.fillRect(px(g.pos.x) - half, py(g.pos.y) - half, 2 * half, 2 * half);
    ctx.strokeStyle = pal.outline;
    ctx.lineWidth = Math.max(2, half * 0.22);
    ctx.strokeRect(px(g.pos.x) - half, py(g.pos.y) - half, 2 * half, 2 * half);
    ctx.fillStyle = '#fff';
    ctx.font = `bold ${Math.round(half * 1.15)}px system-ui, sans-serif`;
    ctx.fillText(String(defs.get(g.id)?.number ?? ''), px(g.pos.x), py(g.pos.y));
  }

  if (opts.contact !== false) drawContact(ctx, state, defs, scale, pal, px, py, radiusPx);

  for (const s of state.skaters) {
    if (!s.onIce) continue;
    const def = defs.get(s.id);
    const r = radiusPx(bodyRadius(def?.weightKg ?? 85));
    const x = px(s.pos.x), y = py(s.pos.y);
    ctx.globalAlpha = s.energy < TIRED_BELOW ? 0.45 : 1;
    ctx.fillStyle = teamColour(s.side);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = pal.outline;
    ctx.lineWidth = Math.max(1, r * 0.1);
    ctx.stroke();
    // Facing tick pokes out past the disc.
    ctx.strokeStyle = pal.contestLine;
    ctx.lineWidth = Math.max(2, r * 0.22);
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(s.facing) * r, y + Math.sin(s.facing) * r);
    ctx.lineTo(x + Math.cos(s.facing) * r * 1.6, y + Math.sin(s.facing) * r * 1.6);
    ctx.stroke();
    if (s.id === state.carrierId) {
      ctx.strokeStyle = pal.contestLine;
      ctx.lineWidth = Math.max(2, r * 0.25);
      ctx.beginPath();
      ctx.arc(x, y, r * 1.25, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = '#fff';
    ctx.font = `bold ${Math.round(r * 1.2)}px system-ui, sans-serif`;
    ctx.fillText(String(def?.number ?? ''), x, y);
    if (s.downT > 0) {
      ctx.strokeStyle = '#000';
      ctx.lineWidth = Math.max(2, r * 0.3);
      const d = r * 0.9;
      ctx.beginPath();
      ctx.moveTo(x - d, y - d); ctx.lineTo(x + d, y + d);
      ctx.moveTo(x + d, y - d); ctx.lineTo(x - d, y + d);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  if (opts.contact !== false) drawContactLines(ctx, state, scale, pal, px, py);

  // The puck goes on top of the players: bigger than life, black with a contrasting ring.
  const puck = state.puck;
  const pr = Math.max(0.4 * scale, minR * 0.5);
  ctx.beginPath();
  ctx.arc(px(puck.pos.x), py(puck.pos.y) - puck.z * scale * 0.5, pr, 0, Math.PI * 2);
  ctx.fillStyle = pal.puck;
  ctx.fill();
  ctx.strokeStyle = pal.puckRing;
  ctx.lineWidth = Math.max(2, pr * 0.4);
  ctx.stroke();

  for (const c of state.contests) {
    const text = labelFor(c, defs);
    const fs = Math.max(10, Math.round(Math.max(0.9 * scale, minR * 1.3)));
    ctx.font = `${fs}px system-ui, sans-serif`;
    const tw = ctx.measureText(text).width;
    const lx = Math.min(w - tw / 2 - 4, Math.max(tw / 2 + 4, px(c.spot.x)));
    const ly = Math.max(fs, py(c.spot.y) - Math.max(1.8 * scale, minR * 2.2));
    ctx.fillStyle = pal.labelBg;
    ctx.fillRect(lx - tw / 2 - 3, ly - fs * 0.8, tw + 6, fs * 1.6);
    ctx.fillStyle = pal.labelText;
    ctx.fillText(text, lx, ly);
  }
}
