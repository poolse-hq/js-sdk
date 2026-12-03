// Forum statuses per workspace (B031, server contract round 3 §14): the
// workspace's ordered status list, kept live, and a forum list's status
// filter — "All" first and the default, then every status — remembered
// per forum on this device. Web and React Native use the same hooks; only
// the storage differs (localStorage on the web by default, the app's own
// on a phone).

import {
  DEFAULT_FORUM_STATUSES,
  forumFilterId,
  forumFilterOptions,
  forumFilterQuery,
  forumFilterStorageKey,
  forumPostMatchesFilter,
  forumStatusesFromAppEvent,
  parseForumFilter,
  validForumFilter,
  type ForumFilterOption,
  type ForumPostRecord,
  type ForumStatus,
  type ForumStatusFilter,
} from '@poolse/sdk';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePoolse } from './provider.js';

export interface UseForumStatusesOptions {
  /**
   * Fetch the list — the app's Workspace client:
   * `GET /workspace/v1/forum-statuses` → `statuses`. A post list's
   * response carries `statuses` too; pass them as `initial`.
   */
  load?: () => Promise<readonly ForumStatus[]>;
  /** A list the app already has, shown until the first load lands. */
  initial?: readonly ForumStatus[] | null;
  /**
   * An admin changed the list and removed statuses: posts moved to other
   * statuses without a `forum:post` each. Refetch open post lists.
   */
  onRemapped?: (remapped: Record<string, string>) => void;
}

export interface UseForumStatusesState {
  /** The workspace's statuses in order; the defaults until loaded. */
  statuses: readonly ForumStatus[];
  /** Whether `statuses` came from the server (a load, `initial` or an event). */
  loaded: boolean;
  refresh: () => Promise<void>;
}

/**
 * The workspace's forum statuses, replaced on `workspace:updated`
 * `{kind: "forum_statuses"}` and loaded again after a reconnect.
 *
 *     const { statuses } = useForumStatuses({ load: () => workspace.forumStatuses() });
 */
