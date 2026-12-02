import type { IconName } from '../primitives/PoolseIcon.js';

/** One row of the long-press sheet. */
export interface MessageActionItem {
  label: string;
  icon: IconName;
  onPress: () => void;
  danger?: boolean;
}

/** What `messageActionGroups` builds the sheet from: only the handlers given show. */
export interface MessageActionInput {
  isSelf: boolean;
  onReply?: (() => void) | undefined;
  onQuote?: (() => void) | undefined;
  onReplyInThread?: (() => void) | undefined;
  onCopy?: (() => void) | undefined;
  onEdit?: (() => void) | undefined;
  onTogglePin?: (() => void) | undefined;
  pinned?: boolean | undefined;
  onForward?: (() => void) | undefined;
  onTranslate?: (() => void) | undefined;
  translated?: boolean | undefined;
  onMarkUnread?: (() => void) | undefined;
  onRemovePreview?: ((url: string) => void) | undefined;
  previewUrls?: readonly string[] | undefined;
  extraActions?:
    | readonly { label: string; icon?: IconName; onPress: () => void; danger?: boolean }[]
    | undefined;
  onDelete?: (() => void) | undefined;
}

/**
 * The long-press sheet's actions in desktop order, as groups the sheet
 * separates with dividers (empty groups are dropped):
 *
 * 1. Reply, Reply in thread, Copy, Edit (own), Pin, Forward
 * 2. the rest — Translate, Mark unread (others'), Remove preview (own),
 *    the app's own `extraActions`
 * 3. destructive — the app's `danger` actions, then Delete (own)
 */
export function messageActionGroups(input: MessageActionInput): MessageActionItem[][] {
  const { isSelf } = input;
  const main: MessageActionItem[] = [];
  const rest: MessageActionItem[] = [];
  const destructive: MessageActionItem[] = [];

  if (input.onReply) main.push({ label: 'Reply', icon: 'reply', onPress: input.onReply });
  if (input.onQuote)
    // "Reply" as on desktop — unless the app also wired its own Reply.
    main.push({
      label: input.onReply ? 'Quote reply' : 'Reply',
      icon: 'reply',
      onPress: input.onQuote,
    });
  if (input.onReplyInThread)
    main.push({ label: 'Reply in thread', icon: 'messages', onPress: input.onReplyInThread });
  if (input.onCopy) main.push({ label: 'Copy', icon: 'copy', onPress: input.onCopy });
  if (isSelf && input.onEdit) main.push({ label: 'Edit', icon: 'edit', onPress: input.onEdit });
  if (input.onTogglePin)
    main.push({ label: input.pinned ? 'Unpin' : 'Pin', icon: 'pin', onPress: input.onTogglePin });
  if (input.onForward) main.push({ label: 'Forward', icon: 'send', onPress: input.onForward });

  if (input.onTranslate)
    rest.push({
      label: input.translated ? 'Show original' : 'Translate',
      icon: 'messages',
      onPress: input.onTranslate,
    });
  if (!isSelf && input.onMarkUnread)
    rest.push({ label: 'Mark unread', icon: 'bell', onPress: input.onMarkUnread });
  const onRemovePreview = input.onRemovePreview;
  if (isSelf && onRemovePreview) {
    const urls = input.previewUrls ?? [];
    for (const url of urls) {
      rest.push({
        label: urls.length > 1 ? `Remove preview (${hostOf(url)})` : 'Remove preview',
        icon: 'link',
        onPress: () => onRemovePreview(url),
      });
    }
  }
  for (const a of input.extraActions ?? []) {
    const item: MessageActionItem = {
      label: a.label,
      icon: a.icon ?? 'more-h',
      onPress: a.onPress,
    };
    if (a.danger) destructive.push({ ...item, danger: true });
    else rest.push(item);
  }

  if (isSelf && input.onDelete)
    destructive.push({ label: 'Delete', icon: 'trash', onPress: input.onDelete, danger: true });

  return [main, rest, destructive].filter((g) => g.length > 0);
}

function hostOf(url: string): string {
  const m = /^[a-z][a-z0-9+.-]*:\/\/([^/?#]+)/i.exec(url);
  return (m?.[1] ?? url).replace(/^www\./, '');
}
