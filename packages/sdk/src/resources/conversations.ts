import { ApiError } from '../errors.js';
import type { RestClient } from '../rest-client.js';
import { safeUuid } from '../uuid.js';
import { ConversationMessages } from './messages.js';
import type {
  Conversation,
  ConversationCreateRequest,
  ConversationList,
  ConversationListOptions,
  ConversationUpdateRequest,
  MemberRole,
  Membership,
  MembershipList,
  Message,
  MessageCreateRequest,
  OwnMembership,
  OwnMembershipUpdateRequest,
  Uuid,
} from '../types.js';

/**
 * The caller's own membership of one conversation —
 * `/v1/conversations/:id/membership`: how that conversation notifies
 * them.
 */
export class OwnMembershipHandle {
  constructor(
    private readonly client: RestClient,
    public readonly conversationId: Uuid,
  ) {}

  /** GET — 404 (`ApiError`) when the caller isn't a member. */
  get(signal?: AbortSignal): Promise<OwnMembership> {
    return this.client.request<OwnMembership>({
      method: 'GET',
      path: `/v1/conversations/${this.conversationId}/membership`,
      ...(signal ? { signal } : {}),
    });
  }

  /**
   * PATCH — set `notify` (`all` | `mentions` | `none`, or null to
   * follow the user's default) and/or `muted_until` (ISO date-time, or
   * null to unmute).
   *
   * ```ts
   * await chat.conversations.one(id).membership.update({ notify: 'mentions' });
   * ```
   */
  update(attrs: OwnMembershipUpdateRequest, signal?: AbortSignal): Promise<OwnMembership> {
    return this.client.request<OwnMembership>({
      method: 'PATCH',
      path: `/v1/conversations/${this.conversationId}/membership`,
      body: attrs,
      ...(signal ? { signal } : {}),
    });
  }
}

/** Optional knobs accepted by every member-add call. */
export interface AddMemberOptions {
  /** Membership role — defaults to `"member"` server-side. */
  role?: MemberRole;
  /** AbortSignal for caller-driven cancellation. */
  signal?: AbortSignal;
}

/** Wraps a single conversation by id — used as the entry point for sub-resources. */
export class ConversationHandle {
  /**
   * Message ops scoped to this conversation: `list`, `send`, `markRead`,
   * `markUnread`.
   */
  public readonly messages: ConversationMessages;

  /** The caller's own membership: per-conversation notify level and mute. */
  public readonly membership: OwnMembershipHandle;

  constructor(
    private readonly client: RestClient,
    public readonly id: Uuid,
  ) {
    this.messages = new ConversationMessages(this.client, this.id);
    this.membership = new OwnMembershipHandle(this.client, this.id);
  }

  show(signal?: AbortSignal): Promise<Conversation> {
    return this.client.request<Conversation>({
      method: 'GET',
      path: `/v1/conversations/${this.id}`,
      ...(signal ? { signal } : {}),
    });
  }

  /** Shortcut for `messages.markUnread`: `messageId` and later count as unread. */
  markUnread(messageId: Uuid, signal?: AbortSignal): Promise<void> {
    return this.messages.markUnread(messageId, signal);
  }

  update(attrs: ConversationUpdateRequest, signal?: AbortSignal): Promise<Conversation> {
    return this.client.request<Conversation>({
      method: 'PATCH',
      path: `/v1/conversations/${this.id}`,
      body: attrs,
      ...(signal ? { signal } : {}),
    });
  }

  // ── members ────────────────────────────────────────────────────────────

  listMembers(signal?: AbortSignal): Promise<MembershipList> {
    return this.client.request<MembershipList>({
      method: 'GET',
      path: `/v1/conversations/${this.id}/members`,
      ...(signal ? { signal } : {}),
    });
  }

  /**
   * Add multiple users to this conversation in one round-trip.
   *
   * `externalIds` are the stable customer-side identifiers you passed
   * to `POST /v1/users` when creating each user — the server resolves
   * them to internal user_ids and creates one membership row per id.
   *
   * Requires `:manage_members` on this conversation (owner or admin).
   *
   * ```ts
   * await chat.conversations.one(convId).addMembers(['alice', 'bob']);
   * ```
   */
  addMembers(externalIds: string[], opts: AddMemberOptions = {}): Promise<MembershipList> {
    return this.client.request<MembershipList>({
      method: 'POST',
      path: `/v1/conversations/${this.id}/members`,
      body: {
        external_ids: externalIds,
        ...(opts.role !== undefined ? { role: opts.role } : {}),
      },
      ...(opts.signal ? { signal: opts.signal } : {}),
    });
  }

  /**
   * Add a single user. Convenience wrapper around {@link addMembers}
   * that unwraps the returned list to the single membership row.
   *
   * ```ts
   * const m = await chat.conversations.one(convId).addMember('alice');
   * ```
   */
  async addMember(externalId: string, opts: AddMemberOptions = {}): Promise<Membership> {
    const list = await this.addMembers([externalId], opts);
    const row = list.data[0];
    if (!row) {
      // Server should always return one membership per external_id;
      // empty data here means a contract violation, not a missing user
      // (the latter surfaces as a 422 user_not_found error).
      throw new Error('Poolse: addMember succeeded but server returned no membership row.');
    }
    return row;
  }

