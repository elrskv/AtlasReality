import { describe, expect, it } from 'vitest';
import { RESERVED } from './labelPlacer';

describe('the rooms the star names keep clear of', () => {
  const rooms = RESERVED.split(',').map((selector) => selector.trim());

  it('hold the top line, its buttons and the buttons at the star', () => {
    expect(rooms).toEqual(expect.arrayContaining(['.topbar__place', '.topbar__button', '.ways__row']));
  });

  it('hold the corner row — «Спросить» and the switch of modes — and the notice (BUG-010)', () => {
    expect(rooms).toEqual(expect.arrayContaining(['.dock__corner > *', '.notice']));
  });
});
