import type {
  CallBackground,
  CallDisconnectReason,
  TrackProcessorsModule,
  CallDevice,
  CallDeviceKind,
  CallParticipant,
  CallRoomStatus,
  CameraFacing,
  LiveKitModule,
} from '@poolse/sdk';
import { CallRoom } from '@poolse/sdk';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { usePoolse } from './provider.js';

/** How long a mid-call error (`CallRoom.onError`) stays in `error`. */
export const ROOM_ERROR_MS = 8000;

export interface UseCallRoomOptions {
  /**
   * `livekit-client`, imported by your app:
   *
   *     import * as livekit from 'livekit-client';
   *
   * Passed in rather than imported by the SDK because Metro bundles from
   * the static import graph and cannot follow the `require` that tsup
   * emits — a dependency the SDK imports for itself never reaches a
   * React Native bundle.
   */
  livekit: LiveKitModule;
  /** Publish the camera on join. An audio call starts with it off. */
  video?: boolean;
  /** Join muted. */
  muted?: boolean;
  /** Which camera to open with. Defaults to the front one. */
  facing?: CameraFacing;
  /**
   * How long the last participant may sit alone before {@link
   * UseCallRoom.alone} turns true, in milliseconds. Defaults to 1500.
   * Pass `0` to never report it. `'server'`: follow the install's
   * `alone_timeout_s` (+15 s), so the server ends the call first with
   * reason `alone` (see `CallRoomOptions.aloneGraceMs`).
   */
  aloneGraceMs?: number | 'server';
  /**
   * Bring the microphone and camera back by themselves when publish
   * permission returns (after accepting recording consent). Defaults to
   * true; false: call `republish` yourself.
   */
  republishOnPermission?: boolean;
  /**
   * `@livekit/track-processors` (`import * as trackProcessors from
   * '@livekit/track-processors'`) for background blur and replacement on
   * the web. Optional peer; without it `backgroundSupported` is false.
   */
  trackProcessors?: TrackProcessorsModule;
  /** Start with the browser's noise suppression on (default) or off. */
  noiseSuppression?: boolean;
}

