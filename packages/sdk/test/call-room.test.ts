import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CallRoom } from '../src/voice/call-room.js';
import type {
  CallConnection,
  LiveKitLocalParticipant,
  LiveKitModule,
  LiveKitParticipant,
  LiveKitPublication,
  LiveKitRoomHandle,
} from '../src/voice/livekit-types.js';

// No real SFU here. What matters is the contract with the app: that a
// deployment without an SFU is distinguishable from a broken one, that
// the camera and microphone are only published after the room accepts
// us, and that the roster reflects what people are actually sending.

const CONNECTION: CallConnection = {
  url: 'wss://livekit.example.com',
  token: 'tok',
  room: 'conversation:c-1',
  expires_at: 9_999_999_999,
};

function fakeParticipant(
  identity: string,
  overrides: Partial<LiveKitParticipant> & {
    cameraTrack?: LiveKitPublication;
    screenTrack?: LiveKitPublication;
  } = {},
): LiveKitParticipant {
  return {
    identity,
    name: overrides.name,
    isMicrophoneEnabled: overrides.isMicrophoneEnabled ?? true,
    isCameraEnabled: overrides.isCameraEnabled ?? false,
    isSpeaking: overrides.isSpeaking ?? false,
    getTrackPublication: (source: string) =>
      source === 'camera'
        ? overrides.cameraTrack
        : source === 'screen_share'
          ? overrides.screenTrack
          : undefined,
  };
}

interface Harness {
  module: LiveKitModule;
  room: LiveKitRoomHandle;
  local: LiveKitLocalParticipant;
  handlers: Map<string, (...args: never[]) => void>;
  connect: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
}

function harness(opts: { connectRejects?: boolean; screenShareRejects?: Error } = {}): Harness {
  const handlers = new Map<string, (...args: never[]) => void>();

  const local = {
    identity: 'u-self',
    isMicrophoneEnabled: false,
    isCameraEnabled: false,
    isSpeaking: false,
    getTrackPublication: () => undefined,
    setCameraEnabled: vi.fn(async (enabled: boolean) => {
      local.isCameraEnabled = enabled;
    }),
    setMicrophoneEnabled: vi.fn(async (enabled: boolean) => {
      local.isMicrophoneEnabled = enabled;
    }),
    isScreenShareEnabled: false,
    setScreenShareEnabled: vi.fn(async (enabled: boolean) => {
      if (opts.screenShareRejects) throw opts.screenShareRejects;
      local.isScreenShareEnabled = enabled;
    }),
  } as unknown as LiveKitLocalParticipant & {
    isCameraEnabled: boolean;
    isMicrophoneEnabled: boolean;
    isScreenShareEnabled: boolean;
  };

  const connect = vi.fn(async () => {
    if (opts.connectRejects) throw new Error('sfu unreachable');
  });
  const disconnect = vi.fn(async () => {});

  const room = {
    localParticipant: local,
    remoteParticipants: new Map<string, LiveKitParticipant>(),
    connect,
    disconnect,
    on: (event: string, handler: (...args: never[]) => void) => handlers.set(event, handler),
    off: (event: string) => handlers.delete(event),
  } as unknown as LiveKitRoomHandle;

  const module: LiveKitModule = {
    Room: function Room(this: unknown) {
      return room;
    } as unknown as LiveKitModule['Room'],
    RoomEvent: {
      ParticipantConnected: 'participantConnected',
      ParticipantDisconnected: 'participantDisconnected',
      TrackSubscribed: 'trackSubscribed',
      TrackUnsubscribed: 'trackUnsubscribed',
      TrackMuted: 'trackMuted',
      TrackUnmuted: 'trackUnmuted',
      LocalTrackPublished: 'localTrackPublished',
      LocalTrackUnpublished: 'localTrackUnpublished',
      ActiveSpeakersChanged: 'activeSpeakersChanged',
      Disconnected: 'disconnected',
    },
    Track: { Source: { Camera: 'camera', Microphone: 'microphone' } },
  };

  return { module, room, local, handlers, connect, disconnect };
}

