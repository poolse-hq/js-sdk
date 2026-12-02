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

import type { ForumPostStatus, Message } from '@poolse/sdk';
import { FORUM_POST_STATUSES, forumStatusLabel, isForumPostResolved } from '@poolse/sdk';
import { useMe } from '@poolse/react';
import { useState } from 'react';
import { MessageBubble } from './MessageBubble.js';
import { ForumPostStatusChip, type ForumPost } from './MessagingPlus.js';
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
}

/** The post's title, struck through once done or closed, with its status. */
export function ForumPostTitle({
  title,
  status,
  onChangeStatus,
}: {
  title: string;
  status?: ForumPostStatus | undefined;
  onChangeStatus?: ((status: ForumPostStatus) => void | Promise<unknown>) | undefined;
}) {
  const [busy, setBusy] = useState(false);
  const resolved = isForumPostResolved(status);
  return (
    <span className="poolse-forum__heading">
      <span
        className={`poolse-forum__heading-title${resolved ? ' poolse-forum__heading-title--resolved' : ''}`}
      >
        {title}
      </span>
      {onChangeStatus ? (
        <select
          className={`poolse-forum__status poolse-forum__status--${status ?? 'open'} poolse-forum__status-select`}
          aria-label="Status"
          value={status ?? 'open'}
          disabled={busy}
          onChange={(e) => {
            const next = e.target.value as ForumPostStatus;
            setBusy(true);
            void Promise.resolve(onChangeStatus(next))
              .catch(() => undefined)
              .finally(() => setBusy(false));
          }}
        >
          {FORUM_POST_STATUSES.map((s) => (
            <option key={s} value={s}>
              {forumStatusLabel(s)}
            </option>
          ))}
        </select>
      ) : (
        <ForumPostStatusChip status={status} />
      )}
    </span>
  );
}

export function ForumPostView({ post, onChangeStatus, ...thread }: ForumPostViewProps) {
  const { me } = useMe();
  const root = thread.rootMessage as Message;
  return (
    <ThreadView
      {...thread}
      alsoSendToChannel={thread.alsoSendToChannel ?? false}
      title={
        <ForumPostTitle title={post.title} status={post.status} onChangeStatus={onChangeStatus} />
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
