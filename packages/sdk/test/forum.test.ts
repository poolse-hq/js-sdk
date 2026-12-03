import { describe, expect, it } from 'vitest';
import {
  applyForumPostEvent,
  forumFilterOptions,
  forumFilterQuery,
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
    expect(forumStatusLabel('weird')).toBe('Open');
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
    // Unknown or none: the first status.
    expect(forumStatusOf('gone', statuses).key).toBe('triage');
    expect(forumStatusOf(null, statuses).key).toBe('triage');
    expect(forumStatusOf('x', []).key).toBe('open');
  });

  it('lists All first, then every status', () => {
    expect(forumFilterOptions(statuses).map((o) => o.label)).toEqual([
      'All',
      'Triage',
      'Accepted',
      'Shipped',
    ]);
    expect(forumFilterOptions(statuses, { unresolved: true }).map((o) => o.value)).toEqual([
      'all',
      'unresolved',
      'triage',
      'open',
      'shipped',
    ]);
  });

  it('falls back to All for a stored status that is gone', () => {
    expect(validForumFilter(null, statuses)).toBe('all');
    expect(validForumFilter('shipped', statuses)).toBe('shipped');
    expect(validForumFilter('done', statuses)).toBe('all');
    expect(validForumFilter('resolved', statuses)).toBe('resolved');
  });

  it('queries and matches posts', () => {
    expect(forumFilterQuery('all')).toEqual({});
    expect(forumFilterQuery('triage')).toEqual({ status: 'triage' });
    expect(forumFilterQuery('resolved')).toEqual({ resolved: true });
    const p = post('p1', { status: 'shipped' });
    expect(forumPostMatchesFilter(p, 'all', statuses)).toBe(true);
    expect(forumPostMatchesFilter(p, 'shipped', statuses)).toBe(true);
    expect(forumPostMatchesFilter(p, 'open', statuses)).toBe(false);
    expect(forumPostMatchesFilter(p, 'resolved', statuses)).toBe(true);
    expect(forumPostMatchesFilter(p, 'unresolved', statuses)).toBe(false);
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
          filter: 'triage',
          statusList: statuses,
        },
      ).map((x) => x.message_id),
    ).toEqual(['p1']);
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
