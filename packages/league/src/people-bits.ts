/**
 * What the GM's own people say when the AI has not said it for them, and what the GM says to them. A line may start with who would say it: `quiet|`, `hot|` (short fuse), `proud|`, `team|`, `lead|`, `kid|`, `vet|`;
 * a line without one is anybody's. Slots: `{n}` games in words, `{opp}` the last team we played, `{name}` the other man spoken of, `{want}`.
 */
export type BitKey = keyof typeof PLAYER;

export const PLAYER = {
  // Asked how it is going, or come to say it himself.
  'sat': [
    'I want to play. I don’t know what else to tell you.', 'It’s hard to help from up there.', 'Nobody likes watching. I’m trying to be good about it.',
    'I didn’t see it coming, to be honest. I thought I was playing alright.', 'quiet|Not great. I’d rather be in.', 'quiet|It is what it is. I want in.', 'hot|I’m not here to sit in a suit.',
    'hot|What do I have to do to get in the lineup? Because I’m asking and I’m not getting much back.', 'team|The guys who are in have earned it, I get that. Still kills me.',
    'kid|I just want to know what they want to see from me.', 'vet|I’ve been around long enough to know how this goes. Doesn’t make it easier.', 'proud|I’m better than that. I think you know that.',
  ],
  'ice': [
    'I’m sitting on the bench for long stretches. It’s tough to get into a game that way.', 'I look up and it’s been five minutes between shifts.', 'I’d like more. I’m not going to pretend I don’t.',
    'I’m trying to make the most of what I get. It isn’t a lot right now.', 'quiet|I could use a few more shifts.', 'hot|Somebody’s going to have to explain it to me, because I don’t get it.',
    'proud|I can carry more than this. You’ve seen me do it.', 'team|If we’re winning I can live with it. Lately we’re not.', 'kid|I feel like I’m one mistake from sitting the rest of the night.',
    'vet|I know what my legs have left in them. It’s more than I’m being used for.',
  ],
  'slump': [
    'I’m gripping it pretty tight right now.', 'The looks are there. They’re just not going in.', 'I’m thinking too much out there. That’s all it is.', 'You go through it. Doesn’t mean you like it.',
    'quiet|It’ll come.', 'hot|How do you think it’s going?', 'proud|I’m not worried. I’ve scored everywhere I’ve been.', 'team|I’m trying to do other things while it’s not going in.',
    'kid|I keep looking at the clips. I don’t know if that helps or makes it worse.', 'vet|I’ve been here before. One goes in off your leg and you’re fine.',
  ],
  'slump.g': [
    'I’m seeing it fine. I’m just a half second behind.', 'A couple I’d like back. More than a couple.', 'I’m chasing it a bit. I need to be quieter in there.', 'quiet|I have to be better. That’s it.',
    'vet|It gets loud in your head when you give up a few. You wait it out.', 'proud|I’ll be fine. Give me the net and I’ll be fine.',
  ],
  'losing': [
    'It’s quiet on the plane, put it that way.', 'We’re finding ways to lose games we should have.', 'I’m sick of it. We all are.', 'Everybody’s waiting for somebody else to do something.',
    'quiet|Losing’s tough on everybody.', 'hot|It’s not good enough. I’m not going to dress it up for you.', 'vet|I don’t have a lot of these seasons left. I’d like one that matters.',
    'team|Guys are pressing. Nobody’s quit, if that’s what you’re asking.', 'lead|I talked to a few of the guys. We need to be better early in games.', 'kid|I haven’t really been through this before.',
  ],
  'trade': [
    'I hear my name. It’s hard not to.', 'My phone doesn’t stop. I’d just like to know where I stand.', 'I’m trying not to read any of it. That’s easier to say than do.', 'If something’s going on I’d rather hear it from you.',
    'quiet|I’d rather know than not know.', 'hot|I shouldn’t have to read it to find out.', 'vet|The waiting’s the worst part. You’d think it gets easier with age.', 'team|I like it here. I like these guys. That’s all I’ll say.',
  ],
  'contract': [
    'I think about it more than I should.', 'My agent does the worrying. I’m trying to just play.', 'I’d like to know if I’m in the plans here.', 'It’s there. You try not to let it be, but it’s there.',
    'quiet|It’s on my mind a bit.', 'proud|I’m playing for a contract. I think I’m making my case.', 'vet|At my age you think about where you’re going to be. You just do.', 'kid|I haven’t been through this before. I don’t know what normal is.',
  ],
  'pay': [
    'I signed it, so I’m not complaining. But I see what other guys are getting.', 'I’m playing over my deal and I think everybody knows it.', 'proud|I’m a bargain. You’re welcome.', 'quiet|Contract’s the contract.',
  ],
  'gm': [
    'You told me something and it didn’t happen. I haven’t forgotten it.', 'I’d like to be able to take you at your word.', 'quiet|I’m alright.', 'hot|Honestly? I don’t know why I’d believe it this time.',
    'vet|Everybody in this business tells you what you want to hear. I didn’t think you did.', 'team|I’m here for the guys. Let’s leave it at that.',
  ],
  'hot': [
    'Everything’s hitting my stick right now. I’m not asking questions.', 'I feel good. I’m skating.', 'The guys are finding me. I’m just standing in the right spot.', 'quiet|Good. Real good.', 'proud|This is what I can do when I’m out there.',
    'team|{mate} is making it easy on me.', 'kid|I don’t want to say too much and wreck it.', 'vet|Legs feel good. I’m not taking that for granted.',
  ],
  'hot.g': ['I’m seeing it early. It looks big right now.', 'The guys are letting me see pucks. That’s all I need.', 'quiet|Good. Keep putting me in.', 'proud|I feel like nobody’s beating me clean.'],
  'winning': [
    'It’s fun coming to the rink right now.', 'Everybody’s in it. You can feel it on the bench.', 'We find a way. I don’t think we’ve even played our best.', 'quiet|Good. We’re winning.', 'team|The fourth line’s going, that’s how you know.',
    'vet|I’ve been on good teams. This feels like one.', 'lead|I like how the guys are talking to each other out there.',
  ],
  'fine': [
    'Good. Nothing to report.', 'I’m good. Body feels fine, I’m sleeping.', 'No complaints. Bus is on time.', 'Can’t complain. I get to play hockey.', 'quiet|Good.', 'quiet|All good here.', 'team|Good. It’s a good group.',
    'vet|A bit sore in the mornings. Otherwise good.', 'kid|Good. Still learning all the rinks.', 'hot|Fine. Ask me after a loss.',
  ],
  'fine.off': ['Good. Skating a couple times a week, not much yet.', 'Resting up. It’s nice to not be sore.', 'quiet|Good. Quiet summer.', 'Been in the gym more than I’d like.', 'vet|Takes me a little longer to get going every summer.', 'kid|Trying to put some weight on.'],
  'hurt': ['It’s coming along. I hate watching.', 'I ask every morning and they tell me the same thing.', 'I’m doing what they tell me. Mostly.', 'quiet|Getting there.', 'hot|I’d play on it tomorrow if they let me.', 'vet|It’s slower than it used to be. It’ll get there.'],
  'new': [
    'Still figuring out where everything is. The guys have been great.', 'Good. New systems, new faces. It’s a lot in a week.', 'I’ve sat beside {mate} the last few days. He’s helped.', 'quiet|Good. Settling in.', 'vet|It’s a new sweater. You just play and it sorts itself out.', 'kid|It happened fast. I’m good, though.',
  ],
  // He keeps it to himself.
  'shut': ['I’m good.', 'All good.', 'Nothing to talk about.', 'I’m fine. Just working.', 'Yeah, fine.'],

  // Answers to what the GM says next.
  'in-next': ['That’s all I wanted to hear.', 'Alright. I’ll be ready.', 'OK. You won’t have to ask me twice.', 'quiet|Thanks. I’ll be ready.', 'hot|About time. I mean, thank you.', 'team|Appreciate it. Tell whoever’s coming out I’m sorry.'],
  'more-ice': ['OK. I’ll hold you to that.', 'Good. I don’t need to be told twice.', 'Ten games. Alright.', 'quiet|Alright. Thanks.', 'proud|You won’t regret it.', 'vet|I’ve heard that one before. I hope this one’s different.'],
  'doubt': ['You said that last time.', 'I’ve heard it already. I’ll believe it when I see it.', 'OK. We’ll see.', 'hot|Come on. You told me that before.', 'quiet|Sure.'],
  'earn.yes': ['Fair enough. I’ll go take it.', 'That’s fair.', 'OK. Watch me, then.', 'quiet|OK.', 'lead|I’d say the same thing if I was you.', 'kid|Alright. I can do that.'],
  'earn.no': ['I thought I was showing you.', 'vet|With respect, I’ve been at this a while. I don’t think I should be trying out.', 'hot|That’s a coach’s answer.', 'proud|I’ve already earned it. That’s my point.', 'quiet|Right.'],
  'coach': ['I figured you’d say that.', 'OK. I’ll go knock on his door.', 'I’ve talked to him. That’s why I’m talking to you.', 'quiet|Alright.', 'hot|So nobody’s got an answer for me.'],
  'stay': ['OK. That helps, actually.', 'Thanks for telling me straight. I can just play now.', 'Good. I didn’t want to go anywhere.', 'quiet|Good to know. Thanks.', 'team|Good. I like it here.'],
  'honest.yes': ['I respect that. Better than reading it.', 'OK. At least I know.', 'That’s the business. Thanks for not lying to me.', 'vet|I appreciate you saying it to my face. Not everybody does.'],
  'honest.no': ['So I should keep a bag packed.', 'That’s not what I was hoping to hear.', 'quiet|OK.', 'hot|Great. Thanks for the talk.'],
  'help': ['The room needs to hear that.', 'Good. We’re not that far off.', 'I hope so. The guys are ready for it.', 'vet|Don’t wait too long.', 'quiet|Good.'],
  'patience.yes': ['I think so too. We’re close.', 'OK. We’ll figure it out in here.', 'lead|I’ll make sure the guys know that.', 'kid|I believe it.'],
  'patience.no': ['With respect, I’m not sure we do. We’re missing something.', 'How long, though?', 'hot|We’ve been saying that for a month.', 'vet|I don’t have time to be patient.'],
  'build.yes': ['I get it. I want to be part of it.', 'kid|That’s exciting, honestly.', 'OK. It’s hard right now, but OK.'],
  'build.no': ['I didn’t sign up to wait.', 'vet|I’m not going to be here at the end of that, am I.', 'That’s hard to hear in the middle of a season.'],
  'deal': ['That’s good to hear. I want to be here.', 'OK. Talk to my agent, but yeah. Good.', 'I’ll hold you to it.', 'quiet|Good. Thanks.', 'proud|You know what I’m worth. I’m not worried.'],
  'wait': ['OK. I’d have liked more than that, but OK.', 'Alright. Then I’ll just play.', 'quiet|OK.', 'proud|You might be paying more by then.'],
  'unsure': ['I’d rather know that than not.', 'OK. That’s honest.', 'hot|So that’s a no.', 'vet|I’ve been around. I know what that means.', 'quiet|OK. Thanks for saying it.'],
  'back': ['I needed that, honestly.', 'Thanks. I’ll get there.', 'I appreciate you not making a thing of it.', 'quiet|Thanks.', 'kid|That means a lot.'],
  'push.yes': ['You’re right. I’ve got more.', 'I know. Nobody’s harder on me than me.', 'Fair. I’ll be better.', 'quiet|I know.', 'lead|You don’t have to tell me. But yeah.'],
  'push.no': ['I’m trying. It’s not for lack of trying.', 'Then put me out there with somebody who can finish.', 'hot|You think I don’t know that?', 'proud|Look at the ice I’m getting and ask me again.', 'quiet|OK.'],
  'push.yes.g': ['I know. I have to be the difference some nights and I haven’t been.', 'You’re right. I’ll sort it out.', 'quiet|I know.', 'No argument. I’ve got to make the next save.'],
  'push.no.g': ['I’m seeing a lot of rubber out there. But yeah, I hear you.', 'I can’t score them too.', 'hot|You think I don’t know that?', 'quiet|OK.', 'proud|I’ll be fine. I know what I can do.'],
  'praise.g': ['Thanks. The guys in front of me are making it easy.', 'Appreciate that. I feel good in there.', 'quiet|Thanks.', 'proud|I’m just getting going.', 'kid|Oh. Thanks. Wow.'],
  'praise': ['Thanks. It’s the whole line, really.', 'Appreciate that. Let’s keep it going.', 'That’s nice to hear. Not everybody says it.', 'quiet|Thanks.', 'proud|I’ve got more, too.', 'kid|Oh. Thanks. Wow.', 'team|{mate} should be getting that call.'],
  'praise.again': ['You said. I’ll take it, though.', 'Don’t jinx me.', 'quiet|Thanks again.'],
  'sorry': ['OK. Takes something to say that.', 'I appreciate it. Let’s move on.', 'Alright. We’re good.', 'hot|I was mad about it. I’ll get over it.', 'quiet|Thanks for saying it.'],
  'reason.yes': ['I get it. I didn’t like it, but I get it.', 'OK. Just tell me next time.', 'team|If it helped the team, fine.'],
  'reason.no': ['Then don’t tell me it’s going to happen.', 'That’s the part I don’t like.', 'hot|There’s a reason every time, isn’t there.', 'quiet|Right.'],
  'keep': ['Will do.', 'Plan to.', 'quiet|Yep.', 'team|We will.', 'You got it.'],
  'watch.yes': ['Already am. They’re good kids.', 'I can do that. {kid} asks a lot of questions, I like that.', 'Sure. Somebody did it for me.'],
  'watch.no': ['I’ll do what I can. I’m not much of a talker.', 'Sure. I’m not sure they listen to me, though.'],
  'rest': ['I will. I’m not good at it.', 'OK. I’ll be a pain about it, though.', 'quiet|OK.'],
  'settle': ['Thanks. I’m glad to be here.', 'I will. Thanks for checking.', 'quiet|Thanks.', 'Good. I just want to get going.'],
  'find': ['Thank you. I’ll keep playing hard till it happens.', 'OK. I’d like it to be soon.', 'I appreciate that. This isn’t about the guys.', 'quiet|Thanks.'],
  'time.yes': ['OK. A month. I’ll give you that.', 'Fine. I’m not looking to make a scene.', 'quiet|OK.'],
  'time.no': ['I’ve given it time.', 'I’ve made up my mind. I’m sorry.', 'hot|No. I’m done waiting.'],
  'refuse': ['Then you’ve got a guy here who doesn’t want to be. Your call.', 'OK. My agent’s going to hear about this.', 'quiet|OK. Nothing’s changed, though.', 'hot|Unbelievable.'],

  // Asked about the room.
  'room.good': ['It’s good. Guys are staying around after practice, that’s usually a sign.', 'Loose. Good loose.', 'It’s a good room. You’d like the music less.', 'quiet|Good.', 'lead|Good. I don’t have to say much, which is how I like it.'],
  'room.flat': ['It’s fine. Bit quiet.', 'Up and down. Depends on the night before.', 'quiet|Fine.', 'It’s a long season. You feel it some days.'],
  'room.losing': ['It’s heavy right now. Nobody’s pointing fingers yet.', 'Guys are talking less. I don’t love that.', 'lead|We had a talk, just us. I think it helped. Ask me in a week.', 'quiet|Not great.'],
  'room.man': ['You might want to talk to {name}. I’ll leave it there.', '{name}’s been quiet. More than usual.', 'I’d check in on {name}. You didn’t hear it from me.', 'lead|I’ve got my eye on {name}. He’s carrying something.', 'team|{name}’s having a hard time. He won’t tell you that.'],
  'room.shut': ['That stays in the room, sorry.', 'You’d have to ask them.', 'I’d rather not speak for other guys.'],

  // What he wants out of the next contract.
  'want.money': ['I want to get paid what I’m worth. I don’t think that’s a bad thing to say.', 'It’s a short career. I have to look at the number.', 'quiet|The money matters. I won’t lie.', 'proud|I’ve outplayed my deal. The next one should show it.'],
  'want.term': ['I’d like some years. I don’t want to be doing this again next summer.', 'Security, mostly. I’d like to know where I’m living.', 'quiet|Years. I’d like years.'],
  'want.winning': ['I want to win. If that’s here, great.', 'Show me we’re going for it. That’s what I’d look at.', 'vet|I want one more real run at it. That’s what’s left for me.'],
  'want.staying': ['I’d like to stay. I’ll say that up front, my agent will kill me.', 'I don’t want to go anywhere. I like it here.', 'quiet|I’d stay.'],

  // He comes to the GM.
  'knock.sat': ['You got a minute? I’ve been out {n} now and nobody’s really said why.', 'I don’t want to be that guy, but I’m not playing and I’d like to know what the plan is.', 'hot|{n} in the press box. What’s going on?', 'Is there something I’m not doing? I keep looking for my name and it isn’t up there.', 'I’ll do whatever you need. I’d just like to do it on the ice.', 'What do you need to see from me? Tell me and I’ll do it.', 'quiet|Could we talk about me not being in the lineup?', 'kid|Sorry to bother you. I just wanted to ask what I need to do to get back in.', 'vet|I’m not here to complain. I do want to know if I’m part of this or not.'],
  'knock.ice': ['I know everybody wants more ice. I’m asking anyway.', 'I can’t get anything going when I’m sitting that long between shifts. Is that how it’s going to be?', 'Can I ask you about my ice time? I’m not playing the way I was.', 'I’m getting a lot less than I was a couple weeks ago. Did I do something?', 'hot|I’m doing a lot of watching from the bench lately.', 'quiet|I’d like to talk about my ice when you have time.', 'proud|I’m a better player than the minutes I’m getting. I think you’d agree with that.'],
  'knock.losing': ['I don’t like where this is going. Do you?', 'Tough stretch. I just wanted to hear how you’re looking at it.', 'I’m not sleeping much after these. I wanted to ask what you’re seeing.', 'We need something. I don’t know what it is. Do you?', 'vet|I came here to win games. I’m having a hard time with this.', 'lead|I think the room needs to hear from you.', 'hot|How long do we let this go on?'],
  'knock.trade': ['Everybody at the rink is asking me if I’m getting moved. What do I tell them?', 'I’d like to hear it from you if there’s something going on.', 'I’m seeing my name out there. Is there something I should know?', 'hot|Are you trading me or not? I’d like to be able to plan my week.', 'quiet|I keep hearing things. Is it true?', 'vet|Just tell me straight, that’s all I ask.', 'team|I’d hate to leave this group. I just wanted you to know that.'],
  'knock.contract': ['Can I ask where I stand past this year?', 'I keep saying I’m not thinking about my contract. I’m thinking about it.', 'I know it’s not the time, but it’s on my mind. Am I in your plans?', 'My agent told me not to do this. I’d like to stay, I just want to know if you want me to.', 'proud|I’d like to know what you think I’m worth.', 'quiet|Have you thought about my contract at all?', 'vet|I need to start thinking about next year. Is it going to be here?'],
  'knock.gm': ['I’ve been trying to let it go. I can’t, really. You said it and it didn’t happen.', 'Are we good? Because I left the last talk thinking one thing and got another.', 'You told me one thing and something else happened. I wanted to say that to you and not to somebody else.', 'hot|I took you at your word.', 'quiet|I’m a bit disappointed, to be honest.'],
  'knock.slump': ['I’m not giving you what I should be. I know that.', 'It’s not going well for me. You’ve got eyes. I wanted to say it anyway.', 'I’ve been staying out late after practice. It’ll turn. I just wanted you to know I’m on it.', 'I know what the numbers look like. I’m working on it, I just wanted you to hear it from me.', 'kid|I’m sorry I haven’t been better. I’m trying to figure it out.', 'lead|I’ve got to be better for these guys. I know that.'],
  'request': ['I’ve thought about it a long time. I think I need to go somewhere else.', 'I don’t want to make this ugly. I’d like you to look for a trade.', 'quiet|I’d like a trade. I’m sorry.', 'hot|I want out. I’ve had enough of this.', 'vet|I’ve got a few good years left and I don’t want to spend them like this. Move me, please.', 'team|I love the guys. That’s what makes this hard. I think it’s time for me to go.'],

  // After a promise.
  'kept.lineup': ['Thanks for getting me in. That felt good.', 'Good to be out there. Appreciate it.', 'quiet|Thanks.'],
  'kept.ice': ['I noticed the ice. Thanks.', 'You said ten games and you meant it. That’s not nothing.', 'quiet|Thanks for doing that.'],
  'kept.stay': ['You said you wouldn’t move me and you didn’t. I remember that stuff.', 'quiet|Still here. Thanks.'],
  'kept.help': ['The guys noticed. Good on you.', 'That’s a big help. Thank you.', 'vet|OK. Now we’ve got a chance.'],
  'kept.deal': ['Glad we got it done. Now I can just play.', 'I told everybody I was staying. Thanks for not making me a liar.', 'quiet|Happy it’s done.'],
  'broke.lineup': ['I thought I was in tonight.', 'I told my buddies I was playing. So that was a fun phone call.', 'hot|You looked at me and said I was in.', 'quiet|Guess I wasn’t in.', 'kid|Did something change? I thought I was playing.'],
  'broke.ice': ['That was ten games. Nothing’s different.', 'I’ve been counting, I’m not going to lie. It didn’t happen.', 'hot|More ice, you said.', 'quiet|I’m playing the same as before we talked.'],
  'broke.stay': ['You told me I wasn’t going anywhere.', 'I believed you. I guess that’s on me.', 'quiet|Good luck the rest of the way.', 'hot|You gave me your word. Remember that when you’re telling the next guy.'],
  'broke.help': ['The deadline came and went. The guys were hoping for something.', 'We were waiting on you. You could feel it in the room.', 'vet|I’d have liked to see us go for it.'],
  'broke.move': ['The deadline’s gone and I’m still here. So what now?', 'hot|You said you’d find me somewhere. You didn’t.', 'quiet|I guess I’m staying, then.'],
  'broke.deal': ['I thought we were going to get something done.', 'I waited on you. I shouldn’t have.', 'quiet|I’ll see what else is out there, then.'],
} as const satisfies Record<string, readonly string[]>;

