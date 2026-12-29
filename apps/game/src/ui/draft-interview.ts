import type { DraftBoardView, ProspectPanelView } from '../protocol';
import { currentClock } from '../draft-clock';
import { h } from './dom';

type Exchange = { question: string; reply: string };
type Topic = Exchange & { follow: Exchange };
const topic = (question: string, reply: string, next: string, answer: string): Topic =>
  ({ question, reply, follow: { question: next, reply: answer } });

// Hockey situations for fictional draft candidates. The only inputs are
// public game lines, the player's team and position. No ratings or projections.
function topics({ row: r, games }: ProspectPanelView): Topic[] {
  const goalie = r.position === 'G';
  const defence = r.position === 'LD' || r.position === 'RD';
  const centre = r.position === 'C';
  const read = goalie
    ? topic('Two on one. When do you move across?',
      'I can’t go on his eyes. Guys look straight at the pass and shoot short side. I need to see the puck leave his stick.',
      'What do you want from your D?', 'Get the stick in the lane early. I want to know which pass I can forget about.')
    : defence
      ? topic('You’re first back on a dump-in. What are you looking for?',
        'A second guy. I’ll hear the first one coming. It’s the one sitting on the reverse who gets you.',
        'Say he takes the reverse away.', 'I’d eat it for a second. If my centre gets underneath me we can come out the same side.')
      : centre
        ? topic('Your D is under pressure. Where do you go?',
          'Low enough he can hit me with a little pass. If I get too far up ice I’m just standing behind their guy.',
          'You get it with your back to the play. Now what?', 'I want to know that before it gets to me. One look over my shoulder and I can tell if I’ve got room to turn.')
        : topic('Hard rim on your wall. How do you get it out?',
          'I want to see their D before the puck gets there. If he’s already pinching I can let it go past me and get inside him.',
          'What if he backs off?', 'Then I’ve got time. I’d take a couple of strides and see if our centre’s coming with me.');
  const tape = games.find(g => g.seen && (goalie ? g.sa : g.s || g.a)) ??
    games.find(g => goalie ? g.sa : g.s || g.a);
  const film = goalie
    ? topic(tape ? `You faced ${tape.sa} shots against ${tape.opponent}. Which ones do you review?` : 'Which saves do you go back and watch?',
      'The ones where I’m reaching. I might get a glove on it and still be half a step late.',
      'Where do you start the clip?', 'A pass earlier. I want to see where my feet were when the puck changed sides.')
    : tape?.a
      ? topic(`You had ${tape.a === 1 ? 'an assist' : tape.a + ' assists'} against ${tape.opponent}. How do you spot a passing lane?`,
        'I’m watching the defender’s bottom hand. When he reaches for me there’s a little hole under his stick.',
        'Does that work against a patient defender?', 'Sometimes I have to shoot it. If I keep trying to feed it through him he won’t move.')
      : tape
        ? topic(`You put ${tape.s} ${tape.s === 1 ? 'shot' : 'shots'} on net against ${tape.opponent}. What would you check on video?`,
          'How long I held it. I like to settle the puck, but sometimes that’s enough time for the goalie to get set.',
          'How do you practise that?', 'Have somebody fire passes into my feet. If every puck comes right on the tape I’m pretty good in practice.')
        : topic(`If we watch one shift with ${r.team}, what should we look for?`,
          'Watch after I give it up. I’m trying to get open again before my guy turns his head.',
          'Where do you go if he stays with you?', 'Take him with me. I can get him out of the middle for the next guy.');
  const late = goalie
    ? topic('Up one. Their goalie’s out. What changes for you?',
      'There’s another body in my way. I’m talking a lot more because I can see who’s sneaking down the back side.',
      'The shot comes through traffic. Where do you want the rebound?', 'If I can cover it I will. I’ll take a draw over another scramble.')
    : defence
      ? topic('Tie game. A puck’s coming up the wall. Do you pinch?',
        'Where’s our high forward? If he’s still below the circles, I’m backing out.',
        'He’s covering for you.', 'Then I’ll go if I can get there on the first touch. I don’t want to race a winger from a standstill.')
      : topic('Down a goal. Where do you want the puck?',
        'Just inside the dots. If I can get it there I’m looking to shoot it before anyone can get a stick on me.',
        'They’ve taken the middle away.', 'I’ll go to the net without it. I’d rather get a crack at a rebound than stickhandle around the outside.');
  // A second look at a particular game takes priority over a generic
  // late-game question. Use a different game from the first clip.
  const second = games.find(g => g !== tape && g.opponent !== tape?.opponent &&
    (goalie ? g.sa > 0 && g.ga === 0 : g.g > 0 || (g.s >= 3 && g.g === 0)));
  if (second) {
    if (goalie) return [read, film, topic(
      `You shut out ${second.opponent}. Do you think about it in the third?`,
      'Yeah, of course. If I catch myself checking the clock I pick the next faceoff and work out where the shot could come from.',
      'What if the draw is at the other end?', 'I can still see who they’ve got high. That’s the guy I’ll have to find if the puck turns over.')];
    if (!second.g) return [read, film, topic(
      `${second.s} shots against ${second.opponent} and nothing went in. Change anything?`,
      'I’d want to see how many he saw clean. If he’s looking right at me I can put six more on him and have the same night.',
      'So where do you move?', 'A step sideways. Sometimes that’s enough to get a body between us.')];
    if (defence) return [read, film, topic(
      `You scored against ${second.opponent}. How do you get a puck through from the blue line?`,
      'I like to walk back the way the pass came. The winger’s usually trying to get across to me, so he has to stop.',
      'What if he gets in the lane?', 'I’ll put it back down the wall. Somebody’s open if he’s that high.')];
    return [read, film, topic(
      `You scored against ${second.opponent}. Do you pick a corner before you shoot?`,
      'I used to decide before I got the puck. Then I’d be staring at an open side and still try to beat him where I’d planned.',
      'What are you looking at now?', 'His feet. If he’s still moving I’ll try to put it back where he came from.')];
  }
  return [read, film, late];
}

