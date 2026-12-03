// The sideways swipe on a message, shared by every row layout (B012 /
// B028): the bubble row and the list / compact rows use the same gesture,
// hints and tray. It used to live only in the bubble row, so an app that
// passes `layout="list"` (the poolse app's default appearance) had no
// swipe at all.

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  Animated,
  PanResponder,
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { PoolseIcon, type IconName } from '../primitives/PoolseIcon.js';
import { useTheme } from '../theme/PoolseTheme.js';
import {
  isSwipeStart,
  resolveSwipeActions,
  swipeOffset,
  swipeReleaseAction,
  trayClosed,
  trayOpened,
  SWIPE_THRESHOLD,
  type MessageSwipeAction,
  type MessageSwipeActions,
  type ResolvedSwipe,
  type SwipeTrayAction,
} from './swipe.js';

type ResolvedAction = NonNullable<ResolvedSwipe['right']>;

const SWIPE_ICON: Record<Exclude<MessageSwipeAction, 'none'>, IconName> = {
  quote: 'reply',
  thread: 'messages',
  actions: 'more-h',
};
const TRAY_BUTTON: Record<SwipeTrayAction, { icon: IconName; label: string }> = {
  thread: { icon: 'messages', label: 'Reply in thread' },
  edit: { icon: 'edit', label: 'Edit' },
  delete: { icon: 'trash', label: 'Delete' },
};

/**
 * Lets a row stop its list from scrolling while it is being swiped, so a
 * slightly diagonal swipe doesn't also move the list. `MessageList`
 * provides it; without a provider it does nothing.
 */
export const SwipeScrollLock = createContext<((swiping: boolean) => void) | null>(null);

export interface MessageSwipeOptions {
  swipeActions: MessageSwipeActions | false | undefined;
  /** Editing, deleted, unsent: no swipe at all. */
  disabled: boolean;
  isSelf: boolean;
  quotations: boolean;
  threads: boolean;
  actions: boolean;
  onQuote: (() => void) | undefined;
  onOpenThread: (() => void) | undefined;
  onStartEdit: (() => void) | undefined;
  onDelete: (() => void) | undefined;
}

export interface MessageSwipe {
  swipe: ResolvedSwipe;
  enabled: boolean;
  translateX: Animated.Value;
  /** Spread on the view that moves. Empty when nothing can be swiped. */
  panHandlers: ReturnType<typeof PanResponder.create>['panHandlers'] | Record<string, never>;
  trayOpen: boolean;
  closeTray: () => void;
  trayPress: (a: SwipeTrayAction) => void;
}

export function useMessageSwipe(o: MessageSwipeOptions): MessageSwipe {
  const lockScroll = useContext(SwipeScrollLock);
  const lockRef = useRef(lockScroll);
  lockRef.current = lockScroll;
  const translateX = useRef(new Animated.Value(0)).current;
  // Only whether each handler exists matters here (they are new closures
  // every render; the release reads the latest through a ref).
  const off = o.disabled || o.swipeActions === false;
  const right = o.swipeActions ? o.swipeActions.right : undefined;
  const left = o.swipeActions ? o.swipeActions.left : undefined;
  const canQuote = !off && o.quotations && !!o.onQuote;
  const canThread = !off && o.threads && !!o.onOpenThread;
  const canEdit = !off && o.actions && o.isSelf && !!o.onStartEdit;
  const canDelete = !off && o.actions && o.isSelf && !!o.onDelete;
  const swipe = useMemo(
    () =>
      resolveSwipeActions(
        off
          ? false
          : {
              ...(right ? { right } : {}),
              ...(left ? { left } : {}),
            },
        { canQuote, canThread, canEdit, canDelete },
      ),
    [off, right, left, canQuote, canThread, canEdit, canDelete],
  );
  const enabled = !!swipe.right || !!swipe.left;

  const [trayOpen, setTrayOpen] = useState(false);
  const closeTray = useCallback(() => setTrayOpen(false), []);
  useEffect(() => {
    if (!trayOpen) return;
    trayOpened(closeTray);
    return () => trayClosed(closeTray);
  }, [trayOpen, closeTray]);
  useEffect(() => {
    if (swipe.tray.length === 0) setTrayOpen(false);
  }, [swipe.tray.length]);

  const handlers = useRef(o);
  handlers.current = o;
  const run = useRef<(action: ResolvedAction) => void>(() => undefined);
  run.current = (action) => {
    if (action === 'quote') {
      setTrayOpen(false);
      handlers.current.onQuote?.();
    } else if (action === 'thread') {
      setTrayOpen(false);
      handlers.current.onOpenThread?.();
    } else {
      setTrayOpen((open) => !open);
    }
  };

  const panResponder = useMemo(() => {
    const settle = () => {
      lockRef.current?.(false);
      Animated.spring(translateX, {
        toValue: 0,
        useNativeDriver: false,
        speed: 28,
        bounciness: 4,
      }).start();
    };
    return PanResponder.create({
      // Taps and long-presses still go to the row's own Pressable.
      onStartShouldSetPanResponder: () => false,
      onStartShouldSetPanResponderCapture: () => false,
      // Claimed in the capture phase, before the Pressable inside (and
      // anything the app put in a slot) can keep the touch, as soon as
      // the move is clearly sideways. A vertical move never is, so the
      // list still scrolls.
      onMoveShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponderCapture: (_, g) => isSwipeStart(g.dx, g.dy, swipe),
      onPanResponderGrant: () => lockRef.current?.(true),
      // Once the row is moving it keeps the gesture (the list asks for
      // it back on any vertical drift).
      onPanResponderTerminationRequest: () => false,
      // Android: the scroll view must not intercept the rest of it.
      onShouldBlockNativeResponder: () => true,
      onPanResponderMove: (_, g) => {
        translateX.setValue(swipeOffset(g.dx, swipe));
      },
      onPanResponderRelease: (_, g) => {
        const action = swipeReleaseAction(g.dx, swipe);
        if (action) run.current(action);
        settle();
      },
      onPanResponderTerminate: settle,
    });
  }, [swipe, translateX]);

  const trayPress = (a: SwipeTrayAction) => {
    setTrayOpen(false);
    const h = handlers.current;
    if (a === 'thread') h.onOpenThread?.();
    else if (a === 'edit') h.onStartEdit?.();
    else h.onDelete?.();
  };

  return {
    swipe,
    enabled,
    translateX,
    panHandlers: enabled ? panResponder.panHandlers : {},
    trayOpen,
    closeTray,
    trayPress,
  };
}

