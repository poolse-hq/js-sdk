import type { Uuid } from '@poolse/sdk';
import { QUICK_REACTIONS, useReactions } from '@poolse/react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { EmojiGlyph } from './EmojiGlyph.js';
import { PoolseIcon } from './primitives/PoolseIcon.js';
import { EDGE_TO_EDGE_MODAL } from './internal/edgeToEdge.js';
import { useSafeInsets } from './internal/safeArea.js';
import { reactionA11yLabel } from './internal/a11y.js';
import { useTheme } from './theme/PoolseTheme.js';
import { TrackedModal } from './internal/TrackedModal.js';

export interface ReactionStripProps {
  messageId: Uuid;
  conversationId: Uuid;
  meId: string | null;
  /** Seed map from a known message (e.g. `useMessages`). */
  initialReactions?: Record<string, Uuid[]>;
  /** A "+" chip after the reactions — open an emoji picker (see `<EmojiPicker>`). */
  onMorePress?: () => void;
}

export function ReactionStrip({
  messageId,
  conversationId,
  meId,
  initialReactions,
  onMorePress,
}: ReactionStripProps) {
  const { reactions, addReaction, removeReaction } = useReactions(messageId, {
    conversationId,
    currentUserId: meId,
    ...(initialReactions ? { initialReactions } : {}),
  });
  return (
    <ReactionChips
      reactions={reactions}
      meId={meId}
      onAdd={addReaction}
      onRemove={removeReaction}
      {...(onMorePress ? { onMorePress } : {})}
    />
  );
}

export interface ReactionChipsProps {
  reactions: Record<string, Uuid[]>;
  meId: string | null;
  onAdd: (emoji: string) => Promise<unknown> | void;
  onRemove: (emoji: string) => Promise<unknown> | void;
  onMorePress?: () => void;
}

/**
 * The chips alone, for a row that already holds `useReactions`: what it
 * adds from its own picker shows here at once (and offline), instead of
 * waiting for the realtime echo to reach a second subscription.
 */
export function ReactionChips({
  reactions,
  meId,
  onAdd,
  onRemove,
  onMorePress,
}: ReactionChipsProps) {
  const theme = useTheme();
  const removeReaction = (emoji: string) => void Promise.resolve(onRemove(emoji)).catch(() => {});
  const addReaction = (emoji: string) => void Promise.resolve(onAdd(emoji)).catch(() => {});
  const entries = Object.entries(reactions);
  if (entries.length === 0) return null;

  return (
    <View style={styles.strip}>
      {entries.map(([emoji, userIds]) => {
        const userArr = Array.isArray(userIds) ? userIds : [];
        const meReacted = meId !== null && userArr.includes(meId);
        return (
          <Pressable
            key={emoji}
            onPress={() => (meReacted ? removeReaction(emoji) : addReaction(emoji))}
            accessibilityRole="button"
            accessibilityLabel={reactionA11yLabel(emoji, userArr.length, meReacted)}
            accessibilityState={{ selected: meReacted }}
            accessibilityHint={meReacted ? 'Removes your reaction' : 'Adds this reaction'}
            style={[
              styles.chip,
              {
                backgroundColor: meReacted ? theme.colors.accentSoft : theme.colors.surfaceAlt,
                borderColor: meReacted ? theme.colors.accent : theme.colors.border,
                borderWidth: meReacted ? 1.5 : 1,
                transform: meReacted ? [{ scale: 1.04 }] : undefined,
              },
            ]}
          >
            <EmojiGlyph emoji={emoji} size={16} style={styles.emoji} />
            <Text
              style={[
                styles.count,
                {
                  color: meReacted ? theme.colors.accent : theme.colors.textMuted,
                  fontWeight: meReacted ? '700' : '600',
                },
              ]}
            >
              {userArr.length}
            </Text>
          </Pressable>
        );
      })}
      {onMorePress ? (
        <Pressable
          onPress={onMorePress}
          hitSlop={4}
          style={[
            styles.chip,
            {
              backgroundColor: theme.colors.surfaceAlt,
              borderColor: theme.colors.border,
              borderWidth: 1,
            },
          ]}
          accessibilityRole="button"
          accessibilityLabel="Add reaction"
        >
          <PoolseIcon name="plus" size={14} color={theme.colors.textMuted} label={null} />
        </Pressable>
      ) : null}
    </View>
  );
}

export interface ReactionPickerProps {
  visible: boolean;
  onClose: () => void;
  onPick: (emoji: string) => void;
  /** Override the default 6-emoji set. */
  emojis?: readonly string[];
}

export function ReactionPicker({
  visible,
  onClose,
  onPick,
  emojis = QUICK_REACTIONS,
}: ReactionPickerProps) {
  const theme = useTheme();
  const insets = useSafeInsets();
  return (
    <TrackedModal
      modalId="reaction-picker"
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      // Edge-to-edge on Android like the host app; the backdrop pads
      // by the insets so the picker centres in the visible area.
      {...EDGE_TO_EDGE_MODAL}
    >
      <Pressable
        style={[styles.backdrop, { paddingTop: insets.top, paddingBottom: insets.bottom }]}
        onPress={onClose}
      >
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: theme.colors.surface,
              borderRadius: theme.radii.lg,
            },
            theme.shadows.lg,
          ]}
        >
          {emojis.map((emoji) => (
            <Pressable
              key={emoji}
              style={styles.emojiBtn}
              onPress={() => {
                onPick(emoji);
                onClose();
              }}
            >
              <Text style={styles.bigEmoji}>{emoji}</Text>
            </Pressable>
          ))}
        </View>
      </Pressable>
    </TrackedModal>
  );
}

const styles = StyleSheet.create({
  strip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
    marginTop: 2,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 14,
    gap: 5,
    minHeight: 26,
    // Subtle elevation so chips lift off the surface
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 2,
    elevation: 1,
  },
  emoji: {
    fontSize: 15,
    lineHeight: 18,
  },
  count: {
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  sheet: {
    flexDirection: 'row',
    paddingHorizontal: 12,
    paddingVertical: 12,
    gap: 4,
    alignItems: 'center',
  },
  emojiBtn: {
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bigEmoji: {
    fontSize: 32,
    lineHeight: 38,
  },
});
