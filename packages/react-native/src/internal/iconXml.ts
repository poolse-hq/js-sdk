// The SVG text PoolseIcon hands react-native-svg — pure, so vitest can run it.
import type { IconDef } from '../primitives/icons-data.js';

/**
 * Filled shapes (the `more-h` dots, every `*-fill` icon) say
 * `currentColor`, which react-native-svg doesn't resolve from the
 * stroke: the colour is written in (B016).
 */
export function iconXml(def: IconDef, color: string): string {
  const body = def.d.replace(/currentColor/g, color);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${def.vb}" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
}
