import { useMemo, useRef } from 'react';
import { Animated, PanResponder, type PanResponderGestureState } from 'react-native';
import { claimsListDrag } from './sheetDrag.js';

interface Options {
  /** Called once the dismiss animation completes. */
  onClose: () => void;
  /**
   * Sheet height in pixels — used as the off-screen target when
   * animating dismissal. Pass `Dimensions.get('window').height * 0.85`
   * for a standard 85% bottom sheet.
   */
  sheetHeight: number;
  /**
   * Fraction of sheetHeight the user must drag past to commit
   * dismissal on release. Defaults to 0.22. Quick flicks (high
   * vertical velocity) also commit regardless of distance.
   */
  dismissThreshold?: number;
  /**
   * Whether the sheet's list is scrolled to its top. When given, the
   * returned `listPanHandlers` (spread on the view around the list) take
   * a downward drag from the list once it can't scroll further (B011).
   */
  isListAtTop?: () => boolean;
}

/**
 * Adds a pull-down-to-dismiss gesture to a bottom sheet. Returns an
 * Animated `translateY` to apply to the sheet's outer wrapper +
 * `panHandlers` to spread on whichever sub-view captures the drag
 * (typically the drag-pill area at the top, OR the whole sheet if
 * you want anywhere-drag to work).
 *
 * Only claims the gesture on clear downward motion; horizontal /
 * upward drags pass through to children (so a FlatList inside the
 * sheet can still scroll normally).
 */
export function useDismissableSheet({
  onClose,
  sheetHeight,
  dismissThreshold = 0.22,
  isListAtTop,
}: Options) {
  const atTopRef = useRef(isListAtTop);
  atTopRef.current = isListAtTop;
  // Read through refs: the responders must outlive renders. Rebuilt
  // mid-drag (a new onClose from a parent re-render), the new one has a
  // fresh gesture state and the drag goes nowhere.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const heightRef = useRef(sheetHeight);
  heightRef.current = sheetHeight;
  const thresholdRef = useRef(dismissThreshold);
  thresholdRef.current = dismissThreshold;
  const translateY = useRef(new Animated.Value(0)).current;

  const { panResponder, listResponder } = useMemo(() => {
    const settle = () =>
      Animated.spring(translateY, {
        toValue: 0,
        useNativeDriver: true,
        speed: 22,
        bounciness: 4,
      }).start();
    const follow = {
      onPanResponderMove: (_: unknown, g: PanResponderGestureState) => {
        // Only follow downward drag (positive dy). Upward goes
        // back to 0 — sheet can't be pulled UP past its anchor.
        translateY.setValue(Math.max(0, g.dy));
      },
      onPanResponderRelease: (_: unknown, g: PanResponderGestureState) => {
        const sheetHeight = heightRef.current;
        const committed = g.dy > sheetHeight * thresholdRef.current || g.vy > 0.6;
        if (committed) {
          // Animate the sheet off-screen, THEN fire onClose. Without
          // this the modal's own slide-out + our reset would fight.
          Animated.timing(translateY, {
            toValue: sheetHeight,
            duration: 180,
            useNativeDriver: true,
          }).start(() => {
            translateY.setValue(0);
            onCloseRef.current();
          });
        } else {
          settle();
        }
      },
      onPanResponderTerminate: settle,
    };
    return {
      // The handle and header (B011): the whole strip is the drag zone.
      // It takes the touch as it starts, so a pull from anywhere on it
      // drags (claiming only on move, it moved only when the drag began
      // on a button such as the close ×). Buttons inside still get their
      // taps: the deepest view asked first wins, and a moving drag takes
      // the touch from them.
      panResponder: PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_, g) => g.dy > 6 && g.dy > Math.abs(g.dx),
        onPanResponderTerminationRequest: () => false,
        ...follow,
      }),
      // On the list: take the drag before the list does, but only once
      // it is scrolled to its top (B011); otherwise the list scrolls.
      listResponder: PanResponder.create({
        onMoveShouldSetPanResponderCapture: (_, g) =>
          claimsListDrag(g.dy, g.dx, atTopRef.current?.() ?? false),
        onPanResponderTerminationRequest: () => false,
        ...follow,
      }),
    };
  }, [translateY]);

  return {
    translateY,
    panHandlers: panResponder.panHandlers,
    listPanHandlers: listResponder.panHandlers,
  };
}
