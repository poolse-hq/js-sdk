import { Pressable, StyleSheet, View } from 'react-native';
import type { Message, Uuid } from '@poolse/sdk';
import { useState } from 'react';
// Static import — Metro's bundle graph can only trace literal
// `import` / `require` calls. See ./internal/markdown.ts for the
// full reasoning. `expo-clipboard` is a required peer dep; consumers
// who don't want copy can omit the Copy action by not enabling
// `actions` on <ConversationView>.
import * as Clipboard from 'expo-clipboard';

import { Avatar } from './primitives/Avatar.js';
import { CallLogRow } from './CallLogRow.js';
import { SummaryMessageRow } from './Meetings.js';
import { RecordingNoticeRow } from './Recording.js';
import { canShowEditHistory, EditHistorySheet } from './EditHistorySheet.js';
import { EmojiPicker } from './EmojiPicker.js';
import { FlatMessageRow } from './FlatMessageRow.js';
import {
  renderSlot,
  type ChatDensity,
  type ChatLayout,
  type MessageSlotContext,
  type MessageSlots,
  type TimeFormat,
} from './layout.js';
import { MessageActions, type MessageExtraAction } from './MessageActions.js';
import { MessageBubble, type BubbleGroupPosition } from './MessageBubble.js';
import { ReactionChips } from './Reactions.js';
import { messageA11yLabel } from './internal/a11y.js';
import { SendStatus } from './SendStatus.js';
import { ThreadSummary } from './ThreadSummary.js';
import { ignoreRolledBack } from './internal/errors.js';
import type { MessageSwipeActions } from './internal/swipe.js';
import { SwipeHints, SwipeMover, SwipeTray, useMessageSwipe } from './internal/useMessageSwipe.js';
import {
  callLogDisplayFor,
  displayNameOf,
  isTombstone,
  recordingNoticeDisplayFor,
  messageAgent,
  parseCallSummary,
  useReactions,
  useUser,
} from '@poolse/react';

/** Who sent a message — what `onSenderPress` / `onAvatarPress` receive. */
export interface MessageUser {
  /** poolse user id. */
  userId: Uuid | null;
  /** Your own user id (`external_id`) — what `userResolver` takes. */
  externalId: string | null;
  /** Resolved name, or the fallback shown in its place. */
  displayName: string;
  avatarUrl: string | null;
}

export interface MessageRowProps {
  msg: Message;
  meId: string | null;

  // Feature toggles — same set as ConversationView's, but per-row.
  reactions?: boolean;
  attachments?: boolean;
  actions?: boolean;
  /** Pass false in ThreadView since nested threads aren't a thing in v1. */
  threads?: boolean;
  /** WhatsApp-style quote-reply. Defaults true on ConversationView. */
  quotations?: boolean;
  /** Forwarded to `<MessageBubble markdown>`. Defaults true. */
  markdown?: boolean;

  readState?: 'sent' | 'read';

