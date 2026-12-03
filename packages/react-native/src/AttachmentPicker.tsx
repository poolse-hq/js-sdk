import { Image as RNImage, Pressable, StyleSheet, Text, View } from 'react-native';
// Static imports — Metro's bundle graph can only trace literal
// `import` / `require` calls. The earlier `new Function('m', 'return
// import(m)')(name)` trick bypassed Metro entirely, so the picker
// modules were never bundled even when the consumer installed them.
//
// Trade-off: if a consumer mounts <AttachmentPicker> without these
// modules installed, the bundle fails at build time with a clear
// "module not found" rather than the silent runtime warning we had
// before. Consumers who don't want attachments at all should pass
// `attachments={false}` to <ConversationView> so this file is never
// rendered (and tree-shaking can drop the imports in production
// builds with a real bundler — Metro doesn't tree-shake but the
// imports add ~12kb total which is acceptable).
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';

import { PoolseIcon } from './primitives/PoolseIcon.js';
import { EDGE_TO_EDGE_MODAL } from './internal/edgeToEdge.js';
import { useSafeInsets } from './internal/safeArea.js';
import { useSharedUpload, useUploadPreview } from './internal/uploadContext.js';
import { pickedFileRejection, type UploadRules } from './internal/uploadRules.js';
import {
  dataUriBytes,
  dataUriType,
  pastedImageName,
  type ComposerLocalFile,
} from './internal/pasteImage.js';
import { useTheme } from './theme/PoolseTheme.js';
import { TrackedModal } from './internal/TrackedModal.js';

export interface AttachmentPickerProps {
  visible: boolean;
  onClose: () => void;
  /**
   * Optional adapter that produces upload inputs from a picked file.
   * Override to plug in custom storage / transcoding. Default reads
   * from `expo-image-picker` / `expo-document-picker`.
   */
  onPickInputs?: (kind: 'image' | 'document' | 'camera') => Promise<
    {
      body: { uri: string; name: string; type: string } | Blob | unknown;
      contentType: string;
      byteSize: number;
      filename?: string;
    }[]
  >;
  /**
   * Show the Camera item alongside Photo and File. Defaults true.
   * Disable if your app explicitly doesn't want camera access (some
   * App Store reviewers require an explicit usage description even
   * for the picker entry). Add `NSCameraUsageDescription` to your
   * iOS Info.plist when leaving this on.
   */
  camera?: boolean;
  /** Largest file accepted, in bytes (checked after image compression). */
  maxFileSize?: number;
  /** Accepted types: MIME types, wildcards (`'image/*'`) or extensions (`'.pdf'`). */
  acceptedTypes?: string[];
  /**
   * A picked file was refused (too large, a type not accepted) or the
   * picker failed (e.g. camera permission denied). Receives a sentence
   * to show; `<ConversationView>` shows it above the composer.
   */
  onError?: (message: string) => void;
  /** Pick several photos at once from the library. Defaults to true. */
  multiple?: boolean;
}

/**
 * Picker sheet wrapping `expo-image-picker` and `expo-document-picker`
 * (and `expo-image-manipulator`, which shrinks photos to WebP). They
 * are peer dependencies of this package: install them with
 * `npx expo install expo-image-picker expo-document-picker
 * expo-image-manipulator`. The module is loaded with the package even
 * when `attachments={false}`, so they must be present either way.
 */
