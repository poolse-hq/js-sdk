import Foundation

// The seams between the pure machine and the platform. Direct port of
// android/.../callcore/Ports.kt (plus the state value types from
// CallMachine.kt). Everything is main-thread confined: adapters may call
// back from any thread — the runtime hops onto DispatchQueue.main.

// MARK: - HTTP (CALL_CONTRACT.md §4 — the three doors)

public protocol HttpPort: AnyObject {
  /// POST /calls/:id/answer with the ring grant.
  func answer(callId: String, grant: String, cb: @escaping (HttpResult) -> Void)
  /// POST /calls/:id/join with a session token.
  func join(callId: String, sessionToken: String, cb: @escaping (HttpResult) -> Void)
  /// POST /conversations/:id/calls with a session token.
  func place(conversationId: String, media: String, sessionToken: String, cb: @escaping (HttpResult) -> Void)
  /// POST /calls/:id/decline — grant or session; fire-and-forget with retry.
  func decline(callId: String, auth: String, busy: Bool)
  /// POST /calls/:id/hangup with the call-control token; fire-and-forget with retry.
  func hangup(callId: String, controlToken: String)
  /// POST /calls/:id/reconnect with the call-control token. Answers with the
  /// FULL bundle; `current` lets an older server's `{livekit:{url,token}}`
  /// refresh be applied onto it.
  func reconnect(current: CallSessionBundle, cb: @escaping (HttpResult) -> Void)
}

public enum HttpResult: Equatable {
  /// 2xx: the CallSessionBundle (or reconnect's token refresh).
  case ok(CallSessionBundle)
  /// 404/410 — the call is finished (or this device was superseded).
  case gone
  /// Timeout / transient network failure.
  case timeout
  /// 401/403 — grant spent, expired, or wrong device. Terminal.
  case authFailed(code: String)
  /// Terminal but not auth: 503, another 4xx, or an unparseable 2xx.
  case failed(code: String)
}

public struct CallSessionBundle: Equatable {
  public var callId: String
  public var conversationId: String
  public var conversationName: String?
  public var media: String
  public var created: Bool
  public var livekitUrl: String
  public var livekitToken: String
  public var controlToken: String
  /// `room` (rings nobody, CALL_CONTRACT.md §5.6) or `call`.
  public var kind: String
  /// How many people the server says are being rung right now.
  public var ringing: Int
  /// The CallSummary's `recording` / `transcription` objects as JSON text
  /// (docs/RECORDING.md), carried to the snapshot untouched; nil from a
  /// server before them. Text, not a dictionary, to keep the bundle Equatable.
  public var recording: String?
  public var transcription: String?
  /// The breakout room this bundle's `livekit` connects to (MEETINGS.md §5:
  /// `breakout: {room_id, name}` from `POST /breakouts/:room/join`); nil
  /// for the call's main room.
  public var breakoutRoomId: String?
  public var breakoutName: String?
  /// The install's `alone_timeout_s` (B007): the server ends a call left with
  /// one person this long after; `0` = never; nil from an older server (the
  /// core then leaves by itself after its own probes).
  public var aloneTimeoutS: Int?

  public init(callId: String, conversationId: String, conversationName: String?, media: String,
              created: Bool, livekitUrl: String, livekitToken: String, controlToken: String,
              kind: String = "call", ringing: Int = 0, recording: String? = nil, transcription: String? = nil,
              breakoutRoomId: String? = nil, breakoutName: String? = nil, aloneTimeoutS: Int? = nil) {
    self.callId = callId
    self.conversationId = conversationId
    self.conversationName = conversationName
    self.media = media
    self.created = created
    self.livekitUrl = livekitUrl
    self.livekitToken = livekitToken
    self.controlToken = controlToken
    self.kind = kind
    self.ringing = ringing
    self.recording = recording
    self.transcription = transcription
    self.breakoutRoomId = breakoutRoomId
    self.breakoutName = breakoutName
    self.aloneTimeoutS = aloneTimeoutS
  }
}

