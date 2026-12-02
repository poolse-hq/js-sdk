/** Whether the user asked for reduced motion (no smooth scrolling, no animation). */
export function prefersReducedMotion(): boolean {
  try {
    return (
      typeof globalThis.matchMedia === 'function' &&
      globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  } catch {
    return false;
  }
}

/** Scroll a message row into view and flash it. */
export function highlightRow(el: HTMLElement): void {
  if (typeof el.scrollIntoView === 'function') {
    el.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'center' });
  }
  el.classList.add('poolse-message-row--highlight');
  setTimeout(() => el.classList.remove('poolse-message-row--highlight'), 1600);
}
