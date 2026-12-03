import type { Message } from '@poolse/sdk';
import {
  ActivityIndicator,
  FlatList,
  type ListRenderItem,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';

import { indexOfMessage } from './internal/messageFocus.js';
import { atOldestEnd, type ListScroller } from './internal/sheetDrag.js';
import { SwipeScrollLock } from './internal/useMessageSwipe.js';
import { PoolseIcon } from './primitives/PoolseIcon.js';
import { useTheme } from './theme/PoolseTheme.js';

/**
 * Either a real message or a day-separator row. ConversationView
 * builds the list of items (interleaving separators where the day
 * changes) and hands it to MessageList; MessageList just renders.
 */
export type MessageListItem =
  | { kind: 'msg'; msg: Message }
  | { kind: 'separator'; id: string; node: ReactElement };

export interface MessageListProps {
  messages: Message[];
  /**
   * Optional pre-built item list (with day separators interleaved).
   * When omitted, a list with `{ kind: 'msg' }` items is derived
   * from `messages` and rendered without separators.
   */
  items?: MessageListItem[];
  loading?: boolean;
  hasMore?: boolean;
  onLoadMore?: () => void;
  renderItem: (msg: Message, index: number) => ReactElement;
  /** Slot rendered above the latest message (typically the typing indicator). */
  ListHeader?: ReactElement | null;
  /** Slot rendered below the oldest message (rare — typically nothing). */
  ListFooter?: ReactElement | null;
  /** Custom empty state when there are no messages. */
  emptyState?: ReactElement | string;
  /**
   * The current user's id. When provided, MessageList will show a
   * "↓ N new messages" jump button at the bottom of the chat
   * whenever new messages from OTHER users arrive while the user is
   * scrolled away from the bottom. Tapping scrolls to the latest.
   */
  meId?: string | null;
  /**
   * Scroll this message to the middle of the list (it must already be
   * in `messages`). Changing `scrollRequest` — e.g. a counter — scrolls
   * again to the same message.
   */
  scrollToMessageId?: string | null;
  scrollRequest?: number;
  /**
   * The rows on screen changed: message ids and separator ids. Lets a
   * parent tell whether a row (e.g. the "New messages" line) was seen.
   */
  onVisibleItemsChange?: (keys: string[]) => void;
  /**
   * Whether the list shows its oldest end (the visual top: nothing more
   * to scroll up to). A sheet uses it to let a pull-down on the list
   * close it (B011). Also true while everything fits.
   */
  onAtOldestChange?: (atOldest: boolean) => void;
  /** iOS rubber-banding past the ends. Default true; a sheet turns it off. */
  bounces?: boolean;
  /**
   * The list's own (native) scrolling. Default true. A sheet turns it off
   * while the list shows its oldest end, so a pull-down there is the
   * sheet's without a race with the native scroll view (B011).
   */
  scrollEnabled?: boolean;
  /**
   * Filled with the list's offset and a way to scroll it, for a parent
   * that drives the list from its own gesture (a sheet, B011).
   */
  scrollerRef?: { current: MessageListScroller | null };
}

/** What `MessageListProps.scrollerRef` is filled with. */
export type MessageListScroller = ListScroller;

// How far above the bottom (in pixels — the list is inverted, so
// this is contentOffset.y) before we consider the user "scrolled
// up" and start counting new messages.
const AT_BOTTOM_THRESHOLD = 32;

/**
 * Inverted FlatList wrapper for chat history. Newest message at the
 * bottom (visually), oldest at the top. Calls `onLoadMore` when the
 * user scrolls near the top edge and `hasMore` is true.
 *
 * Pagination is owned by `useMessages` (hand it `messages` +
 * `hasMore` + `loadMore`); this component just renders + scrolls.
 */
export function MessageList({
  messages,
  items,
  loading = false,
  hasMore = false,
  onLoadMore,
  renderItem,
  ListHeader = null,
  ListFooter = null,
  emptyState,
  meId = null,
  scrollToMessageId = null,
  scrollRequest = 0,
  onVisibleItemsChange,
  onAtOldestChange,
  bounces = true,
  scrollEnabled = true,
  scrollerRef,
}: MessageListProps) {
  const theme = useTheme();
  const flatListRef = useRef<FlatList<MessageListItem>>(null);
  const [atBottom, setAtBottom] = useState(true);
  // A row being swiped sideways holds the list still (B012).
  const [swiping, setSwiping] = useState(false);
  const [newCount, setNewCount] = useState(0);
  const lastTailIdRef = useRef<string | null>(null);

  // Build the FlatList data — either the caller's prebuilt items
  // (with separators) or a plain msg-only list. FlatList is
  // inverted, so we reverse to put the newest item at the top of
  // `data` (which renders at the visual bottom).
  const sourceItems: MessageListItem[] =
    items ?? messages.map((msg) => ({ kind: 'msg' as const, msg }));
  const data = [...sourceItems].reverse();

  // Track tail-message changes to maintain the "new messages" badge
  // when the user is scrolled up.
  useEffect(() => {
    const tail = messages[messages.length - 1];
    if (!tail) return;
    const tailId = tail.id;
    if (tailId === lastTailIdRef.current) return;
    const isFirstSet = lastTailIdRef.current === null;
    lastTailIdRef.current = tailId;
    if (atBottom || isFirstSet) {
      setNewCount(0);
      return;
    }
    // Only count incoming messages from other users — self messages
    // would have already triggered a scroll-to-bottom in normal flow.
    if (meId !== null && tail.sender_id === meId) return;
    setNewCount((n) => n + 1);
  }, [messages, atBottom, meId]);

  // The oldest end (the visual top of the inverted list) is in view.
  const oldestCbRef = useRef(onAtOldestChange);
  oldestCbRef.current = onAtOldestChange;
  const metrics = useRef({ y: 0, height: 0, content: 0 });
  const lastOldest = useRef<boolean | null>(null);
  const reportOldest = useCallback(() => {
    const m = metrics.current;
    const next = atOldestEnd(m.y, m.height, m.content);
    if (next === lastOldest.current) return;
    lastOldest.current = next;
    oldestCbRef.current?.(next);
  }, []);

  useEffect(() => {
    if (!scrollerRef) return;
    scrollerRef.current = {
      metrics: () => ({ ...metrics.current }),
      scrollTo: (y, animated) => flatListRef.current?.scrollToOffset({ offset: y, animated }),
    };
    return () => {
      scrollerRef.current = null;
    };
  }, [scrollerRef]);

  const handleScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent;
      const y = contentOffset.y;
      const next = y <= AT_BOTTOM_THRESHOLD;
      setAtBottom((prev) => (prev === next ? prev : next));
      if (next) setNewCount(0);
      metrics.current = { y, height: layoutMeasurement.height, content: contentSize.height };
      reportOldest();
    },
    [reportOldest],
  );

  // Jump to a message. FlatList can only scroll to a row it has
  // measured; for one further back, `onScrollToIndexFailed` first
  // scrolls near it by the average row height, then tries again.
  const dataRef = useRef(data);
  dataRef.current = data;
  const scrollRetriesRef = useRef(0);
  useEffect(() => {
    if (!scrollToMessageId) return;
    const index = indexOfMessage(dataRef.current, scrollToMessageId);
    if (index === -1) return;
    scrollRetriesRef.current = 0;
    flatListRef.current?.scrollToIndex({ index, animated: true, viewPosition: 0.5 });
  }, [scrollToMessageId, scrollRequest]);
  const onScrollToIndexFailed = useCallback(
    (info: { index: number; averageItemLength: number }) => {
      flatListRef.current?.scrollToOffset({
        offset: info.averageItemLength * info.index,
        animated: false,
      });
      if (scrollRetriesRef.current >= 3) return;
      scrollRetriesRef.current += 1;
      setTimeout(() => {
        flatListRef.current?.scrollToIndex({
          index: info.index,
          animated: true,
          viewPosition: 0.5,
        });
      }, 120);
    },
    [],
  );

  // FlatList wants one stable callback for its whole life.
  const visibleCbRef = useRef(onVisibleItemsChange);
  visibleCbRef.current = onVisibleItemsChange;
  const onViewableItemsChanged = useRef(
    ({ viewableItems }: { viewableItems: Array<{ key: string }> }) => {
      visibleCbRef.current?.(viewableItems.map((v) => v.key));
    },
  ).current;

  const scrollToBottom = useCallback(() => {
    flatListRef.current?.scrollToOffset({ offset: 0, animated: true });
    setNewCount(0);
  }, []);

  const handleRender: ListRenderItem<MessageListItem> = useCallback(
    ({ item, index }) => {
      if (item.kind === 'separator') return item.node;
      // Index in the original (newest-last) source order. Used by
      // ConversationView's renderItem to pick neighbours for
      // grouping when it doesn't pre-compute groupPosition itself.
      const sourceIndex = data.length - 1 - index;
      return renderItem(item.msg, sourceIndex);
    },
    [renderItem, data.length],
  );

  if (loading && messages.length === 0) {
    return (
      <View style={[styles.placeholder, { backgroundColor: theme.colors.background }]}>
        <ActivityIndicator color={theme.colors.accent} />
      </View>
    );
  }

  if (messages.length === 0) {
    return (
      <View style={[styles.placeholder, { backgroundColor: theme.colors.background }]}>
        {/* The typing indicator / streaming replies still show in an
            empty conversation — someone may be writing the first message. */}
        {ListHeader ? <View style={styles.emptyHeader}>{ListHeader}</View> : null}
        {typeof emptyState === 'string' ? (
          <Text style={{ color: theme.colors.textSubtle, fontFamily: theme.fonts.body }}>
            {emptyState}
          </Text>
        ) : (
          (emptyState ?? null)
        )}
      </View>
    );
  }

  return (
    <SwipeScrollLock.Provider value={setSwiping}>
      <View style={styles.root}>
        <FlatList
          ref={flatListRef}
          inverted
          scrollEnabled={scrollEnabled && !swiping}
          bounces={bounces}
          data={data}
          keyExtractor={(item) => (item.kind === 'msg' ? item.msg.id : item.id)}
          renderItem={handleRender}
          onEndReached={hasMore ? onLoadMore : undefined}
          onEndReachedThreshold={0.3}
          onScrollToIndexFailed={onScrollToIndexFailed}
          onScroll={handleScroll}
          onLayout={(e) => {
            metrics.current.height = e.nativeEvent.layout.height;
            reportOldest();
          }}
          onContentSizeChange={(_w, h) => {
            metrics.current.content = h;
            reportOldest();
          }}
          onViewableItemsChanged={onViewableItemsChanged}
          viewabilityConfig={VIEWABILITY}
          scrollEventThrottle={32}
          // `inverted` flips the list, so FlatList's ListHeaderComponent
          // renders at the bottom of the screen (above the latest message,
          // next to the composer) and ListFooterComponent renders at the
          // top (above the oldest message). That matches our prop names.
          ListHeaderComponent={ListHeader}
          ListFooterComponent={
            <View>
              {hasMore && loading ? (
                <ActivityIndicator color={theme.colors.textSubtle} style={{ marginVertical: 8 }} />
              ) : null}
              {ListFooter}
            </View>
          }
          style={{ backgroundColor: theme.colors.background }}
          contentContainerStyle={{ paddingVertical: 8 }}
        />

        {!atBottom && newCount > 0 ? (
          <Pressable
            onPress={scrollToBottom}
            style={[
              styles.jumpButton,
              {
                backgroundColor: theme.colors.accent,
              },
              theme.shadows.sm,
            ]}
            accessibilityLabel={`${newCount} new ${newCount === 1 ? 'message' : 'messages'}, jump to latest`}
          >
            <PoolseIcon name="chevron-down" size={14} color={theme.colors.accentText} />
            <Text style={[styles.jumpText, { color: theme.colors.accentText }]}>
              {newCount} new {newCount === 1 ? 'message' : 'messages'}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </SwipeScrollLock.Provider>
  );
}

const VIEWABILITY = { itemVisiblePercentThreshold: 50 };

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  placeholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  emptyHeader: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 8,
  },
  jumpButton: {
    position: 'absolute',
    alignSelf: 'center',
    bottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  jumpText: {
    fontSize: 13,
    fontWeight: '600',
  },
});
