import { describe, expect, it } from 'vitest';
import {
  createPasteChipMemory,
  dataUriBytes,
  dataUriType,
  pastedImageName,
} from '../src/internal/pasteImage.js';

describe('paste image helpers (B008)', () => {
  it('reads the type of a data URI', () => {
    expect(dataUriType('data:image/png;base64,AAAA')).toBe('image/png');
    expect(dataUriType('file:///x.png')).toBeNull();
  });
  it('decodes base64 bytes', () => {
    const bytes = dataUriBytes('data:image/png;base64,iVBORw0KGgo=');
    expect(Array.from(bytes)).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(Array.from(dataUriBytes('data:text/plain;base64,aGk='))).toEqual([104, 105]);
    expect(() => dataUriBytes('data:text/plain,hi')).toThrow();
  });
  it('names a pasted image', () => {
    expect(pastedImageName('image/png', new Date(2026, 11, 3, 9, 5, 7))).toBe(
      'Pasted image 2026-12-03 09.05.07.png',
    );
    expect(pastedImageName('image/jpeg', new Date(2026, 0, 1))).toMatch(/\.jpg$/);
  });
});

describe('when the Paste image chip shows (K3)', () => {
  it("doesn't come back after a paste, through iOS's Allow Paste bounce", () => {
    const m = createPasteChipMemory();
    expect(m.show(true)).toBe(true);
    m.suppress(); // tapped Paste image
    // The paste alert: inactive, then active again; the image is still there.
    expect(m.appState('inactive')).toBe(false);
    expect(m.appState('active')).toBe(false);
    expect(m.show(true)).toBe(false);
  });

  it('shows again once the clipboard may hold something new', () => {
    const m = createPasteChipMemory();
    m.suppress();
    m.appState('inactive');
    m.appState('background');
    expect(m.appState('active')).toBe(true); // back from another app
    expect(m.show(true)).toBe(true);

    m.suppress(); // Dismiss
    expect(m.show(true)).toBe(false);
    m.clipboardChanged(); // an in-app copy / Universal Clipboard
    expect(m.show(true)).toBe(true);

    m.suppress();
    expect(m.show(false)).toBe(false); // seen without an image…
    expect(m.show(true)).toBe(true); // …so the next image is new
  });
});
