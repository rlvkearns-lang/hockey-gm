/**
 * What the GM's own people say when the AI has not said it for them, and what the GM says to them. A line may start with who would say it: `quiet|`, `hot|` (short fuse), `proud|`, `team|`, `lead|`, `kid|`, `vet|`, `wry|`, `worry|`;
 * a line without one is anybody's. Slots: `{n}` games in words, `{opp}` the last team we played, `{name}` the other man spoken of, `{want}`.
 */
export type BitKey = keyof typeof PLAYER;

export const PLAYER = {
  // Asked how it is going, or come to say it himself.
  'sat': [
    'I want to play. I don’t know what else to tell you.', 'It’s hard to help from up there.', 'Nobody likes watching. I’m trying to be good about it.',
    'I didn’t see it coming, to be honest. I thought I was playing alright.', 'quiet|Not great. I’d rather be in.', 'quiet|It is what it is. I want in.', 'hot|I’m not here to sit in a suit.',
    'hot|What do I have to do to get in the lineup? Because I’m asking and I’m not getting much back.', 'team|The guys who are in have earned it, I get that. Still kills me.',
    'kid|I just want to know what they want to see from me.', 'vet|I’ve been around long enough to know how this goes. Doesn’t make it easier.', 'proud|I’m better than that. I think you know that.', 'wry|The view’s good up there. The popcorn’s not bad either.', 'wry|I’ve got four suits. I’m starting to run out.', 'worry|I keep going over my last game. I can’t find what I did.'],
  'ice': [
    'I’m sitting on the bench for long stretches. It’s tough to get into a game that way.', 'I look up and it’s been five minutes between shifts.', 'I’d like more. I’m not going to pretend I don’t.',
    'I’m trying to make the most of what I get. It isn’t a lot right now.', 'quiet|I could use a few more shifts.', 'hot|Somebody’s going to have to explain it to me, because I don’t get it.',
    'proud|I can carry more than this. You’ve seen me do it.', 'team|If we’re winning I can live with it. Lately we’re not.', 'kid|I feel like I’m one mistake from sitting the rest of the night.',
    'vet|I know what my legs have left in them. It’s more than I’m being used for.', 'wry|I’ve got a really warm spot on the bench now.', 'worry|I figure I’m doing something wrong and nobody’s telling me.', 'lead|I can live with less if somebody tells me why. That’s all.'],
  'slump': [
    'I’m gripping it pretty tight right now.', 'The looks are there. They’re just not going in.', 'I’m thinking too much out there. That’s all it is.', 'You go through it. Doesn’t mean you like it.',
    'quiet|It’ll come.', 'hot|How do you think it’s going?', 'proud|I’m not worried. I’ve scored everywhere I’ve been.', 'team|I’m trying to do other things while it’s not going in.',
    'kid|I keep looking at the clips. I don’t know if that helps or makes it worse.', 'vet|I’ve been here before. One goes in off your leg and you’re fine.', 'wry|I hit the post so often I think it knows me.', 'worry|I think about it driving home. Then I think about it at home.', 'lead|I can’t be asking the young guys for more when I’ve got nothing myself.'],
  'slump.g': [
    'I’m seeing it fine. I’m just a half second behind.', 'A couple I’d like back. More than a couple.', 'I’m chasing it a bit. I need to be quieter in there.', 'quiet|I have to be better. That’s it.',
    'vet|It gets loud in your head when you give up a few. You wait it out.', 'proud|I’ll be fine. Give me the net and I’ll be fine.',
  ],
  'losing': [
    'It’s quiet on the plane, put it that way.', 'We’re finding ways to lose games we should have.', 'I’m sick of it. We all are.', 'Everybody’s waiting for somebody else to do something.',
    'quiet|Losing’s tough on everybody.', 'hot|It’s not good enough. I’m not going to dress it up for you.', 'vet|I don’t have a lot of these seasons left. I’d like one that matters.',
    'team|Guys are pressing. Nobody’s quit, if that’s what you’re asking.', 'lead|I talked to a few of the guys. We need to be better early in games.', 'kid|I haven’t really been through this before.', 'wry|The bus driver’s stopped putting music on.', 'worry|You start waiting for the bad bounce. That’s not a good way to play.'],
  'trade': [
    'I hear my name. It’s hard not to.', 'My phone doesn’t stop. I’d just like to know where I stand.', 'I’m trying not to read any of it. That’s easier to say than do.', 'If something’s going on I’d rather hear it from you.',
    'quiet|I’d rather know than not know.', 'hot|I shouldn’t have to read it to find out.', 'vet|The waiting’s the worst part. You’d think it gets easier with age.', 'team|I like it here. I like these guys. That’s all I’ll say.', 'wry|I haven’t unpacked my groceries, put it that way.', 'worry|Every time the phone goes I think that’s it.'],
  'contract': [
    'I think about it more than I should.', 'My agent does the worrying. I’m trying to just play.', 'I’d like to know if I’m in the plans here.', 'It’s there. You try not to let it be, but it’s there.',
    'quiet|It’s on my mind a bit.', 'proud|I’m playing for a contract. I think I’m making my case.', 'vet|At my age you think about where you’re going to be. You just do.', 'kid|I haven’t been through this before. I don’t know what normal is.', 'wry|I’ve thought about it twice today. It’s early.', 'worry|I’d feel a lot better if it was done, to be honest with you.', 'team|I’d like to keep playing with these guys. That’s mostly what I think about.'],
  'pay': [
    'I signed it, so I’m not complaining. But I see what other guys are getting.', 'I’m playing over my deal and I think everybody knows it.', 'proud|I’m a bargain. You’re welcome.', 'quiet|Contract’s the contract.', 'wry|I’m the best deal in the league. You can put that on a shirt.'],
  'gm': [
    'You told me something and it didn’t happen. I haven’t forgotten it.', 'I’d like to be able to take you at your word.', 'quiet|I’m alright.', 'hot|Honestly? I don’t know why I’d believe it this time.',
    'vet|Everybody in this business tells you what you want to hear. I didn’t think you did.', 'team|I’m here for the guys. Let’s leave it at that.',
  ],
  'hot': [
    'Everything’s hitting my stick right now. I’m not asking questions.', 'I feel good. I’m skating.', 'The guys are finding me. I’m just standing in the right spot.', 'quiet|Good. Real good.', 'proud|This is what I can do when I’m out there.',
    'team|{mate} is making it easy on me.', 'kid|I don’t want to say too much and wreck it.', 'vet|Legs feel good. I’m not taking that for granted.', 'wry|I closed my eyes on the last one. Don’t write that down.', 'worry|Good. I’m trying not to think about when it stops.'],
  'hot.g': ['I’m seeing it early. It looks big right now.', 'The guys are letting me see pucks. That’s all I need.', 'quiet|Good. Keep putting me in.', 'proud|I feel like nobody’s beating me clean.'],
  'winning': [
    'It’s fun coming to the rink right now.', 'Everybody’s in it. You can feel it on the bench.', 'We find a way. I don’t think we’ve even played our best.', 'quiet|Good. We’re winning.', 'team|The fourth line’s going, that’s how you know.',
    'vet|I’ve been on good teams. This feels like one.', 'lead|I like how the guys are talking to each other out there.', 'wry|The music in the room is still awful. That’s about the only problem.', 'worry|Good. I’d like about ten more before I relax.'],
  'fine': [
    'Good. Nothing to report.', 'I’m good. Body feels fine, I’m sleeping.', 'No complaints. Bus is on time.', 'Can’t complain. I get to play hockey.', 'quiet|Good.', 'quiet|All good here.', 'team|Good. It’s a good group.',
    'vet|A bit sore in the mornings. Otherwise good.', 'kid|Good. Still learning all the rinks.', 'hot|Fine. Ask me after a loss.', 'wry|Living the dream. Sore, mostly.', 'wry|Good. Somebody keeps taking my tape, but otherwise good.', 'worry|Good, I think. Why, did you hear something?'],
  'fine.off': ['Good. Skating a couple times a week, not much yet.', 'Resting up. It’s nice to not be sore.', 'quiet|Good. Quiet summer.', 'Been in the gym more than I’d like.', 'vet|Takes me a little longer to get going every summer.', 'kid|Trying to put some weight on.'],
  'hurt': ['It’s coming along. I hate watching.', 'I ask every morning and they tell me the same thing.', 'I’m doing what they tell me. Mostly.', 'quiet|Getting there.', 'hot|I’d play on it tomorrow if they let me.', 'vet|It’s slower than it used to be. It’ll get there.', 'wry|I’ve watched every show there is. Get me out of here.', 'worry|They say it’s fine. I’d like them to say it a bit louder.'],
  'new': [
    'Still figuring out where everything is. The guys have been great.', 'Good. New systems, new faces. It’s a lot in a week.', 'I’ve sat beside {mate} the last few days. He’s helped.', 'quiet|Good. Settling in.', 'vet|It’s a new sweater. You just play and it sorts itself out.', 'kid|It happened fast. I’m good, though.', 'wry|I’ve been late twice. I keep going to the wrong door.'],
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
  'patience.yes': ['I think so too. We’re close.', 'OK. We’ll figure it out in here.', 'lead|I’ll make sure the guys know that.', 'kid|I believe it.', 'wry|I’ve got nowhere to be.'],
  'patience.no': ['With respect, I’m not sure we do. We’re missing something.', 'How long, though?', 'hot|We’ve been saying that for a month.', 'vet|I don’t have time to be patient.'],
  'build.yes': ['I get it. I want to be part of it.', 'kid|That’s exciting, honestly.', 'OK. It’s hard right now, but OK.'],
  'build.no': ['I didn’t sign up to wait.', 'vet|I’m not going to be here at the end of that, am I.', 'That’s hard to hear in the middle of a season.'],
  'deal': ['That’s good to hear. I want to be here.', 'OK. Talk to my agent, but yeah. Good.', 'I’ll hold you to it.', 'quiet|Good. Thanks.', 'proud|You know what I’m worth. I’m not worried.', 'wry|Don’t tell my agent how fast I said yes.', 'worry|OK. You mean that? OK. Good.'],
  'wait': ['OK. I’d have liked more than that, but OK.', 'Alright. Then I’ll just play.', 'quiet|OK.', 'proud|You might be paying more by then.'],
  'unsure': ['I’d rather know that than not.', 'OK. That’s honest.', 'hot|So that’s a no.', 'vet|I’ve been around. I know what that means.', 'quiet|OK. Thanks for saying it.'],
  'back': ['I needed that, honestly.', 'Thanks. I’ll get there.', 'I appreciate you not making a thing of it.', 'quiet|Thanks.', 'kid|That means a lot.', 'wry|I’ll tell the puck you said so.', 'worry|OK. Good. I wasn’t sure where I stood.'],
  'push.yes': ['You’re right. I’ve got more.', 'I know. Nobody’s harder on me than me.', 'Fair. I’ll be better.', 'quiet|I know.', 'lead|You don’t have to tell me. But yeah.', 'worry|I know. I know. I’ve been thinking about nothing else.'],
  'push.no': ['I’m trying. It’s not for lack of trying.', 'Then put me out there with somebody who can finish.', 'hot|You think I don’t know that?', 'proud|Look at the ice I’m getting and ask me again.', 'quiet|OK.'],
  'push.yes.g': ['I know. I have to be the difference some nights and I haven’t been.', 'You’re right. I’ll sort it out.', 'quiet|I know.', 'No argument. I’ve got to make the next save.'],
  'push.no.g': ['I’m seeing a lot of rubber out there. But yeah, I hear you.', 'I can’t score them too.', 'hot|You think I don’t know that?', 'quiet|OK.', 'proud|I’ll be fine. I know what I can do.'],
  'praise.g': ['Thanks. The guys in front of me are making it easy.', 'Appreciate that. I feel good in there.', 'quiet|Thanks.', 'proud|I’m just getting going.', 'kid|Oh. Thanks. Wow.'],
  'praise': ['Thanks. It’s the whole line, really.', 'Appreciate that. Let’s keep it going.', 'That’s nice to hear. Not everybody says it.', 'quiet|Thanks.', 'proud|I’ve got more, too.', 'kid|Oh. Thanks. Wow.', 'team|{mate} should be getting that call.', 'wry|Can I get that in writing?', 'worry|Really? I thought I was just okay.'],
  'praise.again': ['You said. I’ll take it, though.', 'Don’t jinx me.', 'quiet|Thanks again.'],
  'sorry': ['OK. Takes something to say that.', 'I appreciate it. Let’s move on.', 'Alright. We’re good.', 'hot|I was mad about it. I’ll get over it.', 'quiet|Thanks for saying it.'],
  'reason.yes': ['I get it. I didn’t like it, but I get it.', 'OK. Just tell me next time.', 'team|If it helped the team, fine.'],
  'reason.no': ['Then don’t tell me it’s going to happen.', 'That’s the part I don’t like.', 'hot|There’s a reason every time, isn’t there.', 'quiet|Right.'],
  'keep': ['Will do.', 'Plan to.', 'quiet|Yep.', 'team|We will.', 'You got it.', 'wry|I’ll try not to break anything.'],
  'watch.yes': ['Already am. They’re good kids.', 'I can do that. {kid} asks a lot of questions, I like that.', 'Sure. Somebody did it for me.'],
  'watch.no': ['I’ll do what I can. I’m not much of a talker.', 'Sure. I’m not sure they listen to me, though.'],
  'rest': ['I will. I’m not good at it.', 'OK. I’ll be a pain about it, though.', 'quiet|OK.'],
  'settle': ['Thanks. I’m glad to be here.', 'I will. Thanks for checking.', 'quiet|Thanks.', 'Good. I just want to get going.'],
  'find': ['Thank you. I’ll keep playing hard till it happens.', 'OK. I’d like it to be soon.', 'I appreciate that. This isn’t about the guys.', 'quiet|Thanks.'],
  'time.yes': ['OK. A month. I’ll give you that.', 'Fine. I’m not looking to make a scene.', 'quiet|OK.'],
  'time.no': ['I’ve given it time.', 'I’ve made up my mind. I’m sorry.', 'hot|No. I’m done waiting.'],
  'refuse': ['Then you’ve got a guy here who doesn’t want to be. Your call.', 'OK. My agent’s going to hear about this.', 'quiet|OK. Nothing’s changed, though.', 'hot|Unbelievable.'],

  // Asked about the room.
  'room.good': ['It’s good. Guys are staying around after practice, that’s usually a sign.', 'Loose. Good loose.', 'It’s a good room. You’d like the music less.', 'quiet|Good.', 'lead|Good. I don’t have to say much, which is how I like it.', 'wry|Too good. Somebody put my shoes in the freezer.'],
  'room.flat': ['It’s fine. Bit quiet.', 'Up and down. Depends on the night before.', 'quiet|Fine.', 'It’s a long season. You feel it some days.'],
  'room.losing': ['It’s heavy right now. Nobody’s pointing fingers yet.', 'Guys are talking less. I don’t love that.', 'lead|We had a talk, just us. I think it helped. Ask me in a week.', 'quiet|Not great.', 'wry|You could hear a tape ball drop.'],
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

  // Something he adds, when there is something between them.
  'back.kept.lineup': ['And thanks again for getting me in.', 'And I appreciated getting in the other night.'],
  'back.kept.ice': ['The extra ice has helped, by the way.', 'And you did what you said with my ice. I noticed.'],
  'back.kept.help': ['It’s been better since you got us some help.', 'The room noticed you went and got somebody, by the way.'],
  'back.kept.stay': ['You said I’d stay and I’m here. I don’t forget that.', 'And thanks for sticking with me.'],
  'back.kept.deal': ['It’s nice not thinking about a contract.', 'And I’m glad we got that deal done.'],
  'back.open.ice': ['I’m keeping an eye on my minutes, by the way.', 'And I haven’t forgotten what you said about the ice.'],
  'back.open.help': ['Any luck on that help?', 'The guys keep asking me if somebody’s coming.'],
  'back.open.move': ['Anything on that other thing we talked about?', 'I’m still waiting to hear, on the other thing.'],
  'back.open.deal': ['And my agent’s waiting on your call.', 'We still good on that contract talk?'],
  'back.open.stay': ['And I told everybody I’m staying, so.', 'I stopped reading the trade talk after what you told me.'],

  // Small talk that isn't.
  'last.won': ['We earned it. It wasn’t pretty for a while.', 'I’ll take it. We gave them too much late, though.', 'That’s how we should play.', 'quiet|Good one.', 'wry|I’d like one that isn’t so hard on my heart.', 'lead|The bench was into it. That’s what I liked.', 'worry|We got away with a few. I hope we know that.', 'kid|That was fun. That was really fun.', 'vet|Two points in the bag. You learn not to ask how.'],
  'last.lost': ['We were chasing it from the start.', 'I didn’t sleep much.', 'We had our looks. They finished theirs.', 'quiet|Not our night.', 'hot|I don’t want to talk about it. We gave it to them.', 'wry|I’ve seen better hockey on a pond.', 'lead|We said what we had to say after. It’s done.', 'vet|You park it. There’s another one coming.', 'worry|I keep seeing that one goal. I should have had my guy.', 'kid|I thought we were right there.'],
  'last.goal': ['It was nice to see one go in. Nicer if you win.', 'I just got it on net. Good things happen.', 'quiet|Felt good.', 'wry|I was aiming for the other side. Don’t tell anybody.', 'proud|I’ve been telling them to get me the puck there.', 'team|The guys found me. I just had to not miss.', 'kid|I kept the puck. Is that dumb? I kept the puck.'],
  'mate.good': ['{mate}’s easy to play with. He’s where I think he’ll be.', 'Really good. We talk the whole shift.', 'I’d leave it alone. {mate} and I have something going.', 'quiet|Good. We read off each other.', 'wry|He talks too much and he passes. I’ll take it.', 'proud|He gets me the puck. That’s all I need out there.', 'team|He makes me look better than I am.'],
  'mate.ok': ['It’s fine. We’re still sorting out who goes where.', 'He’s a good player. We’re not quite there yet.', 'It comes and goes. Give it a few more games.', 'quiet|It’s alright.', 'wry|We’re polite. We both keep passing.', 'vet|It takes a while with anybody. {mate}’s willing, that’s the main thing.'],
  'mate.bad': ['We’re not finding each other. It’s nobody’s fault.', 'I think {mate} likes the puck in the same spots I do.', 'Honestly? I’d try something else for a few games.', 'quiet|It’s not clicking.', 'hot|It isn’t working. You can see that from upstairs.', 'team|I need to do more for him. He’s doing his part.', 'wry|We ran into each other twice last game. So there’s that.'],
  'bench.good': ['Good. He tells you where you stand.', 'I like him. He lets us play.', 'He’s been good to me. I’ve got no complaints.', 'quiet|Good. He’s fair.', 'wry|He hasn’t yelled at me since Tuesday.', 'vet|I’ve had a few coaches. He’s one of the better ones.', 'kid|He’s hard on me. I think it’s good for me.'],
  'bench.ok': ['It’s fine. We don’t talk a lot.', 'He coaches, I play. It works.', 'He’s alright. I’d like to know what he’s thinking some nights.', 'quiet|Fine.', 'wry|I speak fluent whiteboard now.'],
  'bench.bad': ['I don’t think he sees me the way I see me.', 'We’ve had better weeks. I’ll leave it at that.', 'I ask what he wants and I get a pat on the back. That’s not an answer.', 'quiet|Not great.', 'hot|He’s got his guys. I’m not one of them.', 'proud|He’s wrong about me. That’s okay, I’ll show him.', 'team|He’s got a hard job. I’d still like a word with him.'],
  'kid.good': ['{kid}’s going to be a player. He’s not scared of anything.', 'He’s ahead of where I was. Don’t tell him.', 'I like him. He asks the right questions.', 'quiet|Good kid. He’ll be fine.', 'wry|He’s making the rest of us look slow. I’ve talked to him about it.', 'lead|He’s earned the guys’ respect. That’s not easy at his age.'],
  'kid.ok': ['{kid}’s learning. Some nights it’s a lot for him.', 'He’s alright. He needs to shoot it more.', 'He’s got the tools. The rest is games.', 'quiet|He’s coming.', 'wry|He sleeps a lot. He’ll be fine.'],
  'kid.bad': ['{kid}’s hard on himself right now. I’m trying to get him to laugh a bit.', 'He’s gripping it. We’ve all been there.', 'It’s not going his way. He could use a good night.', 'quiet|He’s having a tough time.', 'lead|I sat with him on the plane. He’ll come out of it.'],
  'here.yes': ['I do. I like the guys, I like the city.', 'Yeah. This feels like the right spot.', 'I wouldn’t tell you if I didn’t, so take this for what it’s worth. Yeah, I do.', 'quiet|I do, yeah.', 'wry|Ask me in February.', 'team|I love these guys. So yeah.', 'vet|I’d be happy to finish here.'],
  'here.ok': ['Most days.', 'It’s good. I’d like it better if we were winning more.', 'I’m happy to be playing. That’s an answer, right?', 'quiet|It’s fine.', 'vet|I’ve been in worse places.'],
  'here.no': ['Not as much as I’d like to.', 'I’m going to be honest with you, it’s been hard.', 'quiet|I’ve been happier.', 'hot|Would you?', 'team|I like the guys. The rest of it, I don’t know.', 'vet|I don’t have enough years left to pretend.'],

  // Asked one more thing.
  'need.yes': ['Probably {need}. I’ve been staying out for it after practice.', 'If I’m honest, {need}.', 'The coaches keep coming back to {need}. They’re not wrong.', 'quiet|{Need}, I guess.', 'worry|{Need}. And about six other things.', 'kid|{Need}. I know it’s that. It’s faster up here.'],
  'need.no': ['I don’t think it’s that. I think I need games.', 'proud|Nothing I can fix from the press box.', 'hot|You tell me. I’m the one asking.'],
  'light.yes': ['Ha. I’ll let them know.', 'wry|I’ve been overdue my whole life.', 'Don’t I know it. Thanks.', 'quiet|Ha. Yeah.', 'kid|I hope so.'],
  'light.no': ['It’s not that funny from where I’m sitting.', 'hot|Yeah. Hilarious.', 'quiet|I guess.'],
  'see.score': ['We’re not scoring. One goes in against us and it feels like three.', 'We’re one and done in their end. Nobody’s getting to the net.', 'Everybody’s looking for the nice play. We need some ugly ones.'],
  'see.saves': ['I don’t want to put it on the goalies. But we could use a save.', 'We play a good ten minutes and then one goes in that shouldn’t.', 'It’s in our net too much. Some of that’s us and some of it isn’t.'],
  'see.leak': ['We’re giving up way too much. We’re hanging the goalies out to dry.', 'We can’t get out of our own end clean.', 'We’re soft in front. Everybody can see it.'],
  'see.close': ['Honestly, not much. We’re a bounce away most nights.', 'We’re right there. It’s one shift, usually.'],
  'right.ice': ['Play me. That’s it.', 'Put me out there like you said you would.', 'quiet|Just do what you said.'],
  'right.help': ['Go get somebody. The guys need to see it.', 'Show the room you meant it.'],
  'right.other': ['Tell me how it is, good or bad. I can take it.', 'Just don’t tell me something if you’re not sure.', 'quiet|Do the next thing you say. That’s all.', 'vet|Time, mostly. I’ll get over it.'],
  'click': ['{mate}’s finding me with speed. I’m not standing still.', 'I stopped thinking. I just go to the net.', 'Honestly, sleep. I started sleeping.', 'quiet|I’m skating.', 'wry|New stick. I’m not letting anybody touch it.', 'team|The three of us are talking more. That’s all it is.', 'proud|Nothing’s different. They’re going in now.'],
  'when.soon': ['Close. I skated this morning and it felt alright.', 'Not long now. I’m bugging them every day.', 'quiet|Soon.', 'hot|Tomorrow, if it was up to me.'],
  'when.long': ['It’s going to be a while. I’m trying not to count.', 'They won’t give me a date. I’ve stopped asking for one.', 'quiet|A while yet.', 'worry|I don’t like how slow it’s going, if I’m honest.'],
  'miss': ['It’s quieter here. Not bad quiet.', 'They skate more in practice. My legs noticed.', 'You don’t get told things twice here. I like that.', 'quiet|Not much. It’s hockey.', 'wry|The coffee’s better. Don’t tell the old guys.', 'vet|Every room’s the same after a week. You find your chair.'],
  'any.no': ['No, I’m good. Thanks for asking.', 'Just keep winning.', 'quiet|I’m good.', 'wry|A bigger stall. Kidding. Sort of.', 'team|Take care of the guys who aren’t playing. They hear about it when you do.', 'vet|A day off now and then. My legs will thank you.', 'kid|No. Just… tell me if I’m doing something wrong, okay?'],
  'any.help': ['Another guy who can play. I’d take that over anything.', 'Get us some help. That’s for everybody, not me.'],
  'any.ice': ['A few more minutes. You asked.', 'Ice. I think you knew that.'],
  'why.sat': ['I want to play hockey. I’m not doing it here.', 'I’ve watched too many from upstairs.'],
  'why.ice': ['I’ve got more to give than I’m being asked for. That’s all it is.', 'I don’t see a spot for me here. I did when I came.'],
  'why.losing': ['I want to play in games that matter. I don’t see it here soon.', 'The losing. It gets into you after a while.'],
  'why.gm': ['You told me things and they didn’t happen. I can’t keep doing that.', 'I stopped believing it. I’m sorry, but that’s what it is.'],
  'why.other': ['It’s not one thing. It’s been a while coming.', 'I need a fresh start. I don’t have a better way to put it.', 'quiet|I just think it’s time.'],

  // His next deal, across the desk.
  'deal.yes': ['Yeah. Let’s do it.', 'Done. I didn’t want to go anywhere.', 'OK. Where do I sign?', 'quiet|Good. I’m happy with that.', 'wry|Give me the pen before you change your mind.', 'worry|Really? OK. Yes. Yes.', 'proud|That’s fair. Good. Let’s get back to work.', 'kid|Wow. OK. Yeah. Thank you.', 'team|I’m in. Can I tell the guys?', 'vet|That’ll do me just fine. Thank you.'],
  'deal.think': ['That’s close. Let me sleep on it.', 'I need a night with that one.', 'Let me talk to my agent. I’ll tell you tomorrow.', 'quiet|Can I have a day?', 'worry|I don’t want to say the wrong thing. Give me the night.', 'wry|My agent says I’m not allowed to answer quickly.'],
  'deal.money': ['We’re not there on the money.', 'The years are fine. The number’s light.', 'I think I’m worth a bit more than that.', 'quiet|It’s a little low.', 'proud|You’ve watched me play. You know that’s low.', 'team|I’m not trying to break the bank. It’s just short.', 'wry|My agent made a noise when I read it to him.'],
  'deal.low': ['Come on. We both know that’s not it.', 'I’m going to pretend I didn’t hear that one.', 'hot|Is that a joke?', 'quiet|No.', 'proud|That’s a number for somebody else.', 'vet|I’ve been around too long for that kind of offer.'],
  'deal.longer': ['I’d like more years than that.', 'It’s too short. I don’t want to be back here right away.', 'quiet|Longer. I’d need it longer.', 'worry|I’d like to know where I’ll be. That doesn’t get me far.'],
  'deal.shorter': ['That’s a long time. I’d go shorter.', 'I don’t want to tie myself up that long.', 'quiet|Fewer years.', 'proud|I’m betting on myself. Give me something shorter.', 'vet|I don’t know if my knees signed off on all of those.'],
  'deal.yes.later': ['I thought about it. I’m in.', 'I talked it over. Let’s do it.', 'quiet|OK. Yes.', 'wry|I slept on it and it got better. I’m in.', 'worry|I went back and forth all night. Yes. I’d like to do it.'],
  'deal.no.later': ['I slept on it. I can’t do that one.', 'I went over it with my agent. It’s not quite there.', 'quiet|I’m going to say no to that one.', 'worry|I really wanted to say yes. It’s not there.'],
  'deal.walk': ['Then I’ll see what’s out there.', 'OK. I guess we’re done talking for now.', 'hot|Then that’s that.', 'quiet|OK. No, then.'],
  'deal.up': ['That’s what I wanted to hear. That matters to me.', 'I like that. That helps your case.', 'vet|Good. I’ve got one more real run in me and I’d like it to be here.'],
  'deal.flat': ['OK. Good to know.', 'I hear you. It doesn’t change the number much.', 'quiet|Alright.'],
  'deal.down': ['I’m not sure I’ve got the time for that.', 'That’s what I was afraid of.', 'vet|That sounds like a plan for somebody younger.'],
  'less.yes': ['For the right deal? Yeah, I’d give a little.', 'I don’t need every dollar. I’d like to stay.', 'quiet|A bit less. Sure.', 'team|If it helps you get another guy in here, I can move a little.'],
  'less.some': ['A little. Not a lot.', 'I can find you something small.', 'wry|I can skip dessert.'],
  'less.no': ['No. I’d want what I’m worth.', 'proud|I’ve been paid less than I’m worth already. No.', 'hot|You’re asking me to pay to stay here?', 'quiet|I’d rather not.'],
  'released': ['OK. I wish I’d heard it sooner, but OK.', 'Alright. Good luck with everything.', 'quiet|OK. Thanks for telling me yourself.', 'hot|That’s it? OK.', 'vet|I’ve been through it before. Take care of the guys.', 'kid|Did I do something wrong?', 'team|Tell the guys I’ll be watching. I had a good time here.', 'wry|I’d just found a good parking spot, too.'],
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
  'want.F1': ['A forward who can finish. We get there and nothing goes in.', 'Somebody up front for the first two lines. I’m asking guys to do too much.'],
  'want.F2': ['Some legs for the bottom of the lineup. I’m short after the third line.', 'A forward I can trust late in a period. Nothing fancy.'],
  'want.D1': ['A defenceman who can eat minutes. I’m running two guys into the ground.', 'Somebody on the back end who can get us out clean.'],
  'want.D2': ['A bit of depth on defence. One guy gets hurt and I’m in trouble.', 'A steady defenceman. I don’t need him to score.'],
  'want.G1': ['A goalie. I don’t like saying it, but you asked.', 'Somebody in net who can win us one we shouldn’t.'],
  'want.G2': ['A backup I can use more than once a month.', 'Another goalie. I’m going to wear the first one out.'],
  'want.none': ['I like what I’ve got. Leave it with me.', 'Nothing. If something falls in your lap, fine, but I’m good with these guys.', 'A few more wins. You can’t trade for those.'],
  'cost.score': ['We don’t finish. I can draw it up any way you like, somebody has to put it in.', 'Goals. We’re making every game a one-goal game.'],
  'cost.saves': ['We need a save now and then. I’ve told them that too.', 'It’s the goaltending, some of it. I’m not going to say that out there.'],
  'cost.leak': ['We give up too much. We get stuck in our end and then we’re tired and then it’s in our net.', 'Our own end. We’re loose in front.'],
  'cost.close': ['Not a lot. We’re in every game. It’s a play here and there.', 'I wouldn’t touch much. We’re close.'],
  'thanks': ['I appreciate that. It’s the players, but I’ll take it.', 'You’re going to make me nervous.', 'Thanks. Ask me again in the spring.', 'That’s good to hear. You don’t hear it much in this job.'],
} as const satisfies Record<string, readonly string[]>;

const WORDS = ['none', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
/** A small number as a person says it. */
export const said = (n: number): string => WORDS[n] ?? 'a lot';