describe('CallRoom availability', () => {
  it('reports no-SFU as false rather than throwing', async () => {
    // A deployment without an SFU is a supported configuration, not a
    // failure. The caller falls back to the mesh; telling the user their
    // call failed would be wrong.
    const h = harness();
    const room = new CallRoom({ livekit: h.module, tokenProvider: async () => null });

    await expect(room.join()).resolves.toBe(false);
    expect(room.getStatus()).toBe('idle');
    expect(h.connect).not.toHaveBeenCalled();
  });

  it('a token error is a real failure and surfaces', async () => {
    const h = harness();
    const room = new CallRoom({
      livekit: h.module,
      tokenProvider: async () => {
        throw new Error('403');
      },
    });

    await expect(room.join()).rejects.toThrow(/call token unavailable/);
    expect(room.getStatus()).toBe('error');
  });

  it('a failed connection tears down rather than leaving a half-open room', async () => {
    const h = harness({ connectRejects: true });
    const room = new CallRoom({ livekit: h.module, tokenProvider: async () => CONNECTION });

    await expect(room.join()).rejects.toThrow(/call media failed/);
    expect(h.disconnect).toHaveBeenCalled();
  });
});

describe('CallRoom join races', () => {
  it('two joins at once share one connection', async () => {
    const h = harness();
    let rooms = 0;
    const Room = h.module.Room;
    h.module.Room = function (this: unknown, ...a: never[]) {
      rooms += 1;
      return (Room as unknown as (...x: never[]) => unknown).apply(this, a);
    } as unknown as typeof h.module.Room;
    const room = new CallRoom({ livekit: h.module, tokenProvider: async () => CONNECTION });
    const [a, b] = await Promise.all([room.join(), room.join()]);
    expect([a, b]).toEqual([true, true]);
    expect(rooms).toBe(1);
    expect(h.connect).toHaveBeenCalledTimes(1);
    // Two holders: one leave keeps the call up.
    room.leave();
    expect(h.disconnect).not.toHaveBeenCalled();
    room.leave();
    await Promise.resolve();
    expect(h.disconnect).toHaveBeenCalled();
  });

  it('leaving while the token is fetched never connects', async () => {
    const h = harness();
    let give!: (c: typeof CONNECTION) => void;
    const room = new CallRoom({
      livekit: h.module,
      tokenProvider: () => new Promise((r) => (give = r)),
    });
    const joining = room.join();
    room.leave();
    give(CONNECTION);
    await expect(joining).resolves.toBe(false);
    expect(h.connect).not.toHaveBeenCalled();
    expect(room.getStatus()).toBe('idle');
  });

  it('joining again while a left join is still fetching its token connects', async () => {
    const h = harness();
    const gives: Array<(c: typeof CONNECTION) => void> = [];
    const room = new CallRoom({
      livekit: h.module,
      tokenProvider: () => new Promise((r) => gives.push(r)),
    });
    const first = room.join();
    room.leave(); // the first join is still waiting for its token
    const second = room.join();
    gives[0]!(CONNECTION); // the abandoned join lets go...
    await expect(first).resolves.toBe(false);
    await vi.waitFor(() => expect(gives).toHaveLength(2)); // ...then the second fetches its own
    gives[1]!(CONNECTION);
    await expect(second).resolves.toBe(true);
    expect(room.getStatus()).toBe('connected');
    expect(h.connect).toHaveBeenCalledTimes(1);
    // One holder: a single leave ends the call.
    room.leave();
    await Promise.resolve();
    expect(h.disconnect).toHaveBeenCalledTimes(1);
  });

  it('joining again while a left join is still connecting to the SFU connects', async () => {
    const h = harness();
    let fail: ((e: Error) => void) | null = null;
    h.connect.mockImplementationOnce(() => new Promise<void>((_r, reject) => (fail = reject)));
    // Like LiveKit: disconnecting mid-connect makes connect() reject.
    h.disconnect.mockImplementation(async () => fail?.(new Error('disconnected')));
    const room = new CallRoom({ livekit: h.module, tokenProvider: async () => CONNECTION });
    const first = room.join();
    await vi.waitFor(() => expect(h.connect).toHaveBeenCalledTimes(1));
    room.leave();
    const second = room.join();
    await expect(first).resolves.toBe(false);
    await expect(second).resolves.toBe(true);
    expect(room.getStatus()).toBe('connected');
    expect(h.connect).toHaveBeenCalledTimes(2);
    const disconnects = h.disconnect.mock.calls.length;
    room.leave();
    await Promise.resolve();
    expect(h.disconnect.mock.calls.length).toBe(disconnects + 1);
  });

  it("a late Disconnected from the left room doesn't touch a quick rejoin", async () => {
    const rooms: Array<{ handlers: Map<string, (...a: never[]) => void>; release: () => void }> =
      [];
    const module = {
      ...harness().module,
      Room: function Room(this: unknown) {
        const handlers = new Map<string, (...a: never[]) => void>();
        let release!: () => void;
        const r = {
          localParticipant: harness().local,
          remoteParticipants: new Map(),
          connect: vi.fn(async () => {}),
          disconnect: vi.fn(() => new Promise<void>((done) => (release = done))),
          on: (e: string, h: (...a: never[]) => void) => handlers.set(e, h),
          off: (e: string) => handlers.delete(e),
        };
        rooms.push({ handlers, release: () => release() });
        return r;
      } as unknown as LiveKitModule['Room'],
    } as LiveKitModule;
    const room = new CallRoom({ livekit: module, tokenProvider: async () => CONNECTION });
    const reasons: string[] = [];
    room.onDisconnected((why) => reasons.push(why));
    await room.join();
    room.leave(); // the first room is still disconnecting
    await room.join();
    expect(room.getStatus()).toBe('connected');
    rooms[0]!.handlers.get('disconnected')?.(1 as never);
    rooms[0]!.release();
    await new Promise((r) => setTimeout(r, 0));
    expect(room.getStatus()).toBe('connected');
    expect(reasons).toEqual([]);
  });

  it('a call the SFU dropped can be joined again', async () => {
    const h = harness();
    const room = new CallRoom({ livekit: h.module, tokenProvider: async () => CONNECTION });
    await room.join();
    h.handlers.get('disconnected')?.(undefined as never);
    await Promise.resolve();
    await room.join();
    expect(h.connect).toHaveBeenCalledTimes(2);
  });
});

