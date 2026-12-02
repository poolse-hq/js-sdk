import { describe, expect, it } from 'vitest';
import type { Message } from '@poolse/sdk';
import { withThreadRead, withThreadReply } from '../src/thread-read.js';

const ME = 'u-me';

function m(over: Partial<Message>): Message {
  return {
    id: 'root',
    conversation_id: 'c-1',
    sender_id: 'u-2',
    body: 'hi',
    mentions: [],
    thread_root_id: null,
    reply_to_id: null,
    thread_unread_count: 0,
    ...over,
  } as Message;
}

const reply = (over: Partial<Message> = {}) =>
  m({ id: 'r1', thread_root_id: 'root', reply_to_id: 'root', sender_id: 'u-3', ...over });

describe('thread badge (SDK-3)', () => {
  it('counts a reply only in a followed thread', () => {
    // Someone else's thread the user never wrote or was mentioned in.
    expect(withThreadReply(m({}), reply(), ME).thread_unread_count).toBe(0);
    // The server says so.
    expect(withThreadReply(m({ thread_following: true }), reply(), ME).thread_unread_count).toBe(1);
    expect(
      withThreadReply(m({ sender_id: ME, thread_following: false }), reply(), ME)
        .thread_unread_count,
    ).toBe(0);
    // Inferred: own root, a reply of theirs, a mention, unread already.
    expect(withThreadReply(m({ sender_id: ME }), reply(), ME).thread_unread_count).toBe(1);
    expect(
      withThreadReply(m({ thread_participants: [{ user_id: ME, external_id: null }] }), reply(), ME)
        .thread_unread_count,
    ).toBe(1);
    expect(withThreadReply(m({}), reply({ mentions: [ME] }), ME).thread_unread_count).toBe(1);
    expect(withThreadReply(m({ thread_unread_count: 2 }), reply(), ME).thread_unread_count).toBe(3);
    // Never the user's own reply; nothing on an older server.
    expect(
      withThreadReply(m({ sender_id: ME }), reply({ sender_id: ME }), ME).thread_unread_count,
    ).toBe(0);
    const old = m({ sender_id: ME });
    delete old.thread_unread_count;
    expect(withThreadReply(old, reply(), ME)).toBe(old);
  });

  it('thread_following from the server wins, except a reply that mentions the user', () => {
    const notFollowing = m({ sender_id: ME, thread_following: false });
    expect(withThreadReply(notFollowing, reply(), ME)).toBe(notFollowing);
    const mentioned = withThreadReply(notFollowing, reply({ mentions: [ME] }), ME);
    expect(mentioned.thread_unread_count).toBe(1);
    expect(mentioned.thread_following).toBe(true);
  });

  it("a thread:read takes the server's unread_count when it carries one", () => {
    expect(withThreadRead(m({ thread_unread_count: 3 }), 1).thread_unread_count).toBe(1);
    expect(withThreadRead(m({ thread_unread_count: 3 })).thread_unread_count).toBe(0);
    const zero = m({ thread_unread_count: 0 });
    expect(withThreadRead(zero, 0)).toBe(zero);
  });
});
