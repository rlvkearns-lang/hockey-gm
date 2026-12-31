/**
 * The front page: which stories Home leads with, chosen from what happened in the league. The game decides the story, the facts and a plain headline; the AI may
 * write it better (`ask`), and only from those facts. What it wrote is kept on the save (`st.fronts`), so a story reads the same when he comes back to it.
 */
import type { SimResult } from '@hockey/sim';
import { injuryFor, medicalReport, publicRank, standings, type GameSlot, type LeaguePlayer, type LeagueState } from '@hockey/league';
import { addDays, monthDay, ord, splitClub } from './format';
import type { Story, StoryFace } from './protocol';
import { headlinePrompt } from './headline';
import { players, summary } from './views';

/** The most stories whose words are kept. */
export const FRONTS_CAP = 60;
const NUM = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const word = (n: number): string => NUM[n] ?? String(n);
const many = (n: number, one: string): string => (n === 1 ? (one === 'assist' ? 'an assist' : `a ${one}`) : `${word(n)} ${one}s`);
const lastName = (name: string): string => name.split(' ').slice(1).join(' ') || name;
const poss = (name: string): string => (/s$/.test(name) ? `${name}\u2019` : `${name}\u2019s`);
const ORD = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];
const ordWord = (n: number): string => ORD[n] ?? ord(n);

type Draft = Omit<Story, 'ask'> & { facts: string[]; rank: number };

type Night = {
  slot: GameSlot; us: 'home' | 'away'; opp: string; gf: number; ga: number; won: boolean; extra: '' | 'overtime' | 'shootout';
  box: SimResult | null;
};

function nightOf(st: LeagueState, slot: GameSlot, team: string): Night | null {
  const rec = st.results[slot.id];
  if (rec === undefined) return null;
  const us = slot.home === team ? 'home' : 'away', them = us === 'home' ? 'away' : 'home';
  const s = rec.result.score, d = rec.result.decidedIn;
  return { slot, us, opp: slot[them], gf: s[us], ga: s[them], won: rec.result.winner === us, extra: d === 'regulation' ? '' : d, box: rec.trimmed === true ? null : rec.result };
}

/** "two goals and an assist", "a goal", "three assists"; '' with no points. */
function pointsWords(g: number, a: number): string {
  return [g > 0 ? many(g, 'goal') : '', a > 0 ? many(a, 'assist') : ''].filter(Boolean).join(' and ');
}

