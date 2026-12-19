import { afterEach, expect, it } from 'vitest';
import { face } from './face';

afterEach(() => localStorage.removeItem('hockey-gm.appearance'));

it('keeps the team mark until the portrait loads, including a failed request', () => {
  const player = face('8480012', 'VAN');
  const image = player.querySelector<HTMLImageElement>('img:not(.logo)')!;
  expect(image.src).toContain('/8480012.png');
  expect(player.querySelector('.logo')).not.toBeNull();
  image.dispatchEvent(new Event('error'));
  expect(player.querySelector('.logo')).not.toBeNull();
  expect(player.querySelector('img:not(.logo)')).toBeNull();
  const loaded = face('8480012', 'VAN');
  loaded.querySelector('img:not(.logo)')!.dispatchEvent(new Event('load'));
  expect(loaded.querySelector('.logo')).toBeNull();
  expect(loaded.querySelector('img.ready')).not.toBeNull();
});

it('skips headshot requests for generated players and when team logos are selected', () => {
  expect(face('r2028-12', 'VAN').querySelector('img:not(.logo)')).toBeNull();
  localStorage.setItem('hockey-gm.appearance', '{"photos":false}');
  expect(face('8480012', 'VAN').querySelector('img:not(.logo)')).toBeNull();
});
