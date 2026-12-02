import { describe, expect, it } from 'vitest';
import { bodyJson, buildPoolse, jsonResponse, scriptedFetch } from './_helpers.js';

describe('thread read state (B021)', () => {
  it('markThreadRead → POST /v1/messages/:id/thread-read', async () => {
    const read = {
      root_id: 'root',
      conversation_id: 'c-1',
      last_read_message_id: 'r-2',
      last_read_at: '2026-12-02T10:00:00Z',
      unread_count: 0,
    };
    const fetchFn = scriptedFetch([jsonResponse(read), jsonResponse(read)]);
    const chat = buildPoolse(fetchFn);
    expect(await chat.messages.one('root').markThreadRead('r-2')).toEqual(read);
    await chat.messages.one('root').markThreadRead();
    expect(fetchFn.calls[0]?.url).toBe('https://chat.test/v1/messages/root/thread-read');
    expect(fetchFn.calls[0]?.method).toBe('POST');
    expect(await bodyJson(fetchFn.calls[0]!)).toEqual({ message_id: 'r-2' });
    expect(await bodyJson(fetchFn.calls[1]!)).toEqual({});
  });

  it('me.threads → GET /v1/me/threads with filters', async () => {
    const fetchFn = scriptedFetch([jsonResponse({ data: [], next_cursor: null })]);
    const chat = buildPoolse(fetchFn);
    const page = await chat.me.threads({ unread: true, limit: 20, cursor: 'abc' });
    expect(page.data).toEqual([]);
    const url = new URL(fetchFn.calls[0]!.url);
    expect(url.pathname).toBe('/v1/me/threads');
    expect(url.searchParams.get('unread')).toBe('true');
    expect(url.searchParams.get('limit')).toBe('20');
    expect(url.searchParams.get('cursor')).toBe('abc');
  });
});
