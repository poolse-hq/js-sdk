import { describe, expect, it, vi } from 'vitest';
import { LocalCache } from '../src/local-cache.js';
import { ScopedStorage, memoryStorage, type PoolseStorage } from '../src/storage.js';
import { MISS_RETRY_MS, UsersResource } from '../src/resources/users.js';
import type { Message } from '../src/types.js';

const msg = (id: string, conversationId: string): Message =>
  ({ id, conversation_id: conversationId, body: id, sequence: 1 }) as unknown as Message;

describe('LocalCache', () => {
  it('clear() during a flush leaves nothing of the history in storage', async () => {
    const base = memoryStorage();
    let release: (() => void) | null = null;
    const slow: PoolseStorage = {
      get: base.get,
      remove: base.remove,
      set: async (k, v) => {
        if (k.includes('messages:c-1') && !release) await new Promise<void>((r) => (release = r));
        await base.set(k, v);
      },
    };
    const scope = new ScopedStorage(slow, 'ns');
    const cache = new LocalCache(async () => scope);
    cache.setMessages('c-1', [msg('m-1', 'c-1')]);
    cache.setMessages('c-2', [msg('m-2', 'c-2')]);
    const flushing = cache.flush();
    await vi.waitFor(() => expect(release).not.toBeNull());

    const clearing = cache.clear().then(() => scope.clear());
    release!();
    await Promise.all([flushing, clearing]);
    expect(base.size).toBe(0);
  });

  it('deletes a dropped conversation from storage too, across restarts', async () => {
    const base = memoryStorage();
    const scope = () => Promise.resolve(new ScopedStorage(base, 'ns'));
    const first = new LocalCache(scope, { conversations: 2 });
    first.setMessages('a', [msg('1', 'a')]);
    first.setMessages('b', [msg('2', 'b')]);
    await first.flush();

    const second = new LocalCache(scope, { conversations: 2 });
    second.setMessages('c', [msg('3', 'c')]);
    await second.flush();
    const s = await scope();
    expect(await s.getJson('messages:a')).toBeNull();
    expect(await s.getJson('messages:b')).not.toBeNull();
    expect(await s.getJson('messages:c')).not.toBeNull();
  });
});

describe('UsersResource', () => {
  it('an answer from before invalidate() does not overwrite the newer profile', async () => {
    const answers: Array<(p: { displayName: string }) => void> = [];
    const users = new UsersResource({
      userResolver: () => new Promise((r) => answers.push(r)),
    } as never);
    const old = users.get('ana');
    users.invalidate('ana');
    const fresh = users.get('ana');
    await vi.waitFor(() => expect(answers).toHaveLength(2));
    answers[1]!({ displayName: 'Ana New' });
    await fresh;
    answers[0]!({ displayName: 'Ana Old' });
    await old;
    expect(users.peek('ana')).toEqual({ displayName: 'Ana New' });
  });

  it('retries a resolver miss later, so someone who just joined gets their name', async () => {
    vi.useFakeTimers();
    try {
      let known = false;
      const resolver = vi.fn(async () => (known ? { displayName: 'Nova' } : null));
      const users = new UsersResource({ userResolver: resolver } as never);
      const seen = vi.fn();
      users.subscribe('nova', () => {
        seen();
        void users.get('nova');
      });
      expect(await users.get('nova')).toBeNull();
      expect(users.peek('nova')).toBeNull();

      await vi.advanceTimersByTimeAsync(MISS_RETRY_MS[0]);
      expect(resolver).toHaveBeenCalledTimes(2);
      expect(users.peek('nova')).toBeNull();

      known = true;
      await vi.advanceTimersByTimeAsync(MISS_RETRY_MS[1]);
      expect(resolver).toHaveBeenCalledTimes(3);
      expect(users.peek('nova')).toEqual({ displayName: 'Nova' });

      await vi.advanceTimersByTimeAsync(MISS_RETRY_MS[2] * 2);
      expect(resolver).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it('stops retrying a miss after the last delay', async () => {
    vi.useFakeTimers();
    try {
      const resolver = vi.fn(async () => null);
      const users = new UsersResource({ userResolver: resolver } as never);
      users.subscribe('ghost', () => void users.get('ghost'));
      await users.get('ghost');
      const total = MISS_RETRY_MS.reduce((a, b) => a + b, 0);
      await vi.advanceTimersByTimeAsync(total * 3);
      expect(resolver).toHaveBeenCalledTimes(1 + MISS_RETRY_MS.length);
      expect(users.peek('ghost')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('a thrown resolver error is retried like a miss', async () => {
    vi.useFakeTimers();
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      let fail = true;
      const resolver = vi.fn(async () => {
        if (fail) throw new Error('directory not ready');
        return { displayName: 'Ana' };
      });
      const users = new UsersResource({ userResolver: resolver } as never);
      users.subscribe('ana', () => void users.get('ana'));
      expect(await users.get('ana')).toBeNull();
      fail = false;
      await vi.advanceTimersByTimeAsync(MISS_RETRY_MS[0]);
      expect(users.peek('ana')).toEqual({ displayName: 'Ana' });
    } finally {
      err.mockRestore();
      vi.useRealTimers();
    }
  });
});
