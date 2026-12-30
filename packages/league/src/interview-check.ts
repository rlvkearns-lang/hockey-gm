/** The GM can ask one scout for an independent read. He gets the subject, never the transcript. */
import { draftYear } from './draft';
import { lastGames, type GameLine } from './games';
import { interviewFor, matchesInterviewTopic, type InterviewRecord, type InterviewTurn } from './interviews';
import { spokenTeam } from './places';
import { isRealProspect } from './prospects';
import { colleagueOf, didOf, findingsOf, knownOf, leadOf, typeRead, writtenOf } from './report';
import { canGoBack } from './scout-letters';
import { personasOf } from './scout-note';
import { sendScout, staffRead, staffView, tripScout, type ScoutRead } from './scouting';
import { remember, say, todayOf } from './talk';
import { TUNING } from './tuning';
import type { LeagueState, Prospect } from './types';
import { addDays } from './util';

type Check = NonNullable<InterviewRecord['check']>;
type Option = { who: string; label: string; key: string };
const surname = (name: string) => name.split(' ').slice(1).join(' ') || name;

export function checkOption(st: LeagueState, prospect: Prospect): Option | undefined {
  // A caller may still hold the prospect from before this month's games.
  const d = st.draft, p = st.prospects?.find(q => q.id === prospect.id);
  if (!p || p.club !== null || p.picked !== null || isRealProspect(p) || p.year !== draftYear(st) || d?.done || d?.interviewsClosed || (d?.at ?? 0) > 0) return;
  const record = interviewFor(st, p.id), turn = record?.turns.at(-1);
  if (!record || record.year !== p.year || !turn || record.check || st.sent?.includes(p.id)) return;
  if (turn.date > todayOf(st) || !matchesInterviewTopic(st, p, turn)) return;
  const trip = canGoBack(st, p);
  const assigned = trip && tripScout(st, p.id);
  const scout = trip ? st.scouts?.find(s => s.id === assigned)
    : staffRead(st, p)?.reads.reduce((a, b) => a.views >= b.views ? a : b).scout;
  if (!scout) return;
  const name = surname(scout.name);
  return {
    who: scout.id, key: [turn.key, scout.id, trip ? 'trip' : 'ask'].join('|'),
    label: trip ? `Send ${name} to check ${turn.subject}` : `Ask ${name} about ${turn.subject}`,
  };
}

function put(st: LeagueState, record: InterviewRecord, check: Check): LeagueState {
  const talk = st.talk!;
  return { ...st, talk: { ...talk, interviews: talk.interviews!.map(r => r === record ? { ...r, check } : r) } };
}

export function checkInterview(st: LeagueState, id: string, key: string): LeagueState {
  const p = st.prospects?.find(q => q.id === id);
  const option = p && checkOption(st, p);
  if (!p || !option || key !== option.key) throw new Error('Scout unavailable');
  const who = option.who, trip = canGoBack(st, p);
  const record = interviewFor(st, id)!, turn = record.turns.at(-1)!;
  const seen = st.viewings?.[id]?.[st.scouts!.findIndex(s => s.id === who)] ?? 0;
  const check: Check = { who, key: turn.key, seen, date: todayOf(st) };
  let out = put(st, record, check);
  if (trip) out = sendScout(out, id, turn.focus);
  out = say(out, {
    who, from: 'me', kind: 'asked', interviewCheck: true, prospect: { id, name: p.name },
    text: trip ? `Can you get out to see ${p.name}? Take a look at ${turn.subject}.` : `On ${p.name}, what did you make of ${turn.subject}?`,
  });
  out = remember(out, who, { what: 'asked', about: id, weight: TUNING.talk.weights.asked });
  return trip ? out : answerCheck(out, p, who, false);
}

