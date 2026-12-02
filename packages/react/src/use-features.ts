import type { FeatureCatalogue, FeatureKey, FeatureState } from '@poolse/sdk';
import { featureState, featuresFromAppEvent, isFeatureEnabled } from '@poolse/sdk';
import { useCallback, useEffect, useRef, useState } from 'react';
import { usePoolse } from './provider.js';

export interface UseFeaturesOptions {
  /**
   * Fetch the catalogue — the app's Workspace client:
   * `GET /workspace/v1/features` (or `/admin/features` on admin screens).
   */
  load: () => Promise<FeatureCatalogue>;
  /** A catalogue the app already has (e.g. from a cache), shown until the first load lands. */
  initial?: FeatureCatalogue | null;
}

export interface UseFeaturesState {
  catalogue: FeatureCatalogue | null;
  loading: boolean;
  error: Error | null;
  /**
   * Whether a feature works; `fallback` until the catalogue names it (not
   * loaded, an older server, an unknown key): `true` by default, as
   * `isFeatureEnabled`.
   */
  isEnabled: (key: FeatureKey | string, fallback?: boolean) => boolean;
  /** A feature's state, or `null` when not known. */
  stateOf: (key: FeatureKey | string) => FeatureState | null;
  /** Load again (e.g. after an admin saved a key). */
  refresh: () => Promise<void>;
}

/**
 * The workspace's feature states (B003), kept live: replaced on
 * `workspace:updated` `{kind: "features"}` and loaded again when the
 * socket reconnects (events sent while it was down aren't replayed).
 *
 *     const features = useFeatures({ load: () => workspace.features() });
 *     {features.isEnabled('voice_transcripts') && <TranscriptToggle />}
 */
export function useFeatures({ load, initial = null }: UseFeaturesOptions): UseFeaturesState {
  const chat = usePoolse();
  const [catalogue, setCatalogue] = useState<FeatureCatalogue | null>(initial);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const loadRef = useRef(load);
  loadRef.current = load;
  // A live event newer than a load in flight wins over that load.
  const gen = useRef(0);
  const mounted = useRef(true);

  const refresh = useCallback(async () => {
    const mine = ++gen.current;
    setLoading(true);
    try {
      const next = await loadRef.current();
      if (mounted.current && mine === gen.current) {
        setCatalogue(next);
        setError(null);
      }
    } catch (err) {
      if (mounted.current && mine === gen.current)
        setError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      if (mounted.current && mine === gen.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    void refresh();
    const offEvent = chat.onAppEvent((evt) => {
      const features = featuresFromAppEvent(evt);
      if (!features) return;
      gen.current += 1;
      setLoading(false);
      // The admin shape keeps its boolean `features`; the statuses live in `catalogue`.
      setCatalogue((prev) =>
        prev?.catalogue ? { ...prev, catalogue: features } : { ...(prev ?? {}), features },
      );
    });
    let wasConnected = chat.realtime.getStatus() === 'connected';
    let connectedBefore = wasConnected;
    const offStatus = chat.realtime.onStatus((status) => {
      const reconnected = status === 'connected' && !wasConnected && connectedBefore;
      wasConnected = status === 'connected';
      connectedBefore ||= wasConnected;
      if (reconnected) void refresh();
    });
    return () => {
      mounted.current = false;
      offEvent();
      offStatus();
    };
  }, [chat, refresh]);

  const isEnabled = useCallback(
    (key: FeatureKey | string, fallback = true) => isFeatureEnabled(catalogue, key, fallback),
    [catalogue],
  );
  const stateOf = useCallback(
    (key: FeatureKey | string) => featureState(catalogue, key),
    [catalogue],
  );

  return { catalogue, loading, error, isEnabled, stateOf, refresh };
}
