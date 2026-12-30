import { expect, it } from 'vitest';
import { coachSetup } from '../src/coach';
import { askCoach, coachOffer } from '../src/coach-request';
import { askFilm, filmOffer, filmOptions, reviewFilm } from '../src/role-film';
import { loadFromJson, saveToJson } from '../src/save';
import { newLeague, simUntil } from '../src/season';
import { emptyTalk, say } from '../src/talk';
import { fakeSim, leagueFile } from './helpers';

const id = 'p2025-1', veteran = 'p2018-2';

function setup(seed: number) {
  const st = newLeague(leagueFile(), 'VAN', seed);
  const team = st.clubs.find(t => t.id === st.userClub)!;
  const games = st.schedule.filter(g => g.home === team.id || g.away === team.id).slice(0, 10).map(g => g.id);
  st.talk = { ...emptyTalk(), roles: [{ id, name: 'Rookie', team: team.id, date: st.start, season: st.season, games, dressed: 0, played: 0 }] };
  const state = say(st, { who: 'player:' + id, from: 'me', kind: 'role', text: 'Private rookie conversation' });
  return { state, team };
}

it.each([[77, true], [55, false]] as const)('freezes the coach decision for a reserve at %i without his private history or ratings', (overall, accepted) => {
  const { state, team } = setup(7);
  team.players = team.players.map(p => p.position === 'G' || p.position.endsWith('D') ? p : { ...p, overall: 78 });
  const centre = team.players.find(p => p.position === 'C')!;
  team.players.push({ ...centre, id, name: 'Rookie', real: null, nhlId: 0, overall });
  const asked = askCoach(state, id, coachOffer(state, id)!.key);
  const reply = loadFromJson(saveToJson(asked)).talk!.messages.at(-1)!;
  const choice = asked.talk!.roles![0]!.coach!;
  expect(choice.accepted).toBe(accepted);
  expect(reply.voice).toMatchObject({ event: 'coachRequest', facts: {
    player: 'Rookie', accepted, unit: 'line', incumbent: team.players.find(p => p.id === choice.out)!.name,
  } });
  expect(JSON.stringify(reply.voice)).not.toMatch(/Private rookie conversation|overall|promise|interview/i);
  expect(JSON.stringify(reply.voice)).not.toContain(reply.text);
});

it('lets two people disagree about one reviewed game without reading each other’s replies', () => {
  const { state, team } = setup(1);
  const [a, b, wing] = coachSetup(team, { backToBack: false, gameSeed: state.seed }).lines.forwards.flat();
  team.players = team.players.map(p => p.id === a || p.id === b
    ? { ...p, id: p.id === a ? id : veteran, name: p.id === a ? 'Rookie' : 'Veteran', real: null, nhlId: 0 } : p);
  state.careerBase = { [veteran]: [250, 0, 0] };
  const sim = fakeSim();
  let st = state;
  for (let i = 0; i < 10; i++) {
    st = simUntil(st, setup => {
      const box = sim(setup);
      if (setup.trackUnits) box.units = [{ ids: [id, veteran, wing!].sort(), seconds: 300, attemptsFor: 2, attemptsAgainst: 3, goalsFor: 0, goalsAgainst: 0 }];
      return box;
    }, 'nextUserGame', undefined, { archiveSpecialTeams: true });
  }
  const asked = askFilm(st, id, filmOffer(st, id)!.key);
  expect(asked.talk!.messages.at(-1)!.voice).toMatchObject({ event: 'filmInvite', facts: { accepted: true } });
  const reviewed = reviewFilm(asked, veteran, filmOptions(asked, veteran)[0]!.key);
  const [vet, kid] = loadFromJson(saveToJson(reviewed)).talk!.messages.slice(-2);
  expect(vet!.voice).toMatchObject({ event: 'filmReview', facts: { speaker: 'veteran', focus: 'against', attemptsTogetherThatNight: 3 } });
  expect(kid!.voice!.facts).toEqual({ ...vet!.voice!.facts, speaker: 'rookie' });
  expect(kid!.voice!.intent).not.toBe(vet!.voice!.intent);
  expect(JSON.stringify(vet!.voice)).not.toMatch(/Private rookie conversation|promise|interview/i);
});
