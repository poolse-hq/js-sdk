import type { Attachment } from '@poolse/sdk';
import { useAttachmentUrl } from '@poolse/react';
import { useRef, useState } from 'react';
import {
  Image,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';

import { PoolseIcon } from './primitives/PoolseIcon.js';
import { EDGE_TO_EDGE_MODAL } from './internal/edgeToEdge.js';
import { useSafeInsets } from './internal/safeArea.js';
import { useTheme } from './theme/PoolseTheme.js';
import { TrackedModal } from './internal/TrackedModal.js';

export interface ImageMosaicProps {
  images: Attachment[];
  /**
   * Pixel ceiling on the mosaic's width. The mosaic itself fills its
   * parent (`width: '100%'`) and caps at this value, so it always
   * fits inside whatever the bubble's actual content area is at
   * render time — no more hardcoded 280px overflowing on small
   * screens or inside narrow bubbles.
   */
  maxWidth?: number;
  radius?: number;
  /**
   * Square off the bottom corners (a small 5px instead of `radius`).
   * Pass when a caption or file cards follow the mosaic, so the media
   * flows into the text block instead of leaving "ears" of bubble
   * color between the image and the caption.
   */
  squareBottom?: boolean;
  /**
   * Long-press on any tile. The tiles are Pressables (tap opens the
   * viewer), and a nested Pressable wins the gesture — so without
   * this, holding an image-only message never reached the row's
   * actions sheet. MessageRow threads its long-press down through
   * here.
   */
  onLongPress?: () => void;
}

/**
 * WhatsApp-style multi-image grid for inside the message bubble.
 * Uses flex-based widths (with `%` and `aspectRatio`) so the layout
 * scales to whatever the bubble's content area is — no fixed pixel
 * positioning that can overflow when the bubble is narrower than
 * the configured max.
 *
 *   * n = 1 → single tile, 16:10 aspect.
 *   * n = 2 → row of 2 squares.
 *   * n = 3 → 16:9 hero on top + row of 2 squares below.
 *   * n ≥ 4 → 2×2 grid with "+N more" overlay on the 4th tile.
 */
export function ImageMosaic({
  images,
  maxWidth,
  radius,
  squareBottom = false,
  onLongPress,
}: ImageMosaicProps) {
  const theme = useTheme();
  const r = radius ?? theme.radii.md;
  const rBottom = squareBottom ? 5 : r;
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);

  if (images.length === 0) return null;

  const visible = images.slice(0, 4);
  const overflow = images.length > 4 ? images.length - 4 : 0;
  const n = visible.length as 1 | 2 | 3 | 4;

  return (
    <>
      <View
        style={[
          styles.root,
          {
            borderTopLeftRadius: r,
            borderTopRightRadius: r,
            borderBottomLeftRadius: rBottom,
            borderBottomRightRadius: rBottom,
            // Explicit pixel width, not just a cap: the mosaic sits
            // inside an auto-sized bubble, and a percentage width
            // against an indefinite parent collapses (or, worse,
            // resolves against the image's intrinsic size and blows
            // the row open). Media bubbles are fixed-width — the
            // WhatsApp convention anyway.
            ...(maxWidth ? { width: maxWidth } : {}),
          },
        ]}
      >
        {n === 1 ? (
          <Tile
            onLongPress={onLongPress}
            attachment={visible[0]!}
            style={styles.tileFull}
            onPress={() => setViewerIndex(0)}
            overlay={null}
          />
        ) : null}

        {n === 2 ? (
          <View style={styles.rowEven}>
            <Tile
              onLongPress={onLongPress}
              attachment={visible[0]!}
              style={styles.tileHalfSquare}
              onPress={() => setViewerIndex(0)}
              overlay={null}
            />
            <Tile
              onLongPress={onLongPress}
              attachment={visible[1]!}
              style={styles.tileHalfSquare}
              onPress={() => setViewerIndex(1)}
              overlay={null}
            />
          </View>
        ) : null}

        {n === 3 ? (
          <>
            <Tile
              onLongPress={onLongPress}
              attachment={visible[0]!}
              style={styles.tileHero}
              onPress={() => setViewerIndex(0)}
              overlay={null}
            />
            <View style={[styles.rowEven, { marginTop: 2 }]}>
              <Tile
                onLongPress={onLongPress}
                attachment={visible[1]!}
                style={styles.tileHalfSquare}
                onPress={() => setViewerIndex(1)}
                overlay={null}
              />
              <Tile
                onLongPress={onLongPress}
                attachment={visible[2]!}
                style={styles.tileHalfSquare}
                onPress={() => setViewerIndex(2)}
                overlay={null}
              />
            </View>
          </>
        ) : null}

        {n === 4 ? (
          <>
            <View style={styles.rowEven}>
              <Tile
                onLongPress={onLongPress}
                attachment={visible[0]!}
                style={styles.tileHalfSquare}
                onPress={() => setViewerIndex(0)}
                overlay={null}
              />
              <Tile
                onLongPress={onLongPress}
                attachment={visible[1]!}
                style={styles.tileHalfSquare}
                onPress={() => setViewerIndex(1)}
                overlay={null}
              />
            </View>
            <View style={[styles.rowEven, { marginTop: 2 }]}>
              <Tile
                onLongPress={onLongPress}
                attachment={visible[2]!}
                style={styles.tileHalfSquare}
                onPress={() => setViewerIndex(2)}
                overlay={null}
              />
              <Tile
                onLongPress={onLongPress}
                attachment={visible[3]!}
                style={styles.tileHalfSquare}
                onPress={() => setViewerIndex(3)}
                overlay={overflow > 0 ? `+${overflow}` : null}
              />
            </View>
          </>
        ) : null}
      </View>

      <TrackedModal
        modalId="image-viewer"
        visible={viewerIndex !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setViewerIndex(null)}
        // Full-bleed black viewer on Android too (no app chrome peeking
        // through above/below); the close button pads for the insets.
        {...EDGE_TO_EDGE_MODAL}
      >
        {viewerIndex !== null ? (
          <FullScreenViewer
            images={images}
            index={viewerIndex}
            onIndex={setViewerIndex}
            onClose={() => setViewerIndex(null)}
          />
        ) : null}
      </TrackedModal>
    </>
  );
}

