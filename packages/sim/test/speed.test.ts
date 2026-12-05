import { expect, it } from 'vitest';
import { simulateQuick } from '../src/index';
import { averageTeam } from './helpers';

it('plays a game in under 10 ms on average over 1,000 games', () => {
  const home = averageTeam(1, 'Home', 'HOM');
  const away = averageTeam(2, 'Away', 'AWY');
  for (let seed = 1; seed <= 50; seed++) simulateQuick({ home, away, seed, kind: 'regular' }); // warm up
  const t0 = performance.now();
  for (let seed = 1; seed <= 1000; seed++) simulateQuick({ home, away, seed, kind: 'regular' });
  const perGame = (performance.now() - t0) / 1000;
  console.log(`simulateQuick: ${perGame.toFixed(3)} ms a game`);
  expect(perGame).toBeLessThan(10);
});