describe('CallRoom publishing', () => {
  it('publishes only after the room accepts us', async () => {
    // Acquiring the camera before connecting would light the capture
    // indicator for a call that may never happen.
    const order: string[] = [];
    const h = harness();
    h.connect.mockImplementation(async () => void order.push('connect'));
    (h.local.setMicrophoneEnabled as ReturnType<typeof vi.fn>).mockImplementation(async () => {
      order.push('mic');
    });
    (h.local.setCameraEnabled as ReturnType<typeof vi.fn>).mockImplementation(async () => {
      order.push('camera');
    });

    const room = new CallRoom({
      livekit: h.module,
      tokenProvider: async () => CONNECTION,
      video: true,
    });
    await room.join();

    expect(order).toEqual(['connect', 'mic', 'camera']);
  });

  it('an audio call does not touch the camera at all', async () => {
    const h = harness();
    const room = new CallRoom({ livekit: h.module, tokenProvider: async () => CONNECTION });

    await room.join();

    expect(h.local.setCameraEnabled).not.toHaveBeenCalled();
    expect(h.local.setMicrophoneEnabled).toHaveBeenCalledWith(true);
  });

  it('joins muted when asked', async () => {
    const h = harness();
    const room = new CallRoom({
      livekit: h.module,
      tokenProvider: async () => CONNECTION,
      muted: true,
    });

    await room.join();

    expect(h.local.setMicrophoneEnabled).toHaveBeenCalledWith(false);
  });

  it('turns the camera on and off mid-call', async () => {
    const h = harness();
    const room = new CallRoom({ livekit: h.module, tokenProvider: async () => CONNECTION });
    await room.join();

    await room.setCameraEnabled(true);
    expect(room.isCameraEnabled()).toBe(true);

    // Off must genuinely unpublish rather than send black frames, so the
    // capture indicator goes out and the uplink is freed.
    await room.setCameraEnabled(false);
    expect(room.isCameraEnabled()).toBe(false);
  });

  it('a refused camera does not end the call', async () => {
    const h = harness();
    (h.local.setCameraEnabled as ReturnType<typeof vi.fn>).mockRejectedValue(
      new Error('camera in use'),
    );

    const room = new CallRoom({ livekit: h.module, tokenProvider: async () => CONNECTION });
    await room.join();

    const errors: Error[] = [];
    room.onError((e) => errors.push(e));

    await expect(room.setCameraEnabled(true)).resolves.toBeUndefined();
    expect(room.getStatus()).toBe('connected');
    expect(errors[0]?.message).toMatch(/could not change camera/);
  });
});

