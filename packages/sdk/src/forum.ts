// Forum posts (B024 / B027): a forum channel holds posts — a title, a
// description (the post's root message), a status, an optional assignee
// and tags. Comments are the post's thread replies. The Workspace API
// serves them (`/workspace/v1/channels/:id/posts`) and sends changes live
// as `app:event` `forum:post`; these are the shared types and the pure
// helpers both UI packages (and an app's own) use, so web and phone show
// the same thing.

import type { AppEvent } from './realtime/types.js';
import type { Message, Uuid } from './types.js';

/**
 * A post's status: a key of the workspace's status list (B031). The
 * defaults are `open`, `in_progress`, `done`, `closed`; a workspace may
 * rename, reorder, add and remove them.
 */
export type ForumPostStatus = string;

/**
 * One of the workspace's post statuses (`GET /workspace/v1/forum-statuses`,
 * and `statuses` in a post list's response), in the list's order.
 */
export interface ForumStatus {
  /** Stable id (`[a-z0-9_]{1,32}`); survives renames and reorders. */
  key: string;
  label: string;
  /** `#rrggbb`, or null for the theme's colour. */
  color?: string | null;
  /** Resolved posts are shown struck through. */
  resolved: boolean;
}

/** The statuses a workspace has until an admin changes them. */
export const DEFAULT_FORUM_STATUSES: readonly ForumStatus[] = [
  { key: 'open', label: 'Open', color: null, resolved: false },
  { key: 'in_progress', label: 'In progress', color: null, resolved: false },
  { key: 'done', label: 'Done', color: null, resolved: true },
  { key: 'closed', label: 'Closed', color: null, resolved: true },
];

/** The default statuses' keys, in order. Use the workspace's list (`ForumStatus[]`) instead. */
export const FORUM_POST_STATUSES: readonly ForumPostStatus[] = DEFAULT_FORUM_STATUSES.map(
  (s) => s.key,
);

/**
 * The status a post shows: its key in `statuses`, else (no status, or one
 * the workspace removed) the first status, as the server treats it.
 */
export function forumStatusOf(
  status: ForumPostStatus | null | undefined,
  statuses: readonly ForumStatus[] = DEFAULT_FORUM_STATUSES,
): ForumStatus {
  const list = statuses.length > 0 ? statuses : DEFAULT_FORUM_STATUSES;
  return list.find((s) => s.key === status) ?? list[0]!;
}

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
  /** From its status (servers from round 3 on). */
  resolved?: boolean;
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

/**
 * The status's label in the workspace's list ("Open", "In progress"…). An
 * unknown status reads as the first one. Without `statuses`, the defaults.
 */
export function forumStatusLabel(
  status: ForumPostStatus | null | undefined,
  statuses?: readonly ForumStatus[],
): string {
  return forumStatusOf(status, statuses).label;
}

/**
 * Whether a status is resolved (the title is struck through, lists may
 * hide it): the workspace's `resolved` flag. Without `statuses`, the
 * defaults (done and closed).
 */
