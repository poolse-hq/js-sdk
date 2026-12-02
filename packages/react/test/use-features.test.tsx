import { act, waitFor } from '@testing-library/react';
import { Poolse, type AppEvent, type FeatureCatalogue } from '@poolse/sdk';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useFeatures } from '../src/use-features.js';
import { renderHookWithProvider, scriptedFetch } from './_helpers.js';

const cat = (state: 'enabled' | 'provider_error'): FeatureCatalogue => ({
  features: { voice_transcripts: { category: 'ai', state, enabled: state === 'enabled' } },
});

afterEach(() => vi.restoreAllMocks());

describe('useFeatures', () => {
  it('loads the catalogue and follows workspace:updated {kind: features}', async () => {
    const handlers: Array<(evt: AppEvent) => void> = [];
    vi.spyOn(Poolse.prototype, 'onAppEvent').mockImplementation((fn) => {
      handlers.push(fn);
      return () => undefined;
    });
    const load = vi.fn(async () => cat('enabled'));
    const { result } = renderHookWithProvider(() => useFeatures({ load }), scriptedFetch([]));

    // Before the first load: shown by default, hidden with fallback false.
    expect(result.current.isEnabled('voice_transcripts')).toBe(true);
    expect(result.current.isEnabled('voice_transcripts', false)).toBe(false);
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.isEnabled('voice_transcripts')).toBe(true);
    expect(result.current.isEnabled('translation')).toBe(true);
    expect(result.current.isEnabled('translation', false)).toBe(false);

    act(() => {
      for (const h of handlers)
        h({
          type: 'workspace:updated',
          data: { kind: 'features', features: cat('provider_error').features },
        });
    });
    expect(result.current.stateOf('voice_transcripts')).toBe('provider_error');
    expect(result.current.isEnabled('voice_transcripts')).toBe(false);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('follows events on the admin shape through its catalogue', async () => {
    const handlers: Array<(evt: AppEvent) => void> = [];
    vi.spyOn(Poolse.prototype, 'onAppEvent').mockImplementation((fn) => {
      handlers.push(fn);
      return () => undefined;
    });
    const admin = {
      features: { voice_transcripts: true },
      catalogue: cat('enabled').features,
    } as unknown as FeatureCatalogue;
    const { result } = renderHookWithProvider(
      () => useFeatures({ load: async () => admin }),
      scriptedFetch([]),
    );
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.isEnabled('voice_transcripts')).toBe(true);
    act(() => {
      for (const h of handlers)
        h({
          type: 'workspace:updated',
          data: { kind: 'features', features: cat('provider_error').features },
        });
    });
    expect(result.current.isEnabled('voice_transcripts')).toBe(false);
    expect(result.current.catalogue?.features).toEqual({ voice_transcripts: true });
  });

  it('keeps the error of a failed load', async () => {
    const load = vi.fn(async () => {
      throw new Error('offline');
    });
    const { result } = renderHookWithProvider(() => useFeatures({ load }), scriptedFetch([]));
    await waitFor(() => expect(result.current.error?.message).toBe('offline'));
    expect(result.current.catalogue).toBeNull();
  });
});