// A desktop with no webcam threw NotFoundError from setCameraEnabled,
// which landed in join()'s catch and tore the whole call down — a video
// call was impossible on any machine without a camera, when it should
// have connected as audio.
describe('CallRoom missing capture devices', () => {
  it('connects a video call on a machine with no camera', async () => {
    const h = harness();
    h.local.setCameraEnabled = vi.fn(async () => {
      throw new Error('NotFoundError: Requested device not found');
    });

    const room = new CallRoom({
      livekit: h.module,
      tokenProvider: async () => CONNECTION,
      video: true,
    });

    const errors: Error[] = [];
    room.onError((e) => errors.push(e));

    await expect(room.join()).resolves.toBe(true);
    expect(room.getStatus()).toBe('connected');
    // Reported, so the UI can say which half is missing.
    expect(errors.at(-1)?.message).toMatch(/no camera available/);
    // …and the microphone still went out.
    expect(h.local.setMicrophoneEnabled).toHaveBeenCalled();
  });

  it('still connects when the microphone is refused', async () => {
    // Being able to hear the other side beats not connecting at all.
    const h = harness();
    h.local.setMicrophoneEnabled = vi.fn(async () => {
      throw new Error('NotAllowedError');
    });

    const room = new CallRoom({ livekit: h.module, tokenProvider: async () => CONNECTION });
    const errors: Error[] = [];
    room.onError((e) => errors.push(e));

    await expect(room.join()).resolves.toBe(true);
    expect(room.getStatus()).toBe('connected');
    expect(errors.at(-1)?.message).toMatch(/no microphone available/);
  });

  it('a genuinely unreachable SFU still fails the call', async () => {
    // The point is to survive a missing device, not to paper over a
    // room that never accepted us.
    const h = harness({ connectRejects: true });
    const room = new CallRoom({ livekit: h.module, tokenProvider: async () => CONNECTION });

    await expect(room.join()).rejects.toThrow(/call media failed/);
  });
});

describe('CallRoom roster', () => {
  it('marks the local participant as self', async () => {
    const h = harness();
    const room = new CallRoom({ livekit: h.module, tokenProvider: async () => CONNECTION });
    await room.join();

    const [self] = room.getParticipants();
    expect(self?.userId).toBe('u-self');
    expect(self?.isSelf).toBe(true);
  });

  it('identifies remote participants by poolse user id', async () => {
    // The token is minted with `sub` = the poolse user id, which is what
    // lets a client map a track back to a user without a second lookup.
    const h = harness();
    h.room.remoteParticipants.set('u-bob', fakeParticipant('u-bob', { name: 'Bob' }));

    const room = new CallRoom({ livekit: h.module, tokenProvider: async () => CONNECTION });
    await room.join();

    const bob = room.getParticipants().find((p) => p.userId === 'u-bob');
    expect(bob?.name).toBe('Bob');
    expect(bob?.isSelf).toBe(false);
  });

  it('reports no video track when the camera is muted', async () => {
    // Handing back a muted track renders a frozen last frame, which
    // reads as a stalled call rather than a camera that is off.
    const h = harness();
    h.room.remoteParticipants.set(
      'u-bob',
      fakeParticipant('u-bob', { cameraTrack: { track: {}, isMuted: true } }),
    );

    const room = new CallRoom({ livekit: h.module, tokenProvider: async () => CONNECTION });
    await room.join();

    expect(room.getParticipants().find((p) => p.userId === 'u-bob')?.videoTrack).toBeNull();
  });

  it('exposes a live camera track', async () => {
    const track = {};
    const h = harness();
    h.room.remoteParticipants.set(
      'u-bob',
      fakeParticipant('u-bob', {
        isCameraEnabled: true,
        cameraTrack: { track, isMuted: false },
      }),
    );

    const room = new CallRoom({ livekit: h.module, tokenProvider: async () => CONNECTION });
    await room.join();

    const bob = room.getParticipants().find((p) => p.userId === 'u-bob');
    expect(bob?.videoTrack).toBe(track);
    expect(bob?.cameraEnabled).toBe(true);
  });

  it('re-emits the roster when a participant joins', async () => {
    const h = harness();
    const room = new CallRoom({ livekit: h.module, tokenProvider: async () => CONNECTION });
    await room.join();

    const seen: number[] = [];
    room.onParticipants((ps) => seen.push(ps.length));

    h.room.remoteParticipants.set('u-bob', fakeParticipant('u-bob'));
    h.handlers.get('participantConnected')?.();

    expect(seen.at(-1)).toBe(2);
  });

  it('goes idle when the SFU drops us', async () => {
    // A call that looks live but carries nothing is the worst state to
    // leave the UI in.
    const h = harness();
    const room = new CallRoom({ livekit: h.module, tokenProvider: async () => CONNECTION });
    await room.join();
    expect(room.getStatus()).toBe('connected');

    h.handlers.get('disconnected')?.();

    expect(room.getStatus()).toBe('idle');
  });
});

