import { describe, expect, it } from 'vitest';
import { iconXml } from '../src/internal/iconXml.js';
import { ICONS } from '../src/primitives/icons-data.js';

describe('iconXml (B016)', () => {
  it('fills filled shapes with the icon colour, not black', () => {
    const xml = iconXml(ICONS['more-h'], '#ff0000');
    expect(xml).not.toContain('currentColor');
    expect(xml.match(/fill="#ff0000"/g)).toHaveLength(3);
    expect(xml).toContain('stroke="#ff0000"');
    expect(iconXml(ICONS['mic-fill'], '#00ff00')).not.toContain('currentColor');
  });
});