export interface UseCallRoom {
  /**
   * The media object itself, for the data-channel hooks
   * (`useCallReactions`, `useScreenAnnotations`, `useCallQuality`). null
   * until there is a conversation.
   */
  room: CallRoom | null;
  /** Background blur / replacement can run here (CL7). */
  backgroundSupported: boolean;
  /** The chosen camera background. */
  background: CallBackground;
  /** Resolves false when it could not be applied (see `error`). */
  setBackground: (effect: CallBackground) => Promise<boolean>;
  noiseSuppression: boolean;
  setNoiseSuppression: (enabled: boolean) => Promise<void>;
  /** The connection dropped and LiveKit is bringing it back (CL15). */
  reconnecting: boolean;
  /**
   * Why the SFU connection last ended, or null while it hasn't. `moved`:
   * you took the call on another device — say so, and don't hang up.
   */
  disconnectReason: CallDisconnectReason | null;
  status: CallRoomStatus;
  /** Everyone on the call, the local participant first. */
  participants: CallParticipant[];
  cameraEnabled: boolean;
  micEnabled: boolean;
  /** You are sharing a screen or window. */
  screenSharing: boolean;
  /**
   * Whoever is sharing a screen right now (you included), or null. When
   * several share at once, the first in the roster.
   */
  sharingParticipant: CallParticipant | null;
  /**
   * Whether this platform can share a screen: a desktop browser, or a
   * native build with screen capture. Phone browsers cannot. Also hide
   * the control when the call's `screen_share_allowed` is false.
   */
  canShareScreen: boolean;
  /** Which camera is publishing. Meaningless while the camera is off. */
  facingMode: CameraFacing;
  /**
   * Selectable devices, refreshed as they are plugged in and removed.
   *
   * The web's answer to a phone's speaker button — a laptop has no
   * earpiece, but it does have several microphones and a pair of
   * headphones, and choosing between them is the same job. Sparse on
   * React Native, where routing goes through the platform audio session
   * instead (`setAudioOutput` in `@poolse/native`).
   */
  devices: Record<CallDeviceKind, CallDevice[]>;
  /** Device id in use per kind, where the platform reports one. */
  activeDevices: Partial<Record<CallDeviceKind, string>>;
  /** Move the call onto another camera, microphone or output. */
  selectDevice: (kind: CallDeviceKind, deviceId: string) => Promise<void>;
  /**
   * Re-read the device list.
   *
   * Called for you on connect and whenever devices change, so this is
   * for the case neither covers: a browser only reveals device ids and
   * labels once the page holds a matching permission, and the moment
   * that permission lands is not an event you can subscribe to. Call it
   * when opening a picker and the list will be right by the time it is
   * on screen.
   */
  refreshDevices: () => void;
  /**
   * Everyone else has gone and is not coming back.
   *
   * Turns true only after somebody else has actually been on the call,
   * so the caller waiting for an answer never trips it. Wire it to your
   * hang-up path — a peer whose app was killed or whose phone lost
   * signal never hangs up, and without this the survivor is
   * left on a call screen that will never close on its own.
   *
   *     useEffect(() => {
   *       if (media.alone) room.leave();
   *     }, [media.alone]);
   */
  alone: boolean;
  /**
   * Why the server ended the call you are in (`call:finished` `reason`),
   * or null while it runs: `alone` when you were left alone for the
   * install's `alone_timeout_s` (B007) — say "Ended: everyone else left"
   * (`callEndReasonText`). Cleared by the next `join()`.
   */
  endReason: string | null;
  /**
   * The last failure. A failed `join()` stays until the next attempt; a
   * problem during the call (`CallRoom.onError`: a device switch, screen
   * sharing, remote audio…) clears by itself after `ROOM_ERROR_MS`.
   */
  error: Error | null;
  /**
   * Whether this deployment has an SFU.
   *
   * `null` until a join has been attempted, then `false` if the API
   * answered 503: this deployment carries no call media.
   */
  sfuAvailable: boolean | null;
  /** Connect. Resolves `false` when there is no SFU. */
  join: () => Promise<boolean>;
  leave: () => void;
  setCameraEnabled: (enabled: boolean) => Promise<void>;
  toggleCamera: () => Promise<void>;
  /** Swap between the front and rear cameras. */
  switchCamera: () => Promise<void>;
  setMicrophoneEnabled: (enabled: boolean) => Promise<void>;
  toggleMic: () => Promise<void>;
  /** Share a screen (the platform's picker opens) or stop sharing. */
  setScreenShareEnabled: (enabled: boolean) => Promise<void>;
  toggleScreenShare: () => Promise<void>;
  /**
   * The SFU lets you publish. False while the call is recorded or
   * transcribed under `consent: "required"` and you haven't accepted —
   * show the consent prompt; you still hear and see everyone.
   */
  canPublish: boolean;
  /**
   * Turn the microphone and camera back on as you last had them. Done
   * for you when publish permission returns unless
   * `republishOnPermission: false`.
   */
  republish: () => Promise<void>;
}

/**
 * A call's media, carried by the SFU.
 *
 * Media only — who is in the room and whether it is live come from
 * `useRoom` / `useLiveCall`; this is what people sound and look like.
 * `useRoom` wraps it.
 *
 *     const media = useCallRoom(conversationId, { livekit, video: true });
 *     await media.join();
 *     await media.toggleCamera();
 *
 * The camera, the microphone and screen sharing can each be turned on
 * and off at any point during the call.
 */
