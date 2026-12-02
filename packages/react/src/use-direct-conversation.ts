import type { Conversation, Message, MessageCreateRequest } from '@poolse/sdk';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useConversationsStore, usePoolse } from './provider.js';
import { useMe } from './use-me.js';

export interface UseDirectConversationState {
  /** The DM, once it exists (found, or created by `send` / `ensure`). */
  conversation: Conversation | null;
  /** Looking it up. */
  loading: boolean;
  error: Error | null;
  /**
   * No DM with this person yet: show a draft view (no conversation on the
   * server, nothing for the other person) until the first `send`.
   */
  isDraft: boolean;
  /**
   * Send a message: into the DM when it exists, else create the DM and
   * send it in one step (`createDirect`). A refused send leaves no DM.
   */
  send: (attrs: MessageCreateRequest) => Promise<Message | null>;
  /** Make sure the DM exists (a call or a file share started from the draft). */
  ensure: () => Promise<Conversation>;
}

/**
 * A direct conversation that is created only when something is sent
 * (B006). Opening a DM view looks the DM up (`findDirect`); when there is
 * none the view is a local draft, and the first `send` creates the DM and
 * sends the message together. The new DM joins `useConversations()`.
 * When the other person writes first, the DM their message creates
 * (`conversation:created`) replaces the draft by itself.
 *
 *     const dm = useDirectConversation(person.externalId);
 *     if (dm.conversation) return <ConversationView conversationId={dm.conversation.id} />;
 *     return <DraftView onSend={(text) => dm.send({ body: text })} />;
 */
export function useDirectConversation(externalId: string | null): UseDirectConversationState {
  const chat = usePoolse();
  const store = useConversationsStore();
  const { me } = useMe();
  const meId = me?.id ?? null;
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [loading, setLoading] = useState(externalId !== null);
  const [error, setError] = useState<Error | null>(null);
  const current = useRef<Conversation | null>(null);
  // One create at a time: a second send while the first creates waits for it.
  const creating = useRef<Promise<{ conversation: Conversation; message: Message | null }> | null>(
    null,
  );

  useEffect(() => {
    current.current = null;
    creating.current = null;
    setConversation(null);
    setError(null);
    if (externalId === null) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    chat.conversations
      .findDirect(externalId)
      .then((conv) => {
        if (cancelled) return;
        if (!current.current) {
          current.current = conv;
          setConversation(conv);
        }
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(err instanceof Error ? err : new Error(String(err)));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [chat, externalId]);

  // A draft: the other person may write first. Their message creates the
  // DM and announces it to us (`conversation:created`); switch to it.
  const draft = externalId !== null && conversation === null && !loading;
  useEffect(() => {
    if (!draft || externalId === null || meId === null) return;
    let cancelled = false;
    const take = (conv: Conversation | null) => {
      if (cancelled || !conv || current.current) return;
      current.current = conv;
      setConversation(conv);
    };
    const off = chat.realtime.user(meId).onConversationCreated((conv) => {
      if (conv.type !== 'direct') return;
      const ids = conv.member_external_ids;
      if (ids) {
        if (ids.includes(externalId)) take(conv);
        return;
      }
      // A payload without members: ask which DM is ours.
      chat.conversations
        .findDirect(externalId)
        .then(take)
        .catch(() => undefined);
    });
    return () => {
      cancelled = true;
      off();
    };
  }, [chat, meId, externalId, draft]);

  const adopt = useCallback(
    (conv: Conversation) => {
      current.current = conv;
      setConversation(conv);
      store.applyCreated(conv);
    },
    [store],
  );

  const send = useCallback(
    async (attrs: MessageCreateRequest): Promise<Message | null> => {
      if (externalId === null) throw new Error('useDirectConversation: no person');
      if (creating.current) await creating.current.catch(() => undefined);
      const conv = current.current;
      if (conv) return chat.conversations.one(conv.id).messages.send(attrs);
      const run = chat.conversations.createDirect(externalId, attrs);
      creating.current = run;
      try {
        const res = await run;
        adopt(res.conversation);
        return res.message;
      } finally {
        if (creating.current === run) creating.current = null;
      }
    },
    [chat, externalId, adopt],
  );

  const ensure = useCallback(async (): Promise<Conversation> => {
    if (externalId === null) throw new Error('useDirectConversation: no person');
    if (creating.current) await creating.current.catch(() => undefined);
    if (current.current) return current.current;
    const run = chat.conversations.createDirect(externalId);
    creating.current = run;
    try {
      const res = await run;
      adopt(res.conversation);
      return res.conversation;
    } finally {
      if (creating.current === run) creating.current = null;
    }
  }, [chat, externalId, adopt]);

  return {
    conversation,
    loading,
    error,
    isDraft: !loading && !error && conversation === null && externalId !== null,
    send,
    ensure,
  };
}
