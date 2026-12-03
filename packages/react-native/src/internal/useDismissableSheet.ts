import { useEffect, useMemo, useRef } from 'react';
import { Animated, PanResponder, type PanResponderGestureState } from 'react-native';
import {
  claimsListDrag,
  listDragPosition,
  listFlingOffset,
  type ListScroller,
} from './sheetDrag.js';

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
   * Whether the sheet's list shows its oldest end. When given, the
   * returned `listPanHandlers` (spread on the view around the list) take
   * a vertical drag from the list while it does (B011). The list must
   * have its own scrolling off while this is true (see sheetDrag.ts).
   */
  isListAtTop?: () => boolean;
  /** Scrolls the list for an upward drag the sheet took (`MessageList`'s `scrollerRef`). */
  listScroller?: () => ListScroller | null;
  /**
   * Whether the sheet is shown. The sheet stays where the pull left it
   * (off-screen) while its modal slides away, and is put back when it is
   * shown again — or, if it is still shown a moment after the pull (the
   * close was refused or is waiting), springs back.
   */
  visible?: boolean;
}

/** After a pull-to-close: the modal's own slide-out has finished by then. */
const RESET_AFTER_CLOSE_MS = 700;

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
  listScroller,
  visible,
}: Options) {
  const atTopRef = useRef(isListAtTop);
  atTopRef.current = isListAtTop;
  const scrollerRef = useRef(listScroller);
  scrollerRef.current = listScroller;
  // Read through refs: the responders must outlive renders. Rebuilt
  // mid-drag (a new onClose from a parent re-render), the new one has a
  // fresh gesture state and the drag goes nowhere.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const heightRef = useRef(sheetHeight);
  heightRef.current = sheetHeight;
  const thresholdRef = useRef(dismissThreshold);
  thresholdRef.current = dismissThreshold;
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const translateY = useRef(new Animated.Value(0)).current;
  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Shown again: start from the open position.
  useEffect(() => {
    if (visible) {
      if (resetTimer.current) clearTimeout(resetTimer.current);
      resetTimer.current = null;
      translateY.setValue(0);
    }
  }, [visible, translateY]);
  useEffect(
    () => () => {
      if (resetTimer.current) clearTimeout(resetTimer.current);
    },
    [],
  );

  const { panResponder, listResponder } = useMemo(() => {
    const settle = () =>
      Animated.spring(translateY, {
        toValue: 0,
        useNativeDriver: true,
        speed: 22,
        bounciness: 4,
      }).start();
    const release = (g: PanResponderGestureState) => {
      const sheetHeight = heightRef.current;
      const committed = g.dy > sheetHeight * thresholdRef.current || g.vy > 0.6;
      if (!committed) {
        settle();
        return;
      }
      // Slide the sheet out, THEN close. It stays out there while the
      // modal slides away (K4: putting it back at 0 first made it jump
      // up and then slide); it is reset when shown again, or springs
      // back if it is somehow still shown.
      Animated.timing(translateY, {
        toValue: sheetHeight,
        duration: 180,
        useNativeDriver: true,
      }).start(() => {
        onCloseRef.current();
        if (resetTimer.current) clearTimeout(resetTimer.current);
        resetTimer.current = setTimeout(() => {
          resetTimer.current = null;
          if (visibleRef.current !== false) settle();
        }, RESET_AFTER_CLOSE_MS);
      });
    };
    // Where the list was when the sheet took a drag from it.
    let start = 0;
    let max = 0;
    let lastOffset = -1;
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
        onPanResponderMove: (_, g) => {
          // Only downward; the sheet can't be pulled up past its anchor.
          translateY.setValue(Math.max(0, g.dy));
        },
        onPanResponderRelease: (_, g) => release(g),
        onPanResponderTerminate: settle,
      }),
      // On the list (B011), while it shows its oldest end and so has its
      // native scrolling off: every clearly vertical drag is ours (taps
      // and sideways swipes stay with the rows). Down moves the sheet,
      // up scrolls the list from here. Elsewhere the list scrolls itself.
      listResponder: PanResponder.create({
        onMoveShouldSetPanResponderCapture: (_, g) =>
          claimsListDrag(g.dy, g.dx, atTopRef.current?.() ?? false),
        onPanResponderGrant: () => {
          const m = scrollerRef.current?.()?.metrics();
          start = m?.y ?? 0;
          max = m ? Math.max(0, m.content - m.height) : 0;
          lastOffset = start;
        },
        onPanResponderTerminationRequest: () => false,
        onPanResponderMove: (_, g) => {
          const pos = listDragPosition(g.dy, start, max);
          translateY.setValue(pos.sheet);
          if (pos.offset !== lastOffset) {
            lastOffset = pos.offset;
            scrollerRef.current?.()?.scrollTo(pos.offset, false);
          }
        },
        onPanResponderRelease: (_, g) => {
          if (g.dy > 0) {
            release(g);
            return;
          }
          settle();
          if (g.vy < 0 && lastOffset > 0) {
            scrollerRef.current?.()?.scrollTo(listFlingOffset(lastOffset, g.vy, max), true);
          }
        },
        onPanResponderTerminate: settle,
      }),
    };
  }, [translateY]);

  return {
    translateY,
    panHandlers: panResponder.panHandlers,
    listPanHandlers: listResponder.panHandlers,
  };
}