export function useCallRoom(conversationId: string | null, opts: UseCallRoomOptions): UseCallRoom {
  const poolse = usePoolse();

  const [status, setStatus] = useState<CallRoomStatus>('idle');
  const [participants, setParticipants] = useState<CallParticipant[]>([]);
  const [cameraEnabled, setCamera] = useState(false);
  const [micEnabled, setMic] = useState(false);
  const [screenSharing, setScreen] = useState(false);
  const [canShareScreen, setCanShare] = useState(false);
  const [facingMode, setFacing] = useState<CameraFacing>(opts.facing ?? 'user');
  const [alone, setAlone] = useState(false);
  const [endReason, setEndReason] = useState<string | null>(null);
  const statusRef = useRef<CallRoomStatus>('idle');
  statusRef.current = status;
  const [devices, setDevices] = useState<Record<CallDeviceKind, CallDevice[]>>({
    videoinput: [],
    audioinput: [],
    audiooutput: [],
  });
  const [activeDevices, setActiveDevices] = useState<Partial<Record<CallDeviceKind, string>>>({});
  const [error, setError] = useState<Error | null>(null);
  const [sfuAvailable, setSfuAvailable] = useState<boolean | null>(null);
  const [canPublish, setCanPublish] = useState(true);
  const [background, setBackgroundState] = useState<CallBackground>({ type: 'none' });
  const [noiseSuppression, setNoise] = useState(opts.noiseSuppression ?? true);
  const [reconnecting, setReconnecting] = useState(false);
  const [disconnectReason, setDisconnectReason] = useState<CallDisconnectReason | null>(null);

  // Kept current, but read only when a room is built.
  //
  // This used to pin the FIRST value, which quietly broke every video
  // call. The options are an inline object literal, so pinning avoided
  // rebuilding the room on each render — but a call screen mounts long
  // before a call exists, and at that point `video` is false because
  // nothing is ringing yet. The room was then constructed later, on the
  // conversation id arriving, from options captured when there was no
  // call: audio, always. Cameras never opened on a video call and the
  // toggle looked broken.
  //
  // Assigning during render keeps the ref current without triggering
  // one, and the memo below still only reads it when it actually
  // constructs a room — so nothing rebuilds per render either.
  const optsRef = useRef(opts);
  optsRef.current = opts;

  // Whether THIS hook holds the room. Leaving without having joined
  // would release a claim we never made.
  const joined = useRef(false);
  // Errors a failed join() threw. CallRoom reports them through onError
  // too, and those must stay until the caller retries: the 8 s clear is
  // for problems in a call that is otherwise up.
  const joinFailures = useRef(new WeakSet<Error>());

  /**
   * The room this hook is currently responsible for.
   *
   * Connecting takes time, and a call can end during it — the far side
   * hangs up, the user navigates away, the conversation changes. When
   * that happened the effect's cleanup ran while `joined` was still
   * false, because `join()` had not resolved yet, so nothing released
   * the room. The connection then completed into a room no component
   * held: audio flowing, no UI, and no way to hang it up.
   *
   * Comparing against this on resolve is what closes that window.
   */
  const held = useRef<CallRoom | null>(null);

  const room = useMemo(() => {
    if (!conversationId) return null;

    return poolse.call(conversationId, {
      livekit: optsRef.current.livekit,
      ...(optsRef.current.video !== undefined ? { video: optsRef.current.video } : {}),
      ...(optsRef.current.muted !== undefined ? { muted: optsRef.current.muted } : {}),
      ...(optsRef.current.facing !== undefined ? { facing: optsRef.current.facing } : {}),
      ...(optsRef.current.aloneGraceMs !== undefined
        ? { aloneGraceMs: optsRef.current.aloneGraceMs }
        : {}),
      ...(optsRef.current.republishOnPermission !== undefined
        ? { republishOnPermission: optsRef.current.republishOnPermission }
        : {}),
      ...(optsRef.current.trackProcessors
        ? { trackProcessors: optsRef.current.trackProcessors }
        : {}),
      ...(optsRef.current.noiseSuppression !== undefined
        ? { noiseSuppression: optsRef.current.noiseSuppression }
        : {}),
    });
  }, [poolse, conversationId]);

  // Track state changes that originate below React — a camera that
  // failed to start, or the SFU dropping us — rather than assuming our
  // last call succeeded.
  const refreshDevices = useCallback((target: CallRoom) => {
    void Promise.all([
      target.listDevices('videoinput'),
      target.listDevices('audioinput'),
      target.listDevices('audiooutput'),
    ]).then(([videoinput, audioinput, audiooutput]) => {
      setDevices({ videoinput, audioinput, audiooutput });

      // Built by omission rather than by assigning undefined: under
      // `exactOptionalPropertyTypes` a present-but-undefined key is not
      // the same as an absent one, and "the platform does not report
      // this" is genuinely absence.
      const active: Partial<Record<CallDeviceKind, string>> = {};
      for (const kind of ['videoinput', 'audioinput', 'audiooutput'] as const) {
        const id = target.getActiveDevice(kind);
        if (id) active[kind] = id;
      }
      setActiveDevices(active);
    });
  }, []);

  const sync = useCallback((target: CallRoom | null) => {
    if (!target) return;
    setCamera(target.isCameraEnabled());
    setMic(target.isMicrophoneEnabled());
    setScreen(target.isScreenShareEnabled());
    setCanShare(target.canShareScreen());
    setFacing(target.getFacingMode());
    setCanPublish(target.canPublish());
  }, []);

  useEffect(() => {
    // The previous call's error is not this one's.
    setError(null);
    if (!room) {
      setStatus('idle');
      setParticipants([]);
      return;
    }

    setStatus(room.getStatus());
    setParticipants(room.getParticipants());

    held.current = room;

    // Latched rather than pulsed: a consumer that hangs up in an effect
    // needs the signal to survive until it has been read, and a call
    // that has been abandoned is never un-abandoned.
    setAlone(false);

    const offStatus = room.onStatus(setStatus);
    const offRoster = room.onParticipants((next) => {
      setParticipants(next);
      sync(room);
    });
    const offAlone = room.onAlone(() => setAlone(true));

    const offDevices = room.onDevices(() => refreshDevices(room));
    // A problem mid-call is news, not a state: it clears by itself
    // unless something newer replaced it.
    let errorTimer: ReturnType<typeof setTimeout> | null = null;
    const offError = room.onError((err) => {
      setError(err);
      if (errorTimer) clearTimeout(errorTimer);
      errorTimer = setTimeout(() => {
        errorTimer = null;
        if (joinFailures.current.has(err)) return;
        setError((now) => (now === err ? null : now));
      }, ROOM_ERROR_MS);
    });
    const offPublish = room.onPublishPermission(() => sync(room));
    setReconnecting(room.isReconnecting());
    setDisconnectReason(null);
    setBackgroundState(room.getBackground());
    setNoise(room.isNoiseSuppressionEnabled());
    const offReconnect = room.onReconnecting(setReconnecting);
    const offDisconnect = room.onDisconnected(setDisconnectReason);

    return () => {
      offStatus();
      offRoster();
      offAlone();
      offDevices();
      offError();
      if (errorTimer) clearTimeout(errorTimer);
      offPublish();
      offReconnect();
      offDisconnect();
      held.current = null;
      // Unmounting mid-call must disconnect, or the SFU keeps publishing
      // a participant nobody is behind.
      if (joined.current) {
        joined.current = false;
        room.leave();
      }
    };
  }, [room, sync, refreshDevices]);

  // The server ending the call we are in (B007: `alone`), with its reason.
  useEffect(() => {
    setEndReason(null);
    if (!conversationId) return;
    return poolse.realtime.conversation(conversationId).onCallFinished((evt) => {
      const s = statusRef.current;
      if (s !== 'connected' && s !== 'connecting') return;
      setEndReason(evt?.reason ?? 'finished');
    });
  }, [poolse, conversationId]);

  const join = useCallback(async (): Promise<boolean> => {
    const target = room;
    if (!target) return false;
    setError(null);
    setEndReason(null);

    try {
      const connected = await target.join();

      // Superseded while connecting. Release it here — the cleanup that
      // would normally have done so already ran, and found nothing to
      // release because this promise had not resolved yet.
      if (held.current !== target) {
        if (connected) target.leave();
        return false;
      }

      joined.current = connected;
      setSfuAvailable(connected);
      sync(target);
      // Only once connected: enumerating before the call holds its
      // permissions gives a list of unlabelled placeholders.
      if (connected) refreshDevices(target);
      return connected;
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      joinFailures.current.add(error);
      setError(error);
      // A thrown join is a real failure, not a missing SFU — the caller
      // should surface it rather than quietly falling back.
      setSfuAvailable(true);
      return false;
    }
  }, [room, sync, refreshDevices]);

  const leave = useCallback(() => {
    if (!joined.current) return;
    joined.current = false;
    room?.leave();
  }, [room]);

  const setCameraEnabled = useCallback(
    async (enabled: boolean) => {
      if (!room) return;
      await room.setCameraEnabled(enabled);
      sync(room);
    },
    [room, sync],
  );

  const setMicrophoneEnabled = useCallback(
    async (enabled: boolean) => {
      if (!room) return;
      await room.setMicrophoneEnabled(enabled);
      sync(room);
    },
    [room, sync],
  );

  // Read the live value rather than the rendered one: a toggle fired
  // twice quickly would otherwise both read the same stale state and
  // end up where it started.
  const toggleCamera = useCallback(async () => {
    if (!room) return;
    await setCameraEnabled(!room.isCameraEnabled());
  }, [room, setCameraEnabled]);

  const toggleMic = useCallback(async () => {
    if (!room) return;
    await setMicrophoneEnabled(!room.isMicrophoneEnabled());
  }, [room, setMicrophoneEnabled]);

  const setScreenShareEnabled = useCallback(
    async (enabled: boolean) => {
      if (!room) return;
      await room.setScreenShareEnabled(enabled);
      sync(room);
    },
    [room, sync],
  );

  const toggleScreenShare = useCallback(async () => {
    if (!room) return;
    await setScreenShareEnabled(!room.isScreenShareEnabled());
  }, [room, setScreenShareEnabled]);

  const sharingParticipant = useMemo(
    () => participants.find((p) => p.screenSharing) ?? null,
    [participants],
  );

  const switchCamera = useCallback(async () => {
    if (!room) return;
    await room.switchCamera();
    setFacing(room.getFacingMode());
  }, [room]);

  const refresh = useCallback(() => {
    if (room) refreshDevices(room);
  }, [room, refreshDevices]);

  const selectDevice = useCallback(
    async (kind: CallDeviceKind, deviceId: string) => {
      if (!room) return;
      await room.setActiveDevice(kind, deviceId);
      setActiveDevices((current) => ({
        ...current,
        [kind]: room.getActiveDevice(kind) ?? deviceId,
      }));
    },
    [room],
  );

  const republish = useCallback(async () => {
    if (!room) return;
    await room.republish();
    sync(room);
  }, [room, sync]);

  const setBackground = useCallback(
    async (effect: CallBackground) => {
      if (!room) return false;
      setBackgroundState(effect);
      return room.setBackground(effect);
    },
    [room],
  );

  const setNoiseSuppression = useCallback(
    async (enabled: boolean) => {
      setNoise(enabled);
      await room?.setNoiseSuppression(enabled);
    },
    [room],
  );

  return {
    room,
    backgroundSupported: room?.backgroundSupported() ?? false,
    background,
    setBackground,
    noiseSuppression,
    setNoiseSuppression,
    reconnecting,
    disconnectReason,
    status,
    participants,
    cameraEnabled,
    micEnabled,
    screenSharing,
    sharingParticipant,
    canShareScreen,
    facingMode,
    alone,
    endReason,
    devices,
    activeDevices,
    refreshDevices: refresh,
    error,
    sfuAvailable,
    join,
    leave,
    setCameraEnabled,
    toggleCamera,
    switchCamera,
    selectDevice,
    setMicrophoneEnabled,
    toggleMic,
    setScreenShareEnabled,
    toggleScreenShare,
    canPublish,
    republish,
  };
}
