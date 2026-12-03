import type { Uuid } from '@poolse/sdk';
import { useConversation, useMembers } from '@poolse/react';
import { Animated, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { Avatar } from './primitives/Avatar.js';
import { MemberList } from './MemberList.js';
import { PoolseIcon } from './primitives/PoolseIcon.js';
import { EDGE_TO_EDGE_MODAL } from './internal/edgeToEdge.js';
import { useSafeInsets } from './internal/safeArea.js';
import { useDismissableSheet } from './internal/useDismissableSheet.js';
import { useTheme } from './theme/PoolseTheme.js';
import { TrackedModal } from './internal/TrackedModal.js';

export interface GroupDetailsSheetProps {
  visible: boolean;
  onClose: () => void;
  conversationId: Uuid;
  /** Resolve external_id → display name. Same shape as MemberList. */
  labelFor?: (externalId: string) => string;
  /** Resolve external_id → avatar URL. Same shape as MemberList. */
  avatarFor?: (externalId: string) => string | null;
  /**
   * Predicate for the per-row remove button. Defaults to "never show"
   * — wire it on the parent for owners/admins. Receives the
   * Membership row so you can scope to roles or exclude self.
   */
  canRemoveMember?: (m: { user_id: string; external_id: string; role: string }) => boolean;
}

/**
 * Bottom-sheet (85% of screen) that opens when the user taps the
 * group chat header. Shows group name + member count at the top,
 * then a scrollable roster with avatars, display names (resolved
 * through `labelFor` / `userResolver`), role badges, and live
 * presence dots (driven by `MemberList` internally).
 */
export function GroupDetailsSheet({
  visible,
  onClose,
  conversationId,
  labelFor,
  avatarFor,
  canRemoveMember,
}: GroupDetailsSheetProps) {
  const theme = useTheme();
  const { conversation } = useConversation(conversationId);
  const { members } = useMembers(conversationId);
  const insets = useSafeInsets();
  const { height: screenHeight } = useWindowDimensions();
  const { translateY, panHandlers } = useDismissableSheet({
    onClose,
    sheetHeight: screenHeight * 0.85,
    visible,
  });

  const title = conversation?.name ?? 'Conversation';
  const subtitle = `${members.length} ${members.length === 1 ? 'member' : 'members'}`;

  return (
    <TrackedModal
      modalId="group-details"
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      // Edge-to-edge on Android like the host app; the sheet pads its
      // bottom by the nav-bar inset so the last member row clears it.
      {...EDGE_TO_EDGE_MODAL}
    >
      <View style={styles.modalRoot}>
        <Pressable
          style={styles.backdrop}
          onPress={onClose}
          accessibilityLabel="Close group details"
        />

        <Animated.View
          style={[
            styles.sheet,
            {
              backgroundColor: theme.colors.background,
              borderTopLeftRadius: theme.radii.xl,
              borderTopRightRadius: theme.radii.xl,
              // Header stays below the status bar even on short screens.
              maxHeight: screenHeight - insets.top - 8,
              paddingBottom: insets.bottom,
              paddingLeft: insets.left,
              paddingRight: insets.right,
              transform: [{ translateY }],
            },
            theme.shadows.lg,
          ]}
        >
          {/* Pan handlers spread on the drag-pill region so list
              scrolling underneath isn't affected. */}
          <View {...panHandlers} style={styles.dragHandle}>
            <View style={[styles.dragPill, { backgroundColor: theme.colors.textSubtle }]} />
          </View>

          <View style={styles.headerRow}>
            <Pressable
              onPress={onClose}
              hitSlop={16}
              style={[styles.closeBtn, { backgroundColor: theme.colors.surfaceAlt }]}
              accessibilityLabel="Close"
            >
              <PoolseIcon name="close" size={18} color={theme.colors.text} />
            </Pressable>
            <Text
              style={[
                styles.headerTitle,
                { color: theme.colors.text, fontFamily: theme.fonts.display },
              ]}
            >
              Group details
            </Text>
          </View>

          <View style={styles.summary}>
            <Avatar src={null} name={title} seed={conversationId} size="lg" />
            <Text
              style={[styles.title, { color: theme.colors.text, fontFamily: theme.fonts.display }]}
              numberOfLines={1}
            >
              {title}
            </Text>
            <Text style={[styles.subtitle, { color: theme.colors.textSubtle }]}>{subtitle}</Text>
          </View>

          <View style={[styles.divider, { backgroundColor: theme.colors.border }]} />

          <View style={styles.sectionLabelRow}>
            <Text
              style={[
                styles.sectionLabel,
                { color: theme.colors.textMuted, fontFamily: theme.fonts.body },
              ]}
            >
              Members
            </Text>
          </View>

          <View style={{ flex: 1 }}>
            <MemberList
              conversationId={conversationId}
              {...(labelFor ? { labelFor } : {})}
              {...(avatarFor ? { avatarFor } : {})}
              {...(canRemoveMember ? { canRemove: canRemoveMember } : {})}
              emptyState="No members yet."
            />
          </View>
        </Animated.View>
      </View>
    </TrackedModal>
  );
}

const styles = StyleSheet.create({
  modalRoot: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
  sheet: {
    height: '85%',
    overflow: 'hidden',
  },
  dragHandle: {
    alignItems: 'center',
    paddingTop: 8,
    paddingBottom: 4,
  },
  dragPill: {
    width: 36,
    height: 4,
    borderRadius: 2,
    opacity: 0.4,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingTop: 4,
    paddingBottom: 12,
    gap: 10,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '600',
  },
  summary: {
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 16,
    gap: 8,
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 13,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
  },
  sectionLabelRow: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 6,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
});