  /**
   * Whether this row's message is the one currently being edited.
   * Editing happens in the composer (see MessageComposer's
   * `editingMessage` prop); this flag is only used to elevate the
   * row above the dim backdrop ConversationView renders during
   * edit mode.
   */
  isEditing?: boolean;
  /**
   * Long-press → "Edit". Omitted entirely (no Edit option in the
   * menu) when the parent has decided this message isn't editable
   * (someone read it, it's deleted, it isn't yours).
   */
  onStartEdit?: () => void;
  onDelete?: () => void;
  /** The app's own long-press menu entries for this message (after the built-in ones). */
  extraActions?: readonly MessageExtraAction[];
  onOpenThread?: () => void;
  onQuote?: () => void;
  labelFor?: (externalId: string) => string;
  onQuotedClick?: (quotedMessageId: Uuid) => void;
  groupPosition?: BubbleGroupPosition;
  maxBodyLength?: number;
  /** Show a colored sender label above other-side bubbles. */
  showSenderName?: boolean;
  /** Render an avatar to the LEFT of other-side bubbles. */
  showAvatar?: boolean;
  /** Avatar resolver — same signature as `<MemberList avatarFor>`. */
  avatarFor?: (externalId: string) => string | null;
  /** Makes the sender label tappable (other people's messages). */
  onSenderPress?: (user: MessageUser) => void;
  /** Makes the avatar tappable (other people's messages). */
  onAvatarPress?: (user: MessageUser) => void;
  /** Call-log rows: offer "Call back" (see `<CallLogRow onCallBack>`). */
  onCallBack?: (media: 'audio' | 'video') => void;
  /**
   * A poolse user id → display name, for system lines that name people
   * by internal id (the recording notice). Unknown: the name is left out.
   */
  nameForUserId?: (userId: string) => string | null | undefined;
  /** `'bubbles'` (default), `'list'` or `'compact'` — see `ChatLayout`. */
  layout?: ChatLayout;
  /** `'comfortable'` (default) or `'compact'` spacing. */
  density?: ChatDensity;
  /** `'12h'`, `'24h'` or a formatter for timestamps. Defaults to the locale's. */
  timeFormat?: TimeFormat;
  /** Replace or wrap parts of the row — see `MessageSlots`. */
  slots?: MessageSlots;
  /**
   * The message @-mentions the viewer: `list` and `compact` mark it
   * with an accent bar.
   */
  mentionsMe?: boolean;
  /** Presence badge on the sender's avatar (needs `showAvatar`). */
  showPresence?: boolean;
  /** Show the message's link previews as cards under the text. Defaults to true. */
  linkPreviews?: boolean;
  /**
   * Long-press → "Remove preview" on your own message (one per link).
   * Receives the preview's url — `chat.messages.update(id, { remove_link_previews: [url] })`.
   */
  onRemoveLinkPreview?: (url: string) => void;
  /** Long-press → "Mark unread" on other people's messages. */
  onMarkUnread?: () => void;
  /** The "edited" label opens the edit history (`chat.messages.edits`). Defaults to true. */
  editHistory?: boolean;
  /** Unsent message (queued or failed in the outbox): the Retry under it. */
  onRetrySend?: () => void;
  /** Unsent message: the Delete under it. */
  onDiscardSend?: () => void;
  /**
   * What swiping the message does (every layout): `right` defaults to
   * `'quote'` (quote-reply), `left` to `'actions'` (a tray with Reply in
   * thread, and Edit / Delete on your own messages). Each is `'quote'`,
   * `'thread'`, `'actions'` or `'none'`; `false` turns swiping off. A
   * direction does nothing when its handler is missing (`onQuote`,
   * `onOpenThread`, `onStartEdit` / `onDelete`).
   */
  swipeActions?: MessageSwipeActions | false;
}

/**
 * The long-press sheet both row layouts open: same items, same order.
 * Exported for FlatMessageRow.
 */
export function RowActionsSheet({
  msg,
  isSelf,
  close,
  reactions,
  addReaction,
  onMoreReactions,
  threads,
  quotations,
  onStartEdit,
  onDelete,
  onOpenThread,
  onQuote,
  onMarkUnread,
  onRemoveLinkPreview,
  linkPreviews,
  extraActions,
}: {
  msg: Message;
  isSelf: boolean;
  close: () => void;
  reactions: boolean;
  addReaction: (emoji: string) => void;
  onMoreReactions: () => void;
  threads: boolean;
  quotations: boolean;
  onStartEdit: (() => void) | undefined;
  onDelete: (() => void) | undefined;
  onOpenThread: (() => void) | undefined;
  onQuote: (() => void) | undefined;
  onMarkUnread: (() => void) | undefined;
  onRemoveLinkPreview: ((url: string) => void) | undefined;
  linkPreviews: boolean;
  extraActions?: readonly MessageExtraAction[] | undefined;
}) {
  const then = (fn: () => void) => () => {
    close();
    fn();
  };
  const previewUrls = linkPreviews ? (msg.link_previews ?? []).map((p) => p.url) : [];
  return (
    <MessageActions
      visible
      onClose={close}
      isSelf={isSelf}
      {...(reactions ? { onPickReaction: addReaction, onMoreReactions } : {})}
      {...(msg.body ? { onCopy: then(() => void Clipboard.setStringAsync(msg.body ?? '')) } : {})}
      {...(onStartEdit ? { onEdit: then(onStartEdit) } : {})}
      {...(onDelete ? { onDelete: then(onDelete) } : {})}
      {...(threads && onOpenThread ? { onReplyInThread: then(onOpenThread) } : {})}
      {...(quotations && onQuote ? { onQuote: then(onQuote) } : {})}
      {...(onMarkUnread ? { onMarkUnread: then(onMarkUnread) } : {})}
      {...(extraActions && extraActions.length > 0
        ? { extraActions: extraActions.map((a) => ({ ...a, onPress: then(a.onPress) })) }
        : {})}
      {...(onRemoveLinkPreview && previewUrls.length > 0
        ? {
            previewUrls,
            onRemovePreview: (url: string) => {
              close();
              onRemoveLinkPreview(url);
            },
          }
        : {})}
    />
  );
}