export function AttachmentPicker({
  visible,
  onClose,
  onPickInputs,
  camera = true,
  maxFileSize,
  acceptedTypes,
  onError,
  multiple = true,
}: AttachmentPickerProps) {
  const theme = useTheme();
  const insets = useSafeInsets();
  // Shared queue (via UploadProvider) so the composer sees these
  // uploads and can include them in the next send. Falls back to a
  // local queue when the picker is mounted outside ConversationView.
  const upload = useSharedUpload();
  const { setPreview } = useUploadPreview();

  const pickFromKind = async (kind: 'image' | 'document' | 'camera') => {
    try {
      const adapter = onPickInputs ?? ((k: typeof kind) => defaultAdapter(k, { multiple }));
      const inputs = await adapter(kind);
      const rejected = enqueueInputs(inputs, {
        upload,
        setPreview,
        ...(maxFileSize !== undefined ? { maxFileSize } : {}),
        ...(acceptedTypes ? { acceptedTypes } : {}),
      });
      if (rejected.length > 0) {
        onError?.(
          rejected.length === 1 ? rejected[0]! : `${rejected.length} files couldn't be attached.`,
        );
      }
    } catch (err) {
      console.warn('[poolse/picker]', err);
      onError?.(
        err instanceof PermissionDeniedError ? err.message : "Couldn't open the picker. Try again.",
      );
    } finally {
      onClose();
    }
  };

  return (
    <TrackedModal
      modalId="attachment-picker"
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      // Edge-to-edge on Android like the host app, so the sheet's
      // bottom padding below is what actually clears the nav bar.
      {...EDGE_TO_EDGE_MODAL}
    >
      <Pressable style={styles.backdrop} onPress={onClose}>
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: theme.colors.surface,
              borderTopLeftRadius: theme.radii.lg,
              borderTopRightRadius: theme.radii.lg,
              // Cancel must sit above the nav bar / home indicator.
              paddingBottom: 24 + insets.bottom,
              paddingLeft: insets.left,
              paddingRight: insets.right,
            },
            theme.shadows.lg,
          ]}
        >
          {camera ? (
            <Pressable style={styles.item} onPress={() => pickFromKind('camera')}>
              <PoolseIcon name="camera" size={20} color={theme.colors.textMuted} />
              <Text style={[styles.itemText, { color: theme.colors.text }]}>Camera</Text>
            </Pressable>
          ) : null}
          <Pressable style={styles.item} onPress={() => pickFromKind('image')}>
            <PoolseIcon name="image" size={20} color={theme.colors.textMuted} />
            <Text style={[styles.itemText, { color: theme.colors.text }]}>Photo library</Text>
          </Pressable>
          <Pressable style={styles.item} onPress={() => pickFromKind('document')}>
            <PoolseIcon name="attachment" size={20} color={theme.colors.textMuted} />
            <Text style={[styles.itemText, { color: theme.colors.text }]}>File</Text>
          </Pressable>
          <Pressable style={styles.cancel} onPress={onClose}>
            <Text style={[styles.itemText, { color: theme.colors.accent }]}>Cancel</Text>
          </Pressable>
        </View>
      </Pressable>
    </TrackedModal>
  );
}

// RN gives us a local file URI. The SDK's upload PUTs the `body` raw
// to a presigned S3/R2 URL — those only accept raw bytes, NOT
// multipart. If we passed the `{ uri, name, type }` object directly,
// fetch would serialize it as multipart and the bucket would reject
// the upload silently. So we read the URI as a Blob first (same shape
// that `<input type="file">` would give on web) and pass that.
async function uriToBlob(uri: string): Promise<Blob> {
  const res = await fetch(uri);
  if (!res.ok && res.status !== 0) {
    throw new Error(`failed to read picked file (HTTP ${res.status})`);
  }
  return res.blob();
}

// Phone-sized output — the fullscreen viewer on a 3x retina display
// only needs ~1300px on the long edge, and chat bubbles top out at
// ~960px. 1600 leaves headroom for pinch-zoom without sending the
// 4000+ px monsters that some screenshots ship with.
const COMPRESSION_LONG_SIDE_PX = 1600;
const COMPRESSION_QUALITY = 0.75;

function getImageSize(uri: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    RNImage.getSize(uri, (width, height) => resolve({ width, height }), reject);
  });
}

/**
 * Resize → WebP @ 0.75 every image before upload. iOS screenshots
 * can be 8–12 MB PNGs and the fullscreen `<Image>` decode of those
 * blocks the JS thread / silently fails on older devices — clipping
 * the long edge to 1600 keeps the per-message payload under ~250kb
 * for typical photos and is still crisp on every phone display.
 *
 * Never upscales. Falls back to the original blob on any failure so
 * a flaky manipulator pass never blocks a send.
 */
