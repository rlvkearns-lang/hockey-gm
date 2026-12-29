import { expect, it } from 'vitest';
import { cardPlace } from './player-card';

const size = { w: 280, h: 286 };
const phone = { w: 568, h: 302 };
const chip = { left: 210, right: 370, top: 116, bottom: 238 };

it('keeps a keyboard preview beside an outside winger when neither vertical gap fits', () => {
  const left = cardPlace({ ...chip, left: 44, right: 204 }, size, phone, true);
  expect(left.left).toBeGreaterThan(204);
  expect(left.left + left.width).toBeLessThanOrEqual(phone.w - 16);
  const right = cardPlace({ ...chip, left: 378, right: 538 }, size, phone, true);
  expect(right.left + right.width).toBeLessThan(378);
  expect(right.left).toBeGreaterThanOrEqual(16);
});

it('leaves the centre visible and scrolls the preview in the larger gap', () => {
  const high = cardPlace(chip, size, phone, true);
  expect(high).toMatchObject({ top: 8, maxHeight: 102 });
  const low = cardPlace({ ...chip, top: 34, bottom: 156 }, size, phone, true);
  expect(low).toMatchObject({ top: 162, maxHeight: 132 });
  expect(cardPlace(chip, size, phone).maxHeight).toBeUndefined();
  expect(cardPlace(chip, size, { ...phone, h: 800 }, true)).toEqual({ top: 244, left: 210, width: 280 });
});
