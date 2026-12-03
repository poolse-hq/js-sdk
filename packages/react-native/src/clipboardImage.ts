// The composer's default clipboard reader for "Paste image" (B008).
// `expo-clipboard` is already a required peer dependency (Copy in the
// message actions), so this adds nothing to install.
import * as Clipboard from 'expo-clipboard';

import { pastedImageName, type ClipboardImageSource } from './internal/pasteImage.js';

/**
 * Reads an image from the system clipboard with `expo-clipboard`.
 * `hasImage` never shows iOS's paste prompt; `getImage` runs on a tap
 * and may (iOS 16+ asks once per app unless allowed in Settings).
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
};
