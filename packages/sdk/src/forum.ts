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
 * The status a post shows. No status: the first of `statuses`, as the
 * server treats a post without one. A key that isn't in the list (a status
 * removed since, a newer server's, a typo from an integration) is shown as
 * itself — its key made readable as the label, no colour, not resolved —
 * rather than as some other status. Never throws.
 */
export function forumStatusOf(
  status: ForumPostStatus | null | undefined,
  statuses: readonly ForumStatus[] = DEFAULT_FORUM_STATUSES,
): ForumStatus {
  const list = Array.isArray(statuses) && statuses.length > 0 ? statuses : DEFAULT_FORUM_STATUSES;
  if (typeof status !== 'string' || status.trim() === '') return list[0]!;
  return list.find((s) => s.key === status) ?? unknownForumStatus(status);
}

/** Whether `status` is one of `statuses` (the defaults without a list). */
export function isKnownForumStatus(
  status: ForumPostStatus | null | undefined,
  statuses: readonly ForumStatus[] = DEFAULT_FORUM_STATUSES,
): boolean {
  const list = statuses.length > 0 ? statuses : DEFAULT_FORUM_STATUSES;
  return typeof status === 'string' && list.some((s) => s.key === status);
}

// "waiting_on_customer" -> "Waiting on customer".
function unknownForumStatus(key: string): ForumStatus {
  const words = key.replace(/[_-]+/g, ' ').trim();
  const label = words ? words.charAt(0).toUpperCase() + words.slice(1) : key;
  return { key, label, color: null, resolved: false };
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
 * The status's label in the workspace's list ("Open", "In progress"…). No
 * status reads as the first one; an unknown key as itself, made readable.
 * Without `statuses`, the defaults.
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
 * defaults (done and closed). An unknown key is not resolved; use
 * `isForumPostRecordResolved` to fall back to the post's own `resolved`.
 */
export function isForumPostResolved(
  status: ForumPostStatus | null | undefined,
  statuses?: readonly ForumStatus[],
): boolean {
  return forumStatusOf(status, statuses).resolved;
}

/**
 * Whether a post is resolved: its status's flag in the workspace's list,
 * or (a key the list doesn't have) the `resolved` the server sent with it.
 */
export function isForumPostRecordResolved(
  post: { status?: ForumPostStatus | null | undefined; resolved?: boolean | null | undefined },
  statuses?: readonly ForumStatus[],
): boolean {
  if (isKnownForumStatus(post.status, statuses)) return isForumPostResolved(post.status, statuses);
  if (post.status == null || post.status === '') return isForumPostResolved(null, statuses);
  return !!post.resolved;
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
    (view.statuses && !view.statuses.includes(forumStatusOf(merged.status, view.statusList).key)) ||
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
 * A forum list's filter. A tagged value, never a bare string: a status may
 * be keyed `all`, `resolved` or `unresolved` (the server makes keys from
 * labels), and that status must not be mistaken for the filter word.
 */
export type ForumStatusFilter =
  | { kind: 'all' }
  | { kind: 'resolved' }
  | { kind: 'unresolved' }
  | { kind: 'status'; key: ForumPostStatus };

/** The "All" filter (the default). */
export const FORUM_FILTER_ALL: ForumStatusFilter = Object.freeze({ kind: 'all' as const });

/** The filter for one status. */
export function forumStatusFilter(key: ForumPostStatus): ForumStatusFilter {
  return { kind: 'status', key };
}

/**
 * A filter as one string — `all`, `resolved`, `unresolved` or
 * `status:<key>` — for storage, React keys and comparing. Status keys are
 * `[a-z0-9_]`, so the `status:` prefix can't be mistaken for anything.
 */
export function forumFilterId(filter: ForumStatusFilter): string {
  return filter.kind === 'status' ? `status:${filter.key}` : filter.kind;
}

/** Whether two filters are the same choice. */
export function forumFiltersEqual(a: ForumStatusFilter, b: ForumStatusFilter): boolean {
  return forumFilterId(a) === forumFilterId(b);
}

/** One choice in the filter: "All" first, then every status. */
export interface ForumFilterOption {
  value: ForumStatusFilter;
  /** `forumFilterId(value)`: a stable key for the choice. */
  id: string;
  label: string;
  /** The status, for a status's choice (its colour). */
  status?: ForumStatus;
}

/**
 * The filter's choices: "All" (the default) first, then every status of
 * the workspace in its order. `extra` adds "Unresolved" / "Resolved"
 * after "All". A status keyed like a filter word is still its own choice.
 */
export function forumFilterOptions(
  statuses: readonly ForumStatus[],
  extra: { unresolved?: boolean; resolved?: boolean } = {},
): ForumFilterOption[] {
  const out: ForumFilterOption[] = [{ value: FORUM_FILTER_ALL, id: 'all', label: 'All' }];
  if (extra.unresolved)
    out.push({ value: { kind: 'unresolved' }, id: 'unresolved', label: 'Unresolved' });
  if (extra.resolved) out.push({ value: { kind: 'resolved' }, id: 'resolved', label: 'Resolved' });
  const seen = new Set<string>();
  for (const s of statuses) {
    if (!s || typeof s.key !== 'string' || seen.has(s.key)) continue;
    seen.add(s.key);
    const value = forumStatusFilter(s.key);
    out.push({ value, id: forumFilterId(value), label: s.label, status: s });
  }
  return out;
}

/**
 * A stored filter (`forumFilterId`'s string, or a filter) read back, or
 * null for nothing or garbage. A bare key without `status:` — stored
 * before filters were tagged — is a status, unless it is a filter word.
 */
export function parseForumFilter(
  stored: string | ForumStatusFilter | null | undefined,
): ForumStatusFilter | null {
  if (!stored) return null;
  if (typeof stored === 'object') {
    if (stored.kind === 'status')
      return typeof stored.key === 'string' && stored.key ? stored : null;
    return stored.kind === 'all' || stored.kind === 'resolved' || stored.kind === 'unresolved'
      ? stored
      : null;
  }
  if (typeof stored !== 'string') return null;
  if (stored.startsWith('status:')) {
    const key = stored.slice('status:'.length);
    return key ? forumStatusFilter(key) : null;
  }
  if (stored === 'all' || stored === 'resolved' || stored === 'unresolved') return { kind: stored };
  return forumStatusFilter(stored);
}

/**
 * The filter to use for a stored value: the value itself while the
 * workspace still has that status, else All (nothing stored, garbage, or
 * a status that was removed).
 */
export function validForumFilter(
  stored: string | ForumStatusFilter | null | undefined,
  statuses: readonly ForumStatus[],
): ForumStatusFilter {
  const f = parseForumFilter(stored);
  if (!f) return FORUM_FILTER_ALL;
  if (f.kind !== 'status') return f;
  return statuses.some((s) => s.key === f.key) ? f : FORUM_FILTER_ALL;
}

/** The `GET …/posts` query for a filter: `{}` for all, `{status}` or `{resolved}`. */
export function forumFilterQuery(filter: ForumStatusFilter): {
  status?: string;
  resolved?: boolean;
} {
  switch (filter.kind) {
    case 'resolved':
      return { resolved: true };
    case 'unresolved':
      return { resolved: false };
    case 'status':
      return { status: filter.key };
    default:
      return {};
  }
}

/** Whether a post shows under a filter. */
export function forumPostMatchesFilter(
  post: Pick<ForumPostRecord, 'status' | 'resolved'>,
  filter: ForumStatusFilter,
  statuses?: readonly ForumStatus[],
): boolean {
  switch (filter.kind) {
    case 'resolved':
    case 'unresolved': {
      // The list's flag when the status is in it (newer than the post's,
      // after an admin flipped it); else what the server said.
      const known = statuses && isKnownForumStatus(post.status, statuses);
      const resolved = known
        ? isForumPostResolved(post.status, statuses)
        : (post.resolved ?? isForumPostRecordResolved(post, statuses));
      return filter.kind === 'resolved' ? resolved : !resolved;
    }
    case 'status':
      return forumStatusOf(post.status, statuses).key === filter.key;
    default:
      return true;
  }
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
