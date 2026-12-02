import { describe, expect, it } from 'vitest';
import {
  TRANSCRIPT_STALE_MS,
  transcriptStateLabel,
  transcriptStateOf,
  withProcessedAttachment,
} from '../src/messaging-plus.js';
import type { Attachment } from '../src/types.js';

const at = '2026-12-01T10:00:00Z';
const t0 = Date.parse(at);
const a = (over: Partial<Attachment>) =>
  ({ id: 'a-1', inserted_at: at, updated_at: at, ...over }) as Attachment;

describe('transcriptStateOf', () => {
  it('reads the server states', () => {
    expect(transcriptStateOf(a({ transcript: 'hello', transcript_status: 'ready' }), t0)).toBe(
      'ready',
    );
    expect(transcriptStateOf(a({ transcript_status: 'pending' }), t0)).toBe('pending');
    expect(transcriptStateOf(a({ transcript_status: 'failed' }), t0)).toBe('failed');
    expect(transcriptStateOf(a({ transcript_status: 'unavailable' }), t0)).toBe('unavailable');
    expect(transcriptStateOf(a({ transcript_status: 'ready', transcript: '' }), t0)).toBe(
      'unavailable',
    );
    expect(transcriptStateOf(a({}), t0)).toBe('none');
    expect(transcriptStateOf(null)).toBe('none');
  });

  it('never stays pending for ever', () => {
    expect(
      transcriptStateOf(a({ transcript_status: 'pending', processing_status: 'failed' }), t0),
    ).toBe('failed');
    expect(
      transcriptStateOf(a({ transcript_status: 'pending', processing_status: 'skipped' }), t0),
    ).toBe('unavailable');
    expect(
      transcriptStateOf(a({ transcript_status: 'pending' }), t0 + TRANSCRIPT_STALE_MS + 1),
    ).toBe('failed');
  });

  it('labels', () => {
    expect(transcriptStateLabel('pending')).toBe('Transcribing…');
    expect(transcriptStateLabel('failed')).toBe('Transcript failed');
    expect(transcriptStateLabel('unavailable')).toBe('No transcript');
    expect(transcriptStateLabel('ready')).toBeNull();
    expect(transcriptStateLabel('none')).toBeNull();
  });
});

describe('withProcessedAttachment', () => {
  it('swaps the attachment by id and leaves other messages alone', () => {
    const m = { attachments: [a({ transcript_status: 'pending' }), a({ id: 'a-2' })] };
    const next = withProcessedAttachment(m, a({ transcript_status: 'ready', transcript: 'hi' }));
    expect(next.attachments![0]).toMatchObject({ transcript: 'hi' });
    expect(next.attachments![1]).toBe(m.attachments[1]);
    const other = { attachments: [a({ id: 'a-9' })] };
    expect(withProcessedAttachment(other, a({}))).toBe(other);
  });
});
