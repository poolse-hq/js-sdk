/**
 * What a horizontal swipe on a message does:
 * - `'quote'` — quote-reply to it in the composer
 * - `'thread'` — open its thread
 * - `'actions'` — reveal a small tray beside the bubble: Reply in thread,
 *   and Edit / Delete on your own messages
 * - `'none'` — nothing (the bubble doesn't move that way)
 */
export type MessageSwipeAction = 'quote' | 'thread' | 'actions' | 'none';

/**
 * `swipeActions` on `MessageRow` / `ConversationView` / `ThreadView`.
 * Defaults: right quotes, left opens the actions tray (the owner's
 * design, B012). The swipe claims a clear sideways drag before the
 * bubble's children do, so a row with horizontally scrolling content of
 * your own needs that side `'none'` (or `false`).
 */
export interface MessageSwipeActions {
  /** Swipe right. Defaults to `'quote'`. */
  right?: MessageSwipeAction;
  /** Swipe left. Defaults to `'actions'`. */
  left?: MessageSwipeAction;
}

export const DEFAULT_SWIPE_ACTIONS: Required<MessageSwipeActions> = {
  right: 'quote',
  left: 'actions',
};

/** The tray's buttons, in order. */
export type SwipeTrayAction = 'thread' | 'edit' | 'delete';

/** What this message can do — each needs its handler and the feature switched on. */
export interface SwipeAvailability {
  canQuote: boolean;
  canThread: boolean;
  /** Own message, editable. */
  canEdit: boolean;
  /** Own message. */
  canDelete: boolean;
}

export interface ResolvedSwipe {
  right: Exclude<MessageSwipeAction, 'none'> | null;
  left: Exclude<MessageSwipeAction, 'none'> | null;
  /** The buttons an `'actions'` swipe reveals (empty when it's not used). */
  tray: SwipeTrayAction[];
}

/**
 * Applies `swipeActions` to one message: a direction whose action this
 * message can't do is switched off (an `'actions'` tray with nothing in
 * it, a thread swipe where threads are off…). `false` turns swiping off.
 */
export function resolveSwipeActions(
  config: MessageSwipeActions | false | undefined,
  can: SwipeAvailability,
): ResolvedSwipe {
  if (config === false) return { right: null, left: null, tray: [] };
  const tray: SwipeTrayAction[] = [];
  if (can.canThread) tray.push('thread');
  if (can.canEdit) tray.push('edit');
  if (can.canDelete) tray.push('delete');
  const pick = (a: MessageSwipeAction): ResolvedSwipe['right'] => {
    if (a === 'quote') return can.canQuote ? 'quote' : null;
    if (a === 'thread') return can.canThread ? 'thread' : null;
    if (a === 'actions') return tray.length > 0 ? 'actions' : null;
    return null;
  };
  const right = pick(config?.right ?? DEFAULT_SWIPE_ACTIONS.right);
  const left = pick(config?.left ?? DEFAULT_SWIPE_ACTIONS.left);
  return { right, left, tray: right === 'actions' || left === 'actions' ? tray : [] };
}

/** How far the bubble has to travel for a swipe to count, in px. */
export const SWIPE_THRESHOLD = 50;

/**
 * The bubble's offset for a finger at `dx`: 0 in a direction that does
 * nothing, 1:1 up to the threshold, then square-root damping so it never
 * slides off-screen.
 */
export function swipeOffset(dx: number, swipe: ResolvedSwipe): number {
  if ((dx > 0 && !swipe.right) || (dx < 0 && !swipe.left)) return 0;
  const abs = Math.abs(dx);
  if (abs <= SWIPE_THRESHOLD) return dx;
  const dampened = SWIPE_THRESHOLD + Math.sqrt((abs - SWIPE_THRESHOLD) * 6);
  return dx < 0 ? -dampened : dampened;
}

/** What a release at `dx` triggers, or null (not far enough / switched off). */
export function swipeReleaseAction(dx: number, swipe: ResolvedSwipe): ResolvedSwipe['right'] {
  if (Math.abs(dx) < SWIPE_THRESHOLD) return null;
  return dx > 0 ? swipe.right : swipe.left;
}

/**
 * Whether a move should become a swipe: clear horizontal intent in a
 * direction that does something. 4px is plenty to tell it from tap
 * jitter; `dx > dy` (not `dx > 2·dy`) so a slightly diagonal pull counts.
 */
export function isSwipeStart(dx: number, dy: number, swipe: ResolvedSwipe): boolean {
  if (Math.abs(dx) <= 4 || Math.abs(dx) <= Math.abs(dy)) return false;
  return dx > 0 ? !!swipe.right : !!swipe.left;
}

// One open tray at a time across the list: opening a row's tray closes
// the one before.
let closeOpenTray: (() => void) | null = null;

/** Records `close` as the open tray's, closing any other first. */
export function trayOpened(close: () => void): void {
  if (closeOpenTray && closeOpenTray !== close) closeOpenTray();
  closeOpenTray = close;
}

/** Forgets `close` if it is the open tray's. */
export function trayClosed(close: () => void): void {
  if (closeOpenTray === close) closeOpenTray = null;
}
