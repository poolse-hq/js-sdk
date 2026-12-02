// Pull-down-to-close from a sheet's list (B011) — pure, so vitest runs it.

/** Slack, in points, for "scrolled all the way" (rubber-banding, rounding). */
const EDGE_SLACK = 4;

/**
 * An inverted list shows its oldest end (the visual top) when its offset
 * plus its height reaches the content's height — or when it all fits.
 */
export function atOldestEnd(offsetY: number, height: number, contentHeight: number): boolean {
  if (height <= 0) return true;
  return offsetY + height >= contentHeight - EDGE_SLACK;
}

/** Take a drag from the list for the sheet: clearly downward, and the list can't scroll further up. */
export function claimsListDrag(dy: number, dx: number, listAtTop: boolean): boolean {
  return listAtTop && dy > 6 && dy > Math.abs(dx);
}