// The regional scout can be different from the person who wrote the report.
// Use the same fallible findings, with the returning scout's eyes and access.
function opinion(st: LeagueState, p: Prospect, by: ScoutRead, turn: InterviewTurn): string | undefined {
  const known = knownOf(st, p);
  if (by.views < TUNING.scouting.findings.word.minViews) return;
  if (turn.focus === 'character') {
    if (!known.character) return;
    const has = new Set(findingsOf(st, p, by).filter(f => f.kind === 'character').map(f => f.key));
    if (turn.subject === 'how he talks to teammates') {
      if (has.has('quiet')) return "He's pretty quiet. I wouldn't count on hearing much from him on the bench.";
      if (has.has('vocal')) return "You can hear him. I’d want to know if the other guys listen.";
      if (has.has('lead')) return "I’d put a young guy next to him on the bench.";
      if (has.has('trouble')) return "I’d ask around that room before I put him in ours.";
      if (has.has('room')) return "I get the sense those guys like playing with him.";
    } else {
      if (has.has('keel')) return p.position === 'G' ? "I like how quickly he settles back in after a goal."
        : "Hard to tell from his next shift whether he's just made a mistake.";
      if (has.has('heart')) return "It bothers him. I'd watch how long he hangs onto it.";
      if (has.has('ego')) return "I'm less sure how he'd take it if the coach sat him for it.";
      if (has.has('humble')) return "I don't think you'd have to tell him twice what he did wrong.";
    }
    return;
  }
  if (turn.focus === 'type' && known.type) {
    const style = typeRead(st, p, by);
    if (turn.subject === 'his play away from the puck') {
      switch (style) {
        case 'Defensive Defenceman': return "I'd take him for the last minute. Let the other pair chase the game.";
        case 'Two-Way Defenceman': return "I’m comfortable with him down low or stepping out to the point.";
        case 'Offensive Defenceman': return "I'd put a stay-at-home guy beside him. I like him jumping into the play.";
        case 'Playmaker': case 'Sniper': return "I'd want him finding open ice high. Let the other two go and win it for him.";
        case 'Speedster': return "He'd be the first guy I send in on the forecheck with those feet.";
      }
    }
    if (turn.subject === 'his net drives') {
      if (style === 'Sniper') return "I'd like him hanging back for the drop. Somebody else can take the D to the net.";
      if (style === 'Playmaker') return "I want him pulling up there. He's the one I’d trust to find the late guy.";
      if (style === 'Grinder' || style === 'Enforcer') return "I'd send him straight through the middle and have him stay in the goalie’s eyes.";
    }
    switch (style) {
      case 'Offensive Defenceman': return "I like the first pass. Give him room and I’d want him joining the rush too.";
      case 'Defensive Defenceman': return "I'd let his partner carry it. Give him a short pass out and let him defend.";
      case 'Two-Way Defenceman': return "I trust him to get it out. I don't need him leading the rush.";
      case 'Sniper': return "I'd put him on the weak side and get the puck across to him.";
      case 'Playmaker': return "I'd give him the puck early and send somebody through the middle for him.";
      case 'Power Forward': return "He's the one I'd want driving the middle, especially with a smaller winger.";
      case 'Speedster': return "I’d want his feet moving before the puck gets to him. Let him back the defence off.";
      case 'Grinder': case 'Enforcer': return "I like him better chasing it down than carrying it in.";
      case 'Shutdown Forward': return "I'd use him against their best line before I'd put him on a scoring line.";
      case 'Two-Way Forward': return "I like that I could start him at either end of the rink.";
    }
  }
  if (!known.likes || !known.worries) return;
  const { likes, worries } = writtenOf(st, p, by);
  const traits = findingsOf(st, p, by).filter(f => f.kind === 'trait').map(f => f.key);
  const have = new Set([...likes, ...worries, ...traits]);
  const has = (...keys: string[]) => keys.some(k => have.has(k));
  switch (turn.subject) {
    case 'his shot selection':
      if (has('quickRelease')) return "I'd rather see him shoot through a stick than wait for a clean lane. He gets it off that fast.";
      if (has('heavyShot')) return "I’d have somebody at the net when he winds up. That’s a heavy shot.";
      if (has('weakShot', 'noFinish')) return "I’d make him get inside the dots. I don’t see him beating a pro from out there.";
      if (has('+shot')) return "I think he can shoot through a screen. I’d want to see how often he gets one.";
      if (has('smart')) return "He reads it early enough. I'd like to see if he can get his shot away against a quicker stick.";
      break;
    case 'his passing under pressure':
      if (has('passer', 'poise')) return "I'd trust him to hold it for the second option even with a guy on him.";
      if (has('turnovers', 'nervous', 'noPass')) return "If I’m the other coach I send two at him. Make him find that second pass in a hurry.";
      if (has('+hands', 'hands')) return "He can buy time with his hands. I'm less sure where that pass ends up.";
      if (has('offAwareness')) return "I worry he'll miss the weak side when the forecheck gets there.";
      break;
    case 'his gap control':
      if (has('stick', 'positioning')) return "I like him taking away the middle early. Hard to get inside on him.";
      if (has('caughtOut', 'slowFeet')) return "I worry about him stepping up. If the winger slips by he's got a long way back.";
      if (has('firstStep')) return "I’d let him step up. I like his first couple of strides if he has to chase.";
      if (has('speed')) return "He can skate his way out of a bad read at this level. I’d like to see him against a faster line.";
      if (has('+skating')) return p.height >= 74 ? "With his reach and his feet, I'd want him closing before the blue line."
        : "I'd rather see him match feet than lean into a guy. He can stay with a winger.";
      if (has('+defence')) return "I'd trust him one on one. The pass behind him is what I'd keep checking.";
      break;
    case 'his rebound control':
      if (has('gRebounds')) return "I don’t spend much time worrying about a second shot with him in there.";
      if (has('gSpills')) return "I'd be sending both wingers to the crease. He leaves pucks there.";
      if (has('gLateral', 'gQuick', '+reflex')) return "I like his chances on a second shot. I'd still want to know why there’s a second shot.";
      if (has('+position')) return "He sets up well enough to steer them wide. I'd want to see more traffic in front of him.";
      break;
    case 'his depth in the crease':
      if (has('gLateral', 'gSquare')) return "I'd let him come out. I trust him getting back across.";
      if (has('gSlides', 'gOutOfPos')) return "I’d keep him closer to the paint. Too much ice to cover on a pass across.";
      if (has('+reflex')) return "The hands can bail him out if he stays deep. I'd look at his feet when he comes out to challenge.";
      break;
  }
}

