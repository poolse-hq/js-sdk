import { describe, expect, it } from 'vitest';
import { atOldestEnd, claimsListDrag } from '../src/internal/sheetDrag.js';

describe('pull the thread sheet down from its list (B011)', () => {
  it('knows when an inverted list shows its oldest end', () => {
    expect(atOldestEnd(0, 500, 300)).toBe(true); // all fits
    expect(atOldestEnd(0, 500, 1200)).toBe(false); // at the newest
    expect(atOldestEnd(700, 500, 1200)).toBe(true); // scrolled to the oldest
    expect(atOldestEnd(697, 500, 1200)).toBe(true); // within the slack
    expect(atOldestEnd(0, 0, 0)).toBe(true); // not laid out yet
  });

  it('takes only a clear downward drag, and only at the top', () => {
    expect(claimsListDrag(20, 2, true)).toBe(true);
    expect(claimsListDrag(20, 2, false)).toBe(false);
    expect(claimsListDrag(-20, 0, true)).toBe(false);
    expect(claimsListDrag(10, 30, true)).toBe(false);
    expect(claimsListDrag(4, 0, true)).toBe(false);
  });
});