export const COACH = {
  'room.good': ['They’re easy to coach right now. I say something once.', 'Good. I’m trying to stay out of the way.', 'Best it’s been. Don’t tell them I said so.'],
  'room.flat': ['They’re fine. I’d like a bit more noise out of them.', 'Average. We’ve got some guys going and some guys coasting.', 'It’s that part of the year. Everybody’s legs are the same.'],
  'room.losing': ['They’re working. It’s the third period, we sit back and wait for it to happen.', 'Not good. I’m trying a few things.'],
  'room.man': [' {name} isn’t himself. You might get more out of him than I do.', ' I’d talk to {name} if I were you.', ' I’m a little worried about {name}.'],
  'good': ['{name}. {why} I keep finding a reason to put him back out.', '{name}, easily. {why}', 'I’d say {name}. {why} He’s earned whatever he’s getting.'],
  'bad': ['{name}. {why} I’m trying to be patient with it.', '{name}’s fighting it. {why}', 'I need more from {name}. {why}'],
  'think.good': ['I like him. {why} He’s doing what I ask.', 'No complaints. {why}', 'He’s been good for us. {why}'],
  'think.bad': ['He’s not where I need him. {why}', 'I’m going shift to shift with him right now. {why}', 'He knows. {why} I’ve had him in twice.'],
  'think.hurt': ['Wish I had him. We’re not the same without him.', 'He’s around the room every day. He just can’t play.', 'Ask me when he’s back. I’ve got no use for a guy in a suit.', 'I’m not rushing him. I’d like to.'],
  'think.fine': ['He’s fine. I know what I’m getting.', 'Steady. He won’t win you the game, he won’t lose it.', 'He does his job. I don’t think about him much, and I mean that nicely.', 'He’s in the right spot for me.'],
  'yes': ['Yeah, I can do that. I was leaning that way.', 'OK. I’ll move him and we’ll see what it looks like.', 'Sure. He’s earned a look.', 'I like it. {other} could use the push anyway.'],
  'grudge': ['I don’t love it. But OK, I’ll give it a go.', 'It’s not what I’d do. I’ll try it for you.', 'You’re the boss. If it goes sideways I’m pulling it.', 'Fine. {other} isn’t going to be happy with either of us.'],
  'no': ['I’d leave it. {other} is giving me more right now.', 'Not yet. I’m not taking {other} out of there for him.', 'I can’t do that to {other}. He hasn’t done anything wrong.', 'You hired me to coach the bench. Let me coach the bench.'],
  'ordered': ['Alright. It’s your team. I’ll do it.', 'OK. I’ve said my piece.', 'If that’s what you want. I’d have liked to be asked, not told.'],
  'sit.yes': ['OK. One night up top might do him good.', 'I was thinking the same thing. He’s out next game.', 'Yeah. He’ll be mad. That’s sort of the point.'],
  'sit.no': ['I’m not sitting him. He’s one of the few going.', 'No. I need him.', 'What did he do? I’m not taking him out for nothing.'],
  'yours': ['You’ve got the lines. That one’s on you.', 'That’s your lineup card, not mine.'],
  'told': ['He told me. Well, he told me with his face.', 'Good to know. I’d rather hear it from you than find out from him.', 'Alright. If you promised it, we’ll find it.'],
} as const satisfies Record<string, readonly string[]>;

const WORDS = ['none', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
/** A small number as a person says it. */
export const said = (n: number): string => WORDS[n] ?? 'a lot';