// A call whose other participants hang up cleanly ends by signal —
// `call:hangup` travels over poolse's own channel. These cover the case
// where no signal is ever sent: the app was killed, the phone lost its
// network, the tab was closed. The only evidence is an empty roster.
describe('CallRoom abandonment', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  async function connected(aloneGraceMs = 1500) {
    const h = harness();
    const room = new CallRoom({
      livekit: h.module,
      tokenProvider: async () => CONNECTION,
      aloneGraceMs,
    });
    await room.join();
    return { h, room };
  }

  function arrive(h: Harness, id: string) {
    h.room.remoteParticipants.set(id, fakeParticipant(id));
    h.handlers.get('participantConnected')?.();
  }

  function depart(h: Harness, id: string) {
    h.room.remoteParticipants.delete(id);
    h.handlers.get('participantDisconnected')?.();
  }

  it('ends the call when the last other participant leaves', async () => {
    const { h, room } = await connected();
    const alone = vi.fn();
    room.onAlone(alone);

    arrive(h, 'u-bob');
    depart(h, 'u-bob');

    expect(alone).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1500);
    expect(alone).toHaveBeenCalledTimes(1);
  });

  it('never fires for a caller who has simply not been answered yet', async () => {
    // The caller connects first and is alone by definition until the
    // callee joins. Ending there would kill every outbound call.
    const { room } = await connected();
    const alone = vi.fn();
    room.onAlone(alone);

    vi.advanceTimersByTime(60_000);

    expect(alone).not.toHaveBeenCalled();
  });

  it('does not fire when somebody rejoins inside the grace period', async () => {
    const { h, room } = await connected();
    const alone = vi.fn();
    room.onAlone(alone);

    arrive(h, 'u-bob');
    depart(h, 'u-bob');
    vi.advanceTimersByTime(900);
    arrive(h, 'u-bob');
    vi.advanceTimersByTime(5_000);

    expect(alone).not.toHaveBeenCalled();
  });

  it('keeps a group call alive while anyone else is still there', async () => {
    const { h, room } = await connected();
    const alone = vi.fn();
    room.onAlone(alone);

    arrive(h, 'u-bob');
    arrive(h, 'u-cat');
    depart(h, 'u-bob');
    vi.advanceTimersByTime(10_000);

    expect(alone).not.toHaveBeenCalled();

    depart(h, 'u-cat');
    vi.advanceTimersByTime(1500);
    expect(alone).toHaveBeenCalledTimes(1);
  });

  it('can be switched off entirely', async () => {
    const { h, room } = await connected(0);
    const alone = vi.fn();
    room.onAlone(alone);

    arrive(h, 'u-bob');
    depart(h, 'u-bob');
    vi.advanceTimersByTime(60_000);

    expect(alone).not.toHaveBeenCalled();
  });

  it("does not carry one call's history into the next", async () => {
    // `hasSeenPeer` surviving a teardown would let a re-joined room end
    // itself while the next callee was still picking up.
    const { h, room } = await connected();
    const alone = vi.fn();
    room.onAlone(alone);

    arrive(h, 'u-bob');
    depart(h, 'u-bob');
    vi.advanceTimersByTime(1500);
    expect(alone).toHaveBeenCalledTimes(1);

    room.leave();
    await vi.runAllTimersAsync();
    await room.join();

    vi.advanceTimersByTime(60_000);
    expect(alone).toHaveBeenCalledTimes(1);
  });
});

