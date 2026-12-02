import { useEffect, type RefObject } from 'react';

/**
 * Resize a textarea to fit its content. Re-runs on every value change.
 * CSS `max-height` caps the growth and `overflow-y: auto` shows a
 * scrollbar past that — the hook itself doesn't enforce a maximum.
 *
 * Needed by composers that ship `rows={1}` for the empty-state look:
 * without it, multi-line content (list continuations, soft-wrapped
 * markdown, etc.) hides behind the single visible row.
 */
export function useAutogrow(ref: RefObject<HTMLTextAreaElement | null>, value: string): void {
  useEffect(() => {
    const ta = ref.current;
    if (!ta) return;
    // Reset to auto so a shrinking value can collapse the textarea
    // back down — otherwise scrollHeight stays at the previous max.
    ta.style.height = 'auto';
    ta.style.height = `${ta.scrollHeight}px`;
    // `data-multiline` while the text takes more than one line, so the
    // field (and an app's wrapper, via `:has()`) can turn from a pill
    // into a rounded rectangle instead of an egg (B025).
    const cs = typeof getComputedStyle === 'function' ? getComputedStyle(ta) : null;
    const line = parseFloat(cs?.lineHeight ?? '') || 0;
    const pad =
      (parseFloat(cs?.paddingTop ?? '') || 0) + (parseFloat(cs?.paddingBottom ?? '') || 0);
    const multiline = line > 0 ? ta.scrollHeight - pad > line * 1.5 : value.includes('\n');
    if (multiline) ta.setAttribute('data-multiline', '');
    else ta.removeAttribute('data-multiline');
  }, [ref, value]);
}