export function isForumPostResolved(
  status: ForumPostStatus | null | undefined,
  statuses?: readonly ForumStatus[],
): boolean {
  return forumStatusOf(status, statuses).resolved;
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
   * The list's filter (`useForumStatusFilter`), instead of `statuses`: a
   * post it no longer matches leaves the list. With `statusList`, the
   * workspace's statuses (for `resolved` / `unresolved`).
   */
  filter?: ForumStatusFilter;
  statusList?: readonly ForumStatus[];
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
  const out =
    (view.statuses && !view.statuses.includes(merged.status ?? 'open')) ||
    (view.filter !== undefined && !forumPostMatchesFilter(merged, view.filter, view.statusList));
  if (out) return posts.filter((p) => p.message_id !== merged.message_id);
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

// ── Calls and other system messages are never posts (B030) ──────────────

/**
 * Whether a live `message:new` in a forum's conversation can be a post: a
 * member's top-level text message, as the server lists them. Call records
 * (`type: "system"`, a JSON body), other system messages and comments
 * (thread replies) are not. Posts come
 * from `/posts` and `forum:post`; an app that reacts to `message:new` in a
 * forum checks this first (server contract round 3, §13).
 */
export function isForumPostMessage(
  msg: Pick<Message, 'type' | 'thread_root_id'> & { deleted_at?: string | null },
): boolean {
  return msg.type === 'text' && !msg.thread_root_id && !msg.deleted_at;
}

// ── The status filter (B031) ────────────────────────────────────────────

/**
 * A forum list's filter: `'all'`, `'resolved'`, `'unresolved'`, or one
 * status's key. What is stored per forum, per device.
 */
export type ForumStatusFilter = 'all' | 'resolved' | 'unresolved' | (string & {});

/** One choice in the filter: "All" first, then every status. */
export interface ForumFilterOption {
  value: ForumStatusFilter;
  label: string;
  /** The status, for a status's choice (its colour). */
  status?: ForumStatus;
}

/**
 * The filter's choices: "All" (the default) first, then every status of
 * the workspace in its order. `extra` adds "Unresolved" / "Resolved"
 * after "All".
 */
export function forumFilterOptions(
  statuses: readonly ForumStatus[],
  extra: { unresolved?: boolean; resolved?: boolean } = {},
): ForumFilterOption[] {
  return [
    { value: 'all', label: 'All' },
    ...(extra.unresolved ? [{ value: 'unresolved', label: 'Unresolved' } as const] : []),
    ...(extra.resolved ? [{ value: 'resolved', label: 'Resolved' } as const] : []),
    ...statuses.map((s) => ({ value: s.key, label: s.label, status: s })),
  ];
}

/**
 * The filter to use for a stored value: the value itself while the
 * workspace still has that status, else `'all'` (nothing stored, or a
 * status that was removed).
 */
export function validForumFilter(
  stored: string | null | undefined,
  statuses: readonly ForumStatus[],
): ForumStatusFilter {
  if (!stored) return 'all';
  if (stored === 'all' || stored === 'resolved' || stored === 'unresolved') return stored;
  return statuses.some((s) => s.key === stored) ? stored : 'all';
}

/** The `GET …/posts` query for a filter: `{}` for all, `{status}` or `{resolved}`. */
export function forumFilterQuery(filter: ForumStatusFilter): {
  status?: string;
  resolved?: boolean;
} {
  if (filter === 'all') return {};
  if (filter === 'resolved') return { resolved: true };
  if (filter === 'unresolved') return { resolved: false };
  return { status: filter };
}

/** Whether a post shows under a filter. */
export function forumPostMatchesFilter(
  post: Pick<ForumPostRecord, 'status' | 'resolved'>,
  filter: ForumStatusFilter,
  statuses?: readonly ForumStatus[],
): boolean {
  if (filter === 'all') return true;
  const status = forumStatusOf(post.status, statuses);
  if (filter === 'resolved' || filter === 'unresolved') {
    const resolved = statuses ? status.resolved : (post.resolved ?? status.resolved);
    return filter === 'resolved' ? resolved : !resolved;
  }
  return status.key === filter;
}

/** Where a forum's filter is stored: `poolse.forumFilter.<forum id>`. */
export function forumFilterStorageKey(forumId: string): string {
  return `poolse.forumFilter.${forumId}`;
}

/**
 * The new status list from a `workspace:updated` `{kind: "forum_statuses"}`
 * app event, or null for any other event. When `remapped` isn't empty,
 * posts changed status without a `forum:post` each: refetch open lists.
 */
export function forumStatusesFromAppEvent(
  evt: AppEvent | null | undefined,
): { statuses: ForumStatus[]; remapped: Record<string, string> } | null {
  if (!evt || evt.type !== 'workspace:updated') return null;
  const data = evt.data ?? {};
  if (data['kind'] !== 'forum_statuses' || !Array.isArray(data['statuses'])) return null;
  const statuses = (data['statuses'] as unknown[]).filter(
    (s): s is ForumStatus =>
      !!s &&
      typeof (s as ForumStatus).key === 'string' &&
      typeof (s as ForumStatus).label === 'string',
  );
  const remapped =
    data['remapped'] && typeof data['remapped'] === 'object' && !Array.isArray(data['remapped'])
      ? (data['remapped'] as Record<string, string>)
      : {};
  return { statuses: statuses.map((s) => ({ ...s, resolved: !!s.resolved })), remapped };
}
