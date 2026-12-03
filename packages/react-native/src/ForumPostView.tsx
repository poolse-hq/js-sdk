// One forum post (B024 / B027): title with its status, the description
// (the post's root message) and the comments — the post's thread
// replies, with a composer to add one. Same design as `ForumPostView` in
// @poolse/react-ui. Data comes from the app's Workspace client; status
// changes go through `onChangeStatus` (`PATCH …/posts/:message_id {status}`).

import type { ForumPostStatus, ForumStatus } from '@poolse/sdk';
import { DEFAULT_FORUM_STATUSES, forumStatusOf, isForumPostResolved } from '@poolse/sdk';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MessageRow } from './MessageRow.js';
import { ForumPostStatusChip, forumStatusColor, type ForumPost } from './MessagingPlus.js';
import { ThreadView, type ThreadViewProps } from './ThreadView.js';
import { useTheme } from './theme/PoolseTheme.js';
import { useMe } from '@poolse/react';

export interface ForumPostViewProps extends Omit<
  ThreadViewProps,
  'title' | 'rootContent' | 'placeholder' | 'emptyText'
> {
  /** The post: title, status, author, assignee, tags (names, never ids). */
  post: Pick<ForumPost, 'title' | 'authorName' | 'status' | 'assigneeName' | 'tags'>;
  /**
   * Change the status (`PATCH /workspace/v1/channels/:id/posts/:message_id`).
   * Without it the status is shown, not editable — pass it only to people
   * who may change it (the author, the assignee, channel managers).
   */
  onChangeStatus?: (status: ForumPostStatus) => void | Promise<unknown>;
  /** The workspace's statuses (`useForumStatuses`), for the label, colour and picker. Default: the four defaults. */
  statuses?: readonly ForumStatus[];
}

/** The post's title, struck through once its status is resolved, with its status (tap to change). */
export function ForumPostTitle({
  title,
  status,
  statuses,
  onChangeStatus,
}: {
  title: string;
  status?: ForumPostStatus | undefined;
  statuses?: readonly ForumStatus[] | undefined;
  onChangeStatus?: ((status: ForumPostStatus) => void | Promise<unknown>) | undefined;
}) {
  const theme = useTheme();
  const [picking, setPicking] = useState(false);
  const list = statuses && statuses.length > 0 ? statuses : DEFAULT_FORUM_STATUSES;
  const current = forumStatusOf(status, list);
  const resolved = isForumPostResolved(current.key, list);
  return (
    <View style={styles.wrap}>
      <View style={styles.head}>
        <Text
          numberOfLines={2}
          style={[
            styles.title,
            { color: resolved ? theme.colors.textSubtle : theme.colors.text },
            resolved ? styles.struck : null,
          ]}
        >
          {title}
        </Text>
        <ForumPostStatusChip
          status={current.key}
          statuses={list}
          {...(onChangeStatus ? { onPress: () => setPicking((p) => !p) } : {})}
        />
      </View>
      {picking && onChangeStatus ? (
        <View style={styles.picker} accessibilityRole="radiogroup" accessibilityLabel="Status">
          {list.map(({ key: s, label }) => {
            const on = s === current.key;
            const color = forumStatusColor(s, theme, list);
            return (
              <Pressable
                key={s}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                onPress={() => {
                  setPicking(false);
                  if (!on) void Promise.resolve(onChangeStatus(s)).catch(() => undefined);
                }}
                style={[
                  styles.option,
                  { borderColor: color, backgroundColor: on ? theme.colors.accentSoft : undefined },
                ]}
              >
                <Text style={[styles.optionText, { color }]}>{label}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

export function ForumPostView({ post, onChangeStatus, statuses, ...thread }: ForumPostViewProps) {
  const theme = useTheme();
  const { me } = useMe();
  return (
    <ThreadView
      {...thread}
      alsoSendToChannel={thread.alsoSendToChannel ?? false}
      title={
        <ForumPostTitle
          title={post.title}
          status={post.status}
          statuses={statuses}
          onChangeStatus={onChangeStatus}
        />
      }
      rootContent={
        <View style={styles.body}>
          <Text style={[styles.meta, { color: theme.colors.textSubtle }]}>
            {post.authorName}
            {post.assigneeName ? ` · Assigned to ${post.assigneeName}` : ''}
          </Text>
          {post.tags && post.tags.length > 0 ? (
            <View style={styles.tags}>
              {post.tags.map((t) => (
                <Text
                  key={t.name}
                  style={[
                    styles.tag,
                    { borderColor: t.color ?? theme.colors.border, color: theme.colors.textMuted },
                  ]}
                >
                  {t.name}
                </Text>
              ))}
            </View>
          ) : null}
          <MessageRow
            msg={thread.rootMessage}
            meId={me?.id ?? null}
            reactions
            attachments
            actions={false}
            threads={false}
            quotations={false}
            {...(thread.labelFor ? { labelFor: thread.labelFor } : {})}
            {...(thread.avatarFor ? { avatarFor: thread.avatarFor } : {})}
          />
        </View>
      }
      placeholder="Write a comment…"
      emptyText="No comments yet"
    />
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flex: 1, minWidth: 0, fontSize: 16, fontWeight: '600' },
  struck: { textDecorationLine: 'line-through' },
  picker: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  option: { paddingHorizontal: 10, paddingVertical: 4, borderWidth: 1, borderRadius: 999 },
  optionText: { fontSize: 12, fontWeight: '600' },
  body: { gap: 6, paddingHorizontal: 8, paddingVertical: 8 },
  meta: { fontSize: 12 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  tag: {
    paddingHorizontal: 8,
    paddingVertical: 1,
    borderWidth: 1,
    borderRadius: 999,
    fontSize: 11,
  },
});
