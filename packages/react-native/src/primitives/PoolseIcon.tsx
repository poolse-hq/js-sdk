import { SvgXml } from 'react-native-svg';

import { useTheme } from '../theme/PoolseTheme.js';
import { iconXml } from '../internal/iconXml.js';
import { ICONS, type IconName } from './icons-data.js';

export type { IconName };

export interface PoolseIconProps {
  /** Icon name — see {@link IconName} for the full list. */
  name: IconName;
  /** Width + height in pixels. Defaults to `20` (matches a body-line). */
  size?: number;
  /** Stroke color. Defaults to the theme's `ink` color. */
  color?: string;
  /** Accessibility label. Defaults to the icon name. */
  label?: string | null;
}

export function PoolseIcon({ name, size = 20, color, label }: PoolseIconProps) {
  const theme = useTheme();
  const def = ICONS[name];
  if (!def) return null;
  const stroke = color ?? theme.colors.text;
  const xml = iconXml(def, stroke);
  const a11y =
    label === null
      ? { accessibilityRole: 'none' as const }
      : { accessibilityRole: 'image' as const, accessibilityLabel: label ?? name };
  return <SvgXml xml={xml} width={size} height={size} color={stroke} {...a11y} />;
}