async function compressImage({
  uri,
  width,
  height,
  filename,
}: {
  uri: string;
  width?: number;
  height?: number;
  filename?: string;
}): Promise<{ blob: Blob; contentType: string; filename: string; uri: string }> {
  let w = width;
  let h = height;
  if (!w || !h) {
    try {
      const size = await getImageSize(uri);
      w = size.width;
      h = size.height;
    } catch {
      w = 0;
      h = 0;
    }
  }
  const longSide = Math.max(w ?? 0, h ?? 0);
  const scale = longSide > COMPRESSION_LONG_SIDE_PX ? COMPRESSION_LONG_SIDE_PX / longSide : 1;
  const actions =
    scale < 1 && w && h
      ? [{ resize: { width: Math.round(w * scale), height: Math.round(h * scale) } }]
      : [];

  const result = await manipulateAsync(uri, actions, {
    compress: COMPRESSION_QUALITY,
    format: SaveFormat.WEBP,
  });
  const blob = await uriToBlob(result.uri);
  const base = (filename ?? `image-${Date.now()}`).replace(/\.[^.]+$/, '');
  return {
    blob,
    contentType: 'image/webp',
    filename: `${base}.webp`,
    // The shrunk file: a small preview for a pasted multi-MB data: URI.
    uri: result.uri,
  };
}

async function assetsToInputs(assets: ReadonlyArray<ImagePicker.ImagePickerAsset>) {
  return Promise.all(
    assets.map(async (asset) => {
      try {
        const compressed = await compressImage({
          uri: asset.uri,
          width: asset.width,
          height: asset.height,
          filename: asset.fileName ?? `image-${Date.now()}`,
        });
        return {
          body: compressed.blob,
          contentType: compressed.contentType,
          byteSize: compressed.blob.size,
          filename: compressed.filename,
          _previewUri: asset.uri,
          _source: {
            contentType: asset.mimeType ?? guessImageType(asset.fileName),
            filename: asset.fileName ?? null,
          },
        };
      } catch (err) {
        console.warn('[poolse/picker] image compression failed, sending original:', err);
        const blob = await uriToBlob(asset.uri);
        const contentType = asset.mimeType ?? blob.type ?? 'image/jpeg';
        return {
          body: blob,
          contentType,
          // The uploaded bytes: the server refuses a file bigger than declared.
          byteSize: blob.size || asset.fileSize || 0,
          filename: asset.fileName ?? `image-${Date.now()}.jpg`,
          _previewUri: asset.uri,
        };
      }
    }),
  );
}

/** The picked photo's type from its name, when the picker gives none. */
function guessImageType(filename: string | null | undefined): string {
  const ext = (filename ?? '').toLowerCase().split('.').pop();
  if (ext === 'png') return 'image/png';
  if (ext === 'heic' || ext === 'heif') return `image/${ext}`;
  if (ext === 'gif') return 'image/gif';
  if (ext === 'webp') return 'image/webp';
  return 'image/jpeg';
}

/**
 * Queues prepared inputs on the shared upload queue, checking each
 * against the rules first. Returns why each refused one was refused.
 */
export function enqueueInputs(
  inputs: readonly unknown[],
  ctx: UploadRules & {
    upload: ReturnType<typeof useSharedUpload>;
    setPreview: (filename: string, uri: string) => void;
  },
): string[] {
  const rejected: string[] = [];
  for (const raw of inputs) {
    const input = raw as {
      contentType: string;
      byteSize: number;
      filename?: string;
      _previewUri?: string;
      _source?: { contentType: string; filename?: string | null };
    };
    // Photos were converted to WebP: the host's accepted types are
    // checked against what was picked too, the size against what
    // will be uploaded.
    const why = pickedFileRejection(
      {
        contentType: input.contentType,
        byteSize: input.byteSize,
        filename: input.filename ?? null,
        ...(input._source ? { source: input._source } : {}),
      },
      {
        ...(ctx.maxFileSize !== undefined ? { maxFileSize: ctx.maxFileSize } : {}),
        ...(ctx.acceptedTypes ? { acceptedTypes: ctx.acceptedTypes } : {}),
      },
    );
    if (why) {
      rejected.push(why);
      continue;
    }
    // Stash the original local URI on the shared context so the
    // UploadQueueStrip can render a real thumbnail. The SDK only
    // sees the bytes from here on out.
    if (input._previewUri && input.filename) ctx.setPreview(input.filename, input._previewUri);
    void ctx.upload.upload(input as never);
  }
  return rejected;
}

/**
 * Turns files on the device (or `data:` URIs, e.g. a pasted image) into
 * upload inputs the way the picker does: images shrink to WebP, other
 * files go up as they are.
 */
