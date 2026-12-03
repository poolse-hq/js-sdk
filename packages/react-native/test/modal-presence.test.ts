import { describe, expect, it } from 'vitest';
import {
  createModalPresenceTracker,
  type ModalPresenceEvent,
} from '../src/internal/modalPresence.js';

function setup(platform: string) {
  const events: string[] = [];
  const timers: Array<{ fn: () => void; ms: number; live: boolean }> = [];
  const t = createModalPresenceTracker(
    'thread',
    'thread:1',
    (e: ModalPresenceEvent) => events.push(e.state),
    {
      platform,
      setTimer: (fn, ms) => {
        const timer = { fn, ms, live: true };
        timers.push(timer);
        return timer;
      },
      clearTimer: (timer) => {
        (timer as { live: boolean }).live = false;
      },
    },
  );
  const fire = () => timers.filter((x) => x.live).forEach((x) => ((x.live = false), x.fn()));
  return { t, events, timers, fire };
}

describe('SDK modal presence (B015)', () => {
  it('iOS: presenting, shown, dismissing, dismissed from onShow/onDismiss', () => {
    const { t, events, fire } = setup('ios');
    t.visible(false); // mounted closed: nothing
    expect(events).toEqual([]);
    t.visible(true);
    t.shown();
    t.visible(false);
    t.dismissed();
    fire(); // the backstop was cleared
    expect(events).toEqual(['presenting', 'shown', 'dismissing', 'dismissed']);
  });

  it('Android (no onDismiss): dismissed after the animation time', () => {
    const { t, events, timers, fire } = setup('android');
    t.visible(true);
    t.shown();
    t.visible(false);
    expect(events).toEqual(['presenting', 'shown', 'dismissing']);
    expect(timers.at(-1)!.ms).toBe(400);
    fire();
    expect(events.at(-1)).toBe('dismissed');
    t.dismissed(); // a late onDismiss: no second event
    expect(events.filter((e) => e === 'dismissed')).toHaveLength(1);
  });

  it('unmounted while shown still reports its way out; reopened while dismissing', () => {
    const a = setup('ios');
    a.t.visible(true);
    a.t.unmount();
    a.fire();
    expect(a.events).toEqual(['presenting', 'dismissing', 'dismissed']);

    const b = setup('ios');
    b.t.visible(true);
    b.t.visible(false);
    b.t.visible(true);
    b.fire(); // the old dismissal's backstop doesn't fire
    expect(b.events).toEqual(['presenting', 'dismissing', 'presenting']);
  });
});