export function storiesOf(st: LeagueState): Story[] {
  const me = st.userClub, sum = summary(st);
  const today = st.day;
  const who = players(st);
  const city = (id: string): string => { const { city: c, nick: n } = splitClub(st.clubs.find((x) => x.id === id)?.name ?? id); return c === 'New York' ? n : c; };
  const nick = (id: string): string => splitClub(st.clubs.find((x) => x.id === id)?.name ?? id).nick;
  const face = (id: string): StoryFace | undefined => {
    const x = who.get(id);
    return x === undefined ? undefined : { id, name: x.p.name, team: x.club, number: x.p.number, ...(x.p.nhlId > 0 ? { nhlId: x.p.nhlId } : {}) };
  };
  const nameOf = (id: string): string => who.get(id)?.p.name ?? id;
  const table = new Map(standings(st).map((r) => [r.club, r]));
  const rec = (id: string): string => { const r = st.records[id]!; return `${r.w}-${r.l}-${r.otl}`; };
  /** "Vancouver is", but "The Rangers are": the New York teams go by nickname, which is a plural. */
  const plural = (id: string): boolean => city(id) === nick(id);
  const subj = (id: string, one: string, more: string): string => (plural(id) ? `The ${nick(id)} ${more}` : `${city(id)} ${one}`);
  const standingLine = (id: string): string => { const r = table.get(id)!; return `${subj(id, 'is', 'are')} ${rec(id)}, ${ordWord(r.divisionRank)} in the ${r.division}`; };
  /** The team's leading scorer of the playoffs so far. */
  const playoffStar = (id: string): StoryFace | undefined => {
    const x = Object.entries(st.stats.playoffs.skaters).filter(([, v]) => v.club === id).sort((a, b) => b[1].g + b[1].a - a[1].g - a[1].a || b[1].g - a[1].g)[0];
    return x === undefined ? undefined : face(x[0]);
  };
  const out: Draft[] = [];
  const add = (d: Draft): void => { out.push(d); };
  const base = `${st.seed}|${st.season}`;

  // The summer: what the calendar is waiting on.
  if (st.offseason !== null) {
    const d = st.draft ?? null;
    const champ = st.playoffs?.champion ?? null;
    const year = d?.year ?? Number(st.season.slice(0, 4)) + 1;
    const man = (id: string | null | undefined): StoryFace | undefined => {
      const p = id === null || id === undefined ? undefined : (st.prospects ?? []).find((q) => q.id === id);
      return p === undefined ? undefined : { id: p.id, name: p.name, team: p.club ?? '', prospect: true };
    };
    if (sum.summer === 'lottery' && d !== null) {
      const mine = d.lottery.find((l) => l.club === me);
      add({
        key: `${base}|lottery`, rank: 100, team: me, href: '#/lottery',
        head: mine ? `${nick(me)} wait on the lottery` : 'Lottery night',
        deck: mine ? `${city(me)} went ${rec(me)} and goes in ${ordWord(mine.before)}.` : `${city(d.lottery[0]!.club)} goes in with the best odds.`,
        facts: [`The ${year} draft lottery is about to be drawn.`, mine ? `${city(me)} finished ${rec(me)} and goes in ${ordWord(mine.before)}.` : `${city(me)} is not in the lottery.`, `${city(d.lottery[0]!.club)} has the best odds of the first pick.`],
      });
    }
    if (sum.summer === 'draft' && d !== null) {
      const left = publicRank(st, d.year).filter((id) => (st.prospects ?? []).find((q) => q.id === id)?.club === null);
      const top = man(left[0]);
      const next = d.picks.slice(d.at).find((k) => k.club === me);
      const clock = d.picks[d.at];
      const first = d.at === 0;
      add({
        key: `${base}|draft|${d.at}`, rank: 100, team: me, href: '#/draft', ...(top ? { who: top } : {}),
        head: next === undefined ? `The ${d.year} draft` : first ? `${city(me)} picks ${ordWord(next.overall)}` : next.overall === clock?.overall ? `${city(me)} is on the clock` : `${city(me)} is up at ${next.overall}`,
        deck: top === undefined ? '' : first ? `${city(clock?.club ?? me)} has the first pick. ${top.name} tops the lists.` : `${top.name} is the best name left on the lists.`,
        facts: [`The ${d.year} draft.`, ...(next ? [`${city(me)} has pick number ${next.overall}.`] : []), ...(clock ? [`${city(clock.club)} is on the clock with pick number ${clock.overall}.`] : []), ...(top ? [`${top.name} is the top player still available on the public lists.`] : [])],
      });
    }
    if (d !== null && d.at > 0) {
      const own = d.picks.slice(0, d.at).filter((k) => k.club === me && k.prospect !== null);
      const mine = own[0];
      const p = man(mine?.prospect);
      if (mine !== undefined && p !== undefined) {
        add({
          key: `${base}|took|${p.id}`, rank: 80, team: me, who: { ...p, team: me }, href: `#/prospect/${encodeURIComponent(p.id)}`,
          head: `${nick(me)} take ${p.name}`, deck: `${ord(mine.overall)} overall in ${d.year}.`,
          facts: [`${city(me)} selected ${p.name} with pick number ${mine.overall} of the ${d.year} draft.`],
        });
      }
      const one = d.picks[0]!, o = man(one.prospect);
      if (o !== undefined && one.club !== me) {
        add({
          key: `${base}|first|${o.id}`, rank: 60, team: one.club, who: { ...o, team: one.club }, href: `#/prospect/${encodeURIComponent(o.id)}`,
          head: `${o.name} goes first to ${city(one.club)}`, deck: `The ${d.year} draft.`, facts: [`${city(one.club)} selected ${o.name} first overall in the ${d.year} draft.`],
        });
      }
    }
    if (sum.summer === 'resign') {
      const up = (st.clubs.find((c) => c.id === me)?.players ?? []).filter((p) => p.expiring).sort((a, b) => b.overall - a.overall);
      const p = up[0];
      if (p !== undefined) {
        add({
          key: `${base}|expiring|${p.id}`, rank: 95, team: me, who: face(p.id)!, href: '#/contracts',
          head: `${poss(lastName(p.name))} contract is up`, deck: up.length === 1 ? `He is the only one without a deal.` : `${up[1]!.name}${up.length > 2 ? ` and ${word(up.length - 2)} more are` : ' is'} unsigned too.`,
          facts: [`${p.name} of ${city(me)} is ${p.age} and his contract has ended. He is not signed.`, `${word(up.length)} ${city(me)} players need new contracts${up.length > 1 ? `, ${up[1]!.name} among them` : ''}.`],
        });
      }
    }
    if (sum.summer === 'fa') {
      const pool = [...(st.freeAgents ?? [])].map((f) => f.player).sort((a, b) => b.overall - a.overall);
      const p = pool[0];
      if (p !== undefined) {
        add({
          key: `${base}|fa|${p.id}|${sum.faDay ?? 1}`, rank: 95, team: '', who: { id: p.id, name: p.name, team: '', number: p.number, ...(p.nhlId > 0 ? { nhlId: p.nhlId } : {}) }, href: '#/free-agents',
          head: `${lastName(p.name)} is still out there`, deck: `Day ${sum.faDay ?? 1} of free agency. ${pool[1] ? `${pool[1].name} hasn\u2019t signed either.` : ''}`.trim(),
          facts: [`It is day ${sum.faDay ?? 1} of free agency.`, `${p.name}, ${p.age}, is the best player who has not signed.`, ...(pool[1] ? [`${pool[1].name} has not signed either.`] : [])],
        });
      }
    }
    for (const s of (st.market?.signed ?? []).filter((x) => x.kind === 'fa')) {
      const f = face(s.id);
      if (f === undefined) continue;
      add({
        key: `${base}|signed|${s.id}`, rank: 40 + (s.to === me ? 30 : 0) + (who.get(s.id)?.p.overall ?? 0) / 20, team: s.to, who: f, href: `#/player/${encodeURIComponent(s.id)}`,
        head: `${lastName(f.name)} signs with ${city(s.to)}`, deck: '', facts: [`${f.name} signed with ${city(s.to)} as a free agent.`],
      });
    }
    if (champ !== null) {
      const f = playoffStar(champ);
      add({
        key: `${base}|cup`, rank: d !== null && d.at > 0 ? 50 : 70, team: champ, ...(f ? { who: f } : {}), href: '#/playoffs', head: `The ${nick(champ)} win the Cup`, deck: f ? `${f.name} led them in playoff scoring.` : '',
        facts: [`${city(champ)} (${nick(champ)}) won the Stanley Cup in ${st.season}.`, ...(f ? [`${f.name} led ${city(champ)} in playoff scoring.`] : [])],
      });
    }
    return finish(st, out);
  }

  const mine = st.schedule.filter((s) => s.home === me || s.away === me);
  const played = mine.filter((s) => st.results[s.id] !== undefined);
  const last = played.at(-1);
  const ahead = mine.find((s) => st.results[s.id] === undefined);

  // Our last game, while it is fresh.
  const n = last === undefined || last.day < today - 2 ? null : nightOf(st, last, me);
  if (n !== null) {
    const row = table.get(me)!;
    const straight = /^([WL])(\d+)$/.exec(row.streak);
    const run = straight === null ? 0 : Number(straight[2]);
    const side = n.won ? n.us : n.us === 'home' ? 'away' : 'home', winner = n.won ? me : n.opp;
    const lines = (n.box?.skaters ?? []).filter((l) => l.side === side && l.goals + l.assists > 0).sort((a, b) => b.goals + b.assists - a.goals - a.assists || b.goals - a.goals);
    const star = lines[0], second = lines[1];
    const goalie = (n.box?.goalies ?? []).filter((l) => l.side === side).sort((a, b) => b.toi - a.toi)[0];
    const goals = n.box?.goals ?? [];
    const winnerGoal = n.extra === 'overtime' ? goals.at(-1) : undefined;
    const hat = lines.find((l) => l.goals >= 3);
    const score = `${Math.max(n.gf, n.ga)}-${Math.min(n.gf, n.ga)}`;
    const W = nick(winner), L = nick(winner === me ? n.opp : me);
    const other = side === 'home' ? 'away' : 'home';
    const zero = n.box !== null && n.box.score[other] === 0;
    let subject = star?.id, head: string, ours: typeof star;
    if (n.slot.round !== undefined && seriesOf(st, n.slot)?.winner != null) head = `The ${nick(seriesOf(st, n.slot)!.winner!)} are through`;
    else if (zero && goalie !== undefined) { head = `${lastName(nameOf(goalie.id))} blanks the ${L}`; subject = goalie.id; }
    else if (hat !== undefined) { head = `${poss(lastName(nameOf(hat.id)))} hat trick beats the ${L}`; subject = hat.id; }
    else if (winnerGoal !== undefined) { head = `${lastName(nameOf(winnerGoal.scorer))} ends it in overtime`; subject = winnerGoal.scorer; }
    else if (n.extra === 'shootout') head = `The ${W} take it in a shootout`;
    else if (run >= 4 && !n.won) {
      head = `${nick(me)} drop a ${ordWord(run)} straight`;
      // His own team's slide: the picture is one of his own.
      ours = (n.box?.skaters ?? []).filter((l) => l.side === n.us && l.goals + l.assists > 0).sort((a, b) => b.goals + b.assists - a.goals - a.assists || b.goals - a.goals)[0];
      subject = ours?.id ?? subject;
    } else if (run >= 4) head = `${W} make it ${word(run)} straight`;
    else if (Math.abs(n.gf - n.ga) >= 4) head = `The ${W} run over the ${L}, ${score}`;
    else if (star !== undefined && star.goals + star.assists >= 3) head = `${word(star.goals + star.assists).replace(/^./, (c) => c.toUpperCase())} points for ${lastName(nameOf(star.id))} as ${W} beat ${L}`;
    else head = `The ${W} beat the ${L}, ${score}`;
    const line = (l: typeof star): string => (l === undefined ? '' : `${nameOf(l.id)} had ${pointsWords(l.goals, l.assists)}${n.won || l.side === n.us ? '' : ` for ${city(winner)}`}.`);
    const same = star !== undefined && second !== undefined && star.goals === second.goals && star.assists === second.assists && star.goals + star.assists >= 2;
    const say = [
      same ? `${nameOf(star.id)} and ${nameOf(second.id)} each had ${pointsWords(star.goals, star.assists)}${n.won ? '' : ` for ${city(winner)}`}.` : line(star), ours === undefined ? '' : line(ours), goalie !== undefined && goalie.id !== subject && goalie.saves >= 30 ? `${nameOf(goalie.id)} stopped ${goalie.saves}.` : ours === undefined && second !== undefined && !same && second.goals + second.assists >= 2 ? line(second) : '',
      `${standingLine(me)}.`,
    ].filter(Boolean);
    const f = subject === undefined ? undefined : face(subject);
    add({
      key: `${base}|game|${n.slot.id}`, rank: 90, team: winner, vs: winner === me ? n.opp : me, ...(f ? { who: f } : {}), href: `#/game/${encodeURIComponent(n.slot.id)}`,
      head, deck: say.join(' '),
      facts: [
        `Final: ${city(winner)} (${nick(winner)}) ${Math.max(n.gf, n.ga)}, ${city(winner === me ? n.opp : me)} (${L}) ${Math.min(n.gf, n.ga)}${n.extra ? `, decided in ${n.extra === 'shootout' ? 'a shootout' : 'overtime'}` : ''}. Played in ${city(n.slot.home)}.`,
        ...(n.slot.round === undefined ? [] : [seriesFact(st, n.slot, city)]),
        ...lines.slice(0, 3).map((l) => `${nameOf(l.id)} (${city(winner)}): ${pointsWords(l.goals, l.assists)}.`),
        ...(ours ? [`${nameOf(ours.id)} (${city(me)}): ${pointsWords(ours.goals, ours.assists)}.`] : []),
        ...(winnerGoal ? [`${nameOf(winnerGoal.scorer)} scored the overtime winner.`] : []),
        ...(goalie ? [`${nameOf(goalie.id)} (${city(winner)}) made ${goalie.saves} saves${zero ? ' for the shutout' : ''}.`] : []),
        ...(run >= 2 && straight !== null ? [`${city(me)} has ${straight[1] === 'W' ? 'won' : 'lost'} ${run} in a row.`] : []),
        `${standingLine(me)}.`,
      ],
    });
  }

  // Someone of ours went down.
  for (const c of [...(st.health?.cases ?? [])].reverse()) {
    if (c.day < today - 3) break;
    if (c.team !== me || injuryFor(st, c.id) !== c) continue;
    const team = (st.clubs.find((x) => x.id === me)?.players ?? []).slice().sort((a, b) => b.overall - a.overall);
    const place = team.findIndex((p) => p.id === c.id), f = face(c.id);
    if (place < 0 || f === undefined) continue;
    const note = medicalReport(st, c.id) ?? c.region;
    const top = place < 5 && c.cleared - today > 7;
    add({
      key: `${base}|hurt|${c.id}|${c.day}`, rank: c.ending ? 94 : top ? 92 : 55 - place, team: me, who: f, href: '#/lines/injuries',
      head: c.ending ? `${lastName(f.name)}’s career is over` : `${nick(me)} lose ${lastName(f.name)}`, deck: c.ending ? `${c.diagnosis}. Doctors say he will not play again.` : `${note.replace(/ · (\d{4}-\d\d-\d\d)$/, (_, x: string) => `. Out until ${monthDay(x)}`)}.`,
      facts: [`${f.name} of ${city(me)} was injured on ${monthDay(addDays(st.start, c.day))} and is out of the lineup.`, `Injury: ${note.replace(/ · .*/, '')}.`, ...(c.ending ? ['Doctors say he will not play again: his career is over.'] : [])],
    });
  }

  // The game to come: on opening night, or when the last one is old.
  if (ahead !== undefined) {
    const opp = ahead.home === me ? ahead.away : ahead.home, r = table.get(opp)!;
    const runs = /^([WL])(\d+)$/.exec(r.streak), at = ahead.home === me ? `come to ${city(me)}` : '';
    const topMan = Object.entries(st.stats.regular.skaters).map(([id, x]) => ({ ...x, id })).filter((x) => x.club === opp).sort((a, b) => b.g + b.a - a.g - a.a)[0];
    const bestMan = (st.clubs.find((c) => c.id === (topMan ? opp : me))?.players ?? []).slice().sort((a, b) => b.overall - a.overall)[0];
    const f = face(topMan?.id ?? bestMan?.id ?? '');
    const opener = played.length === 0;
    add({
      key: `${base}|next|${ahead.id}`, rank: opener ? 90 : ahead.day === today ? 70 : 45, team: opp, vs: me, ...(f ? { who: f } : {}), href: `#/schedule/${ahead.date}`,
      head: opener ? `${nick(me)} open ${ahead.home === me ? 'at home' : `in ${city(opp)}`}` : runs !== null && Number(runs[2]) >= 3 ? `The ${nick(opp)} have ${runs[1] === 'W' ? 'won' : 'lost'} ${word(Number(runs[2]))} straight` : at !== '' ? `The ${nick(opp)} ${at}` : `${nick(me)} head to ${city(opp)}`,
      deck: opener ? `${st.season} starts ${monthDay(ahead.date)}.` : `${played.length === 0 || r.gp === 0 ? '' : `${standingLine(opp)}.`}${topMan ? ` ${nameOf(topMan.id)} has ${topMan.g + topMan.a === 1 ? 'a point' : `${topMan.g + topMan.a} points`}.` : ''}`.trim(),
      facts: opener ? [`${city(me)} (${nick(me)}) opens the ${st.season} season ${ahead.home === me ? 'at home against' : 'on the road in'} ${city(opp)} (${nick(opp)}) on ${monthDay(ahead.date)}.`]
        : [`Next game: ${city(ahead.away)} (${nick(ahead.away)}) at ${city(ahead.home)} (${nick(ahead.home)}), ${ahead.day === today ? 'tonight' : monthDay(ahead.date)}.`, `${standingLine(opp)}.`, `${standingLine(me)}.`,
          ...(runs !== null && Number(runs[2]) >= 2 ? [`${city(opp)} has ${runs[1] === 'W' ? 'won' : 'lost'} ${runs[2]} in a row.`] : []), ...(topMan ? [`${nameOf(topMan.id)} leads ${city(opp)} with ${topMan.g + topMan.a} points.`] : [])],
    });
  }

  // Who is hot on our team.
  const five = played.slice(-5).map((s) => nightOf(st, s, me)).filter((x): x is Night => x !== null && x.box !== null);
  if (five.length >= 4 && played.at(-1)!.day >= today - 3) {
    const tot = new Map<string, { g: number; a: number }>();
    for (const x of five) for (const l of x.box!.skaters) if (l.side === x.us) { const t = tot.get(l.id) ?? { g: 0, a: 0 }; tot.set(l.id, { g: t.g + l.goals, a: t.a + l.assists }); }
    const [id, t] = [...tot].sort((a, b) => b[1].g + b[1].a - a[1].g - a[1].a || b[1].g - a[1].g)[0] ?? [];
    const f = id === undefined ? undefined : face(id);
    if (id !== undefined && t !== undefined && f !== undefined && f.team === me && t.g + t.a >= 5) {
      const s = st.stats.regular.skaters[id];
      add({
        key: `${base}|hot|${id}|${played.at(-1)!.id}`, rank: 48 + t.g + t.a, team: me, who: f, href: `#/player/${encodeURIComponent(id)}`,
        head: t.g >= 4 ? `${lastName(f.name)} has ${word(t.g)} in his last ${word(five.length)}` : `${lastName(f.name)} has ${word(t.g + t.a)} points in his last ${word(five.length)}`,
        deck: s === undefined ? '' : `${s.g} ${s.g === 1 ? 'goal' : 'goals'} and ${s.a} ${s.a === 1 ? 'assist' : 'assists'} on the year.`,
        facts: [`${f.name} of ${city(me)} has ${pointsWords(t.g, t.a)} in his last ${five.length} games.`, ...(s ? [`He has ${s.g} goals and ${s.a} assists this season.`] : [])],
      });
    }
  }

  // Around the league: trades, milestones, the first star, playoff places and series.
  const seenTrades = new Set<string>();
  for (const x of st.news) {
    if (x.day < today - 4) break;
    const ours = x.club === me;
    const key = `${base}|${x.kind}|${x.day}|${x.player ?? x.club ?? ''}`;
    if (x.kind === 'trade') {
      const m = /^(.*?) trade (.*?) to (.*?) for (.*)$/.exec(x.text);
      if (m === null) continue;
      const from = st.clubs.find((c) => c.name === m[1]), to = st.clubs.find((c) => c.name === m[3]);
      if (from === undefined || to === undefined) continue;
      const men = (list: string, now: string): LeaguePlayer[] => list.split(', ').map((t) => t.replace(/ \(.*?\)$/, '')).flatMap((nm) => st.clubs.find((c) => c.id === now)?.players.find((p) => p.name === nm) ?? []);
      const moved = [...men(m[2]!, to.id).map((p) => ({ p, team: to.id })), ...men(m[4]!, from.id).map((p) => ({ p, team: from.id }))].sort((a, b) => b.p.overall - a.p.overall)[0];
      if (moved === undefined || seenTrades.has(moved.p.id)) continue;
      seenTrades.add(moved.p.id);
      const inIt = from.id === me || to.id === me;
      add({
        key: `${key}|${moved.p.id}`, rank: (inIt ? 88 : 42) + moved.p.overall / 20 - (today - x.day), team: moved.team, who: face(moved.p.id)!, href: '#/trades/history',
        head: `${lastName(moved.p.name)} traded to ${city(moved.team)}`, deck: `${subj(moved.team === to.id ? from.id : to.id, 'gets', 'get')} ${(moved.team === to.id ? m[4]! : m[2]!).replace(/ \((\d+)% kept\)/g, '')}.`,
        facts: [`Trade on ${monthDay(x.date)}: ${x.text}.`, `${moved.p.name} is now with ${city(moved.team)}.`],
      });
    } else if ((x.kind === 'hatTrick' || x.kind === 'milestone' || x.kind === 'shutout') && x.player !== undefined) {
      const f = face(x.player);
      if (f === undefined || (x.kind === 'milestone' && !ours && !/(500|600|700|800|900|1,\d+)(th)? (goal|point)|reaches (40|50|60) goals|reaches (100|125) points/.test(x.text))) continue;
      if (n !== null && x.game === n.slot.id && x.kind !== 'milestone') continue;
      const w = x.kind === 'hatTrick' ? 34 : x.kind === 'milestone' ? 38 : 24;
      add({
        key, rank: w + (ours ? 20 : 0) - (today - x.day), team: f.team, who: f, href: x.game === undefined ? `#/player/${encodeURIComponent(x.player)}` : `#/game/${encodeURIComponent(x.game)}`,
        head: x.text.replace(f.name, lastName(f.name)).replace(/ for the .*$/, ` for ${city(f.team)}`).replace(/shuts out the (.*)$/, (_, t: string) => `shuts out the ${splitClub(t).nick}`), deck: monthDay(x.date), facts: [`${x.text}. ${monthDay(x.date)}.`],
      });
    } else if (x.kind === 'stars' && x.player !== undefined && x.day >= today - 1) {
      const f = face(x.player), part = /\((\w+), (.*?)\)/.exec(x.text);
      if (f === undefined || part === null || x.game === n?.slot.id) continue;
      const slot = st.schedule.find((s) => s.id === x.game), r = slot === undefined ? undefined : st.results[slot.id];
      const g = Number(/(\d+) G/.exec(part[2]!)?.[1] ?? 0), a = Number(/(\d+) A/.exec(part[2]!)?.[1] ?? 0);
      const final = slot === undefined || r === undefined ? '' : `${city(slot.away)} ${r.result.score.away}, ${city(slot.home)} ${r.result.score.home}`;
      add({
        key, rank: 32, team: f.team, who: f, href: `#/game/${encodeURIComponent(x.game ?? '')}`,
        head: g + a > 0 ? `${lastName(f.name)} has ${pointsWords(g, a)} for ${city(f.team)}` : `${lastName(f.name)} makes ${/\d+/.exec(part[2]!)?.[0] ?? ''} saves for ${city(f.team)}`, deck: final,
        facts: [`${f.name} of ${city(f.team)}: ${g + a > 0 ? pointsWords(g, a) : part[2]}. The first star of the night.`, ...(final ? [`Final: ${final}.`] : [])],
      });
    } else if (x.kind === 'clinch' || x.kind === 'eliminated' || x.kind === 'series' || x.kind === 'champion') {
      // "Edmonton Oilers beat Winnipeg Jets in 7 (4-3), round 1"
      const won = x.kind === 'series' ? /^(.*) beat (.*) in (\d) \(.*\), round (\d)$/.exec(x.text) : null;
      const winner = won === null ? undefined : st.clubs.find((c) => c.name === won[1])?.id, beaten = won === null ? undefined : st.clubs.find((c) => c.name === won[2])?.id;
      if (won !== null && winner !== undefined && beaten !== undefined) {
        const f = playoffStar(winner);
        add({
          key: `${key}|${x.text}`, rank: 46 + (beaten === me || winner === me ? 50 : 0) - (today - x.day), team: winner, vs: beaten, ...(f ? { who: f } : {}), href: '#/playoffs',
          head: won[3] === '4' ? `The ${nick(winner)} sweep the ${nick(beaten)}` : `The ${nick(winner)} knock out the ${nick(beaten)}`, deck: `It took ${word(Number(won[3]))} games.`,
          facts: [`${x.text}. The ${nick(beaten)} are eliminated.`, ...(f ? [`${f.name} leads ${city(winner)} in playoff scoring.`] : [])],
        });
        continue;
      }
      add({
        key: `${key}|${x.text}`, rank: (x.kind === 'champion' ? 99 : x.kind === 'series' ? 46 : 36) + (ours ? 45 : 0) - (today - x.day), team: x.club ?? me, href: x.kind === 'clinch' || x.kind === 'eliminated' ? '#/standings' : '#/playoffs',
        head: x.kind === 'eliminated' && x.club ? `${nick(x.club)} are out of it` : x.kind === 'clinch' && x.club ? `${nick(x.club)} are in` : x.text, deck: monthDay(x.date), facts: [`${x.text}. ${monthDay(x.date)}.`],
      });
    }
  }
  // The rest of the page, on a quiet day: our leading scorer.
  const best = Object.entries(st.stats.regular.skaters).filter(([, x]) => x.club === me).sort((a, b) => b[1].g - a[1].g || b[1].a - a[1].a);
  const [topId, top] = best[0] ?? [];
  const tf = topId === undefined ? undefined : face(topId);
  if (top !== undefined && tf !== undefined && top.g >= 5) {
    const next = best[1];
    add({
      key: `${base}|goals|${topId}|${top.g}`, rank: 22, team: me, who: tf, href: `#/player/${encodeURIComponent(topId!)}`, head: `${poss(lastName(tf.name))} ${top.g} goals lead the ${nick(me)}`,
      deck: next === undefined ? '' : `${nameOf(next[0])} has ${next[1].g}.`, facts: [`${tf.name} leads ${city(me)} with ${top.g} goals.`, ...(next ? [`${nameOf(next[0])} is next with ${next[1].g}.`] : [])],
    });
  }
  return finish(st, out);
}