export async function localFilesToInputs(files: readonly ComposerLocalFile[]) {
  return Promise.all(
    files.map(async (file) => {
      const isData = file.uri.startsWith('data:');
      const mimeType = (
        file.mimeType ??
        (isData ? dataUriType(file.uri) : null) ??
        ''
      ).toLowerCase();
      const name =
        file.name ??
        (mimeType.startsWith('image/') ? pastedImageName(mimeType) : `file-${Date.now()}`);
      if (
        mimeType.startsWith('image/') ||
        (!mimeType && /\.(png|jpe?g|gif|webp|heic|heif)$/i.test(name))
      ) {
        try {
          const compressed = await compressImage({
            uri: file.uri,
            ...(file.width ? { width: file.width } : {}),
            ...(file.height ? { height: file.height } : {}),
            filename: name,
          });
          return {
            body: compressed.blob,
            contentType: compressed.contentType,
            byteSize: compressed.blob.size,
            filename: compressed.filename,
            // A pasted image is a multi-MB data: URI; the queue's thumbnail
            // uses the shrunk file instead of keeping that around (K6).
            _previewUri: isData ? compressed.uri : file.uri,
            _source: { contentType: mimeType || guessImageType(name), filename: name },
          };
        } catch (err) {
          console.warn('[poolse/attach] image compression failed, sending original:', err);
        }
      }
      if (isData) {
        // React Native can't fetch a data: URI on Android; its fetch
        // uploads the bytes as they are.
        const bytes = dataUriBytes(file.uri);
        return {
          body: bytes as unknown as Blob,
          contentType: mimeType || 'application/octet-stream',
          byteSize: bytes.byteLength,
          filename: name,
          _previewUri: file.uri,
        };
      }
      const blob = await uriToBlob(file.uri);
      return {
        body: blob,
        contentType: mimeType || blob.type || 'application/octet-stream',
        byteSize: blob.size || file.size || 0,
        filename: name,
        _previewUri: file.uri,
      };
    }),
  );
}

class PermissionDeniedError extends Error {}

async function defaultAdapter(
  kind: 'image' | 'document' | 'camera',
  { multiple }: { multiple: boolean },
) {
  if (kind === 'camera') {
    // Camera permissions are required on both iOS (Info.plist
    // NSCameraUsageDescription) and Android. requestCameraPermissionsAsync
    // shows the system prompt the first time; subsequent calls
    // resolve immediately with the cached answer.
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      throw new PermissionDeniedError(
        'Camera access is off. Turn it on in Settings to take a photo.',
      );
    }
    const res = await ImagePicker.launchCameraAsync({
      mediaTypes: 'images',
      quality: 1,
    });
    if (res.canceled) return [];
    return assetsToInputs(res.assets);
  }
  if (kind === 'image') {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: 'images',
      // Quality 1 — picker hands back the source as-is and we do the
      // compression ourselves below. Letting the picker re-encode
      // first just chains two lossy passes.
      quality: 1,
      allowsMultipleSelection: multiple,
      ...(multiple ? { selectionLimit: 10 } : {}),
    });
    if (res.canceled) return [];
    return assetsToInputs(res.assets);
  }
  const res = await DocumentPicker.getDocumentAsync({
    copyToCacheDirectory: true,
    multiple: true,
  });
  if (res.canceled) return [];
  return Promise.all(
    res.assets.map(async (asset) => {
      const isImage = (asset.mimeType ?? '').toLowerCase().startsWith('image/');
      if (isImage) {
        try {
          const compressed = await compressImage({
            uri: asset.uri,
            filename: asset.name,
          });
          return {
            body: compressed.blob,
            contentType: compressed.contentType,
            byteSize: compressed.blob.size,
            filename: compressed.filename,
            _previewUri: asset.uri,
            _source: { contentType: asset.mimeType ?? 'image/jpeg', filename: asset.name },
          };
        } catch (err) {
          console.warn('[poolse/picker] image compression failed, sending original:', err);
        }
      }
      const blob = await uriToBlob(asset.uri);
      const contentType = asset.mimeType ?? blob.type ?? 'application/octet-stream';
      return {
        body: blob,
        contentType,
        // The uploaded bytes: the server refuses a file bigger than declared.
        byteSize: blob.size || asset.size || 0,
        filename: asset.name,
        _previewUri: asset.uri,
      };
    }),
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.35)',
    justifyContent: 'flex-end',
  },
  sheet: {
    paddingVertical: 8,
    paddingBottom: 24,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 14,
    gap: 14,
  },
  cancel: {
    paddingHorizontal: 20,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 4,
  },
  itemText: {
    fontSize: 15,
    fontWeight: '500',
  },
});
