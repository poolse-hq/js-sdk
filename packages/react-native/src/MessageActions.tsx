import { QUICK_REACTIONS } from '@poolse/react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { PoolseIcon, type IconName } from './primitives/PoolseIcon.js';
import { messageActionGroups } from './internal/messageActionGroups.js';
import { EDGE_TO_EDGE_MODAL } from './internal/edgeToEdge.js';
import { useSafeInsets } from './internal/safeArea.js';
import { useTheme } from './theme/PoolseTheme.js';
import { TrackedModal } from './internal/TrackedModal.js';

/** An app's own entry in the long-press menu (`extraActions`). */
export interface MessageExtraAction {
  label: string;
  /** Defaults to `more-h`. */
  icon?: IconName;
  /** Called after the menu closes. */
  onPress: () => void;
  /** Red, like Delete. */
  danger?: boolean;
}

export interface MessageActionsProps {
  visible: boolean;
  onClose: () => void;
  isSelf: boolean;
  /**
   * Quick-reaction emoji row rendered at the top of the sheet. Tap
   * one to fire `onPickReaction(emoji)` and immediately close. When
   * omitted (or `onPickReaction` is omitted) the row is hidden.
   */
  emojis?: readonly string[];
  onPickReaction?: (emoji: string) => void;
  /** "Reply" — your own reply handler. */
  onReply?: () => void;
  /** "Reply in thread". */
  onReplyInThread?: () => void;
  /** Quote-reply: labelled "Reply" as on desktop ("Quote reply" when `onReply` is given too). */
  onQuote?: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  onCopy?: () => void;
  /** "Mark unread" — offered on other people's messages. */
  onMarkUnread?: () => void;
  /**
   * "Remove preview" (one per link when there are several) — offered to
   * the sender. Receives the preview's `url`.
   */
  onRemovePreview?: (url: string) => void;
  /** The message's link-preview urls, for `onRemovePreview`. */
  previewUrls?: string[];
  /**
   * A "+" after the quick reactions that opens the full emoji picker.
   * Called after the sheet closes.
   */
  onMoreReactions?: () => void;
  /** Pin or unpin (MS13); `pinned` picks the label. */
  onTogglePin?: () => void;
  pinned?: boolean;
  /** Forward to other conversations (MS13): open your target picker (`<ForwardSheet>`). */
  onForward?: () => void;
  /** Translate (MS21), or back to the original when `translated`. */
  onTranslate?: () => void;
  translated?: boolean;
  /**
   * The app's own actions, listed after the built-in ones; `danger` ones
   * go to the destructive group at the bottom, before Delete.
   */
  extraActions?: readonly MessageExtraAction[];
}

/**
 * Long-press action menu — modal bottom sheet, organised like the
 * desktop menu: quick-react emojis on top (one tap reacts + closes, "+"
 * opens the full picker), then Reply / Reply in thread / Copy / Edit /
 * Pin / Forward, then the rest (Translate, Mark unread, Remove preview,
 * the app's own actions), then Delete last — groups split by dividers.
 * Only the actions whose handlers are given show.
 */
export function MessageActions({
  visible,
  onClose,
  isSelf,
  emojis = QUICK_REACTIONS,
  onPickReaction,
  onReply,
  onReplyInThread,
  onQuote,
  onEdit,
  onDelete,
  onCopy,
  onMarkUnread,
  onRemovePreview,
  previewUrls = [],
  onMoreReactions,
  onTogglePin,
  pinned = false,
  onForward,
  onTranslate,
  translated = false,
  extraActions = [],
}: MessageActionsProps) {
  const theme = useTheme();
  const insets = useSafeInsets();
  const groups = messageActionGroups({
    isSelf,
    onReply,
    onQuote,
    onReplyInThread,
    onCopy,
    onEdit,
    onTogglePin,
    pinned,
    onForward,
    onTranslate,
    translated,
    onMarkUnread,
    onRemovePreview,
    previewUrls,
    extraActions,
    onDelete,
  });

  const showEmojiRow = !!onPickReaction && emojis.length > 0;

  return (
    <TrackedModal
      modalId="message-actions"
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      // Edge-to-edge on Android like the host app, so the sheet's
      // bottom padding below is what actually clears the nav bar.
      {...EDGE_TO_EDGE_MODAL}
    >
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable
          // Taps on the sheet itself must not reach the backdrop.
          onPress={() => undefined}
          accessible={false}
          style={[
            styles.sheet,
            {
              backgroundColor: theme.colors.surface,
              borderTopLeftRadius: theme.radii.lg,
              borderTopRightRadius: theme.radii.lg,
              // Last action row must sit above the nav bar / home indicator.
              paddingBottom: 24 + insets.bottom,
              paddingLeft: insets.left,
              paddingRight: insets.right,
            },
            theme.shadows.lg,
          ]}
        >
          {showEmojiRow ? (
            <View style={[styles.emojiRow, { borderBottomColor: theme.colors.border }]}>
              {emojis.map((emoji) => (
                <Pressable
                  key={emoji}
                  onPress={() => {
                    onPickReaction(emoji);
                    onClose();
                  }}
                  style={styles.emojiBtn}
                  hitSlop={6}
                  accessibilityLabel={`React with ${emoji}`}
                >
                  <Text style={styles.emoji}>{emoji}</Text>
                </Pressable>
              ))}
              {onMoreReactions ? (
                <Pressable
                  onPress={() => {
                    onClose();
                    onMoreReactions();
                  }}
                  style={[styles.moreBtn, { backgroundColor: theme.colors.surfaceAlt }]}
                  hitSlop={6}
                  accessibilityRole="button"
                  accessibilityLabel="More reactions"
                >
                  <PoolseIcon name="plus" size={20} color={theme.colors.textMuted} label={null} />
                </Pressable>
              ) : null}
            </View>
          ) : null}

          {groups.map((group, g) => (
            <View key={g}>
              {g > 0 ? (
                <View
                  style={[styles.divider, { backgroundColor: theme.colors.border }]}
                  accessible={false}
                />
              ) : null}
              {group.map((item, i) => (
                // Labels can repeat (two previews from one site): key by position too.
                <Pressable
                  key={`${i}:${item.label}`}
                  onPress={item.onPress}
                  style={styles.item}
                  accessibilityRole="button"
                >
                  <PoolseIcon
                    name={item.icon}
                    size={18}
                    color={item.danger ? theme.colors.danger : theme.colors.textMuted}
                  />
                  <Text
                    style={[
                      styles.itemText,
                      {
                        color: item.danger ? theme.colors.danger : theme.colors.text,
                        fontFamily: theme.fonts.body,
                      },
                    ]}
                  >
                    {item.label}
                  </Text>
                </Pressable>
              ))}
            </View>
          ))}
        </Pressable>
      </Pressable>
    </TrackedModal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.35)',
    justifyContent: 'flex-end',
  },
  sheet: {
    paddingTop: 8,
    paddingBottom: 24,
  },
  emojiRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    marginBottom: 6,
  },
  emojiBtn: {
    paddingHorizontal: 6,
    paddingVertical: 6,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  moreBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emoji: {
    fontSize: 30,
    lineHeight: 36,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 14,
    gap: 14,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginHorizontal: 20,
    marginVertical: 4,
  },
  itemText: {
    fontSize: 15,
    fontWeight: '500',
  },
});
