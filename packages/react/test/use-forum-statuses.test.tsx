import { act, waitFor } from '@testing-library/react';
import { Poolse, type AppEvent, type ForumStatus } from '@poolse/sdk';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useForumStatuses, useForumStatusFilter } from '../src/use-forum-statuses.js';
import { renderHookWithProvider, scriptedFetch } from './_helpers.js';

const statuses: ForumStatus[] = [
  { key: 'triage', label: 'Triage', resolved: false },
  { key: 'shipped', label: 'Shipped', resolved: true },
];

afterEach(() => vi.restoreAllMocks());

describe('useForumStatuses (B031)', () => {
  it('loads the list and follows workspace:updated forum_statuses', async () => {
    const handlers: Array<(evt: AppEvent) => void> = [];
    vi.spyOn(Poolse.prototype, 'onAppEvent').mockImplementation((fn) => {
      handlers.push(fn);
      return () => undefined;
    });
    const onRemapped = vi.fn();
    const { result } = renderHookWithProvider(
      () => useForumStatuses({ load: async () => statuses, onRemapped }),
      scriptedFetch([]),
    );
    expect(result.current.statuses.map((s) => s.key)).toEqual([
      'open',
      'in_progress',
      'done',
      'closed',
    ]);
    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(result.current.statuses.map((s) => s.label)).toEqual(['Triage', 'Shipped']);
    act(() => {
      for (const h of handlers)
        h({
          type: 'workspace:updated',
          data: {
            kind: 'forum_statuses',
            statuses: [statuses[1]],
            remapped: { triage: 'shipped' },
          },
        });
    });
    expect(result.current.statuses.map((s) => s.key)).toEqual(['shipped']);
    expect(onRemapped).toHaveBeenCalledWith({ triage: 'shipped' });
  });
});

describe('useForumStatusFilter (B031)', () => {
  it('starts on All, remembers the choice per forum, drops a removed status', async () => {
    const saved = new Map<string, string>();
    const storage = {
      get: async (k: string) => saved.get(k) ?? null,
      set: (k: string, v: string) => void saved.set(k, v),
    };
    const { result, rerender } = renderHookWithProvider(
      ({ id, list }: { id: string; list: ForumStatus[] }) =>
        useForumStatusFilter(id, list, { storage }),
      scriptedFetch([]),
      { initialProps: { id: 'f1', list: statuses } },
    );
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(result.current.filter).toBe('all');
    expect(result.current.options.map((o) => o.label)).toEqual(['All', 'Triage', 'Shipped']);
    act(() => result.current.setFilter('shipped'));
    expect(result.current.filter).toBe('shipped');
    expect(result.current.query).toEqual({ status: 'shipped' });
    expect(result.current.matches({ status: 'triage' })).toBe(false);
    expect(saved.get('poolse.forumFilter.f1')).toBe('shipped');

    // Another forum: its own choice (none: All).
    rerender({ id: 'f2', list: statuses });
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(result.current.filter).toBe('all');
    // Back: remembered; once the status is removed, All.
    rerender({ id: 'f1', list: statuses });
    await waitFor(() => expect(result.current.filter).toBe('shipped'));
    rerender({ id: 'f1', list: [statuses[0]!] });
    expect(result.current.filter).toBe('all');
  });
});
