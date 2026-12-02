// Thread read state (B021) shared between the hooks of one client: a
// thread marked read here (useThread) or on another device (`thread:read`
// on the user channel) zeroes the root's `thread_unread_count` in every
// useMessages list showing it.

import type { Message, Poolse, ThreadReadEvent, Uuid } from '@poolse/sdk';

type Listener = (evt: Pick<ThreadReadEvent, 'root_id' | 'conversation_id'>) => void;

const buses = new WeakMap<Poolse, Set<Listener>>();

/** Tell this client's lists that a thread was read. */
export function emitThreadRead(
  chat: Poolse,
  evt: Pick<ThreadReadEvent, 'root_id' | 'conversation_id'>,
): void {
  for (const fn of buses.get(chat) ?? []) fn(evt);
}

/**
 * Follow threads read on this client and, once the user is known, on
 * the user's other devices.
 */
export function onThreadRead(chat: Poolse, meId: Uuid | null, fn: Listener): () => void {
  let set = buses.get(chat);
  if (!set) {
    set = new Set();
    buses.set(chat, set);
  }
  set.add(fn);
  const offRemote = meId ? chat.realtime.user(meId).onThreadRead(fn) : null;
  return () => {
    set.delete(fn);
    offRemote?.();
  };
}

/** The root with its thread read (unread 0); the same message when nothing changes. */
export function withThreadRead(m: Message): Message {
  return m.thread_unread_count ? { ...m, thread_unread_count: 0 } : m;
}

/**
 * A reply landed: one more unread in its root's thread, when the root
 * counts them (a followed thread on a newer server) and the reply isn't
 * the user's own.
 */
export function withThreadReply(root: Message, reply: Message, meId: Uuid | null): Message {
  if (typeof root.thread_unread_count !== 'number') return root;
  if (meId && reply.sender_id === meId) return root;
  return { ...root, thread_unread_count: root.thread_unread_count + 1 };
}
