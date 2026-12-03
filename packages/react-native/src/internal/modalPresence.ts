// Which of the SDK's own modals are on screen (for an app's modal gate,
// B015): pure, so vitest runs it. UIKit refuses to present a modal while
// another one is presenting or dismissing; an app that queues its own
// sheets needs to know about the SDK's too.

/** Where an SDK modal is in its life. */
export type ModalPresenceState = 'presenting' | 'shown' | 'dismissing' | 'dismissed';

/** One step of one SDK modal (`onModalChange`). */
export interface ModalPresenceEvent {
  /**
   * Which modal: `thread`, `group-details`, `message-actions`,
   * `emoji-picker`, `reaction-picker`, `edit-history`, `image-viewer`,
   * `attachment-picker`, `forward`, `user-picker`, `audio-route`,
   * `dlp-warning`.
   */
  id: string;
  /** This instance (two of the same `id` can be mounted): pair events by it. */
  key: string;
  state: ModalPresenceState;
}

/**
 * How long to wait for the native dismissal before saying it's done
 * anyway: iOS reports it (`onDismiss`), so this is only a backstop there;
 * Android may not, so the slide/fade (~300 ms) plus a margin.
 */
export const MODAL_DISMISS_FALLBACK_MS = { ios: 1000, other: 400 } as const;

export interface ModalPresenceTracker {
  /** The modal's `visible` (also on mount). */
  visible: (visible: boolean) => void;
  /** `Modal.onShow`. */
  shown: () => void;
  /** `Modal.onDismiss`. */
  dismissed: () => void;
  /** The modal unmounts (UIKit still animates it away). */
  unmount: () => void;
}

export function createModalPresenceTracker(
  id: string,
  key: string,
  emit: (e: ModalPresenceEvent) => void,
  {
    platform,
    setTimer = (fn, ms) => setTimeout(fn, ms),
    clearTimer = (t) => clearTimeout(t as ReturnType<typeof setTimeout>),
  }: {
    platform: string;
    setTimer?: (fn: () => void, ms: number) => unknown;
    clearTimer?: (t: unknown) => void;
  },
): ModalPresenceTracker {
  let state: ModalPresenceState = 'dismissed';
  let timer: unknown = null;
  const go = (next: ModalPresenceState) => {
    if (next === state) return;
    state = next;
    emit({ id, key, state: next });
  };
  const clear = () => {
    if (timer !== null) clearTimer(timer);
    timer = null;
  };
  const startDismiss = (ms: number) => {
    go('dismissing');
    clear();
    timer = setTimer(() => {
      timer = null;
      go('dismissed');
    }, ms);
  };
  const fallback =
    platform === 'ios' ? MODAL_DISMISS_FALLBACK_MS.ios : MODAL_DISMISS_FALLBACK_MS.other;
  return {
    visible: (visible) => {
      if (visible) {
        if (state === 'dismissed' || state === 'dismissing') {
          clear();
          go('presenting');
        }
      } else if (state === 'presenting' || state === 'shown') {
        startDismiss(fallback);
      }
    },
    shown: () => {
      if (state === 'presenting') go('shown');
    },
    dismissed: () => {
      if (state === 'dismissing') {
        clear();
        go('dismissed');
      }
    },
    unmount: () => {
      // No onDismiss will reach us any more: time it.
      if (state === 'presenting' || state === 'shown') {
        startDismiss(MODAL_DISMISS_FALLBACK_MS.other);
      }
    },
  };
}
