import { describe, expect, it } from 'vitest';
import {
  applyForumPostEvent,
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
