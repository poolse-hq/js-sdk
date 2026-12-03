import {
  createContext,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  type ReactNode,
} from 'react';
import { Modal, Platform, type ModalProps } from 'react-native';
import { createModalPresenceTracker, type ModalPresenceEvent } from './modalPresence.js';

type Report = (e: ModalPresenceEvent) => void;

const ModalPresenceContext = createContext<Report | null>(null);

/**
 * Hears every SDK modal below it (B015): `presenting` when it is asked
 * for, `shown` on `onShow`, `dismissing` when it is closed, `dismissed`
 * on `onDismiss` (iOS) or after the animation's time (Android, or a modal
 * that unmounted). `ConversationView` and `ThreadView` take it as
 * `onModalChange`; wrap other SDK components yourself. Nested providers
 * both hear the event.
 */
export function ModalPresenceProvider({
  onModalChange,
  children,
}: {
  onModalChange?: ((e: ModalPresenceEvent) => void) | undefined;
  children: ReactNode;
}) {
  const parent = useContext(ModalPresenceContext);
  const mine = useRef(onModalChange);
  mine.current = onModalChange;
  const up = useRef(parent);
  up.current = parent;
  const report = useMemo<Report>(
    () => (e) => {
      try {
        mine.current?.(e);
      } catch (err) {
        console.warn('[poolse] onModalChange threw:', err);
      }
      up.current?.(e);
    },
    [],
  );
  return <ModalPresenceContext.Provider value={report}>{children}</ModalPresenceContext.Provider>;
}

/** A `Modal` that tells the nearest `ModalPresenceProvider` where it is. */
export function TrackedModal({
  modalId,
  visible = true,
  onShow,
  onDismiss,
  ...rest
}: ModalProps & { modalId: string }) {
  const report = useContext(ModalPresenceContext);
  const reportRef = useRef(report);
  reportRef.current = report;
  const key = `${modalId}:${useId()}`;
  const tracker = useMemo(
    () =>
      createModalPresenceTracker(modalId, key, (e) => reportRef.current?.(e), {
        platform: Platform.OS,
      }),
    [modalId, key],
  );
  useEffect(() => {
    tracker.visible(!!visible);
  }, [tracker, visible]);
  useEffect(() => () => tracker.unmount(), [tracker]);
  return (
    <Modal
      {...rest}
      visible={visible}
      onShow={(e) => {
        tracker.shown();
        onShow?.(e);
      }}
      onDismiss={() => {
        tracker.dismissed();
        onDismiss?.();
      }}
    />
  );
}
