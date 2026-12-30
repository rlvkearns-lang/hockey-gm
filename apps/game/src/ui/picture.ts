/**
 * A story's picture: the player's own action photo when there is one, else the back of his sweater, drawn in his team's colours with his name and number. The photos
 * are in bundles beside the page (`photos/<n>.json`, n = NHL id mod 64); a story without a man gets the team's crest.
 */
import type { StoryFace } from '../protocol';
import { clubTag, h } from './dom';
import { logoMark, logoOf } from './logos';
import { showPhotos } from './settings';

/** Sweater, trim, second trim: each team's home colours. */
const SWEATERS: Record<string, [string, string, string]> = {
  ANA: ['#111111', '#f47a38', '#b9975b'], BOS: ['#111111', '#fcb514', '#ffffff'], BUF: ['#003087', '#ffb81c', '#ffffff'], CAR: ['#cc0000', '#111111', '#ffffff'],
  CBJ: ['#002654', '#ce1126', '#ffffff'], CGY: ['#c8102e', '#f1be48', '#ffffff'], CHI: ['#cf0a2c', '#111111', '#ffffff'], COL: ['#6f263d', '#236192', '#d1d4d3'],
  DAL: ['#006847', '#111111', '#d6d9d8'], DET: ['#ce1126', '#ffffff', '#ffffff'], EDM: ['#ff4c00', '#041e42', '#ffffff'], FLA: ['#c8102e', '#041e42', '#b9975b'],
  LAK: ['#111111', '#a2aaad', '#ffffff'], MIN: ['#154734', '#a6192e', '#eaaa00'], MTL: ['#af1e2d', '#192168', '#ffffff'], NJD: ['#ce1126', '#111111', '#ffffff'],
  NSH: ['#ffb81c', '#041e42', '#ffffff'], NYI: ['#00539b', '#f47d30', '#ffffff'], NYR: ['#0038a8', '#ce1126', '#ffffff'], OTT: ['#111111', '#c8102e', '#ffffff'],
  PHI: ['#f74902', '#111111', '#ffffff'], PIT: ['#111111', '#fcb514', '#ffffff'], SEA: ['#001628', '#99d9d9', '#e9072b'], SJS: ['#006d75', '#111111', '#ffffff'],
  STL: ['#002f87', '#fcb514', '#ffffff'], TBL: ['#002868', '#ffffff', '#ffffff'], TOR: ['#00205b', '#ffffff', '#ffffff'], UTA: ['#111111', '#71afe5', '#ffffff'],
  VAN: ['#00205b', '#00843d', '#ffffff'], VGK: ['#b4975a', '#333f42', '#ffffff'], WPG: ['#041e42', '#ac162c', '#ffffff'], WSH: ['#c8102e', '#041e42', '#ffffff'],
};
const PLAIN: [string, string, string] = ['#3a4247', '#aeb9bd', '#ffffff'];

const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const luma = (hex: string): number => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).reduce((n, v, i) => n + v * [0.299, 0.587, 0.114][i]!, 0);

