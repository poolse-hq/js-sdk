import { describe, expect, it } from 'vitest';
import {
  applyForumPostEvent,
  FORUM_FILTER_ALL,
  forumFilterId,
  forumFilterOptions,
  forumFilterQuery,
  forumStatusFilter,
  isForumPostRecordResolved,
  parseForumFilter,
  forumPostMatchesFilter,
  forumStatusesFromAppEvent,
  forumStatusOf,
  isForumPostMessage,
  validForumFilter,
  type ForumStatus,
  forumPostFromAppEvent,
  forumPostTitle,
  forumStatusLabel,
  isForumPostResolved,
  type ForumPostRecord,
} from '../src/forum.js';

const post = (id: string, over: Partial<ForumPostRecord> = {}): ForumPostRecord => ({
  message_id: id,
  channel_id: 'ch-1',
  conversation_id: 'c-1',
  title: `Post ${id}`,
  status: 'open',
  ...over,
});

describe('forum posts (B024 / B027)', () => {
  it('labels statuses and knows which are resolved', () => {
    expect(forumStatusLabel('in_progress')).toBe('In progress');
    expect(forumStatusLabel('done')).toBe('Done');
    expect(forumStatusLabel('weird')).toBe('Weird');
    expect(forumStatusLabel(null)).toBe('Open');
    expect(isForumPostResolved('done')).toBe(true);
    expect(isForumPostResolved('closed')).toBe(true);
    expect(isForumPostResolved('in_progress')).toBe(false);
  });

  it('titles older posts from their snippet', () => {
    expect(forumPostTitle({ title: ' Paste fails ', snippet: 'x' })).toBe('Paste fails');
    expect(forumPostTitle({ title: null, snippet: '\nFirst line\nsecond' })).toBe('First line');
    expect(forumPostTitle({ title: null, snippet: null })).toBe('Untitled post');
  });

  it('reads forum:post and applies it to a list', () => {
    const evt = forumPostFromAppEvent({
      type: 'forum:post',
      data: {
        action: 'updated',
        channel_id: 'ch-1',
        conversation_id: 'c-1',
        post: post('p2', { status: 'done' }),
      },
    })!;
    expect(evt.action).toBe('updated');
    expect(forumPostFromAppEvent({ type: 'member:updated', data: {} })).toBeNull();

    const list = [post('p1'), post('p2')];
    expect(applyForumPostEvent(list, evt, 'ch-1').map((p) => p.status)).toEqual(['open', 'done']);
    expect(applyForumPostEvent(list, evt, 'ch-9')).toEqual(list);
    const created = { ...evt, action: 'created' as const, post: post('p3') };
    expect(applyForumPostEvent(list, created, 'ch-1').map((p) => p.message_id)).toEqual([
      'p3',
      'p1',
      'p2',
    ]);
  });

  it("keeps a list's filter and order (view)", () => {
    const list = [
      post('p1', { last_activity_at: '2026-12-02T10:00:00Z', created_at: '2026-12-01T00:00:00Z' }),
      post('p2', { last_activity_at: '2026-12-02T09:00:00Z', created_at: '2026-12-01T01:00:00Z' }),
    ];
    const open = ['open', 'in_progress'] as const;
    const at = (p: ForumPostRecord, action: 'created' | 'updated' = 'updated') =>
      ({ action, channel_id: 'ch-1', conversation_id: 'c-1', post: p }) as const;
    // Resolved: out of the open list, into the resolved one.
    const done = at(post('p1', { status: 'done' }));
    expect(
      applyForumPostEvent(list, done, 'ch-1', { statuses: open }).map((p) => p.message_id),
    ).toEqual(['p2']);
    expect(
      applyForumPostEvent<ForumPostRecord>([], done, 'ch-1', { statuses: ['done', 'closed'] }).map(
        (p) => p.message_id,
      ),
    ).toEqual(['p1']);
    // A comment moved p2's activity up: first by activity, in place by creation.
    const bumped = at({ ...list[1]!, last_activity_at: '2026-12-02T11:00:00Z' });
    expect(
      applyForumPostEvent(list, bumped, 'ch-1', { sort: 'activity' }).map((p) => p.message_id),
    ).toEqual(['p2', 'p1']);
    expect(
      applyForumPostEvent(list, bumped, 'ch-1', { sort: 'newest' }).map((p) => p.message_id),
    ).toEqual(['p2', 'p1']);
    expect(applyForumPostEvent(list, bumped, 'ch-1').map((p) => p.message_id)).toEqual([
      'p1',
      'p2',
    ]);
  });
});