const seriesOf = (st: LeagueState, slot: GameSlot) => st.playoffs?.series.find((s) => s.round === slot.round && [s.high, s.low].includes(slot.home) && [s.high, s.low].includes(slot.away));
function seriesFact(st: LeagueState, slot: GameSlot, city: (id: string) => string): string {
  const s = seriesOf(st, slot);
  if (s === undefined) return `Round ${slot.round} of the playoffs.`;
  let hi = 0, lo = 0;
  for (const g of st.schedule) {
    if (g.round !== slot.round || !((g.home === s.high && g.away === s.low) || (g.home === s.low && g.away === s.high))) continue;
    const r = st.results[g.id];
    if (r !== undefined) { if (g[r.result.winner] === s.high) hi++; else lo++; }
  }
  return s.winner != null ? `${city(s.winner)} wins the round ${slot.round} playoff series.` : `Round ${slot.round} of the playoffs. The series is ${city(s.high)} ${hi}, ${city(s.low)} ${lo}.`;
}

/** The lead and three more, no man and no game twice; the AI's words where they were kept, else the prompt for them. */
function finish(st: LeagueState, all: Draft[]): Story[] {
  const picked: Draft[] = [], men = new Set<string>(), links = new Set<string>();
  for (const d of all.sort((a, b) => b.rank - a.rank || (a.key < b.key ? -1 : 1))) {
    if (picked.length === 4) break;
    if ((d.who && men.has(d.who.id)) || (d.href.startsWith('#/game/') && links.has(d.href))) continue;
    if (d.who) men.add(d.who.id);
    links.add(d.href);
    picked.push(d);
  }
  const kept = new Map((st.fronts ?? []).map((f) => [f.key, f]));
  const recent = (st.fronts ?? []).slice(-6).map((f) => f.head);
  const paper = splitClub(st.clubs.find((c) => c.id === st.userClub)?.name ?? '').city;
  return picked.map(({ facts, rank: _, ...d }, i) => {
    const had = kept.get(d.key);
    if (had !== undefined) return { ...d, head: had.head, ...(had.deck ? { deck: had.deck } : {}) };
    return { ...d, ask: { prompt: headlinePrompt(paper, facts, recent, i === 0), facts } };
  });
}

/** Keeps the words written for a story of today's front page; a story that is no longer on it, or has its words, is left alone. */
export function keepFront(st: LeagueState, key: string, head: string, deck: string): LeagueState {
  if (st.fronts?.some((f) => f.key === key) || !storiesOf(st).some((s) => s.key === key)) return st;
  return { ...st, fronts: [...(st.fronts ?? []), { key, head, ...(deck ? { deck } : {}) }].slice(-FRONTS_CAP) };
}