export function sweaterSvg(who: StoryFace): string {
  const [body, trim, second] = SWEATERS[who.team] ?? (clubTag(who.team) ? [clubTag(who.team)!.colour, '#ffffff', '#ffffff'] : PLAIN);
  // Letters read on the sweater and get the trim round them.
  const ink = luma(body) > 150 ? (luma(trim) < 110 ? trim : '#111111') : second === body ? '#ffffff' : luma(second) > 140 ? second : '#ffffff';
  const edge = trim === ink ? body : trim;
  const name = who.name.split(' ').slice(1).join(' ').toUpperCase() || who.name.toUpperCase();
  const size = Math.min(56, 455 / Math.max(6, name.length));
  const n = who.number === undefined || who.number <= 0 ? '' : String(who.number);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 540" preserveAspectRatio="xMidYMin slice" role="img" aria-label="${esc(who.name)}">
<defs>
<radialGradient id="g" cx=".5" cy=".3" r=".8"><stop offset="0" stop-color="${body}" stop-opacity=".5"/><stop offset="1" stop-color="#0b0d0e"/></radialGradient>
<linearGradient id="f" x1="0" x2="1"><stop offset="0" stop-color="#000" stop-opacity=".42"/><stop offset=".22" stop-color="#000" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".07"/><stop offset=".78" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".42"/></linearGradient>
<clipPath id="b"><path d="M392 62Q480 96 568 62L668 92Q704 104 716 150L722 560H238L244 150Q256 104 292 92Z"/></clipPath>
<path id="n" d="M300 186Q480 146 660 186"/>
</defs>
<rect width="960" height="540" fill="#0b0d0e"/><rect width="960" height="540" fill="url(#g)"/>
<path d="M292 92Q226 112 196 190L96 540H252L262 210Z" fill="${body}"/><path d="M668 92Q734 112 764 190L864 540H708L698 210Z" fill="${body}"/>
<path d="M152 344L256 372L254 410L141 382Z M808 344L704 372L706 410L819 382Z" fill="${trim}"/><path d="M137 396L254 425L253 445L131 415Z M823 396L706 425L707 445L829 415Z" fill="${second}"/>
<path d="M292 92Q226 112 196 190L96 540H252L262 210Z M668 92Q734 112 764 190L864 540H708L698 210Z" fill="#000" opacity=".2"/>
<g clip-path="url(#b)"><rect x="230" y="50" width="500" height="520" fill="${body}"/><path d="M230 60H730V122Q480 158 230 122Z" fill="${trim}" opacity=".9"/><path d="M230 122Q480 158 730 122V133Q480 169 230 133Z" fill="${second}"/><rect x="230" y="50" width="500" height="520" fill="url(#f)"/></g>
<path d="M392 62Q480 96 568 62L560 48Q480 74 400 48Z" fill="${trim}"/>
<g font-family="'Space Grotesk',Arial,sans-serif" font-weight="700" text-anchor="middle" fill="${ink}" stroke="${edge}" stroke-linejoin="round" paint-order="stroke">
<text font-size="${size.toFixed(1)}" letter-spacing="3" stroke-width="5" dy="${(size * 0.75 + 12).toFixed(1)}"><textPath href="#n" startOffset="50%">${esc(name)}</textPath></text>
<text x="480" y="478" font-size="278" letter-spacing="-10" stroke-width="16">${n}</text></g></svg>`;
}

/** The team's crest on its own colour: a story about a team. */
function crest(team: string): HTMLElement {
  const el = h('span', { class: 'pic-crest' });
  const mark = logoOf(team, 'dark') === null ? null : logoMark(team, 'l', 'dark');
  if (mark !== null) el.append(mark);
  const [body] = SWEATERS[team] ?? PLAIN;
  el.style.setProperty('--pic', clubTag(team)?.colour ?? body);
  return el;
}

/** The bundles asked for so far, each the photos of the men whose NHL id ends up in it. One that did not come is asked for again the next time. */
const bundles = new Map<number, Promise<Record<string, string>>>();
async function photoOf(nhlId: number): Promise<string | null> {
  const n = nhlId % 64;
  let b = bundles.get(n);
  if (b === undefined) {
    b = fetch(`photos/${n}.json`).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<Record<string, string>>; });
    bundles.set(n, b);
  }
  try { const p = (await b)[nhlId]; return typeof p === 'string' ? `data:image/webp;base64,${p}` : null; } catch { bundles.delete(n); return null; }
}

export function picture(who: StoryFace | undefined, team: string): HTMLElement {
  const frame = h('span', { class: 'pic' });
  if (who === undefined) { frame.append(crest(team)); return frame; }
  const drawn = (): void => { const s = h('span', { class: 'pic-sweater' }); s.innerHTML = sweaterSvg(who).replace(/(id="|url\(#|href="#)([gfbn])\b/g, `$1$2${who.id.replace(/\W/g, '')}`); frame.replaceChildren(s); };
  if (who.nhlId === undefined || !showPhotos()) { drawn(); return frame; }
  void photoOf(who.nhlId).then((src) => {
    if (src === null) { drawn(); return; }
    const img = h('img', { alt: who.name, decoding: 'async', draggable: 'false' });
    img.onerror = drawn;
    img.src = src;
    frame.replaceChildren(img);
  });
  return frame;
}
