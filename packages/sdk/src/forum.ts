// Forum posts (B024 / B027): a forum channel holds posts — a title, a
// description (the post's root message), a status, an optional assignee
// and tags. Comments are the post's thread replies. The Workspace API
// serves them (`/workspace/v1/channels/:id/posts`) and sends changes live
// as `app:event` `forum:post`; these are the shared types and the pure
// helpers both UI packages (and an app's own) use, so web and phone show
// the same thing.

import type { AppEvent } from './realtime/types.js';
import type { Uuid } from './types.js';

/** `open` (default) · `in_progress` · `done` · `closed`. Done and closed are resolved. */
export type ForumPostStatus = 'open' | 'in_progress' | 'done' | 'closed';

/** Every status, in the order a picker shows them. */
export const FORUM_POST_STATUSES: readonly ForumPostStatus[] = [
  'open',
  'in_progress',
  'done',
  'closed',
];

/** A post as the Workspace API returns it. */
export interface ForumPostRecord {
  /** The post's root message (its id is the post's id). */
  message_id: Uuid;
  channel_id: Uuid;
  conversation_id: Uuid;
  /** Null for posts made before titles (a plain message to the forum). */
  title: string | null;
  /** The first 200 characters of the description. */
  snippet?: string | null;
  status: ForumPostStatus;
  assignee_member_id?: Uuid | null;
  tags?: Uuid[];
  sender_member_id?: Uuid | null;
  created_at?: string;
  last_activity_at?: string;
  /** Comments (thread replies). */
  reply_count?: number;
  status_changed_at?: string | null;
  status_changed_by_member_id?: Uuid | null;
}

/** `app:event` `forum:post`. */
export interface ForumPostEvent {
  action: 'created' | 'updated';
  channel_id: Uuid;
  conversation_id: Uuid;
  post: ForumPostRecord;
}

/** "Open", "In progress", "Done", "Closed". An unknown status reads as open. */
export function forumStatusLabel(status: ForumPostStatus | string | null | undefined): string {
  switch (status) {
    case 'in_progress':
      return 'In progress';
    case 'done':
      return 'Done';
    case 'closed':
      return 'Closed';
    default:
      return 'Open';
  }
}

/** Done or closed: the title is struck through, and lists may hide it. */
export function isForumPostResolved(status: ForumPostStatus | string | null | undefined): boolean {
  return status === 'done' || status === 'closed';
}

/**
 * The title to show: the post's title, else (an older post) the first
 * line of its snippet, else "Untitled post".
 */
export function forumPostTitle(post: Pick<ForumPostRecord, 'title' | 'snippet'>): string {
  const title = post.title?.trim();
  if (title) return title;
  const first = post.snippet?.split('\n').find((l) => l.trim() !== '');
  return first?.trim() || 'Untitled post';
}

/** The `forum:post` event in an app event, or null for anything else. */
export function forumPostFromAppEvent(evt: AppEvent | null | undefined): ForumPostEvent | null {
  if (!evt || evt.type !== 'forum:post') return null;
  const data = evt.data as Partial<ForumPostEvent> | undefined;
  if (!data?.post || typeof data.post.message_id !== 'string') return null;
  if (data.action !== 'created' && data.action !== 'updated') return null;
  return data as ForumPostEvent;
}

/** How the list an event is applied to is shown (`applyForumPostEvent`). */
export interface ForumPostListView {
  /** The statuses the list shows (its filter); a post moved out of them leaves the list. Default: all. */
  statuses?: readonly ForumPostStatus[];
  /**
   * The list's order: `activity` (newest `last_activity_at` first) or
   * `newest` (newest `created_at` first). Default: none — an update stays
   * in place and a new post goes first.
   */
  sort?: 'activity' | 'newest';
}

const timeOf = (iso: string | null | undefined): number => {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isNaN(t) ? 0 : t;
};

/**
 * A post list with a `forum:post` applied: an update replaces the post
 * in place, a new post goes first. Posts of another channel are ignored.
 * With `view`, the list keeps its filter and order: a post whose status
 * left `statuses` is dropped (one that entered them is added), and
 * `sort` re-sorts after the change.
 */
export function applyForumPostEvent<P extends ForumPostRecord>(
  posts: readonly P[],
  evt: ForumPostEvent,
  channelId: Uuid,
  view: ForumPostListView = {},
): P[] {
  if (evt.channel_id !== channelId) return [...posts];
  const i = posts.findIndex((p) => p.message_id === evt.post.message_id);
  const merged = (i === -1 ? evt.post : { ...posts[i]!, ...evt.post }) as P;
  if (view.statuses && !view.statuses.includes(merged.status ?? 'open')) {
    return posts.filter((p) => p.message_id !== merged.message_id);
  }
  let next: P[];
  if (i === -1) next = [merged, ...posts];
  else {
    next = [...posts];
    next[i] = merged;
  }
  if (view.sort === 'activity') {
    next.sort((a, b) => timeOf(b.last_activity_at) - timeOf(a.last_activity_at));
  } else if (view.sort === 'newest') {
    next.sort((a, b) => timeOf(b.created_at) - timeOf(a.created_at));
  }
  return next;
}