// MARK: - Media

/// LiveKit (or any SFU) — media only, no lifecycle opinions.
public protocol MediaPort: AnyObject {
  func join(bundle: CallSessionBundle)
  func leave()
  func setMuted(_ muted: Bool)
  func setCamera(_ on: Bool)
  func switchCamera()
  /// Loudspeaker (`true`) or back to the private route (`false`).
  func setSpeaker(_ on: Bool)
  /// Play through one specific output — an id from `Snapshot.audioOutputs`.
  func setAudioOutput(_ id: String)
  /// Publish the mic and camera again as the user last had them, once the
  /// server lets this participant publish (consent given, docs/RECORDING.md §5).
  func republish()
}

public extension MediaPort {
  /// Engines without device selection fall back to the speaker toggle.
  func setAudioOutput(_ id: String) { setSpeaker(id == "speaker") }
  func republish() {}
}

/// poolse's own participants in a room — the transcript assistant
/// (`poolse:assistant:<call>`, kind AGENT) and LiveKit Egress's recorder
/// (`EG_…`, kind EGRESS). They are not people: never in the roster, never
/// counted as someone in the call (docs/RECORDING.md §7). SIP (phone)
/// participants are people and stay.
public enum ServiceParticipants {
  /// `kind`: LiveKit's participant kind, lowercased (`agent`, `egress`, `sip`, …).
  public static func isService(identity: String, kind: String?) -> Bool {
    if identity.hasPrefix("poolse:") || identity.hasPrefix("EG_") { return true }
    return kind == "agent" || kind == "egress"
  }
}

// MARK: - Ring surface

/// The ring UX. iOS: CallKit report + tones.
public protocol RingSurfacePort: AnyObject {
  func show(ring: RingContext)
  func dismiss(callId: String)
  func ringtoneStart()
  func ringtoneStop()
  func ringbackStart()
  func ringbackStop()
  /// A call waiting beside the current one: its own quiet surface (iOS:
  /// CallKit's call-waiting UI; Android: a heads-up with a waiting tone).
  func showWaiting(ring: RingContext)
  /// The waiting call is over (declined, cancelled, timed out).
  func dismissWaiting(callId: String)
  /// The waiting call becomes THE ring (SHOW_RING follows): drop its
  /// waiting surface without resolving it.
  func promoteWaiting(callId: String)
}

public extension RingSurfacePort {
  func showWaiting(ring: RingContext) {}
  func dismissWaiting(callId: String) {}
  func promoteWaiting(callId: String) {}
}

public struct RingContext: Equatable {
  public var callId: String
  public var conversationId: String
  public var conversationName: String?
  public var callerName: String?
  public var media: String
  public var grant: String
  public var ringDeadlineEpochMs: Int64
  /// The server (workspace) the ring came from — the host's id from
  /// `addServer`, resolved from the push's `tenant_id`. Its answer and
  /// decline go to that server. nil: the default server.
  public var serverId: String?
  /// The push's `workspace_name`, for "Ana · Acme" when several servers are signed in.
  public var workspaceName: String?
  /// The push's `ring_type`: `"meeting"` for a scheduled meeting starting
  /// (CA4), `"call"` (or nil, older servers) for a person calling.
  public var ringType: String?
  /// The push's `meeting_title` ("Weekly sync"), meeting rings only.
  public var meetingTitle: String?
  /// The push's `meeting_id`, meeting rings only.
  public var meetingId: String?

  public init(callId: String, conversationId: String, conversationName: String?, callerName: String?,
              media: String, grant: String, ringDeadlineEpochMs: Int64,
              serverId: String? = nil, workspaceName: String? = nil,
              ringType: String? = nil, meetingTitle: String? = nil, meetingId: String? = nil) {
    self.callId = callId
    self.conversationId = conversationId
    self.conversationName = conversationName
    self.callerName = callerName
    self.media = media
    self.grant = grant
    self.ringDeadlineEpochMs = ringDeadlineEpochMs
    self.serverId = serverId
    self.workspaceName = workspaceName
    self.ringType = ringType
    self.meetingTitle = meetingTitle
    self.meetingId = meetingId
  }

