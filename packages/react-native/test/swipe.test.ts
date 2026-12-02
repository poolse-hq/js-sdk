import { describe, expect, it, vi } from 'vitest';
import {
  isSwipeStart,
  resolveSwipeActions,
  swipeOffset,
  swipeReleaseAction,
  trayClosed,
  trayOpened,
  SWIPE_THRESHOLD,
} from '../src/internal/swipe.js';

const all = { canQuote: true, canThread: true, canEdit: true, canDelete: true };
const theirs = { canQuote: true, canThread: true, canEdit: false, canDelete: false };

describe('resolveSwipeActions (B012)', () => {
  it('defaults to right = quote, left = actions tray', () => {
    expect(resolveSwipeActions(undefined, all)).toEqual({
      right: 'quote',
      left: 'actions',
      tray: ['thread', 'edit', 'delete'],
    });
    expect(resolveSwipeActions({}, theirs).tray).toEqual(['thread']);
  });

  it('honours the config and switches off what the message cannot do', () => {
    expect(resolveSwipeActions({ right: 'thread', left: 'none' }, all)).toEqual({
      right: 'thread',
      left: null,
      tray: [],
    });
    // Thread sheet: no quoting, no nested threads; own reply keeps its tray.
    expect(
      resolveSwipeActions(undefined, {
        canQuote: false,
        canThread: false,
        canEdit: true,
        canDelete: true,
      }),
    ).toEqual({ right: null, left: 'actions', tray: ['edit', 'delete'] });
    // Nothing to put in the tray: no left swipe.
    expect(resolveSwipeActions(undefined, { ...theirs, canThread: false }).left).toBeNull();
    expect(resolveSwipeActions(false, all)).toEqual({ right: null, left: null, tray: [] });
  });
});

describe('swipe gesture maths', () => {
  const swipe = resolveSwipeActions({ right: 'quote', left: 'none' }, all);

  it('only starts on horizontal moves in a direction that does something', () => {
    expect(isSwipeStart(10, 2, swipe)).toBe(true);
    expect(isSwipeStart(-10, 2, swipe)).toBe(false);
    expect(isSwipeStart(3, 0, swipe)).toBe(false);
    expect(isSwipeStart(10, 12, swipe)).toBe(false);
  });

  it('follows the finger to the threshold, then damps; blocks off directions', () => {
    expect(swipeOffset(30, swipe)).toBe(30);
    expect(swipeOffset(-30, swipe)).toBe(0);
    const far = swipeOffset(200, swipe);
    expect(far).toBeGreaterThan(SWIPE_THRESHOLD);
    expect(far).toBeLessThan(100);
  });

  it('fires the direction action only past the threshold', () => {
    const both = resolveSwipeActions(undefined, all);
    expect(swipeReleaseAction(SWIPE_THRESHOLD - 1, both)).toBeNull();
    expect(swipeReleaseAction(SWIPE_THRESHOLD, both)).toBe('quote');
    expect(swipeReleaseAction(-80, both)).toBe('actions');
    expect(swipeReleaseAction(-80, swipe)).toBeNull();
  });

  it('keeps one tray open at a time', () => {
    const a = vi.fn();
    const b = vi.fn();
    trayOpened(a);
    trayOpened(b);
    expect(a).toHaveBeenCalledTimes(1);
    trayClosed(b);
    trayOpened(a);
    expect(b).not.toHaveBeenCalled();
    trayClosed(a);
  });
});