// Device lists come back as `MediaDeviceInfo`, a WebIDL interface whose
// fields live on the prototype. Spreading one yields `{}` — which
// shipped once as a picker full of unselectable blank rows.
describe('CallRoom devices', () => {
  /** Mimics WebIDL: values readable, but not own enumerable properties. */
  function mediaDeviceInfo(deviceId: string, kind: string, label: string) {
    return Object.create(
      Object.defineProperties(
        {},
        {
          deviceId: { get: () => deviceId, enumerable: false },
          kind: { get: () => kind, enumerable: false },
          label: { get: () => label, enumerable: false },
        },
      ),
    ) as { deviceId?: string; kind?: string; label?: string };
  }

  function withDevices(list: ReturnType<typeof mediaDeviceInfo>[]) {
    const h = harness();
    (h.module.Room as unknown as Record<string, unknown>)['getLocalDevices'] = async (
      kind?: string,
    ) => list.filter((d) => !kind || d.kind === kind);
    return h;
  }

  it('reads each field rather than spreading the device', async () => {
    const h = withDevices([
      mediaDeviceInfo('cam-1', 'videoinput', 'FaceTime HD Camera'),
      mediaDeviceInfo('cam-2', 'videoinput', 'Studio Display Camera'),
    ]);
    const room = new CallRoom({ livekit: h.module, tokenProvider: async () => CONNECTION });
    await room.join();

    expect(await room.listDevices('videoinput')).toEqual([
      { deviceId: 'cam-1', kind: 'videoinput', label: 'FaceTime HD Camera' },
      { deviceId: 'cam-2', kind: 'videoinput', label: 'Studio Display Camera' },
    ]);
  });

  it('drops the placeholder a browser returns before permission', async () => {
    // An ungranted device comes back with empty strings. Offering it is
    // a row that cannot be selected.
    const h = withDevices([
      mediaDeviceInfo('', 'audioinput', ''),
      mediaDeviceInfo('mic-1', 'audioinput', 'MacBook Pro Microphone'),
    ]);
    const room = new CallRoom({ livekit: h.module, tokenProvider: async () => CONNECTION });
    await room.join();

    expect(await room.listDevices('audioinput')).toEqual([
      { deviceId: 'mic-1', kind: 'audioinput', label: 'MacBook Pro Microphone' },
    ]);
  });

  it('filters by kind when falling back to enumerateDevices', async () => {
    // `getLocalDevices` filters for us; the plain browser API does not
    // and hands back every kind at once.
    const h = harness();
    const room = new CallRoom({ livekit: h.module, tokenProvider: async () => CONNECTION });
    await room.join();

    const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    Object.defineProperty(globalThis, 'navigator', {
      value: {
        mediaDevices: {
          enumerateDevices: async () => [
            mediaDeviceInfo('cam-1', 'videoinput', 'Camera'),
            mediaDeviceInfo('mic-1', 'audioinput', 'Mic'),
            mediaDeviceInfo('out-1', 'audiooutput', 'Speakers'),
          ],
        },
      },
      configurable: true,
    });

    try {
      expect(await room.listDevices('audiooutput')).toEqual([
        { deviceId: 'out-1', kind: 'audiooutput', label: 'Speakers' },
      ]);
    } finally {
      if (original) Object.defineProperty(globalThis, 'navigator', original);
    }
  });
});

describe('CallRoom camera selection', () => {
  it('opens the front camera rather than whatever the OS picks', async () => {
    // Android routinely defaults to the rear camera, which on a call is
    // never what anyone wants.
    const h = harness();
    const room = new CallRoom({
      livekit: h.module,
      tokenProvider: async () => CONNECTION,
      video: true,
    });
    await room.join();

    expect(h.local.setCameraEnabled).toHaveBeenCalledWith(true, { facingMode: 'user' });
    expect(room.getFacingMode()).toBe('user');
  });

  it('flips by restarting the track, so the far side never sees a gap', async () => {
    const restartTrack = vi.fn(async () => {});
    const h = harness();
    (h.local as unknown as { getTrackPublication: () => LiveKitPublication }).getTrackPublication =
      () => ({ videoTrack: { restartTrack } }) as LiveKitPublication;

    const room = new CallRoom({
      livekit: h.module,
      tokenProvider: async () => CONNECTION,
      video: true,
    });
    await room.join();

    await room.switchCamera();
    expect(restartTrack).toHaveBeenCalledWith({ facingMode: 'environment' });
    expect(room.getFacingMode()).toBe('environment');

    await room.switchCamera();
    expect(restartTrack).toHaveBeenLastCalledWith({ facingMode: 'user' });
    expect(room.getFacingMode()).toBe('user');
  });

  it('a refused flip leaves the call pointed where it was', async () => {
    const h = harness();
    (h.local as unknown as { getTrackPublication: () => LiveKitPublication }).getTrackPublication =
      () =>
        ({
          videoTrack: {
            restartTrack: async () => {
              throw new Error('single camera');
            },
          },
        }) as LiveKitPublication;

    const room = new CallRoom({
      livekit: h.module,
      tokenProvider: async () => CONNECTION,
      video: true,
    });
    await room.join();

    const errors: Error[] = [];
    room.onError((e) => errors.push(e));

    await room.switchCamera();

    expect(room.getFacingMode()).toBe('user');
    expect(errors.at(-1)?.message).toMatch(/could not switch camera/);
  });
});