// Keep the actual questions asked, including the game referenced at the
// time, while visiting other panels. Never write an interview to a save.
type Conversation = { exchanges: Exchange[]; asked: Set<number>; follow?: Exchange };
const conversations = new Map<string, Conversation>();
// Revealing the lottery leaves time for meetings. Opening the live board
// ends them even when the first pick is manual and no timer is running.
let liveYear: number | undefined;
export function clearInterviews(): void { conversations.clear(); liveYear = undefined; }
export function closeInterviews(year: number): void { liveYear = year; }
export const hasInterview = (year: number, id: string): boolean => conversations.has(year + '/' + id);
const beforeFirstClock = (year: number): boolean => liveYear !== year && currentClock()?.year !== year;
export function canInterview(v: ProspectPanelView): boolean {
  return v.interviewYear !== undefined && !v.real && v.row.club === null && v.interviewStage !== 'live'
    && (v.interviewStage !== 'ready' || beforeFirstClock(v.interviewYear));
}
export function canMeetClass(board: DraftBoardView): boolean {
  const day = board.day;
  return (!day || (!day.done && day.at === 0 && (!day.onClock || beforeFirstClock(board.year))))
    && board.rows.some(r => !r.real && r.club === null);
}
export const interviewLink = () => h('a', { class: 'btn pre-draft-link', href: '#/draft/interviews' }, 'Draft interviews');

export function draftInterview(v: ProspectPanelView, onMeeting?: () => void): HTMLElement {
  const key = v.interviewYear + '/' + v.row.id;
  const chat: Conversation = conversations.get(key) ?? { exchanges: [], asked: new Set<number>() };
  const open = () => canInterview(v);
  const choices = open() ? topics(v) : [];
  const root = h('section', { class: 'draft-interview', 'aria-label': 'Interview with ' + v.row.name });
  function draw() {
    const recent = chat.exchanges.at(-1);
    const line = (who: string, words: string) => h('p', null, h('b', null, who), words);
    const ask = (turn: Exchange, index?: number) => h('button', {
      type: 'button', onclick: () => {
        if (!open()) return;
        if (index !== undefined) chat.asked.add(index);
        chat.exchanges.push(turn);
        chat.follow = index === undefined ? undefined : choices[index]?.follow;
        conversations.set(key, chat);
        if (chat.exchanges.length === 1) onMeeting?.();
        draw();
        root.querySelector<HTMLElement>('.interview-reply')?.focus();
      },
    }, turn.question);
    const earlier = chat.exchanges.slice(0, -1);
    root.replaceChildren();
    if (earlier.length) root.append(h('details', null, h('summary', null, 'Earlier questions · ' + earlier.length),
      ...earlier.flatMap(t => [line('You', t.question), line(v.row.name, t.reply)])));
    if (recent) root.append(h('div', { class: 'interview-reply', tabindex: '-1' },
      line('You', recent.question), line(v.row.name, recent.reply)));
    if (!open()) return;
    if (chat.follow) root.append(ask(chat.follow));
    choices.forEach((t, i) => { if (!chat.asked.has(i)) root.append(ask(t, i)); });
  }
  draw();
  return root;
}