describe('forum statuses per workspace (B031)', () => {
  const statuses: ForumStatus[] = [
    { key: 'triage', label: 'Triage', color: '#f59e0b', resolved: false },
    { key: 'open', label: 'Accepted', resolved: false },
    { key: 'shipped', label: 'Shipped', resolved: true },
  ];

  it("labels and resolves from the workspace's list", () => {
    expect(forumStatusLabel('open', statuses)).toBe('Accepted');
    expect(isForumPostResolved('shipped', statuses)).toBe(true);
    expect(isForumPostResolved('done', statuses)).toBe(false);
    // None: the first status.
    expect(forumStatusOf(null, statuses).key).toBe('triage');
    expect(forumStatusOf('', statuses).key).toBe('triage');
    // Unknown: shown as itself, not as another status.
    expect(forumStatusOf('waiting_on_customer', statuses)).toEqual({
      key: 'waiting_on_customer',
      label: 'Waiting on customer',
      color: null,
      resolved: false,
    });
    expect(forumStatusLabel('gone', statuses)).toBe('Gone');
    expect(forumStatusOf('x', []).key).toBe('x');
    expect(forumStatusOf(null, []).key).toBe('open');
    // The post's own flag for a key the list doesn't have.
    expect(isForumPostRecordResolved({ status: 'archived', resolved: true }, statuses)).toBe(true);
    expect(isForumPostRecordResolved({ status: 'archived' }, statuses)).toBe(false);
    expect(isForumPostRecordResolved({ status: 'shipped', resolved: false }, statuses)).toBe(true);
  });

  it('lists All first, then every status', () => {
    expect(forumFilterOptions(statuses).map((o) => o.label)).toEqual([
      'All',
      'Triage',
      'Accepted',
      'Shipped',
    ]);
    expect(forumFilterOptions(statuses, { unresolved: true }).map((o) => o.id)).toEqual([
      'all',
      'unresolved',
      'status:triage',
      'status:open',
      'status:shipped',
    ]);
  });

  it('falls back to All for a stored status that is gone', () => {
    expect(validForumFilter(null, statuses)).toEqual(FORUM_FILTER_ALL);
    expect(validForumFilter('status:shipped', statuses)).toEqual(forumStatusFilter('shipped'));
    expect(validForumFilter('status:done', statuses)).toEqual(FORUM_FILTER_ALL);
    expect(validForumFilter('resolved', statuses)).toEqual({ kind: 'resolved' });
    // A bare key from before filters were tagged.
    expect(validForumFilter('shipped', statuses)).toEqual(forumStatusFilter('shipped'));
    expect(parseForumFilter('status:')).toBeNull();
    expect(parseForumFilter({ kind: 'bogus' } as never)).toBeNull();
  });

  it('queries and matches posts', () => {
    expect(forumFilterQuery(FORUM_FILTER_ALL)).toEqual({});
    expect(forumFilterQuery(forumStatusFilter('triage'))).toEqual({ status: 'triage' });
    expect(forumFilterQuery({ kind: 'resolved' })).toEqual({ resolved: true });
    const p = post('p1', { status: 'shipped' });
    expect(forumPostMatchesFilter(p, FORUM_FILTER_ALL, statuses)).toBe(true);
    expect(forumPostMatchesFilter(p, forumStatusFilter('shipped'), statuses)).toBe(true);
    expect(forumPostMatchesFilter(p, forumStatusFilter('open'), statuses)).toBe(false);
    expect(forumPostMatchesFilter(p, { kind: 'resolved' }, statuses)).toBe(true);
    expect(forumPostMatchesFilter(p, { kind: 'unresolved' }, statuses)).toBe(false);
    // An unknown key matches only its own filter; resolved from the post.
    const odd = post('p9', { status: 'archived', resolved: true });
    expect(forumPostMatchesFilter(odd, forumStatusFilter('archived'), statuses)).toBe(true);
    expect(forumPostMatchesFilter(odd, forumStatusFilter('triage'), statuses)).toBe(false);
    expect(forumPostMatchesFilter(odd, { kind: 'resolved' }, statuses)).toBe(true);
    // A post moved out of the filter leaves the list.
    const evt = {
      action: 'updated' as const,
      channel_id: 'ch-1',
      conversation_id: 'c-1',
      post: post('p2', { status: 'shipped' }),
    };
    expect(
      applyForumPostEvent(
        [post('p1', { status: 'triage' }), post('p2', { status: 'triage' })],
        evt,
        'ch-1',
        {
          filter: forumStatusFilter('triage'),
          statusList: statuses,
        },
      ).map((x) => x.message_id),
    ).toEqual(['p1']);
  });

  it('never takes a status keyed like a filter word for the filter (K1)', () => {
    const tricky: ForumStatus[] = [
      { key: 'open', label: 'Open', resolved: false },
      { key: 'resolved', label: 'Resolved', resolved: true },
      { key: 'all', label: 'All', resolved: false },
      { key: 'unresolved', label: 'Unresolved', resolved: false },
    ];
    const opts = forumFilterOptions(tricky, { resolved: true, unresolved: true });
    const ids = opts.map((o) => o.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual([
      'all',
      'unresolved',
      'resolved',
      'status:open',
      'status:resolved',
      'status:all',
      'status:unresolved',
    ]);
    const statusResolved = opts.find((o) => o.id === 'status:resolved')!.value;
    expect(forumFilterQuery(statusResolved)).toEqual({ status: 'resolved' });
    expect(forumFilterQuery(opts.find((o) => o.id === 'status:all')!.value)).toEqual({
      status: 'all',
    });
    // Stored and read back, it stays the status.
    expect(validForumFilter(forumFilterId(statusResolved), tricky)).toEqual(
      forumStatusFilter('resolved'),
    );
    // A post in "unresolved" (an unresolved status) under the status filter vs the word.
    const p = post('p1', { status: 'unresolved' });
    expect(forumPostMatchesFilter(p, forumStatusFilter('unresolved'), tricky)).toBe(true);
    expect(forumPostMatchesFilter(p, forumStatusFilter('resolved'), tricky)).toBe(false);
    expect(forumPostMatchesFilter(p, { kind: 'unresolved' }, tricky)).toBe(true);
  });

  it('reads workspace:updated forum_statuses', () => {
    const r = forumStatusesFromAppEvent({
      type: 'workspace:updated',
      data: { kind: 'forum_statuses', statuses, remapped: { done: 'shipped' } },
    });
    expect(r?.statuses.map((s) => s.key)).toEqual(['triage', 'open', 'shipped']);
    expect(r?.remapped).toEqual({ done: 'shipped' });
    expect(
      forumStatusesFromAppEvent({ type: 'workspace:updated', data: { kind: 'features' } }),
    ).toBeNull();
  });
});

describe('calls are never forum posts (B030)', () => {
  it("takes only members' top-level messages", () => {
    expect(isForumPostMessage({ type: 'text', thread_root_id: null })).toBe(true);
    expect(isForumPostMessage({ type: 'system', thread_root_id: null })).toBe(false);
    expect(isForumPostMessage({ type: 'text', thread_root_id: 'r1' })).toBe(false);
    expect(isForumPostMessage({ type: 'text', thread_root_id: null, deleted_at: 'x' })).toBe(false);
  });
});
