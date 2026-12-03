import { describe, expect, it } from 'vitest';
import {
  atOldestEnd,
  claimsListDrag,
  listDragPosition,
  listFlingOffset,
} from '../src/internal/sheetDrag.js';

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
    // Up at the oldest end too: the list's own scrolling is off there, so
    // the sheet's gesture scrolls it (K2).
    expect(claimsListDrag(-20, 0, true)).toBe(true);
    expect(claimsListDrag(-20, 0, false)).toBe(false);
    expect(claimsListDrag(10, 30, true)).toBe(false);
    expect(claimsListDrag(4, 0, true)).toBe(false);
  });
});

describe('a drag the sheet took from the list (K2)', () => {
  it('moves the sheet down and scrolls the list up, never both past their ends', () => {
    // At the oldest end of a 1200-high list in a 500-high view: offset 700.
    expect(listDragPosition(120, 700, 700)).toEqual({ sheet: 120, offset: 700 });
    expect(listDragPosition(-150, 700, 700)).toEqual({ sheet: 0, offset: 550 });
    expect(listDragPosition(-900, 700, 700)).toEqual({ sheet: 0, offset: 0 });
    // Everything fits: nothing to scroll.
    expect(listDragPosition(-50, 0, 0)).toEqual({ sheet: 0, offset: 0 });
  });

  it('carries an upward flick on, inside the list', () => {
    expect(listFlingOffset(550, -1, 700)).toBe(250);
    expect(listFlingOffset(100, -2, 700)).toBe(0);
  });
});