  /// A scheduled meeting starting, not a person calling.
  public var isMeeting: Bool { ringType == "meeting" }

  /// What the ring surface names, before any workspace suffix: "Weekly
  /// sync is starting" for a meeting, else the conversation or caller.
  public var displayTitle: String? {
    if isMeeting { return "\(meetingTitle ?? conversationName ?? "Meeting") is starting" }
    return conversationName ?? callerName
  }
}

// MARK: - Session / snapshots / time

/// Android: the phoneCall foreground service. iOS: the CallKit session / audio session.
public protocol CallSessionPort: AnyObject {
  func start(callId: String, media: String)
  func stop()
}

/// Snapshots out — the bridge turns these into JS events (IDLE → null).
public protocol SnapshotSink: AnyObject {
  func emit(state: MachineState)
}

/// Closure-backed SnapshotSink convenience.
public final class BlockSnapshotSink: SnapshotSink {
  private let block: (MachineState) -> Void
  public init(_ block: @escaping (MachineState) -> Void) { self.block = block }
  public func emit(state: MachineState) { block(state) }
}

/// Time, injectable: real adapter uses DispatchQueue.main; tests a fake.
public protocol TimerPort: AnyObject {
  func nowMs() -> Int64
  /// Scheduling an existing key replaces it.
  func schedule(key: String, delayMs: Int64, fire: @escaping () -> Void)
  func cancel(key: String)
}

// MARK: - Machine state value types (CallMachine.kt)

public enum Phase: String, CaseIterable {
  case idle = "IDLE"
  case ringingIn = "RINGING_IN"
  case ringingOut = "RINGING_OUT"
  case connecting = "CONNECTING"
  case active = "ACTIVE"
  case reconnecting = "RECONNECTING"
  case ended = "ENDED"
}

public enum Direction: String {
  case incoming = "INCOMING"
  case outgoing = "OUTGOING"
  case joined = "JOINED"
}

public enum EndReason: String {
  case left = "LEFT"
  case finished = "FINISHED"
  case declinedAll = "DECLINED_ALL"
  case busyAll = "BUSY_ALL"
  case noAnswer = "NO_ANSWER"
  case cancelled = "CANCELLED"
  case connectionLost = "CONNECTION_LOST"
  case failed = "FAILED"
  /// The server ended the call: one person was left alone for its `alone_timeout_s` (B007).
  case alone = "ALONE"

  /// Wire form: lowercase snake (e.g. "declined_all").
  public var wire: String { rawValue.lowercased() }
}

/// A second call ringing while this device is on one (CALL_CONTRACT.md §7,
/// call waiting): shown beside the current call, never instead of it.
public struct WaitingCall: Equatable {
  public var callId: String
  public var conversationId: String?
  public var media: String

  public init(callId: String, conversationId: String?, media: String) {
    self.callId = callId
    self.conversationId = conversationId
    self.media = media
  }
}

/// Everything the machine knows. Immutable value; transitions return a new one.
public struct MachineState: Equatable {
  public var phase: Phase
  public var callId: String?
  public var conversationId: String?
  public var direction: Direction?
  public var media: String
  public var reason: EndReason?
  /// HTTP attempts made for the current connecting request (retry budget = 2).
  public var httpAttempts: Int
  /// A second call ringing beside this one, if any.
  public var waiting: WaitingCall?

  public init(phase: Phase = .idle, callId: String? = nil, conversationId: String? = nil,
              direction: Direction? = nil, media: String = "audio", reason: EndReason? = nil,
              httpAttempts: Int = 0, waiting: WaitingCall? = nil) {
    self.phase = phase
    self.callId = callId
    self.conversationId = conversationId
    self.direction = direction
    self.media = media
    self.reason = reason
    self.httpAttempts = httpAttempts
    self.waiting = waiting
  }

  public static var IDLE: MachineState { MachineState() }
}