function Tile({
  attachment,
  style,
  overlay,
  onPress,
  onLongPress,
}: {
  attachment: Attachment;
  style: object;
  overlay: string | null;
  onPress: () => void;
  onLongPress?: (() => void) | undefined;
}) {
  const theme = useTheme();
  const { url, refresh } = useAttachmentUrl(attachment.id);
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} style={[styles.tileBase, style]}>
      {url ? (
        <Image
          source={{ uri: url }}
          onError={refresh}
          style={[styles.tileImage, { backgroundColor: theme.colors.surfaceAlt }]}
          resizeMode="cover"
          accessible
          accessibilityLabel={attachment.original_filename ?? 'image'}
        />
      ) : (
        <View style={[styles.tileImage, { backgroundColor: theme.colors.surfaceAlt }]} />
      )}
      {overlay ? (
        <View style={styles.overflow}>
          <Text style={styles.overflowText}>{overlay}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

// Every image of the message, not only the four with a tile: swipe
// sideways or use the arrows to step through them.
function FullScreenViewer({
  images,
  index,
  onIndex,
  onClose,
}: {
  images: Attachment[];
  index: number;
  onIndex: (index: number) => void;
  onClose: () => void;
}) {
  const attachment = images[index]!;
  const { url, refresh } = useAttachmentUrl(attachment.id);
  const { width, height } = useWindowDimensions();
  const insets = useSafeInsets();
  const n = images.length;
  const prev = index > 0 ? () => onIndex(index - 1) : null;
  const next = index < n - 1 ? () => onIndex(index + 1) : null;
  const step = useRef({ prev, next });
  step.current = { prev, next };
  const swipe = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_e, g) =>
        Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy),
      onPanResponderRelease: (_e, g) => {
        if (g.dx <= -50) step.current.next?.();
        else if (g.dx >= 50) step.current.prev?.();
      },
    }),
  ).current;
  return (
    <Pressable style={styles.viewer} onPress={onClose} {...swipe.panHandlers}>
      {url ? (
        <Image
          source={{ uri: url }}
          onError={refresh}
          style={{ width, height }}
          resizeMode="contain"
          accessible
          accessibilityLabel={attachment.original_filename ?? 'image'}
        />
      ) : null}
      {n > 1 ? (
        <Text style={[styles.position, { top: insets.top + 18 }]}>{`${index + 1} of ${n}`}</Text>
      ) : null}
      {prev ? (
        <Pressable
          onPress={prev}
          hitSlop={12}
          style={[styles.stepBtn, { left: insets.left + 12 }]}
          accessibilityRole="button"
          accessibilityLabel="Previous image"
        >
          <View style={{ transform: [{ scaleX: -1 }] }}>
            <PoolseIcon name="chevron-right" size={24} color="#ffffff" />
          </View>
        </Pressable>
      ) : null}
      {next ? (
        <Pressable
          onPress={next}
          hitSlop={12}
          style={[styles.stepBtn, { right: insets.right + 12 }]}
          accessibilityRole="button"
          accessibilityLabel="Next image"
        >
          <PoolseIcon name="chevron-right" size={24} color="#ffffff" />
        </Pressable>
      ) : null}
      <Pressable
        onPress={onClose}
        hitSlop={12}
        // Keep the close button out from under the status bar / notch.
        style={[styles.closeBtn, { top: insets.top + 12, right: insets.right + 16 }]}
        accessibilityLabel="Close viewer"
      >
        <PoolseIcon name="close" size={20} color="#ffffff" />
      </Pressable>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: {
    width: '100%',
    overflow: 'hidden',
    marginBottom: 4,
  },
  rowEven: {
    flexDirection: 'row',
    gap: 2,
  },
  tileBase: {
    overflow: 'hidden',
  },
  // n=1: full bleed at the bubble's available width, 16:10 aspect.
  tileFull: {
    width: '100%',
    aspectRatio: 16 / 10,
  },
  // n=2 / n=4 (per row): two equal squares side-by-side.
  tileHalfSquare: {
    flex: 1,
    aspectRatio: 1,
  },
  // n=3 hero: full-bleed top tile, 16:9.
  tileHero: {
    width: '100%',
    aspectRatio: 16 / 9,
  },
  tileImage: {
    width: '100%',
    height: '100%',
  },
  overflow: {
    position: 'absolute',
    inset: 0,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  overflowText: {
    color: '#ffffff',
    fontWeight: '700',
    fontSize: 22,
  },
  viewer: {
    flex: 1,
    backgroundColor: '#000000',
    alignItems: 'center',
    justifyContent: 'center',
  },
  position: {
    position: 'absolute',
    alignSelf: 'center',
    color: 'rgba(255,255,255,0.85)',
    fontSize: 14,
  },
  stepBtn: {
    position: 'absolute',
    top: '50%',
    marginTop: -22,
    padding: 10,
    backgroundColor: 'rgba(0,0,0,0.5)',
    borderRadius: 22,
  },
  closeBtn: {
    position: 'absolute',
    padding: 8,
    backgroundColor: 'rgba(0,0,0,0.5)',
    borderRadius: 20,
  },
});