/** The emoji picker and edit-history sheets a row opens. Exported for FlatMessageRow. */
export function RowSheets({
  msg,
  emojiOpen,
  onCloseEmoji,
  onPickEmoji,
  historyOpen,
  onCloseHistory,
}: {
  msg: Message;
  emojiOpen: boolean;
  onCloseEmoji: () => void;
  onPickEmoji: (emoji: string) => void;
  historyOpen: boolean;
  onCloseHistory: () => void;
}) {
  return (
    <>
      {emojiOpen ? (
        <EmojiPicker visible onClose={onCloseEmoji} onPick={onPickEmoji} title="Add a reaction" />
      ) : null}
      {historyOpen ? (
        <EditHistorySheet
          visible
          onClose={onCloseHistory}
          messageId={msg.id}
          currentBody={msg.body}
        />
      ) : null}
    </>
  );
}

export function MessageRow(props: MessageRowProps) {
  // Call-log system messages render as a centered compact line with
  // no bubble / swipe / long-press / reactions. `undefined` = not a
  // call log; `null` = a call log hidden for this viewer (someone
  // else's missed-call marker). Split into its own component so the
  // bubble row's hooks never run conditionally.
  // Recording notices (`{"kind":"recording"}`): the same compact line.
  if (recordingNoticeDisplayFor(props.msg, props.meId)) {
    return (
      <RecordingNoticeRow
        msg={props.msg}
        meId={props.meId}
        {...(props.nameForUserId ? { nameFor: props.nameForUserId } : {})}
      />
    );
  }
  const callLog = callLogDisplayFor(props.msg, props.meId);
  if (callLog !== undefined) {
    return callLog ? (
      <CallLogRow
        msg={props.msg}
        meId={props.meId}
        {...(props.onCallBack ? { onCallBack: props.onCallBack } : {})}
      />
    ) : null;
  }
  // A call's summary (RT6): a full-width card with the sender above it.
  if (parseCallSummary(props.msg)) {
    return (
      <SummaryMessageRow
        msg={props.msg}
        meId={props.meId}
        {...(props.nameForUserId ? { nameForUserId: props.nameForUserId } : {})}
      />
    );
  }
  if (props.layout === 'list' || props.layout === 'compact') {
    return <FlatMessageRow {...props} layout={props.layout} />;
  }
  return <BubbleMessageRow {...props} />;
}

