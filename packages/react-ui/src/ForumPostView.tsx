// One forum post (B024 / B027): title with its status, the description
// (the post's root message) and the comments — the post's thread
// replies, with a composer to add one. Same design as `ForumPostView` in
// @poolse/react-native. Data comes from the app's Workspace client
// (`GET /workspace/v1/channels/:id/posts/:message_id`); status changes go
// through `onChangeStatus` (`PATCH …/posts/:message_id {status}`).
//
//     <ForumPostView
//       conversationId={channel.conversation_id}
//       rootMessage={root}
//       post={{ ...post, title: forumPostTitle(post), authorName, replyCount: post.reply_count }}
//       onChangeStatus={(status) => workspace.patchPost(channelId, post.message_id, { status })}
//       onClose={close}
//     />

import type { ForumPostStatus, ForumStatus, Message } from '@poolse/sdk';
import { DEFAULT_FORUM_STATUSES, forumStatusOf, isForumPostResolved } from '@poolse/sdk';
import { useMe } from '@poolse/react';
import { useState } from 'react';
import { MessageBubble } from './MessageBubble.js';
import { ForumPostStatusChip, forumStatusChipProps, type ForumPost } from './MessagingPlus.js';
import { ThreadView, type ThreadViewProps } from './ThreadView.js';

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

/** The post's title, struck through once its status is resolved, with its status. */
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
  const [busy, setBusy] = useState(false);
  const resolved = isForumPostResolved(status, statuses);
  const list = statuses && statuses.length > 0 ? statuses : DEFAULT_FORUM_STATUSES;
  const current = forumStatusOf(status, list);
  const chip = forumStatusChipProps(current.key, list);
  return (
    <span className="poolse-forum__heading">
      <span
        className={`poolse-forum__heading-title${resolved ? ' poolse-forum__heading-title--resolved' : ''}`}
      >
        {title}
      </span>
      {onChangeStatus ? (
        <select
          className={`${chip.className} poolse-forum__status-select`}
          style={chip.style}
          aria-label="Status"
          value={current.key}
          disabled={busy}
          onChange={(e) => {
            const next = e.target.value as ForumPostStatus;
            setBusy(true);
            void Promise.resolve(onChangeStatus(next))
              .catch(() => undefined)
              .finally(() => setBusy(false));
          }}
        >
          {/* A status the list doesn't have (removed, or set elsewhere): shown as itself. */}
          {list.some((s) => s.key === current.key) ? null : (
            <option key={current.key} value={current.key} disabled>
              {current.label}
            </option>
          )}
          {list.map((s) => (
            <option key={s.key} value={s.key}>
              {s.label}
            </option>
          ))}
        </select>
      ) : (
        <ForumPostStatusChip status={status} statuses={list} />
      )}
    </span>
  );
}

export function ForumPostView({ post, onChangeStatus, statuses, ...thread }: ForumPostViewProps) {
  const { me } = useMe();
  const root = thread.rootMessage as Message;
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
        <div className="poolse-forum__body">
          <div className="poolse-forum__meta">
            {post.authorName}
            {post.assigneeName ? ` · Assigned to ${post.assigneeName}` : ''}
          </div>
          {post.tags && post.tags.length > 0 && (
            <div className="poolse-forum__tags">
              {post.tags.map((t) => (
                <span
                  key={t.name}
                  className="poolse-forum__tag"
                  style={t.color ? { borderColor: t.color } : undefined}
                >
                  {t.name}
                </span>
              ))}
            </div>
          )}
          <MessageBubble message={root} currentUserId={me?.id ?? null} />
        </div>
      }
      placeholder="Write a comment…"
      emptyText="No comments yet"
    />
  );
}
