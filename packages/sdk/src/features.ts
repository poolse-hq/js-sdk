// Feature states (B003): one catalogue of features, each with a state the
// server computes from what is set up and whether its providers answer.
// The Workspace API serves it (`GET /workspace/v1/features`, admins
// `GET /workspace/v1/admin/features`) and sends changes live as
// `app:event` `workspace:updated` `{kind: "features", features}`.
// Apps hide or disable whatever isn't `enabled` instead of assuming an AI
// feature works.
//
//     const cat = await workspace.get('/features');   // the app's own Workspace client
//     if (!isFeatureEnabled(cat, 'voice_transcripts')) hideTranscripts();
//     const off = chat.onAppEvent((evt) => {
//       const next = featuresFromAppEvent(evt);
//       if (next) cat = { ...cat, features: next };
//     });

import type { AppEvent } from './realtime/types.js';

/**
 * - `enabled`: works.
 * - `not_set_up`: something it needs isn't configured (no key, no worker).
 * - `misconfigured`: configured, but the provider refuses it (a bad key).
 * - `provider_error`: the provider can't serve right now (balance used up, quota, outage).
 * - `off`: switched off on purpose (not an error; hide it).
 */
export type FeatureState = 'enabled' | 'not_set_up' | 'misconfigured' | 'provider_error' | 'off';

export type FeatureCategory = 'core' | 'ai' | 'integration';

/** Known feature keys; the server may send more, and apps ignore keys they don't know. */
export type FeatureKey =
  | 'messaging'
  | 'channels'
  | 'notes'
  | 'docs'
  | 'tasks'
  | 'files'
  | 'search'
  | 'calls'
  | 'recording'
  | 'transcription'
  | 'captions'
  | 'voice_transcripts'
  | 'video_message_summaries'
  | 'summaries'
  | 'meeting_ask'
  | 'notetaker'
  | 'catch_up'
  | 'translation'
  | 'agents'
  | 'agent_briefs'
  | 'voice_agent'
  | 'recording_transcripts'
  | 'email'
  | 'push'
  | 'sso'
  | 'ldap'
  | 'scim'
  | 'calendar_sync';

export interface FeatureStatus {
  category?: FeatureCategory;
  state: FeatureState;
  /** `state === 'enabled'`. */
  enabled: boolean;
  /** A sentence for people on why it isn't enabled; may be shown to members. Null when enabled. */
  reason?: string | null;
  /** What an admin should do. Show to admins only. */
  admin_action?: string | null;
  /** The services it needs (`speech`, `model`, `calls`, …). */
  requires?: string[];
  /** When it entered this state. */
  since?: string | null;
}

export interface ServiceStatus {
  state: FeatureState;
  reason?: string | null;
  admin_action?: string | null;
  /** Admin listing only: the provider's raw error text. */
  detail?: string | null;
  provider?: string | null;
  checked_at?: string | null;
}

export interface FeatureChecklistItem {
  service: string;
  state: FeatureState;
  reason?: string | null;
  admin_action?: string | null;
}

/** `GET /workspace/v1/features` (and the admin variant, with `checklist`). */
export interface FeatureCatalogue {
  features: Record<string, FeatureStatus>;
  services?: Record<string, ServiceStatus>;
  checked_at?: string | null;
  /** Admin only: everything not enabled, as a setup checklist. */
  checklist?: FeatureChecklistItem[];
}

type Catalogue = Pick<FeatureCatalogue, 'features'> | null | undefined;

/** A feature's state, or `null` when the catalogue doesn't name it (an older server, or not loaded). */
export function featureState(catalogue: Catalogue, key: FeatureKey | string): FeatureState | null {
  const f = catalogue?.features?.[key];
  if (!f) return null;
  if (f.state) return f.state;
  return f.enabled ? 'enabled' : 'off';
}

/**
 * Whether the feature works. `fallback` is the answer when the catalogue
 * doesn't name it (not loaded yet, or an older server): `false` by
 * default, so AI features stay hidden until the server says they work.
 */
export function isFeatureEnabled(
  catalogue: Catalogue,
  key: FeatureKey | string,
  fallback = false,
): boolean {
  const s = featureState(catalogue, key);
  return s === null ? fallback : s === 'enabled';
}

/** A short label for a state ("Not set up", "Provider error", …), for admin screens and disabled controls. */
export function featureStateLabel(state: FeatureState): string {
  switch (state) {
    case 'enabled':
      return 'Enabled';
    case 'not_set_up':
      return 'Not set up';
    case 'misconfigured':
      return 'Misconfigured';
    case 'provider_error':
      return 'Provider error';
    case 'off':
      return 'Off';
  }
}

/**
 * The new feature map from a `workspace:updated` `{kind: "features"}`
 * app event, or `null` for any other event. Apps replace their copy.
 */
export function featuresFromAppEvent(
  evt: AppEvent | null | undefined,
): Record<string, FeatureStatus> | null {
  if (!evt || evt.type !== 'workspace:updated') return null;
  const data = evt.data ?? {};
  if (data['kind'] !== 'features') return null;
  const features = data['features'];
  if (!features || typeof features !== 'object' || Array.isArray(features)) return null;
  return features as Record<string, FeatureStatus>;
}
