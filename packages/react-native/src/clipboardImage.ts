// The composer's default clipboard reader for "Paste image" (B008).
// `expo-clipboard` is already a required peer dependency (Copy in the
// message actions), so this adds nothing to install.
import * as Clipboard from 'expo-clipboard';

import { pastedImageName, type ClipboardImageSource } from './internal/pasteImage.js';

/**
 * Reads an image from the system clipboard with `expo-clipboard`.
 * `hasImage` never shows iOS's paste prompt; `getImage` runs on a tap
 * and may: iOS 16+ asks on every paste from another app unless the user
 * set Paste from Other Apps to Allow in Settings. The image comes back as
 * a PNG `data:` URI, which expo-image-manipulator 14 reads on both
 * platforms (iOS decodes `data:` URLs itself, Android hands the string to
 * Glide, whose data-URL loader decodes it), so it is shrunk to WebP like
 * a picked photo.
 */
export const expoClipboardImageSource: ClipboardImageSource = {
  hasImage: async () => {
    try {
      return await Clipboard.hasImageAsync();
    } catch {
      return false;
    }
  },
  getImage: async () => {
    const img = await Clipboard.getImageAsync({ format: 'png' });
    if (!img?.data) return null;
    return {
      uri: img.data,
      mimeType: 'image/png',
      name: pastedImageName('image/png'),
      ...(img.size?.width ? { width: img.size.width, height: img.size.height } : {}),
    };
  },
  onChange: (listener) => {
    try {
      const sub = Clipboard.addClipboardListener(() => listener());
      return () => sub.remove();
    } catch {
      return () => undefined;
    }
  },
};