  removeMember(userId: Uuid, signal?: AbortSignal): Promise<void> {
    return this.client.request<void>({
      method: 'DELETE',
      path: `/v1/conversations/${this.id}/members/${userId}`,
      ...(signal ? { signal } : {}),
    });
  }
}

/** Top-level `/v1/conversations` collection. */
export class ConversationsResource {
  constructor(private readonly client: RestClient) {}

  /**
   * One page of the caller's conversations, most recently active first.
   * Pass the previous page's `next_cursor` as `cursor` for the next one;
   * `next_cursor` is null on the last page.
   *
   * ```ts
   * const first = await chat.conversations.list({ limit: 50 });
   * const second = first.next_cursor
   *   ? await chat.conversations.list({ cursor: first.next_cursor })
   *   : null;
   * ```
   *
   * `list(signal)` (no options) still works.
   */
  list(signal?: AbortSignal): Promise<ConversationList>;
  list(opts?: ConversationListOptions, signal?: AbortSignal): Promise<ConversationList>;
  list(
    optsOrSignal?: ConversationListOptions | AbortSignal,
    maybeSignal?: AbortSignal,
  ): Promise<ConversationList> {
    const signal = isAbortSignal(optsOrSignal) ? optsOrSignal : maybeSignal;
    const opts = isAbortSignal(optsOrSignal) ? {} : (optsOrSignal ?? {});
    return this.client.request<ConversationList>({
      method: 'GET',
      path: '/v1/conversations',
      query: {
        ...(opts.cursor ? { cursor: opts.cursor } : {}),
        ...(opts.limit !== undefined ? { limit: opts.limit } : {}),
      },
      ...(signal ? { signal } : {}),
    });
  }

  /**
   * Every conversation, page by page (`limit` per request), as an async
   * iterator. Stops after the page whose `next_cursor` is null — or the
   * first page, on a server that doesn't page the list.
   *
   * ```ts
   * for await (const conv of chat.conversations.listAll()) console.log(conv.name);
   * ```
   */
  async *listAll(
    opts: { limit?: number; signal?: AbortSignal } = {},
  ): AsyncGenerator<Conversation, void, undefined> {
    let cursor: string | null = null;
    for (;;) {
      const page: ConversationList = await this.list(
        {
          ...(cursor ? { cursor } : {}),
          ...(opts.limit !== undefined ? { limit: opts.limit } : {}),
        },
        opts.signal,
      );
      yield* page.data;
      // Guard against a server echoing the same cursor forever.
      if (!page.next_cursor || page.next_cursor === cursor) return;
      cursor = page.next_cursor;
    }
  }

  create(attrs: ConversationCreateRequest, signal?: AbortSignal): Promise<Conversation> {
    return this.client.request<Conversation>({
      method: 'POST',
      path: '/v1/conversations',
      body: attrs,
      ...(signal ? { signal } : {}),
    });
  }

  /**
   * The caller's direct conversation with `externalId`, or `null` when
   * there is none — nothing is created (B006). Open a DM view with this;
   * on `null` show a local draft and create the DM on the first send with
   * `createDirect`. `null` too on a server without this route (404).
   */
  async findDirect(externalId: string, signal?: AbortSignal): Promise<Conversation | null> {
    try {
      return await this.client.request<Conversation>({
        method: 'GET',
        path: `/v1/conversations/direct/${encodeURIComponent(externalId)}`,
        ...(signal ? { signal } : {}),
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) return null;
      throw err;
    }
  }

  /**
   * Create (or find — the server keeps one DM per pair) the direct
   * conversation with `externalId`. With `firstMessage` the DM is made
   * and the message sent in one request, so the other person never gets
   * an empty chat; a refused send leaves no DM behind (B006). Without it
   * (a call or a file share started from a draft) the DM is just created.
   *
   * On a server that predates `first_message` the message is sent right
   * after the create instead.
   *
   * ```ts
   * const dm = await chat.conversations.findDirect('ana');
   * // …user types in a draft view, then:
   * const { conversation, message } = await chat.conversations.createDirect('ana', { body: 'Hi!' });
   * ```
   */
  async createDirect(
    externalId: string,
    firstMessage?: MessageCreateRequest,
    signal?: AbortSignal,
  ): Promise<{ conversation: Conversation; message: Message | null }> {
    const first: MessageCreateRequest | undefined = firstMessage
      ? firstMessage.id !== undefined
        ? firstMessage
        : { ...firstMessage, id: safeUuid() }
      : undefined;
    const res = await this.client.request<Conversation & { first_message?: Message | null }>({
      method: 'POST',
      path: '/v1/conversations',
      body: {
        type: 'direct',
        member_external_ids: [externalId],
        ...(first ? { first_message: first } : {}),
      },
      ...(signal ? { signal } : {}),
    });
    const { first_message: sent, ...conversation } = res;
    if (!first) return { conversation, message: null };
    if (sent) return { conversation, message: sent };
    const message = await this.one(conversation.id).messages.send(first, signal);
    return { conversation, message };
  }

  /** Returns a handle for further operations on a single conversation. */
  one(id: Uuid): ConversationHandle {
    return new ConversationHandle(this.client, id);
  }
}

function isAbortSignal(value: unknown): value is AbortSignal {
  return (
    typeof value === 'object' &&
    value !== null &&
    'aborted' in value &&
    typeof (value as { addEventListener?: unknown }).addEventListener === 'function'
  );
}