describe('CallRoom reference counting', () => {
  it('a second holder reuses the connection', async () => {
    // A call screen and a roster can both hold the same call; opening a
    // second SFU connection would publish the microphone twice.
    const h = harness();
    const room = new CallRoom({ livekit: h.module, tokenProvider: async () => CONNECTION });

    await room.join();
    await room.join();

    expect(h.connect).toHaveBeenCalledTimes(1);
  });

  it('only the last holder leaving disconnects', async () => {
    const h = harness();
    const room = new CallRoom({ livekit: h.module, tokenProvider: async () => CONNECTION });

    await room.join();
    await room.join();

    room.leave();
    expect(h.disconnect).not.toHaveBeenCalled();

    room.leave();
    expect(h.disconnect).toHaveBeenCalled();
  });
});

// livekit-client does NOT play remote audio on the web — that is what
// `<RoomAudioRenderer />` exists for in their React package. Without an
// explicit attach a call connects, the roster is right, video flows, and
// nobody hears anything. The mesh always did this; the SFU path shipped
// without it and every call was silent on every platform.
describe('CallRoom remote audio', () => {
  // These tests run in vitest's `node` environment, so `document` is
  // stubbed rather than emulated — the code only needs `body.appendChild`,
  // and stubbing keeps the test honest about exactly what it touches.
  let appended: unknown[];

  beforeEach(() => {
    appended = [];
    vi.stubGlobal('document', {
      body: { appendChild: (el: unknown) => appended.push(el) },
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  function audioTrack() {
    const element = {
      autoplay: false,
      style: { display: '' },
      remove: vi.fn(),
    } as unknown as HTMLMediaElement;

    return {
      element,
      track: { kind: 'audio', attach: vi.fn(() => element), detach: vi.fn() },
    };
  }

  async function connected() {
    const h = harness();
    const room = new CallRoom({ livekit: h.module, tokenProvider: async () => CONNECTION });
    await room.join();
    return { h, room };
  }

  it('plays a subscribed remote audio track', async () => {
    const { h } = await connected();
    const { track, element } = audioTrack();

    h.handlers.get('trackSubscribed')?.(track as never);

    expect(track.attach).toHaveBeenCalled();
    expect(element.autoplay).toBe(true);
    // In the DOM (required for playback) but never laid out.
    expect(element.style.display).toBe('none');
    expect(appended).toContain(element);
  });

  it('ignores video tracks — the UI renders those', async () => {
    const { h } = await connected();
    const attach = vi.fn();

    h.handlers.get('trackSubscribed')?.({ kind: 'video', attach } as never);

    expect(attach).not.toHaveBeenCalled();
  });

  it('stops playing when the track goes away', async () => {
    const { h } = await connected();
    const { track, element } = audioTrack();

    h.handlers.get('trackSubscribed')?.(track as never);
    h.handlers.get('trackUnsubscribed')?.(track as never);

    expect(track.detach).toHaveBeenCalled();
    expect(element.remove).toHaveBeenCalled();
  });

  it('releases every sink on leave', async () => {
    // A held element keeps playing a call the user has hung up on.
    const { h, room } = await connected();
    const { track, element } = audioTrack();

    h.handlers.get('trackSubscribed')?.(track as never);
    room.leave();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(element.remove).toHaveBeenCalled();
  });

  it('does not attach the same track twice', async () => {
    const { h } = await connected();
    const { track } = audioTrack();

    h.handlers.get('trackSubscribed')?.(track as never);
    h.handlers.get('trackSubscribed')?.(track as never);

    expect(track.attach).toHaveBeenCalledTimes(1);
  });

  it('does nothing without a DOM, where the platform plays audio itself', async () => {
    // React Native has no document; LiveKit routes audio through the
    // native audio session there.
    const { h } = await connected();
    vi.stubGlobal('document', undefined);
    const { track } = audioTrack();

    h.handlers.get('trackSubscribed')?.(track as never);

    expect(track.attach).not.toHaveBeenCalled();
  });
});

describe('CallRoom screen sharing', () => {
  async function joined(opts: { screenShareRejects?: Error } = {}) {
    const h = harness(opts);
    const room = new CallRoom({ livekit: h.module, tokenProvider: async () => CONNECTION });
    await room.join();
    return { h, room };
  }

  it('starts and stops a share, with sound asked for', async () => {
    const { h, room } = await joined();

    await room.setScreenShareEnabled(true);
    expect(h.local.setScreenShareEnabled).toHaveBeenLastCalledWith(true, { audio: true });
    expect(room.isScreenShareEnabled()).toBe(true);

    await room.setScreenShareEnabled(false);
    expect(h.local.setScreenShareEnabled).toHaveBeenLastCalledWith(false, undefined);
    expect(room.isScreenShareEnabled()).toBe(false);
  });

  it('closing the picker is a choice, not an error', async () => {
    const cancelled = Object.assign(new Error('Permission denied'), { name: 'NotAllowedError' });
    const { room } = await joined({ screenShareRejects: cancelled });
    const errors: Error[] = [];
    room.onError((e) => errors.push(e));

    await room.setScreenShareEnabled(true);

    expect(errors).toEqual([]);
    expect(room.getStatus()).toBe('connected');
  });

  it('a refused share (workspace setting off) reports, and the call carries on', async () => {
    const { room } = await joined({ screenShareRejects: new Error('insufficient permissions') });
    const errors: Error[] = [];
    room.onError((e) => errors.push(e));

    await room.setScreenShareEnabled(true);

    expect(errors[0]?.message).toMatch(/could not share the screen/);
    expect(room.getStatus()).toBe('connected');
  });

  it('shows a remote share apart from their camera', async () => {
    const { h, room } = await joined();
    const screen = { track: { kind: 'video' }, isMuted: false };
    const camera = { track: { kind: 'video' }, isMuted: false };
    h.room.remoteParticipants.set(
      'u-bob',
      fakeParticipant('u-bob', { isCameraEnabled: true, cameraTrack: camera, screenTrack: screen }),
    );

    const bob = room.getParticipants().find((p) => p.userId === 'u-bob')!;
    expect(bob.screenSharing).toBe(true);
    expect(bob.screenTrack).toBe(screen.track);
    expect(bob.screenTrackRef?.source).toBe('screen_share');
    expect(bob.videoTrack).toBe(camera.track);
  });

  it('a platform without screen capture says so instead of failing', async () => {
    const { h, room } = await joined();
    delete (h.local as { setScreenShareEnabled?: unknown }).setScreenShareEnabled;
    const errors: Error[] = [];
    room.onError((e) => errors.push(e));

    expect(room.canShareScreen()).toBe(false);
    await room.setScreenShareEnabled(true);
    expect(errors[0]?.message).toMatch(/not available on this platform/);
  });
});

describe('CallRoom alone timeout from the server (B007)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function arrive(h: Harness, id: string) {
    h.room.remoteParticipants.set(id, fakeParticipant(id));
    h.handlers.get('participantConnected')?.();
  }

  function depart(h: Harness, id: string) {
    h.room.remoteParticipants.delete(id);
    h.handlers.get('participantDisconnected')?.();
  }

  it("aloneGraceMs: 'server' waits for the server's alone_timeout_s + 15 s (B007)", async () => {
    const h = harness();
    const room = new CallRoom({
      livekit: h.module,
      tokenProvider: async () => ({ ...CONNECTION, alone_timeout_s: 180 }),
      aloneGraceMs: 'server',
    });
    await room.join();
    const alone = vi.fn();
    room.onAlone(alone);
    arrive(h, 'u-bob');
    depart(h, 'u-bob');
    vi.advanceTimersByTime(194_000);
    expect(alone).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1_000);
    expect(alone).toHaveBeenCalledTimes(1);
  });

  it('the default stays 1.5 s even when the server sends alone_timeout_s (SDK-1)', async () => {
    const h = harness();
    const room = new CallRoom({
      livekit: h.module,
      tokenProvider: async () => ({ ...CONNECTION, alone_timeout_s: 180 }),
    });
    await room.join();
    const alone = vi.fn();
    room.onAlone(alone);
    arrive(h, 'u-bob');
    depart(h, 'u-bob');
    vi.advanceTimersByTime(1500);
    expect(alone).toHaveBeenCalledTimes(1);
  });

  it("'server' without alone_timeout_s (older server) is 1.5 s; 0 from the server means never", async () => {
    const h = harness();
    const room = new CallRoom({
      livekit: h.module,
      tokenProvider: async () => ({ ...CONNECTION }),
      aloneGraceMs: 'server',
    });
    await room.join();
    const alone = vi.fn();
    room.onAlone(alone);
    arrive(h, 'u-bob');
    depart(h, 'u-bob');
    vi.advanceTimersByTime(1500);
    expect(alone).toHaveBeenCalledTimes(1);

    const h2 = harness();
    const never = new CallRoom({
      livekit: h2.module,
      tokenProvider: async () => ({ ...CONNECTION, alone_timeout_s: 0 }),
      aloneGraceMs: 'server',
    });
    await never.join();
    const alone2 = vi.fn();
    never.onAlone(alone2);
    arrive(h2, 'u-bob');
    depart(h2, 'u-bob');
    vi.advanceTimersByTime(600_000);
    expect(alone2).not.toHaveBeenCalled();
  });
});