// Two different nights, or a genuine limit of the evidence. The game log
// records minutes and shots, but cannot tell us who gave a puck away.
function evidence(p: Prospect, turn: InterviewTurn, by: ScoutRead, games: GameLine[], take?: string): string {
  const name = surname(p.name);
  const [g] = games, other = games.find(x => x.opponent !== g?.opponent);
  const count = by.views === 1 ? 'once' : by.views === 2 ? 'twice' : by.views + ' times';
  const opponent = g && spokenTeam(g.opponent);
  if (turn.focus === 'character') {
    if (take) return `I've seen ${name} ${count} with ${p.team}. ${take}`;
    if (turn.subject === 'how he talks to teammates') {
      return `I'd ask ${name}’s ${p.position === 'G' ? 'defencemen' : p.position.endsWith('D') ? 'partner' : 'linemates'} at ${p.team}. I can’t hear that from where I sit.`;
    }
    if (p.position === 'G' && g && g.ga > 0) return `${name} gave up ${g.ga} against ${opponent}. I’d be guessing which ones he wanted back.`;
    return `I've seen ${name} ${count}. I'd want to be on the bench at ${p.team} to get a feel for that.`;
  }
  if (!g) return `I've seen ${name} ${count}. ${take ?? `Too little to go on for ${turn.subject}.`}`;
  if (turn.subject === 'his gap control' && other) {
    const load = parseInt(g.toi), past = parseInt(other.toi);
    const earlier = spokenTeam(other.opponent);
    if (Math.abs(load - past) >= 4) {
      const longer = load > past ? opponent : earlier;
      return `${name} went from ${other.toi} against ${earlier} to ${g.toi} against ${opponent}. ${take ?? `I'd go back to the last few shifts against ${longer}. How far off was he playing by then?`}`;
    }
    if (!take && load >= 19 && past >= 19) {
      return `They're giving ${name} real minutes at ${p.team}. I'd like to know who he drew in those ${g.toi} against ${opponent}.`;
    }
    if (take && load < 20) return `Pull up the ${opponent} game on ${name}. ${take}`;
    return `${name} played ${g.toi} against ${opponent} and ${other.toi} against ${earlier}. ${take ?? "I’d want to see him against a line that can really skate."}`;
  }
  if (turn.subject === 'his shot selection' && other && g.s !== other.s) {
    const shots = (x: GameLine) => `${x.s || 'no'} shot${x.s === 1 ? '' : 's'} on net against ${spokenTeam(x.opponent)}`;
    return `${name} had ${shots(other)}, then ${shots(g)}. ${take ?? "I’d want to go back and see how many times he had room to shoot."}`;
  }
  const line = `${name} had ${didOf(g, p.position === 'G')} against ${opponent}.`;
  if (take) return `${line} ${take}`;
  if (p.position === 'G') return `${line} ${turn.subject === 'his rebound control' ? 'I’d want to separate out the second shots.' : 'I’d like another look from behind the net. Hard to judge his depth.'}`;
  if (turn.subject === 'his passing under pressure') {
    return `${line} ${g.a ? 'I’d go back to the passes he tried in his own end before I put much weight on the points.' : 'I’d want to see him face a harder forecheck.'}`;
  }
  return `${line} I’m still on the fence about ${turn.subject}.`;
}

