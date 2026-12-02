import { act, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { usePoolse } from '../src/provider.js';
import { useConversations } from '../src/use-conversations.js';
import { useDirectConversation } from '../src/use-direct-conversation.js';
import { jsonResponse, renderHookWithProvider } from './_helpers.js';

const dm = {
  id: 'c-dm',
  tenant_id: 't-1',
  type: 'direct',
  name: null,
  avatar_url: null,
  created_by_user_id: 'u-me',
  member_limit: null,
  custom_data: {},
  settings: {},
  last_message_at: null,
  last_message_preview: null,
  last_sequence: 0,
  unread_count: 0,
  inserted_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
};
const sent = { id: 'm-1', conversation_id: 'c-dm', body: 'Hi', sequence: 1 };

function routed(routes: Record<string, (req: Request) => Response | Promise<Response>>) {
  const calls: string[] = [];
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(
      typeof input === 'string' || input instanceof URL ? input : input.url,
      init,
    );
    const key = `${req.method} ${new URL(req.url).pathname}`;
    calls.push(key);
    const route = routes[key];
    if (!route) throw new Error(`unexpected ${key}`);
    return route(req);
  });
  return Object.assign(fn as unknown as typeof globalThis.fetch, { calls });
}

const notFound = () =>
  jsonResponse({ error: { code: 'not_found', message: 'none', doc_url: '' } }, { status: 404 });

describe('useDirectConversation (B006)', () => {
  it('is a draft until the first send creates the DM with the message', async () => {
    let body: unknown = null;
    const fetchFn = routed({
      'GET /v1/conversations/direct/ana': notFound,
      'GET /v1/conversations': () => jsonResponse({ data: [], next_cursor: null }),
      'POST /v1/conversations': async (req) => {
        body = await req.json();
        return jsonResponse({ ...dm, first_message: sent }, { status: 201 });
      },
    });
    const { result } = renderHookWithProvider(
      () => ({ dm: useDirectConversation('ana'), list: useConversations() }),
      fetchFn,
    );
    await waitFor(() => expect(result.current.dm.loading).toBe(false));
    expect(result.current.dm.isDraft).toBe(true);
    expect(fetchFn.calls).not.toContain('POST /v1/conversations');

    let message: unknown;
    await act(async () => {
      message = await result.current.dm.send({ body: 'Hi' });
    });
    expect(message).toMatchObject({ id: 'm-1' });
    expect(body).toMatchObject({ type: 'direct', first_message: { body: 'Hi' } });
    expect(result.current.dm.conversation?.id).toBe('c-dm');
    expect(result.current.dm.isDraft).toBe(false);
    await waitFor(() =>
      expect(result.current.list.conversations.map((c) => c.id)).toContain('c-dm'),
    );
  });

  it('an existing DM is used as is; sends go to it', async () => {
    const fetchFn = routed({
      'GET /v1/conversations/direct/ana': () => jsonResponse(dm),
      'POST /v1/conversations/c-dm/messages': () => jsonResponse(sent, { status: 201 }),
    });
    const { result } = renderHookWithProvider(() => useDirectConversation('ana'), fetchFn);
    await waitFor(() => expect(result.current.conversation?.id).toBe('c-dm'));
    expect(result.current.isDraft).toBe(false);
    await act(async () => {
      await result.current.send({ body: 'Hi' });
    });
    expect(fetchFn.calls).toContain('POST /v1/conversations/c-dm/messages');
    expect(fetchFn.calls).not.toContain('POST /v1/conversations');
  });

  it('the draft follows the DM the other person creates by writing first', async () => {
    const fetchFn = routed({
      'GET /v1/me': () => jsonResponse({ id: 'u-me', external_id: 'me' }),
      'GET /v1/conversations/direct/ana': notFound,
    });
    const { result } = renderHookWithProvider(
      () => ({ chat: usePoolse(), dm: useDirectConversation('ana') }),
      fetchFn,
    );
    await waitFor(() => expect(result.current.dm.isDraft).toBe(true));
    await waitFor(() => expect(result.current.chat.realtime.peekUser()).not.toBeNull());
    const user = result.current.chat.realtime.peekUser() as unknown as {
      channel: { trigger(event: string, payload: unknown): void };
    };
    // Someone else's DM is not this one.
    act(() =>
      user.channel.trigger('conversation:created', {
        ...dm,
        id: 'c-other',
        member_external_ids: ['me', 'bo'],
      }),
    );
    expect(result.current.dm.isDraft).toBe(true);
    act(() =>
      user.channel.trigger('conversation:created', { ...dm, member_external_ids: ['ana', 'me'] }),
    );
    expect(result.current.dm.conversation?.id).toBe('c-dm');
    expect(result.current.dm.isDraft).toBe(false);
  });

  it('ensure() creates the DM without a message (calls, file shares)', async () => {
    let body: unknown = null;
    const fetchFn = routed({
      'GET /v1/conversations/direct/ana': notFound,
      'POST /v1/conversations': async (req) => {
        body = await req.json();
        return jsonResponse(dm, { status: 201 });
      },
    });
    const { result } = renderHookWithProvider(() => useDirectConversation('ana'), fetchFn);
    await waitFor(() => expect(result.current.isDraft).toBe(true));
    await act(async () => {
      await result.current.ensure();
    });
    expect(body).toEqual({ type: 'direct', member_external_ids: ['ana'] });
    expect(result.current.conversation?.id).toBe('c-dm');
  });
});
