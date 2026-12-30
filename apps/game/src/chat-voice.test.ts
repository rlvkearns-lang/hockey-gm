/** What Claude is asked for a line of a talk, and which answers are let through (`chat-voice.ts`). */
import { describe, expect, it } from 'vitest';
import type { LeagueState, Message } from '@hockey/league';
import { chatFits, chatPrompt } from './chat-voice';

const m = (over: Partial<Message> = {}): Message => ({ id: 2, date: '2026-12-10', who: 'player:1', from: 'them', kind: 'chat', text: 'I’ve been out four now.', prospect: { id: '1', name: 'Sam Rowe' }, read: false, k: 'k1',
  voice: { event: 'knock.sat', facts: { player: '1', name: 'Sam Rowe', age: 24, position: 'LD', gamesOut: 4, teamRecord: '14-23-9' }, intent: 'He wants to know why he is not playing.' }, ...over } as Message);
const st = (...messages: Message[]): LeagueState => ({ seed: 7, talk: { messages, memory: {}, next: 9 } } as unknown as LeagueState);

describe('chatPrompt', () => {
  it('says who he is, that he came in, what is going on and the gist, with the talk so far', () => {
    const p = chatPrompt(st(m()), m())!;
    expect(p.k).toBe('k1');
    expect(p.prompt).toContain('You are Sam Rowe, a 24-year-old NHL defenceman.');
    expect(p.prompt).toContain('You are the one who came to him this time.');
    expect(p.prompt).toContain('games out: 4');
    expect(p.prompt).toContain('The gist of what you say: I’ve been out four now.');
    const gm = m({ id: 3, from: 'me', text: 'You’re in the next game.', voice: undefined, k: undefined }), back = m({ id: 4, text: 'Alright.', k: 'k2' });
    const q = chatPrompt(st(m(), gm, back), back)!.prompt;
    expect(q).toContain('GM: You’re in the next game.');
    expect(q).not.toContain('You are the one who came');
  });
  it('asks for nothing once he has his words, for the GM’s own line, or for another kind of message', () => {
    for (const x of [m({ ai: 'done' }), m({ from: 'me' }), m({ kind: 'trip' }), m({ voice: undefined })]) expect(chatPrompt(st(x), x)).toBeNull();
  });
});

describe('chatFits', () => {
  it('lets through a short answer that is true', () => {
    for (const t of ['Four games. Four. What am I supposed to think?', 'You got a minute? I’ve been out 4 now.', 'Yeah.']) expect(chatFits(m(), t), t).toBe(true);
  });
  it('keeps out made-up numbers, family, the wrong word for a team, a script and a speech', () => {
    for (const t of ['I’ve been out 6 games.', 'My wife keeps asking me.', 'I love this club.', 'GM: sit down', 'One.\nTwo.', '', 'x'.repeat(321), 'As an AI I cannot']) expect(chatFits(m(), t), t).toBe(false);
  });
});
