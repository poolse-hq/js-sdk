// Pasting an image into the RN composer (B008) — the pure parts, so
// vitest runs them. A React Native TextInput only pastes text: with a
// screenshot on the clipboard iOS shows no Paste item at all. The
// composer offers a "Paste image" chip instead and reads the clipboard
// itself.

/** A file on the device, or a `data:` URI, to attach. */
export interface ComposerLocalFile {
  /** `file://`, `content://`, `ph://` or a `data:` URI. */
  uri: string;
  /** File name. Default: one made from the type and the time. */
  name?: string | null;
  /** MIME type. Default: from the `data:` URI or the name. */
  mimeType?: string | null;
  /** Bytes, when known. */
  size?: number | null;
  /** An image's size in pixels, when known (saves measuring it). */
  width?: number;
  height?: number;
}

/**
 * Where the composer's "Paste image" reads an image from. The default
 * uses `expo-clipboard` (already a peer dependency, for Copy); pass your
 * own to read another way, or `pasteImage={false}` to hide the chip.
 */
export interface ClipboardImageSource {
  /** Whether the clipboard holds an image now. Must not prompt the user. */
  hasImage: () => Promise<boolean>;
  /** The image, or null when there is none (any more). */
  getImage: () => Promise<ComposerLocalFile | null>;
  /**
   * Optional: call `listener` whenever the clipboard changes while the app
   * is in front (an in-app copy, Universal Clipboard); returns the
   * unsubscribe. Without it the chip catches up on the next focus. Read
   * once per composer: pass a stable object.
   */
  onChange?: (listener: () => void) => () => void;
}

/**
 * When the Paste image chip shows (B008, review K3). Shared by every
 * composer, since the clipboard is one per device: after a paste or a
 * Dismiss the chip stays hidden for that clipboard — the image is still on
 * it, and iOS's "Allow Paste" alert makes the app inactive and active
 * again right after the paste, which used to bring the chip straight back.
 * It shows again once the clipboard may hold something new: a change was
 * reported, the app came back from the background (the user may have
 * copied elsewhere; the paste alert never sends the app there), or the
 * clipboard was seen without an image.
 */
export interface PasteChipMemory {
  /** Pasted or dismissed: hide the chip until the clipboard changes. */
  suppress: () => void;
  /** The clipboard (may have) changed. */
  clipboardChanged: () => void;
  /** Whether to show the chip, given `hasImage()`'s answer. */
  show: (hasImage: boolean) => boolean;
  /** Feed every AppState change; true when the app came back from the background. */
  appState: (state: string) => boolean;
}

export function createPasteChipMemory(initialAppState = 'active'): PasteChipMemory {
  let suppressed = false;
  let last = initialAppState;
  return {
    suppress: () => {
      suppressed = true;
    },
    clipboardChanged: () => {
      suppressed = false;
    },
    show: (hasImage) => {
      if (!hasImage) suppressed = false;
      return hasImage && !suppressed;
    },
    appState: (state) => {
      const back = state === 'active' && last === 'background';
      if (state !== last) last = state;
      if (back) suppressed = false;
      return back;
    },
  };
}

/** The MIME type of a `data:` URI, or null. */
export function dataUriType(uri: string): string | null {
  const m = /^data:([^;,]+)[;,]/i.exec(uri);
  return m ? m[1]!.toLowerCase() : null;
}

const EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/heic': 'heic',
};

/** "Pasted image 2026-12-03 14.05.png" — a name for an image that has none. */
export function pastedImageName(mimeType: string, now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}.${pad(now.getMinutes())}.${pad(now.getSeconds())}`;
  return `Pasted image ${stamp}.${EXT[mimeType] ?? 'png'}`;
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const LOOKUP = (() => {
  const t = new Int16Array(256).fill(-1);
  for (let i = 0; i < B64.length; i++) t[B64.charCodeAt(i)] = i;
  t['-'.charCodeAt(0)] = 62;
  t['_'.charCodeAt(0)] = 63;
  return t;
})();

/**
 * The bytes of a base64 `data:` URI. React Native's Blob can't be built
 * from bytes and its fetch can't read `data:` URIs on Android, but its
 * fetch uploads a Uint8Array body, so the bytes go up as they are.
 */
export function dataUriBytes(uri: string): Uint8Array {
  const comma = uri.indexOf(',');
  if (!uri.startsWith('data:') || comma < 0 || !/;base64$/i.test(uri.slice(0, comma))) {
    throw new Error('not a base64 data URI');
  }
  const b64 = uri.slice(comma + 1).replace(/[\s=]/g, '');
  const out = new Uint8Array(Math.floor((b64.length * 3) / 4));
  let bits = 0;
  let acc = 0;
  let o = 0;
  for (let i = 0; i < b64.length; i++) {
    const v = LOOKUP[b64.charCodeAt(i)] ?? -1;
    if (v < 0) throw new Error('bad base64');
    acc = (acc << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[o++] = (acc >> bits) & 0xff;
    }
  }
  return out.subarray(0, o);
}

/** The one memory every composer shares. */
export const pasteChipMemory: PasteChipMemory = createPasteChipMemory();
