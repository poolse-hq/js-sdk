import { describe, expect, it } from 'vitest';
import { messageActionGroups } from '../src/internal/messageActionGroups.js';

const fn = () => undefined;
const labels = (groups: ReturnType<typeof messageActionGroups>) =>
  groups.map((g) => g.map((i) => i.label));

describe('messageActionGroups (B026)', () => {
  it('orders own-message actions like desktop: main, rest, destructive', () => {
    const groups = messageActionGroups({
      isSelf: true,
      onQuote: fn,
      onReplyInThread: fn,
      onCopy: fn,
      onEdit: fn,
      onTogglePin: fn,
      onForward: fn,
      onTranslate: fn,
      onMarkUnread: fn,
      onRemovePreview: fn,
      previewUrls: ['https://www.example.com/a'],
      extraActions: [
        { label: 'Remind me', onPress: fn },
        { label: 'Report', onPress: fn, danger: true },
      ],
      onDelete: fn,
    });
    expect(labels(groups)).toEqual([
      ['Reply', 'Reply in thread', 'Copy', 'Edit', 'Pin', 'Forward'],
      ['Translate', 'Remove preview', 'Remind me'],
      ['Report', 'Delete'],
    ]);
    expect(groups[2]!.every((i) => i.danger)).toBe(true);
  });

  it("hides Edit / Delete / Remove preview on others' messages, offers Mark unread", () => {
    const groups = messageActionGroups({
      isSelf: false,
      onQuote: fn,
      onEdit: fn,
      onDelete: fn,
      onMarkUnread: fn,
      onRemovePreview: fn,
      previewUrls: ['https://a.com'],
      onTogglePin: fn,
      pinned: true,
      onTranslate: fn,
      translated: true,
    });
    expect(labels(groups)).toEqual([
      ['Reply', 'Unpin'],
      ['Show original', 'Mark unread'],
    ]);
  });

  it('shows only the actions with handlers and drops empty groups', () => {
    expect(labels(messageActionGroups({ isSelf: true, onCopy: fn }))).toEqual([['Copy']]);
    expect(messageActionGroups({ isSelf: false })).toEqual([]);
  });

  it('keeps "Quote reply" apart when the app wires its own Reply', () => {
    expect(labels(messageActionGroups({ isSelf: false, onReply: fn, onQuote: fn }))).toEqual([
      ['Reply', 'Quote reply'],
    ]);
  });

  it('names each link preview by host when there are several', () => {
    const removed: string[] = [];
    const groups = messageActionGroups({
      isSelf: true,
      onRemovePreview: (u) => removed.push(u),
      previewUrls: ['https://www.a.com/x', 'https://b.org'],
    });
    expect(labels(groups)).toEqual([['Remove preview (a.com)', 'Remove preview (b.org)']]);
    groups[0]![1]!.onPress();
    expect(removed).toEqual(['https://b.org']);
  });
});
