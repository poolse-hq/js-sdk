import { fireEvent, render, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Message } from '@poolse/sdk';
import { ForumPostList, ForumPostView, ForumStatusFilter } from '../src/index.js';
import { forumFilterOptions, type ForumStatus } from '@poolse/sdk';
import { me, msg } from './_fixtures.js';
import { jsonResponse, renderWithProvider, routedFetch } from './_helpers.js';

describe('forum posts (B024 / B027)', () => {
  it('ForumPostList shows the status and strikes done posts through', () => {
    const { container, getByText } = render(
      <ForumPostList
        posts={[
          {
            messageId: 'p1',
            title: 'Paste does nothing',
            authorName: 'Ana',
            replyCount: 2,
            lastActivityAt: new Date().toISOString(),
            status: 'in_progress',
            snippet: 'Copy an image, paste…',
            assigneeName: 'Bo',
          },
          {
            messageId: 'p2',
            title: 'Emoji bar overflows',
            authorName: 'Ana',
            replyCount: 0,
            lastActivityAt: new Date().toISOString(),
            status: 'done',
          },
        ]}
      />,
    );
    expect(getByText('In progress')).toBeTruthy();
    expect(getByText('Done')).toBeTruthy();
    expect(container.textContent).toContain('Assigned to Bo');
    expect(container.textContent).toContain('2 comments');
    const posts = container.querySelectorAll('.poolse-forum__post');
    expect(posts[0]!.classList.contains('poolse-forum__post--resolved')).toBe(false);
    expect(posts[1]!.classList.contains('poolse-forum__post--resolved')).toBe(true);
  });

  it('ForumPostView: title with status, description, comments as thread replies', async () => {
    const root = msg(1, 'u-2', { body: 'Steps: copy, paste' }) as unknown as Message;
    const fetchFn = routedFetch({
      'GET /v1/me': () => jsonResponse(me),
      'GET /v1/messages/m1/replies': () =>
        jsonResponse({
          data: [msg(2, 'u-2', { body: 'Same here', thread_root_id: 'm1', reply_to_id: 'm1' })],
        }),
      'POST /v1/messages/m1/thread-read': () =>
        jsonResponse({
          root_id: 'm1',
          conversation_id: 'c-1',
          last_read_message_id: 'm2',
          last_read_at: null,
          unread_count: 0,
        }),
      'GET /v1/messages/m1/follow': () => jsonResponse({ following: true }),
    });
    const onChangeStatus = vi.fn();
    const { container, getByLabelText, getByPlaceholderText } = renderWithProvider(
      <ForumPostView
        conversationId="c-1"
        rootMessage={root}
        follow={false}
        post={{ title: 'Paste does nothing', authorName: 'Ana', status: 'open' }}
        onChangeStatus={onChangeStatus}
      />,
      fetchFn,
    );
    expect(container.querySelector('.poolse-thread__title')?.textContent).toContain(
      'Paste does nothing',
    );
    expect(container.textContent).toContain('Steps: copy, paste');
    await waitFor(() => expect(container.textContent).toContain('Same here'));
    expect(getByPlaceholderText('Write a comment…')).toBeTruthy();

    fireEvent.change(getByLabelText('Status'), { target: { value: 'done' } });
    expect(onChangeStatus).toHaveBeenCalledWith('done');
  });

  it('a done post reads struck through in its view', async () => {
    const root = msg(1) as unknown as Message;
    const { container } = renderWithProvider(
      <ForumPostView
        conversationId="c-1"
        rootMessage={root}
        follow={false}
        markThreadRead={false}
        post={{ title: 'Old bug', authorName: 'Ana', status: 'closed' }}
      />,
      routedFetch({
        'GET /v1/me': () => jsonResponse(me),
        'GET /v1/messages/m1/replies': () => jsonResponse({ data: [] }),
      }),
    );
    expect(container.querySelector('.poolse-forum__heading-title--resolved')?.textContent).toBe(
      'Old bug',
    );
    expect(container.textContent).toContain('Closed');
    await waitFor(() => expect(container.textContent).toContain('No comments yet'));
  });
});

describe('forum statuses per workspace (B031)', () => {
  const statuses: ForumStatus[] = [
    { key: 'triage', label: 'Triage', color: '#aa5500', resolved: false },
    { key: 'shipped', label: 'Shipped', resolved: true },
  ];

  it("ForumPostList labels and strikes through from the workspace's list", () => {
    const { container, getByText } = render(
      <ForumPostList
        statuses={statuses}
        posts={[
          {
            messageId: 'p1',
            title: 'A',
            authorName: 'Ana',
            replyCount: 0,
            lastActivityAt: new Date().toISOString(),
            status: 'shipped',
          },
        ]}
      />,
    );
    expect(getByText('Shipped')).toBeTruthy();
    expect(container.querySelector('.poolse-forum__post--resolved')).toBeTruthy();
  });

  it('ForumStatusFilter shows All first and reports a pick', () => {
    const onChange = vi.fn();
    const { getAllByRole } = render(
      <ForumStatusFilter
        options={forumFilterOptions(statuses)}
        value={{ kind: 'all' }}
        onChange={onChange}
      />,
    );
    const chips = getAllByRole('radio');
    expect(chips.map((c) => c.textContent)).toEqual(['All', 'Triage', 'Shipped']);
    expect(chips[0]!.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(chips[2]!);
    expect(onChange).toHaveBeenCalledWith({ kind: 'status', key: 'shipped' });
  });

  it('ForumStatusFilter: a status keyed "resolved" is its own chip (K1)', () => {
    const list: ForumStatus[] = [
      { key: 'open', label: 'Open', resolved: false },
      { key: 'resolved', label: 'Resolved', resolved: true },
    ];
    const { getAllByRole } = render(
      <ForumStatusFilter
        options={forumFilterOptions(list, { resolved: true })}
        value={{ kind: 'status', key: 'resolved' }}
        onChange={() => undefined}
      />,
    );
    const checked = getAllByRole('radio').map((c) => c.getAttribute('aria-checked'));
    expect(checked).toEqual(['false', 'false', 'false', 'true']);
  });

  it('shows an unknown status as itself, struck through from the post', () => {
    const { getByText, container } = render(
      <ForumPostList
        statuses={statuses}
        posts={[
          {
            messageId: 'p1',
            title: 'A',
            authorName: 'Ana',
            replyCount: 0,
            lastActivityAt: new Date().toISOString(),
            status: 'won_t_fix',
            resolved: true,
          },
        ]}
      />,
    );
    expect(getByText('Won t fix')).toBeTruthy();
    expect(container.querySelector('.poolse-forum__post--resolved')).toBeTruthy();
  });
});
