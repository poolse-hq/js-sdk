// Thread read state (B021) shared between the hooks of one client: a
// thread marked read here (useThread) or on another device (`thread:read`
// on the user channel) zeroes the root's `thread_unread_count` in every
// useMessages list showing it.

import type { Message, Poolse, ThreadReadEvent, Uuid } from '@poolse/sdk';

type ThreadReadSignal = Pick<ThreadReadEvent, 'root_id' | 'conversation_id' | 'unread_count'>;
type Listener = (evt: ThreadReadSignal) => void;

const buses = new WeakMap<Poolse, Set<Listener>>();

/** Tell this client's lists that a thread was read. */
export function emitThreadRead(chat: Poolse, evt: ThreadReadSignal): void {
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

/**
 * The root with its thread read: the count the server reports after the
 * read (`unread_count`, a read up to an older reply on another device
 * leaves the newer ones), else 0. The same message when nothing changes.
 */
export function withThreadRead(m: Message, unread?: number): Message {
  const next = typeof unread === 'number' && unread >= 0 ? unread : 0;
  if (typeof m.thread_unread_count !== 'number') return m;
  return m.thread_unread_count === next ? m : { ...m, thread_unread_count: next };
}

/**
 * Whether the user follows the root's thread (the server counts unread
 * replies only there). The root's `thread_following` when the server
 * sends it (REST, `message:new` of a root, `thread:updated`), except
 * that a reply mentioning the user makes them follow it (the server
 * counts it; `thread:updated` follows). On older servers, which omit
 * it, the server's MS19 rules as far as the root shows them: an unread
 * count already, the user wrote the root or a recent reply, or was
 * mentioned in the root or in this reply.
 */
export function followsThread(root: Message, reply: Message, meId: Uuid | null): boolean {
  if (meId && reply.mentions?.includes(meId)) return true;
  if (typeof root.thread_following === 'boolean') return root.thread_following;
  if ((root.thread_unread_count ?? 0) > 0) return true;
  if (!meId) return false;
  if (root.sender_id === meId) return true;
  if (root.mentions?.includes(meId)) return true;
  return root.thread_participants?.some((p) => p.user_id === meId) ?? false;
}

/**
 * A reply landed: one more unread in its root's thread, when the root
 * counts them (a newer server), the user follows the thread and the
 * reply isn't the user's own.
 */
export function withThreadReply(root: Message, reply: Message, meId: Uuid | null): Message {
  if (typeof root.thread_unread_count !== 'number') return root;
  if (meId && reply.sender_id === meId) return root;
  if (!followsThread(root, reply, meId)) return root;
  return {
    ...root,
    thread_unread_count: root.thread_unread_count + 1,
    // Followed through a mention in this reply.
    ...(root.thread_following === false ? { thread_following: true } : {}),
  };
}
