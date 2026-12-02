import { describe, expect, it } from 'vitest';
import { bodyJson, buildPoolse, jsonResponse, scriptedFetch } from './_helpers.js';

const dm = {
  id: 'c-dm',
  tenant_id: 't-1',
  type: 'direct' as const,
  name: null,
  avatar_url: null,
  created_by_user_id: 'u-1',
  member_limit: null,
  custom_data: {},
  settings: {},
  last_message_at: null,
  last_sequence: 0,
  inserted_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
};
const sent = { id: 'm-1', conversation_id: 'c-dm', body: 'Hi', sequence: 1 };
const notFound = () =>
  jsonResponse(
    { error: { code: 'not_found', message: 'No such conversation', doc_url: '' } },
    { status: 404 },
  );

describe('direct conversations created on the first message (B006)', () => {
  it('findDirect → the DM, or null on 404 without creating one', async () => {
    const fetchFn = scriptedFetch([jsonResponse(dm), notFound()]);
    const chat = buildPoolse(fetchFn);
    expect((await chat.conversations.findDirect('ana'))?.id).toBe('c-dm');
    expect(await chat.conversations.findDirect('bo b')).toBeNull();
    expect(fetchFn.calls[0]?.url).toBe('https://chat.test/v1/conversations/direct/ana');
    expect(fetchFn.calls[1]?.url).toBe('https://chat.test/v1/conversations/direct/bo%20b');
    expect(fetchFn.calls.every((c) => c.method === 'GET')).toBe(true);
  });

  it('createDirect with a message → one POST with first_message', async () => {
    const fetchFn = scriptedFetch([jsonResponse({ ...dm, first_message: sent }, { status: 201 })]);
    const chat = buildPoolse(fetchFn);
    const res = await chat.conversations.createDirect('ana', { body: 'Hi' });
    expect(res.conversation.id).toBe('c-dm');
    expect(res.conversation).not.toHaveProperty('first_message');
    expect(res.message?.id).toBe('m-1');
    const body = (await bodyJson(fetchFn.calls[0]!)) as { first_message: { id?: unknown } };
    expect(body).toMatchObject({
      type: 'direct',
      member_external_ids: ['ana'],
      first_message: { body: 'Hi' },
    });
    expect(typeof body.first_message.id).toBe('string');
    expect(fetchFn.calls).toHaveLength(1);
  });

  it('createDirect on an older server sends the message after the create', async () => {
    const fetchFn = scriptedFetch([
      jsonResponse(dm, { status: 201 }),
      jsonResponse(sent, { status: 201 }),
    ]);
    const chat = buildPoolse(fetchFn);
    const res = await chat.conversations.createDirect('ana', { body: 'Hi', id: 'fixed' });
    expect(res.message?.id).toBe('m-1');
    expect(fetchFn.calls[1]?.url).toBe('https://chat.test/v1/conversations/c-dm/messages');
    expect(await bodyJson(fetchFn.calls[1]!)).toMatchObject({ id: 'fixed', body: 'Hi' });
  });

  it('createDirect without a message just creates the DM', async () => {
    const fetchFn = scriptedFetch([jsonResponse(dm, { status: 201 })]);
    const chat = buildPoolse(fetchFn);
    const res = await chat.conversations.createDirect('ana');
    expect(res).toEqual({ conversation: dm, message: null });
    expect(await bodyJson(fetchFn.calls[0]!)).toEqual({
      type: 'direct',
      member_external_ids: ['ana'],
    });
  });
});
