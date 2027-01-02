/**
 * What is worth stopping the GM for (`Summary.loud`): one of his men hurt for a while or done for good, a man who has come to talk, a blockbuster around the league,
 * a star of another team hurt, his own men's career marks and his own team's playoff place. Read from the league before and after an advance; everything smaller stays in the Inbox.
 */
import { isWaiting, medicalReport, type LeaguePlayer, type LeagueState, type Message } from '@hockey/league';
import type { LoudAlert } from './protocol';
import { assetValue, offersNow } from '@hockey/league';
import { kidMark, scoutName } from './views-look';
import { faceOf, jobOf, shown } from './views-talk';

/** Out this many days or more is loud for one of his own; a rival's star needs `starDays`. Ratings a man needs to be a star, and to make his trade a blockbuster. */
const LOUD = { ownDays: 7, starDays: 45, star: 90, blockbuster: 86, blockbusterGoalie: 90, over: 82, most: 6 };

/** What the scouts back from a quick look since `before` came to say. */
export const scoutsBack = (before: LeagueState, st: LeagueState): Message[] => {
  const first = before.talk?.next ?? 1, out = new Set((before.looks ?? []).filter((x) => x.done !== true).map((x) => `${x.scout}|${x.id}`));
  return (st.talk?.messages ?? []).filter((m) => m.id >= first && m.from === 'them' && m.kind === 'chat' && out.has(`${m.who}|${m.prospect?.id}`));
};

export function loudAlerts(before: LeagueState, st: LeagueState): LoudAlert[] {
  if (before.userClub !== st.userClub || before.seed !== st.seed) return [];
  const mine = st.userClub, out: { rank: number; a: LoudAlert }[] = [];
  const men = new Map<string, { p: LeaguePlayer; team: string }>();
  for (const c of st.clubs) for (const p of c.players) men.set(p.id, { p, team: c.id });
  for (const [team, list] of Object.entries(st.health?.reserves ?? {})) for (const p of list) if (!men.has(p.id)) men.set(p.id, { p, team });
  const prospect = (id: string): string => `#/prospect/${encodeURIComponent(id)}`;
  const player = (id: string): string => `#/player/${encodeURIComponent(id)}`;

  // Hurt: only the cases of the days just played, and only while he is still out.
  if (before.health !== undefined && st.health !== undefined && before.season === st.season) {
    const last = new Map(st.health.cases.slice(before.health.cases.length).map((c) => [c.id, c]));
    for (const c of last.values()) {
      const man = men.get(c.id), medical = medicalReport(st, c.id);
      if (man === undefined || medical === undefined) continue;
      const own = man.team === mine, days = c.cleared - c.day, face = faceOf(man.p), base = { team: man.team, face };
      if (c.ending) { if (own || man.p.overall >= LOUD.over) out.push({ rank: own ? 100 : 60, a: { ...base, kind: 'over', title: `${c.name}’s career is over`, medical: c.diagnosis, go: { href: player(c.id), label: 'His career' } } }); }
      else if (own && days >= LOUD.ownDays) out.push({ rank: 80 + Math.min(9, days / 10), a: { ...base, kind: 'hurt', title: `${c.name} is hurt`, medical, go: { href: '#/lines', label: 'Lineup' } } });
      else if (!own && days >= LOUD.starDays && man.p.overall >= LOUD.star) out.push({ rank: 40, a: { ...base, kind: 'star', title: `${c.name} is hurt`, medical, go: { href: player(c.id), label: 'His page' } } });
    }
  }

  // Somebody at his door.
  const first = before.talk?.next ?? 1;
  for (const m of st.talk?.messages ?? []) {
    if (m.id < first || m.kind !== 'chat' || m.from !== 'them' || !m.who.startsWith('player:') || !isWaiting(st, m)) continue;
    const id = m.who.slice(7), man = men.get(id);
    if (man === undefined || man.team !== mine) continue;
    out.push({ rank: m.voice?.event === 'request' ? 99 : 90, a: { kind: 'talk', team: mine, face: faceOf(man.p), title: `${man.p.name} wants to talk`, sub: jobOf(st, id), quote: shown(m), message: m.id, go: { href: `#/talk/${encodeURIComponent(m.who)}`, label: 'Talk to him' } } });
  }

  for (const m of scoutsBack(before, st)) {
    const man = { kind: 'prospect' as const, id: m.prospect!.id }, kid = kidMark(st, man);
    const offer = offersNow(st).find((o) => o.deal.gives.some((a) => a.kind === 'prospect' && a.id === man.id));
    out.push({ rank: 92, a: {
      kind: 'scout', team: mine, title: `${scoutName(st, m.who)} saw ${m.prospect!.name}`, quote: shown(m), message: m.id,
      ...(kid === undefined ? {} : { kid, value: Math.round(assetValue(st, mine, man)) }),
      go: offer === undefined ? { href: prospect(man.id), label: 'His page' } : { href: `#/trades/offer/${offer.id}`, label: 'The offer' },
    } });
  }

  // A big trade between two other teams, told by its biggest name.
  const known = new Set((before.trade?.done ?? []).map((t) => t.id));
  for (const t of st.trade?.done ?? []) {
    if (known.has(t.id) || t.from === mine || t.to === mine) continue;
    const moved = [...t.gives.map((a) => ({ a, to: t.to })), ...t.gets.map((a) => ({ a, to: t.from }))]
      .flatMap(({ a, to }) => { const man = a.kind === 'player' && a.id !== undefined ? men.get(a.id) : undefined; return man === undefined ? [] : [{ p: man.p, to }]; })
      .filter((x) => x.p.overall >= (x.p.position === 'G' ? LOUD.blockbusterGoalie : LOUD.blockbuster)).sort((a, b) => b.p.overall - a.p.overall);
    const top = moved[0];
    if (top === undefined) continue;
    out.push({ rank: 70 + (top.p.overall - 86) / 2, a: { kind: 'trade', team: top.to, face: faceOf(top.p), title: `${top.p.name} is traded`,
      trade: [{ team: t.to, gets: t.gives.map((a) => a.text) }, { team: t.from, gets: t.gets.map((a) => a.text) }], go: { href: player(top.p.id), label: 'His page' } } });
  }

  // His own men's career marks, and his own team in or out of the playoffs.
  const old = new Set(before.news);
  for (const n of st.news) {
    if (old.has(n) || n.club !== mine) continue;
    const man = n.player === undefined ? undefined : men.get(n.player);
    if (n.careerMark !== undefined && man !== undefined) out.push({ rank: 50, a: { kind: 'mark', team: mine, face: faceOf(man.p), title: n.text, go: { href: player(man.p.id), label: 'His career' } } });
    if (n.kind === 'clinch' || n.kind === 'eliminated') out.push({ rank: 95, a: { kind: n.kind, team: mine, title: n.kind === 'clinch' ? 'We’re in the playoffs' : 'We’re going to miss the playoffs', go: { href: '#/standings', label: 'Standings' } } });
  }
  return out.sort((a, b) => b.rank - a.rank).slice(0, LOUD.most).map((x) => x.a);
}