/** Called from the actual sent trip only, or as a direct question once trips are over. */
export function answerCheck(st: LeagueState, p: Prospect, who: string, trip: boolean): LeagueState {
  const record = interviewFor(st, p.id), c = record?.check;
  if (!record || !c || c.who !== who || c.resolved || c.answered || record.year !== p.year) return st;
  const turn = record.turns.find(t => t.key === c.key);
  const today = todayOf(st);
  if (!turn || turn.date > c.date || c.date > today || !matchesInterviewTopic(st, p, turn)) return st;
  const read = staffRead(st, p), by = read?.reads.find(r => r.scout.id === who);
  if (!read || !by || (trip && (by.views <= c.seen || st.sent?.includes(p.id)))) return st;
  const take = opinion(st, p, by, turn);
  // Staff attendance is assigned for a whole month. A late request can
  // therefore earn viewings without a single dated game after the GM asked.
  // A trip can cite only fresh tape from its return cycle. A desk question
  // can use earlier tape. Neither identifies who was in a particular seat.
  const month = addDays(today, -1).slice(0, 7);
  const games = lastGames(st, p, 40).filter(game => game.seen && game.date < today
    && (!trip || (game.date > c.date && game.date.startsWith(month))));
  const lead = leadOf(st, p);
  const feeling = take && lead?.scout.id === who ? lead.feeling : undefined;
  const colleague = colleagueOf(read.reads, by);
  const persona = personasOf(st.seed, st.scouts!).get(who)!;
  let text = evidence(p, turn, by, games, take);
  const view = staffView(st, p);
  if (feeling && feeling !== 'fine' && view.scouted) {
    text += feeling === 'against' || feeling === 'bust'
      ? ` I’d pass at ${view.consensus}.`
      : view.ourRank <= 5 ? ` I’d have him in the first five.`
      : ` I wouldn’t wait until ${view.consensus} to take him.`;
  } else if (colleague && persona.talk !== 1 && take) {
    text += ` ${surname(colleague.name)} has him ${colleague.side} than I do.`;
  }
  text = text.replace(/\.\.(?= |$)/g, '.');
  const out = put(st, record, { ...c, ...(trip ? { returned: true } : {}), answered: true });
  return say(out, {
    who, from: 'them', kind: 'reply', interviewCheck: true, prospect: { id: p.id, name: p.name }, text,
    // A question mark isn't a draft recommendation. Only the lead owns the report's stance.
    ...(feeling ? { feeling } : {}),
  });
}

/** Keep the date and subject intact even if the prospect changes hands later. */
export function finishCheck(st: LeagueState, id: string, cancelled = false): LeagueState {
  const record = interviewFor(st, id);
  if (!record?.check || record.check.resolved || (cancelled && record.check.answered)) return st;
  return put(st, record, { ...record.check, resolved: true });
}