export function useForumStatuses({
  load,
  initial = null,
  onRemapped,
}: UseForumStatusesOptions = {}): UseForumStatusesState {
  const chat = usePoolse();
  const [list, setList] = useState<readonly ForumStatus[] | null>(
    initial && initial.length > 0 ? initial : null,
  );
  const loadRef = useRef(load);
  loadRef.current = load;
  const remappedRef = useRef(onRemapped);
  remappedRef.current = onRemapped;
  const gen = useRef(0);
  const mounted = useRef(true);

  // A list the app got later (a post list's `statuses`) replaces ours.
  useEffect(() => {
    if (initial && initial.length > 0) setList(initial);
  }, [initial]);

  const refresh = useCallback(async () => {
    const fetch = loadRef.current;
    if (!fetch) return;
    const mine = ++gen.current;
    try {
      const next = await fetch();
      if (mounted.current && mine === gen.current && next.length > 0) setList(next);
    } catch {
      // Keep what we have (the defaults at worst).
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    void refresh();
    const offEvent = chat.onAppEvent((evt) => {
      const change = forumStatusesFromAppEvent(evt);
      if (!change || change.statuses.length === 0) return;
      gen.current += 1;
      setList(change.statuses);
      if (Object.keys(change.remapped).length > 0) remappedRef.current?.(change.remapped);
    });
    let wasConnected = chat.realtime.getStatus() === 'connected';
    let connectedBefore = wasConnected;
    const offStatus = chat.realtime.onStatus((status) => {
      const reconnected = status === 'connected' && !wasConnected && connectedBefore;
      wasConnected = status === 'connected';
      connectedBefore ||= wasConnected;
      if (reconnected) void refresh();
    });
    return () => {
      mounted.current = false;
      offEvent();
      offStatus();
    };
  }, [chat, refresh]);

  return { statuses: list ?? DEFAULT_FORUM_STATUSES, loaded: list !== null, refresh };
}

/**
 * Where a forum's filter is remembered — localStorage, AsyncStorage, MMKV
 * or anything with these two calls (each may return a promise). The same
 * shape as `DraftStorage`'s `get` / `set`, so an app can pass that.
 */
export interface ForumFilterStorage {
  get: (key: string) => string | null | undefined | Promise<string | null | undefined>;
  set: (key: string, value: string) => void | Promise<void>;
}

// Without storage: kept for this session only.
const memory = new Map<string, string>();
const memoryStorage: ForumFilterStorage = {
  get: (key) => memory.get(key) ?? null,
  set: (key, value) => void memory.set(key, value),
};

/** localStorage on the web (when it works), else this session's memory. */
function defaultStorage(): ForumFilterStorage {
  try {
    const ls = (globalThis as { localStorage?: Storage }).localStorage;
    if (ls && typeof ls.getItem === 'function') {
      return {
        get: (key) => {
          try {
            return ls.getItem(key);
          } catch {
            return memory.get(key) ?? null;
          }
        },
        set: (key, value) => {
          try {
            ls.setItem(key, value);
          } catch {
            memory.set(key, value);
          }
        },
      };
    }
  } catch {
    // No localStorage here (React Native, a locked-down browser).
  }
  return memoryStorage;
}

export interface UseForumStatusFilterOptions {
  /** Where the choice is kept, per forum. Default: localStorage on the web, memory elsewhere. */
  storage?: ForumFilterStorage | null;
  /** Also offer "Unresolved" / "Resolved" after "All". */
  extra?: { unresolved?: boolean; resolved?: boolean };
}

export interface UseForumStatusFilterState {
  /**
   * The filter in use: All (`{kind: 'all'}`) by default and when the
   * stored status is gone. The same object while the choice doesn't
   * change, so it can be an effect's dependency.
   */
  filter: ForumStatusFilter;
  /** `forumFilterId(filter)`: `all`, `resolved`, `unresolved` or `status:<key>`. */
  filterId: string;
  /** Choose a filter; remembered for this forum. */
  setFilter: (filter: ForumStatusFilter) => void;
  /** "All", then every status, for a chip row or a menu. */
  options: ForumFilterOption[];
  /** The `GET …/posts` query for the filter: `{}`, `{status}` or `{resolved}`. Stable like `filter`. */
  query: { status?: string; resolved?: boolean };
  /** Whether a post shows under the filter (for live `forum:post` updates). */
  matches: (post: Pick<ForumPostRecord, 'status' | 'resolved'>) => boolean;
  /**
   * The stored choice has been read. Fetch the list once this is true, so
   * a remembered filter doesn't load "All" first.
   */
  ready: boolean;
}

/**
 * A forum list's status filter: "All" first and selected by default, then
 * each of the workspace's statuses; the choice is remembered per forum
 * (stored as `forumFilterId`, e.g. `status:triage`, so renames and
 * reorders keep it; a removed status falls back to "All"). A status keyed
 * `all`, `resolved` or `unresolved` is still that status, never the
 * filter word.
 *
 *     const { statuses } = useForumStatuses({ load });
 *     const f = useForumStatusFilter(channelId, statuses, { storage });
 *     <ForumStatusFilter options={f.options} value={f.filter} onChange={f.setFilter} />
 *     useEffect(() => { if (f.ready) loadPosts(f.query); }, [f.ready, f.query]);
 */
export function useForumStatusFilter(
  forumId: string | null | undefined,
  statuses: readonly ForumStatus[] | null | undefined,
  { storage, extra }: UseForumStatusFilterOptions = {},
): UseForumStatusFilterState {
  const store = useMemo(() => storage ?? defaultStorage(), [storage]);
  // The raw stored value for this forum; checked against the list below.
  const [stored, setStored] = useState<{ forumId: string | null; value: string | null }>({
    forumId: null,
    value: null,
  });
  const [ready, setReady] = useState(false);
  const id = forumId ?? null;

  useEffect(() => {
    setReady(false);
    if (!id) {
      setStored({ forumId: null, value: null });
      setReady(true);
      return;
    }
    let live = true;
    const done = (value: string | null | undefined) => {
      if (!live) return;
      setStored({ forumId: id, value: value ?? null });
      setReady(true);
    };
    try {
      const got = store.get(forumFilterStorageKey(id));
      if (got && typeof (got as Promise<unknown>).then === 'function') {
        (got as Promise<string | null | undefined>).then(done, () => done(null));
      } else done(got as string | null | undefined);
    } catch {
      done(null);
    }
    return () => {
      live = false;
    };
  }, [id, store]);

  const list = statuses && statuses.length > 0 ? statuses : null;
  const raw = stored.forumId === id ? stored.value : null;
  // Until the list is known, a stored status is trusted; then it must be in it.
  const filterId = forumFilterId(
    list ? validForumFilter(raw, list) : (parseForumFilter(raw) ?? { kind: 'all' }),
  );
  // One object per choice, so `filter` and `query` keep their identity.
  const filter = useMemo<ForumStatusFilter>(
    () => parseForumFilter(filterId) ?? { kind: 'all' },
    [filterId],
  );

  const setFilter = useCallback(
    (next: ForumStatusFilter) => {
      const value = forumFilterId(next);
      setStored({ forumId: id, value });
      if (!id) return;
      try {
        void Promise.resolve(store.set(forumFilterStorageKey(id), value)).catch(() => undefined);
      } catch {
        // Not remembered; still applied.
      }
    },
    [id, store],
  );

  const effective = list ?? DEFAULT_FORUM_STATUSES;
  const options = useMemo(
    () => forumFilterOptions(effective, extra ?? {}),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [effective, extra?.unresolved, extra?.resolved],
  );
  const query = useMemo(() => forumFilterQuery(filter), [filter]);
  const matches = useCallback(
    (post: Pick<ForumPostRecord, 'status' | 'resolved'>) =>
      forumPostMatchesFilter(post, filter, effective),
    [filter, effective],
  );

  return {
    filter,
    filterId,
    setFilter,
    options,
    query,
    matches,
    ready: ready && stored.forumId === id,
  };
}
