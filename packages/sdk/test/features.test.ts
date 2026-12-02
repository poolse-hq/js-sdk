import { describe, expect, it } from 'vitest';
import {
  featureState,
  featureStateLabel,
  featuresFromAppEvent,
  isFeatureEnabled,
  type FeatureCatalogue,
} from '../src/features.js';

const cat: FeatureCatalogue = {
  features: {
    messaging: { category: 'core', state: 'enabled', enabled: true },
    voice_transcripts: {
      category: 'ai',
      state: 'provider_error',
      enabled: false,
      reason: 'The speech service refused the request.',
      requires: ['speech'],
    },
  },
};

describe('feature states', () => {
  it('reads states and treats unknown features as the fallback', () => {
    expect(featureState(cat, 'messaging')).toBe('enabled');
    expect(featureState(cat, 'voice_transcripts')).toBe('provider_error');
    expect(featureState(cat, 'translation')).toBeNull();
    expect(featureState(null, 'messaging')).toBeNull();
    expect(isFeatureEnabled(cat, 'messaging')).toBe(true);
    expect(isFeatureEnabled(cat, 'voice_transcripts', true)).toBe(false);
    expect(isFeatureEnabled(cat, 'translation')).toBe(false);
    expect(isFeatureEnabled(undefined, 'translation', true)).toBe(true);
  });

  it('labels', () => {
    expect(featureStateLabel('not_set_up')).toBe('Not set up');
    expect(featureStateLabel('provider_error')).toBe('Provider error');
  });

  it('takes the feature map from workspace:updated {kind: features} only', () => {
    const features = { calls: { state: 'enabled', enabled: true } };
    expect(
      featuresFromAppEvent({ type: 'workspace:updated', data: { kind: 'features', features } }),
    ).toBe(features);
    expect(featuresFromAppEvent({ type: 'workspace:updated', data: { kind: 'name' } })).toBeNull();
    expect(featuresFromAppEvent({ type: 'member:updated', data: { features } })).toBeNull();
  });
});