function BubbleMessageRow({
  msg,
  meId,
  reactions = true,
  attachments = true,
  actions = true,
  threads = true,
  quotations = true,
  markdown = true,
  readState,
  isEditing = false,
  onStartEdit,
  onDelete,
  onOpenThread,
  onQuote,
  labelFor,
  onQuotedClick,
  groupPosition = 'standalone',
  maxBodyLength = 0,
  showSenderName = false,
  showAvatar = false,
  avatarFor,
  onSenderPress,
  onAvatarPress,
  density = 'comfortable',
  timeFormat,
  slots,
  showPresence = false,
  linkPreviews = true,
  onRemoveLinkPreview,
  onMarkUnread,
  editHistory = true,
  onRetrySend,
  onDiscardSend,
  extraActions,
  swipeActions,
}: MessageRowProps) {
  const isSelf = meId !== null && msg.sender_id === meId;
  // A deleted message: "This message was deleted", nothing to act on,
  // react to or quote — only its thread stays reachable. An unsent one
  // (outbox) isn't on the server yet: nothing to act on either.
  const tombstone = isTombstone(msg) || !!msg.local_status;
  const [actionsOpen, setActionsOpen] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  // One useReactions per row: the long-press picker adds through it and
  // the chips below render it, so a pick shows at once. Adds
  // one realtime listener per visible row, which is fine — they're
  // server-filtered by messageId and the FlatList only mounts rows in
  // view. Initial seed comes from msg.reactions so the strip renders
  // immediately without waiting for the first echo.
  const reactionsApi = useReactions(msg.id, {
    conversationId: msg.conversation_id,
    currentUserId: meId,
    ...(msg.reactions ? { initialReactions: msg.reactions } : {}),
  });

  // The sideways swipe (quote / thread / tray), shared with the list and
  // compact rows.
  const sw = useMessageSwipe({
    swipeActions,
    disabled: isEditing || tombstone,
    isSelf,
    quotations,
    threads,
    actions,
    onQuote,
    onOpenThread,
    onStartEdit,
    onDelete,
  });

  const showAvatarSlot = showAvatar && !isSelf;
  const showAvatarRender =
    showAvatarSlot && (groupPosition === 'last' || groupPosition === 'standalone');
  // Resolve avatar / label with the same priority as MessageBubble /
  // ChatHeader: explicit prop > SDK userResolver > "Unknown user".
  // Without the useUser fallback, omitting `avatarFor` / `labelFor` on
  // <ConversationView> bypassed the resolver at the row level even
  // when `PoolseConfig.userResolver` was configured.
  // Always resolved: the row's screen-reader label names the sender.
  const rowSender = useUser(msg.sender_external_id);
  const avatarUrl = msg.sender_external_id
    ? (avatarFor?.(msg.sender_external_id) ?? rowSender.profile?.avatarUrl ?? null)
    : null;
  const senderLabel = displayNameOf(msg.sender_external_id, {
    labelFor,
    profileName: rowSender.profile?.displayName,
    agentName: rowSender.agent?.name,
  });
  const sender: MessageUser = {
    userId: msg.sender_id,
    externalId: msg.sender_external_id,
    displayName: senderLabel,
    avatarUrl,
  };
  const slotContext: MessageSlotContext = {
    message: msg,
    isSelf,
    sender,
    layout: 'bubbles',
    isRunStart: groupPosition === 'first' || groupPosition === 'standalone',
  };
  const avatar = (
    <Avatar
      src={avatarUrl ?? null}
      name={senderLabel}
      seed={msg.sender_external_id ?? null}
      size="sm"
      agent={!!rowSender.agent || !!messageAgent(msg)}
      {...(showPresence && msg.sender_external_id ? { presence: true as const } : {})}
    />
  );

  return (
    <View
      style={[
        styles.row,
        { alignSelf: isSelf ? 'flex-end' : 'flex-start' },
        density === 'compact' ? styles.rowDense : null,
        // Lift this row above the dim backdrop the parent renders
        // during edit mode. zIndex covers iOS / web; elevation does
        // the equivalent on Android.
        isEditing ? styles.rowEditing : null,
      ]}
    >
      {showAvatarSlot ? (
        <View style={styles.avatarSlot}>
          {!showAvatarRender ? null : onAvatarPress ? (
            <Pressable
              onPress={() => onAvatarPress(sender)}
              accessibilityRole="button"
              accessibilityLabel={sender.displayName}
              hitSlop={6}
            >
              {avatar}
            </Pressable>
          ) : (
            avatar
          )}
        </View>
      ) : null}

      <View style={styles.bubbleCol}>
        <SwipeHints s={sw} inset={-44} />

        <SwipeMover s={sw}>
          <Pressable
            {...(sw.trayOpen ? { onPress: sw.closeTray } : {})}
            onLongPress={() => {
              sw.closeTray();
              if (!actions || tombstone) return;
              setActionsOpen(true);
            }}
            accessibilityLabel={messageA11yLabel(msg, senderLabel, isSelf)}
            {...(actions && !tombstone
              ? {
                  accessibilityHint: 'Long press for message actions',
                  accessibilityActions: [{ name: 'longpress', label: 'Message actions' }],
                  onAccessibilityAction: () => setActionsOpen(true),
                }
              : {})}
          >
            <MessageBubble
              message={msg}
              currentUserId={meId}
              {...(readState ? { readState } : {})}
              {...(labelFor ? { labelFor } : {})}
              {...(onQuotedClick ? { onQuotedClick } : {})}
              groupPosition={groupPosition}
              maxBodyLength={maxBodyLength}
              showSenderName={showSenderName}
              {...(onSenderPress ? { onSenderPress: () => onSenderPress(sender) } : {})}
              showAttachments={attachments}
              markdown={markdown}
              density={density}
              {...(timeFormat ? { timeFormat } : {})}
              {...(slots ? { slots, slotContext } : {})}
              // No actionsTrigger: the always-visible chevron stamped
              // into the bubble corner fought the bubble shape and
              // duplicated affordances a phone already has — long-press
              // opens the same sheet, swipe quotes. Touch conventions,
              // not desktop ones.
              //
              // The long-press is ALSO threaded into the bubble so the
              // image tiles — Pressables of their own, which win the
              // gesture — still open the sheet on an image-only message.
              onLongPress={() => {
                if (actions && !tombstone) setActionsOpen(true);
              }}
              linkPreviews={linkPreviews}
              {...(editHistory && canShowEditHistory(msg.id)
                ? { onEditedPress: () => setHistoryOpen(true) }
                : {})}
            />
          </Pressable>
        </SwipeMover>

        <SendStatus
          message={msg}
          alignEnd={isSelf}
          {...(onRetrySend ? { onRetry: onRetrySend } : {})}
          {...(onDiscardSend ? { onDiscard: onDiscardSend } : {})}
        />

        {renderSlot(
          slots?.thread,
          slotContext,
          threads && !msg.thread_root_id && (msg.reply_count ?? 0) > 0 && onOpenThread ? (
            <ThreadSummary
              message={msg}
              onPress={onOpenThread}
              alignEnd={isSelf}
              {...(labelFor ? { labelFor } : {})}
              {...(avatarFor ? { avatarFor } : {})}
            />
          ) : null,
        )}

        {renderSlot(
          slots?.reactions,
          slotContext,
          reactions && !tombstone ? (
            <View style={[styles.reactionsRow, { alignSelf: isSelf ? 'flex-end' : 'flex-start' }]}>
              <ReactionChips
                reactions={reactionsApi.reactions}
                meId={meId}
                onAdd={reactionsApi.addReaction}
                onRemove={reactionsApi.removeReaction}
                {...(actions ? { onMorePress: () => setEmojiOpen(true) } : {})}
              />
            </View>
          ) : null,
        )}
      </View>

      {/* In the row's flow (not absolute) so the buttons stay tappable
          on Android and never land off-screen, whatever the bubble's width. */}
      <SwipeTray s={sw} style={styles.tray} />

      {renderSlot(
        slots?.actions,
        slotContext,
        actions && actionsOpen && !tombstone ? (
          <RowActionsSheet
            msg={msg}
            isSelf={isSelf}
            close={() => setActionsOpen(false)}
            reactions={reactions}
            addReaction={(emoji) => void reactionsApi.addReaction(emoji).catch(ignoreRolledBack)}
            onMoreReactions={() => setEmojiOpen(true)}
            threads={threads}
            quotations={quotations}
            onStartEdit={onStartEdit}
            onDelete={onDelete}
            onOpenThread={onOpenThread}
            onQuote={onQuote}
            onMarkUnread={onMarkUnread}
            onRemoveLinkPreview={onRemoveLinkPreview}
            linkPreviews={linkPreviews}
            extraActions={extraActions}
          />
        ) : null,
      )}
      <RowSheets
        msg={msg}
        emojiOpen={emojiOpen}
        onCloseEmoji={() => setEmojiOpen(false)}
        onPickEmoji={(emoji) => void reactionsApi.addReaction(emoji).catch(ignoreRolledBack)}
        historyOpen={historyOpen}
        onCloseHistory={() => setHistoryOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    // Tighter vertical rhythm — was 2px each side (4px between rows)
    // plus the bubble's 4px marginBottom = 8px. Now 1+1+2 = 4px,
    // closer to iMessage / WhatsApp density.
    marginVertical: 1,
    // 10px on each side — tight enough to use the available width
    // for content, loose enough to keep bubbles off the screen edge
    // on every device.
    paddingHorizontal: 10,
    maxWidth: '95%',
  },
  rowDense: {
    marginVertical: 0,
  },
  rowEditing: {
    // Above ConversationView's editBackdrop (zIndex 5). Elevation
    // does the equivalent stacking on Android.
    zIndex: 10,
    elevation: 10,
  },
  avatarSlot: {
    width: 36,
    marginRight: 6,
  },
  bubbleCol: {
    flexShrink: 1,
    position: 'relative',
  },
  reactionsRow: {
    marginTop: 2,
  },
  tray: {
    alignSelf: 'center',
    marginLeft: 8,
  },
});
