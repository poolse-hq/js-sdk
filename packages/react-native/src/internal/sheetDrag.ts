// Pull-down-to-close from a sheet's list (B011) — pure, so vitest runs it.
//
// Why the list's own scrolling is off while it shows its oldest end: on
// iOS the list's UIScrollView pan recognizer and React Native's JS
// responder race for the same touch. The JS side only hears about the
// move after a trip to the JS thread; the native recognizer starts on its
// own hysteresis and, if it wins, the touch is cancelled for JS and the
// sheet springs back (a fast flick is the likely loser). With
// `scrollEnabled={false}` the recognizer is disabled before the touch
// starts, so there is nothing to race: the sheet's PanResponder is the
// only thing that can take the drag. Down moves the sheet; up scrolls the
// list from JS (`listDragPosition`), and once the list has left its
// oldest end its native scrolling is back for the next touch.

/** Slack, in points, for "scrolled all the way" (rubber-banding, rounding). */
const EDGE_SLACK = 4;

/** Points of travel before a drag counts as one. */
const DRAG_SLOP = 6;

/**
 * An inverted list shows its oldest end (the visual top) when its offset
 * plus its height reaches the content's height — or when it all fits.
 */
export function atOldestEnd(offsetY: number, height: number, contentHeight: number): boolean {
  if (height <= 0) return true;
  return offsetY + height >= contentHeight - EDGE_SLACK;
}

/**
 * Take a drag from the list for the sheet: only while the list shows its
 * oldest end (its native scrolling is off then), and only a clearly
 * vertical one — down closes the sheet, up scrolls the list from JS.
 * Sideways moves stay with the rows (swipes).
 */
export function claimsListDrag(dy: number, dx: number, listAtTop: boolean): boolean {
  return listAtTop && Math.abs(dy) > DRAG_SLOP && Math.abs(dy) > Math.abs(dx);
}

/** What a list lets a sheet do with it while the sheet owns the drag. */
export interface ListScroller {
  /** Offset (inverted: 0 is the newest end), visible height, content height. */
  metrics: () => { y: number; height: number; content: number };
  scrollTo: (y: number, animated: boolean) => void;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * One position of a drag the sheet owns, from where the list was when it
 * started: the downward part moves the sheet, the upward part scrolls the
 * inverted list toward its newest end (its offset goes down).
 */
export function listDragPosition(
  dy: number,
  startOffset: number,
  maxOffset: number,
): { sheet: number; offset: number } {
  return {
    sheet: Math.max(0, dy),
    offset: clamp(startOffset + Math.min(0, dy), 0, Math.max(0, maxOffset)),
  };
}

/** Where an upward flick (vy in points/ms, negative) carries the list after release. */
export function listFlingOffset(offset: number, vy: number, maxOffset: number): number {
  return clamp(offset + vy * 300, 0, Math.max(0, maxOffset));
}