/**
 * The hint icons behind a swiping row: they fade and grow as it moves
 * past half the threshold, on the side the row moves away from. `inset`
 * places them: outside the bubble (negative) or inside a full-width row.
 */
export function SwipeHints({ s, inset }: { s: MessageSwipe; inset: number }) {
  const theme = useTheme();
  if (!s.enabled) return null;
  const { translateX, swipe } = s;
  const rightOpacity = translateX.interpolate({
    inputRange: [0, SWIPE_THRESHOLD / 2, SWIPE_THRESHOLD],
    outputRange: [0, 0.3, 1],
    extrapolate: 'clamp',
  });
  const rightScale = translateX.interpolate({
    inputRange: [0, SWIPE_THRESHOLD],
    outputRange: [0.5, 1],
    extrapolate: 'clamp',
  });
  const leftOpacity = translateX.interpolate({
    inputRange: [-SWIPE_THRESHOLD, -SWIPE_THRESHOLD / 2, 0],
    outputRange: [1, 0.3, 0],
    extrapolate: 'clamp',
  });
  const leftScale = translateX.interpolate({
    inputRange: [-SWIPE_THRESHOLD, 0],
    outputRange: [1, 0.5],
    extrapolate: 'clamp',
  });
  return (
    <>
      {swipe.right ? (
        // Swiping right: the row moves right, the hint shows on its left.
        <Animated.View
          pointerEvents="none"
          style={[
            styles.hint,
            {
              left: inset,
              opacity: rightOpacity,
              transform: [{ scale: rightScale }],
              backgroundColor: theme.colors.surfaceAlt,
            },
          ]}
        >
          <PoolseIcon name={SWIPE_ICON[swipe.right]} size={16} color={theme.colors.accent} />
        </Animated.View>
      ) : null}
      {swipe.left ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.hint,
            {
              right: inset,
              opacity: leftOpacity,
              transform: [{ scale: leftScale }],
              backgroundColor: theme.colors.surfaceAlt,
            },
          ]}
        >
          <PoolseIcon name={SWIPE_ICON[swipe.left]} size={16} color={theme.colors.accent} />
        </Animated.View>
      ) : null}
    </>
  );
}

/** The view that follows the finger. */
export function SwipeMover({
  s,
  style,
  children,
}: {
  s: MessageSwipe;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  return (
    <Animated.View
      {...s.panHandlers}
      // A real native view, so it is in the touch's ancestor chain.
      collapsable={false}
      style={[style, { transform: [{ translateX: s.translateX }] }]}
    >
      {children}
    </Animated.View>
  );
}

/** The `'actions'` tray: Reply in thread, Edit, Delete. */
export function SwipeTray({ s, style }: { s: MessageSwipe; style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  if (!s.trayOpen || s.swipe.tray.length === 0) return null;
  return (
    <View style={[styles.tray, style]}>
      {s.swipe.tray.map((a) => (
        <Pressable
          key={a}
          onPress={() => s.trayPress(a)}
          style={[styles.trayBtn, { backgroundColor: theme.colors.surfaceAlt }]}
          hitSlop={4}
          accessibilityRole="button"
          accessibilityLabel={TRAY_BUTTON[a].label}
        >
          <PoolseIcon
            name={TRAY_BUTTON[a].icon}
            size={16}
            color={a === 'delete' ? theme.colors.danger : theme.colors.textMuted}
            label={null}
          />
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  hint: {
    position: 'absolute',
    top: '50%',
    marginTop: -16,
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: -1,
  },
  tray: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  trayBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
