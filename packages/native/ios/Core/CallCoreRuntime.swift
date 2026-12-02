import Foundation

/// The engine around the machine: owns the state, serializes events,
/// executes effects through the ports, runs the timers, and emits a
/// snapshot after every change. Direct port of CallCoreRuntime.kt.
///
/// The machine decides; this class merely obeys. If behavior is wrong,
/// the fix is in CallMachine + vectors, not here.
///
/// Threading: ONE serial queue (the main thread), no lock. Every input —
/// PushKit, CallKit actions, URLSession callbacks, SFU events, timers, JS
/// commands — is `post`ed through `executor` (default: hop to
/// DispatchQueue.main). A result produced while effects execute is QUEUED
/// behind the current dispatch, never run inside it, and each dispatch
/// emits its snapshot only after its last effect. Tests pass a direct
/// executor; the internal trampoline gives them the same ordering.
public final class CallCoreRuntime {

  public static let ENDED_LINGER_MS: Int64 = 2_500
  public static let RECONNECT_BUDGET_MS: Int64 = 25_000
  /// CONNECTING watchdog: two HTTP attempts plus an SFU connect fit inside.
  public static let CONNECT_WATCHDOG_MS: Int64 = 20_000
  /// Caller-side backstop if the server's finish/no-answer never arrives.
  public static let RING_OUT_BACKSTOP_MS: Int64 = 75_000
  /// Device clocks drift; the deadline is server epoch.
  public static let CLOCK_SLACK_MS: Int64 = 10_000
  public static let RESOLVED_LRU = 32

  private static let T_DEADLINE = "ring_deadline"
  private static let T_LINGER = "linger"
  private static let T_RECONNECT = "reconnect_budget"
  private static let T_CONNECT = "connect_watchdog"
  private static let T_RING_OUT = "ring_out_backstop"
  private static let T_WAITING = "waiting_deadline"
  private static let T_ALONE = "alone_probe"
  /// Alone in a call: ask the server after a moment (the other side's own
  /// reconnect gets that long); still alone this much later, leave — a
  /// call with one person in it is over, whatever the server thinks.
  public static let ALONE_PROBES_MS: [Int64] = [3_000, 9_000]
  /// …unless someone is being rung into it: ask again this often until
  /// they pick up or it rings out.
  public static let ALONE_RINGING_RECHECK_MS: Int64 = 5_000
  /// With the server's `alone_timeout_s` (B007) the server ends the call (reason
  /// `alone`); this core leaves by itself only this long after that, as a fallback.
  /// Longer than the server's 5 s sweep plus the webhook, so the server's end
  /// (and its `alone` reason) comes first.
  public static let ALONE_SERVER_MARGIN_MS: Int64 = 15_000

  private let http: HttpPort
  private let media: MediaPort
  private let surface: RingSurfacePort
  private let session: CallSessionPort
  private let timers: TimerPort
  private let sink: SnapshotSink
  private let executor: (@escaping () -> Void) -> Void

  private var state: MachineState = .IDLE
  /// The ring being shown (its grant answers/declines it).
  private var ring: RingContext?
  /// Grants of rings auto-declined busy, kept until the decline fires.
  private var busyRings: [String: RingContext] = [:]
  /// The ring of the call waiting beside the current one (its grant
  /// answers or busy-declines it).
  private var waitingRingCtx: RingContext?
  /// The session bundle of the current call, once the server accepted.
  private var bundle: CallSessionBundle?
  /// The session token place/join were called with, for one retry.
  private var sessionToken: String?
  /// Call generation: bumped when a call starts CONNECTING and when one ends.
  private var gen = 0
  /// callIds already resolved on this device; bounded LRU (insertion/refresh order).
  private var resolved: [String] = []
  /// The call whose media has had someone else in it (for `onRemoteCount`).
  private var remoteSeenFor: String?
  /// When this device was last left alone in the call (for the server's `alone_timeout_s`).
  private var aloneSinceMs: Int64 = 0
  /// The media's last remote count (`onRemoteCount`); the alone probe leaves only while it is 0.
  private var remoteCount = 0
  /// Bumped when someone comes back and when a new stretch alone starts: a
  /// probe (or its `reconnect` answer) from before is stale and does nothing.
  private var aloneProbe = 0
  /// This stretch alone is being checked: a repeated roster of 0 (a mute, a
  /// speaker change) doesn't restart it.
  private var aloneChecking = false
  /// While `moveToRoom` connects: the room's bundle it came from, to go
  /// back to if the new room cannot be joined.
  private var movingFrom: CallSessionBundle?

  private var queue: [() -> Void] = []
  private var draining = false

  /// `executor` runs a task on the single runtime thread; must be serial.
  /// Default: inline when already on the main thread, else DispatchQueue.main.async.
  public init(http: HttpPort, media: MediaPort, surface: RingSurfacePort, session: CallSessionPort,
              timers: TimerPort, sink: SnapshotSink,
              executor: ((@escaping () -> Void) -> Void)? = nil) {
    self.http = http
    self.media = media
    self.surface = surface
    self.session = session
    self.timers = timers
    self.sink = sink
    self.executor = executor ?? { block in
      if Thread.isMainThread { block() } else { DispatchQueue.main.async(execute: block) }
    }
  }

  // MARK: serial queue

  /// Run `block` on the runtime thread, after anything already queued.
  public func post(_ block: @escaping () -> Void) {
    executor { [weak self] in self?.enqueue(block) }
  }

  private func enqueue(_ block: @escaping () -> Void) {
    queue.append(block)
    if draining { return } // a dispatch is executing: run after it, not inside it
    draining = true
    defer { draining = false }
    while !queue.isEmpty {
      let next = queue.removeFirst()
      next()
    }
  }

  // MARK: inputs from adapters

  public func currentState() -> MachineState { state }

  /// Best name for the current call: the server's bundle, else the ring's. Runtime thread only.
  public var conversationName: String? { bundle?.conversationName ?? ring?.conversationName }

  /// `room` or `call`, once the server's bundle says; nil before. Runtime thread only.
  public var callKind: String? { bundle?.kind }

  /// The bundle's capture state (`recording`, `transcription` as JSON
  /// text), as of the last answer/join/place/reconnect. Runtime thread only.
  public var capture: (recording: String?, transcription: String?) {
    (bundle?.recording, bundle?.transcription)
  }

  /// The current call's id and control token — what authorizes acting on
  /// the call itself (ringing more people in). Nil with no session yet.
  public var control: (callId: String, controlToken: String)? {
    bundle.map { ($0.callId, $0.controlToken) }
  }

  /// The call waiting beside the current one, with its caller's names. Runtime thread only.
  public var waitingRing: RingContext? { state.waiting == nil ? nil : waitingRingCtx }

  /// The session bundle in use, nil before the server accepted. Runtime thread only.
  public var currentBundle: CallSessionBundle? { bundle }

  /// The breakout room the media is in (MEETINGS.md §5); nil in the
  /// call's main room. Runtime thread only.
  public var breakout: (roomId: String, name: String?)? {
    guard let b = bundle, let id = b.breakoutRoomId else { return nil }
    return (id, b.breakoutName)
  }

  /// True if `callId` was already resolved here — its ring must never surface again.
  public func isResolved(_ callId: String) -> Bool { resolved.contains(callId) }

  private func markResolved(_ callId: String?) {
    guard let callId = callId, !callId.hasPrefix("pending:") else { return }
    resolved.removeAll { $0 == callId }
    resolved.append(callId)
    if resolved.count > CallCoreRuntime.RESOLVED_LRU { resolved.removeFirst(resolved.count - CallCoreRuntime.RESOLVED_LRU) }
  }

  /// A ring arrived — push or socket, the machine treats them alike.
  public func onRing(_ ctx: RingContext) {
    post { [self] in
      if isResolved(ctx.callId) { return }
      // A late duplicate of the ring for the call we are already IN must
      // not read as "another call while busy".
      let s = state
      if s.callId == ctx.callId && s.phase != .idle && s.phase != .ringingIn { return }
      let stale = ctx.ringDeadlineEpochMs + CallCoreRuntime.CLOCK_SLACK_MS <= timers.nowMs()
      if !stale { busyRings[ctx.callId] = ctx }
      dispatch(.ring(callId: ctx.callId, conversationId: ctx.conversationId, media: ctx.media, stale: stale),
               ringCtx: ctx)
      busyRings.removeValue(forKey: ctx.callId)
    }
  }

  public func onRingEnded(callId: String, reason: String) {
    post { [self] in
      dispatch(.ringEnded(callId: callId, reason: reason))
      markResolved(callId)
    }
  }

  public func onCallFinished(callId: String, reason: String? = nil) {
    post { [self] in
      dispatch(.callFinished(callId: callId, reason: reason))
      markResolved(callId)
    }
  }

  public func answer() { post { [self] in dispatch(.userAnswer) } }
  public func decline() { post { [self] in dispatch(.userDecline) } }
  public func hangUp() { post { [self] in dispatch(.userHangup) } }
  /// Call waiting: end this call and answer the one waiting. With
  /// `callId`, only if that is still the call waiting (a stale tap on a
  /// surface for an earlier one must not answer a different call).
  public func answerWaiting(callId: String? = nil) {
    post { [self] in
      if let id = callId, state.waiting?.callId != id { return }
      dispatch(.userAnswerWaiting)
    }
  }
  /// Call waiting: turn the waiting call away (its caller hears busy).
  public func declineWaiting(callId: String? = nil) {
    post { [self] in
      if let id = callId, state.waiting?.callId != id { return }
      dispatch(.userDeclineWaiting)
    }
  }

  public func place(conversationId: String, media: String, sessionToken: String) {
    post { [self] in
      if state.phase != .idle && state.phase != .ended { return }
      self.sessionToken = sessionToken
      // call_id is server-minted on place; a placeholder keys the state until the bundle arrives.
      dispatch(.userPlace(callId: "pending:\(conversationId)", conversationId: conversationId, media: media))
    }
  }

  public func join(callId: String, conversationId: String?, sessionToken: String) {
    post { [self] in
      if state.phase != .idle && state.phase != .ended { return }
      self.sessionToken = sessionToken
      dispatch(.userJoin(callId: callId, conversationId: conversationId))
    }
  }

  /// Caller-side: the bridge resolved every ring from `ring_states`.
  public func allRingsResolved(_ outcome: String) { post { [self] in dispatch(.allRingsResolved(outcome: outcome)) } }

  public func onMediaConnected() {
    post { [self] in
      movingFrom = nil
      dispatch(.mediaConnected)
    }
  }

  public func onMediaFailed() {
    post { [self] in
      // The room `moveToRoom` went to would not have us: back to the one
      // it came from. The call itself never noticed.
      if let back = movingFrom, state.phase == .active || state.phase == .reconnecting {
        movingFrom = nil
        bundle = back
        media.join(bundle: back)
        sink.emit(state: state)
        return
      }
      dispatch(.mediaFailed)
    }
  }

  /// Breakout rooms (MEETINGS.md §5): carry the call on in another
  /// LiveKit room of the SAME call — the bundle of `POST
  /// /breakouts/:room/join`, or of `POST /calls/:id/breakouts/return` to
  /// come back. The machine never sees it: the phase, the system call
  /// (CallKit / Telecom) and the timers stay; only the media swaps rooms,
  /// with mute and camera as they were. If the new room cannot be
  /// joined, the media goes back to the room it came from.
  ///
  /// `done(false)`: not now — no live call, or the bundle is another call's.
  public func moveToRoom(_ next: CallSessionBundle, done: ((Bool) -> Void)? = nil) {
    post { [self] in
      guard state.phase == .active || state.phase == .reconnecting,
            let current = bundle, current.callId == next.callId else {
        done?(false)
        return
      }
      if movingFrom == nil { movingFrom = current }
      bundle = next
      // Who was in the last room says nothing about this one.
      remoteSeenFor = nil
      remoteCount = 0
      aloneProbe += 1
      aloneChecking = false
      timers.cancel(key: CallCoreRuntime.T_ALONE)
      media.join(bundle: next)
      sink.emit(state: state)
      done?(true)
    }
  }
  public func onMediaLost() { post { [self] in dispatch(.mediaLost) } }
  public func onMediaReconnecting() { post { [self] in dispatch(.mediaReconnecting) } }
  public func onMediaRecovered() { post { [self] in dispatch(.mediaRecovered) } }
  public func onRemoteJoined() { post { [self] in dispatch(.remoteJoined) } }

  /// The media's remote roster changed: `remotes` other people in it.
  ///
  /// Everyone else gone from a call (not a room) usually means it is over
  /// — and this device may never be told: an iPhone gets no `finished`
  /// push, and the conversation channel that carries the socket event can
  /// have been left. So, alone, ask the server (the reconnect endpoint
  /// answers 410 for a call that is over) and end here as finished if so.
  /// If the server still calls it live (it never heard the other side
  /// leave), leave anyway shortly after: one person is not a call —
  /// unless someone is still being rung, who is worth waiting for.
  /// Someone back in the room cancels the check.
  public func onRemoteCount(_ remotes: Int) {
    post { [self] in
      guard let callId = state.callId else { return }
      remoteCount = remotes
      if remotes > 0 {
        // Any probe (or `reconnect` answer) in flight is stale now.
        aloneProbe += 1
        aloneChecking = false
        remoteSeenFor = callId
        timers.cancel(key: CallCoreRuntime.T_ALONE)
        return
      }
      // In a breakout room the others are in the call's other rooms.
      guard state.phase == .active, callKind != "room", remoteSeenFor == callId,
            bundle?.breakoutRoomId == nil, !aloneChecking else { return }
      aloneChecking = true
      aloneProbe += 1
      aloneSinceMs = timers.nowMs()
      scheduleAloneProbe(callId, attempt: 0)
    }
  }

  private func scheduleAloneProbe(_ callId: String, attempt: Int, delayMs: Int64? = nil) {
    guard attempt < CallCoreRuntime.ALONE_PROBES_MS.count else { return }
    let g = gen
    let p = aloneProbe
    timers.schedule(key: CallCoreRuntime.T_ALONE,
                    delayMs: delayMs ?? CallCoreRuntime.ALONE_PROBES_MS[attempt]) { [weak self] in
      self?.post { [weak self] in
        guard let self = self, g == self.gen, p == self.aloneProbe, self.state.callId == callId else { return }
        self.probeAlone(callId, attempt: attempt)
      }
    }
  }

  private func probeAlone(_ callId: String, attempt: Int) {
    guard remoteCount == 0 else { return }
    // Media reconnecting: the next roster of 0 starts the check again.
    guard state.phase == .active else { aloneChecking = false; return }
    guard let b = bundle, b.breakoutRoomId == nil else { return }
    let g = gen
    let p = aloneProbe
    let last = attempt == CallCoreRuntime.ALONE_PROBES_MS.count - 1
    // The server's own limit (B007): past it, a call found over ended for
    // being alone.
    let limit = b.aloneTimeoutS
    let serverEndsAt: Int64? = limit.flatMap { $0 > 0 ? aloneSinceMs + Int64($0) * 1000 : nil }
    // A still-live answer carries a fresh bundle; the current one stays
    // in use (its token is still good), so it is dropped.
    http.reconnect(current: b) { [weak self] res in
      self?.post { [weak self] in
        // Someone came back while the server was asked: this answer is stale.
        guard let self = self, g == self.gen, p == self.aloneProbe, self.state.callId == callId,
              self.remoteCount == 0 else { return }
        switch res {
        case .gone:
          let alone = serverEndsAt.map { self.timers.nowMs() >= $0 } ?? false
          self.dispatch(.callFinished(callId: callId, reason: alone ? "alone" : "finished"))
        case let .ok(fresh) where fresh.ringing > 0:
          self.scheduleAloneProbe(callId, attempt: 0, delayMs: CallCoreRuntime.ALONE_RINGING_RECHECK_MS)
        default:
          guard last else { self.scheduleAloneProbe(callId, attempt: attempt + 1); return }
          guard let limit = limit else { self.leaveAlone(callId); return }
          // `0`: the server keeps calls with one person open; so does this core.
          guard limit > 0, let endsAt = serverEndsAt else { return }
          let wait = endsAt + CallCoreRuntime.ALONE_SERVER_MARGIN_MS - self.timers.nowMs()
          if wait <= 0 { self.leaveAlone(callId) } else { self.scheduleAloneProbe(callId, attempt: attempt, delayMs: wait) }
        }
      }
    }
  }

  private func leaveAlone(_ callId: String) {
    // Re-check right before hanging up: never leave a call someone is in.
    guard state.phase == .active, remoteCount == 0, let b = bundle else { return }
    http.hangup(callId: b.callId, controlToken: b.controlToken)
    dispatch(.callFinished(callId: callId, reason: "finished"))
  }

  public func setMuted(_ muted: Bool) { post { [self] in media.setMuted(muted) } }
  public func setCamera(_ on: Bool) { post { [self] in media.setCamera(on) } }
  public func switchCamera() { post { [self] in media.switchCamera() } }
  public func setSpeaker(_ on: Bool) { post { [self] in media.setSpeaker(on) } }
  public func setAudioOutput(_ id: String) { post { [self] in media.setAudioOutput(id) } }
  /// Consent given: publish the mic/camera again (a no-op until the server allows it).
  public func republish() { post { [self] in media.republish() } }

  /// Re-emit the current state (the bridge's roster/route changed).
  public func reemit() { post { [self] in if state.phase != .idle { sink.emit(state: state) } } }

  // MARK: dispatch

  private func isTerminal(_ p: Phase) -> Bool { p == .idle || p == .ended }

  private func dispatch(_ event: Event, ringCtx: RingContext? = nil) {
    let before = state
    let t = CallMachine.transition(before, event)
    let next = t.state
    state = next
    // A new call attempt, or the end of one: old callbacks go stale.
    if next.phase == .connecting && before.phase != .connecting { gen += 1 }
    if isTerminal(next.phase) && !isTerminal(before.phase) {
      gen += 1
      markResolved(before.callId)
    }
    for effect in t.effects { execute(effect, ringCtx: ringCtx, before: before) }
    // Retire the ring grant / bundle only after EVERY effect had its chance.
    if isTerminal(next.phase) {
      ring = nil
      bundle = nil
      movingFrom = nil
      sessionToken = nil
    }
    // A waiting call that went away without becoming the current one
    // (declined, cancelled, timed out) is resolved: its ring never again.
    if let w = before.waiting, next.waiting?.callId != w.callId, next.callId != w.callId {
      markResolved(w.callId)
    }
    if next.waiting == nil { waitingRingCtx = nil }
    runTimers(before, next)
    if next != before || !t.effects.isEmpty { sink.emit(state: next) }
  }

  private func execute(_ effect: Effect, ringCtx: RingContext?, before: MachineState) {
    let g = gen
    switch effect {
    case .showRing:
      // A promoted waiting call rings with the ring already on file.
      if let r = ringCtx { ring = r }
      if let r = ring { surface.show(ring: r) }
    case .dismissRing:
      // The grant is NOT retired here: HTTP_DECLINE may follow in this list.
      if let r = ring ?? ringCtx { surface.dismiss(callId: r.callId) }
    case .ringtoneStart: surface.ringtoneStart()
    case .ringtoneStop: surface.ringtoneStop()
    case .ringbackStart: surface.ringbackStart()
    case .ringbackStop: surface.ringbackStop()

    case .httpAnswer:
      if let r = ring {
        http.answer(callId: r.callId, grant: r.grant) { [weak self] res in
          self?.post { self?.onHttpResult(g, res) }
        }
      } else {
        post { [weak self] in self?.onHttpResult(g, .authFailed(code: "no_grant")) }
      }
    case .httpJoin:
      if let callId = state.callId, let token = sessionToken {
        http.join(callId: callId, sessionToken: token) { [weak self] res in
          self?.post { self?.onHttpResult(g, res) }
        }
      } else {
        post { [weak self] in self?.onHttpResult(g, .authFailed(code: "no_session")) }
      }
    case .httpPlace:
      if let conversationId = state.conversationId, let token = sessionToken {
        http.place(conversationId: conversationId, media: state.media, sessionToken: token) { [weak self] res in
          self?.post { self?.onHttpResult(g, res) }
        }
      } else {
        post { [weak self] in self?.onHttpResult(g, .authFailed(code: "no_session")) }
      }
    case .httpDecline:
      if let r = ring { http.decline(callId: r.callId, auth: r.grant, busy: false) }
    case let .httpDeclineBusy(callId):
      let waitingMatch = waitingRingCtx?.callId == callId ? waitingRingCtx : nil
      if let r = busyRings[callId] ?? waitingMatch { http.decline(callId: r.callId, auth: r.grant, busy: true) }
      markResolved(callId)
    case .httpHangup:
      if let b = bundle {
        http.hangup(callId: b.callId, controlToken: b.controlToken)
      } else if let r = ring {
        // Hanging up a connecting answer with no bundle yet: resolve the ring instead.
        http.decline(callId: r.callId, auth: r.grant, busy: false)
      }
    case .httpReconnect:
      if let b = bundle {
        http.reconnect(current: b) { [weak self] res in
          self?.post { self?.onReconnectResult(g, res) }
        }
      } else {
        post { [weak self] in
          guard let self = self else { return }
          if g == self.gen { self.dispatch(.httpGone) }
        }
      }

    case .mediaJoin:
      if let b = bundle { media.join(bundle: b) }
    case .mediaLeave:
      media.leave()

    case .callSessionStart:
      session.start(callId: state.callId ?? "", media: state.media)
    case .callSessionStop:
      session.stop()
      bundle = nil
      movingFrom = nil
      ring = nil
      sessionToken = nil

    case .showWaiting:
      waitingRingCtx = ringCtx
      if let r = ringCtx { surface.showWaiting(ring: r) }
    case .dismissWaiting:
      // The grant is NOT retired here: HTTP_DECLINE_BUSY may precede or follow.
      if let id = before.waiting?.callId { surface.dismissWaiting(callId: id) }
    case .promoteWaiting:
      // The old call is over: nothing it started may land on this one.
      markResolved(before.callId)
      gen += 1
      bundle = nil
      movingFrom = nil
      sessionToken = nil
      ring = waitingRingCtx
      waitingRingCtx = nil
      if let id = before.waiting?.callId { surface.promoteWaiting(callId: id) }
    }
  }

  private func onHttpResult(_ requestGen: Int, _ result: HttpResult) {
    if requestGen != gen {
      // The call this request belonged to is over. The server may still have
      // let us in: leave with the token it just gave us, and keep nothing.
      if case let .ok(b) = result { http.hangup(callId: b.callId, controlToken: b.controlToken) }
      return
    }
    switch result {
    case let .ok(b):
      if let existing = bundle {
        // The timeout retry's twin answered too. Same call: ignore; different: leave it.
        if existing.callId != b.callId { http.hangup(callId: b.callId, controlToken: b.controlToken) }
        return
      }
      if state.phase != .connecting {
        http.hangup(callId: b.callId, controlToken: b.controlToken)
        return
      }
      bundle = b
      // The server is the authority on the call's identity, conversation and media.
      state.callId = b.callId
      state.conversationId = b.conversationId
      state.media = b.media
      dispatch(.httpOk(created: b.created))
    case .gone: dispatch(.httpGone)
    case .timeout: dispatch(.httpTimeout)
    case let .authFailed(code): dispatch(.httpFailed(code: code))
    case let .failed(code): dispatch(.httpFailed(code: code))
    }
  }

  private func onReconnectResult(_ requestGen: Int, _ result: HttpResult) {
    if requestGen != gen || state.phase != .reconnecting { return }
    switch result {
    case let .ok(fresh):
      // Fresh token (and possibly URL): rejoin. MEDIA_CONNECTED returns us to ACTIVE.
      var b = fresh
      // In a breakout room: /reconnect answers with the main room's
      // session — keep the room (its token outlives a network drop) and
      // take the rest.
      if let cur = bundle, let room = cur.breakoutRoomId, b.breakoutRoomId == nil {
        b.livekitUrl = cur.livekitUrl
        b.livekitToken = cur.livekitToken
        b.breakoutRoomId = room
        b.breakoutName = cur.breakoutName
      }
      bundle = b
      media.join(bundle: b)
    case .gone: dispatch(.httpGone)
    case let .authFailed(code): dispatch(.httpFailed(code: code))
    case .timeout, .failed: break // transient: the reconnect budget timer is the backstop
    }
  }

  // MARK: timers

  private func schedule(_ key: String, _ delayMs: Int64, _ event: Event) {
    let g = gen
    timers.schedule(key: key, delayMs: delayMs) { [weak self] in
      self?.post {
        guard let self = self else { return }
        if g == self.gen { self.dispatch(event) }
      }
    }
  }

  private func runTimers(_ before: MachineState, _ after: MachineState) {
    runWaitingTimer(before, after)
    // A different call in the same phase (end-and-answer while connecting)
    // needs its own timers: the old ones belong to a retired generation.
    if before.phase == after.phase && before.callId == after.callId { return }
    switch before.phase {
    case .ringingIn: timers.cancel(key: CallCoreRuntime.T_DEADLINE)
    case .ended: timers.cancel(key: CallCoreRuntime.T_LINGER)
    case .reconnecting: timers.cancel(key: CallCoreRuntime.T_RECONNECT)
    case .connecting: timers.cancel(key: CallCoreRuntime.T_CONNECT)
    case .ringingOut: timers.cancel(key: CallCoreRuntime.T_RING_OUT)
    default: break
    }
    switch after.phase {
    case .ringingIn:
      guard let deadline = ring?.ringDeadlineEpochMs else { return }
      // Floor at the clock slack: a non-stale ring still gets a moment on screen.
      let delay = max(deadline - timers.nowMs(), CallCoreRuntime.CLOCK_SLACK_MS)
      schedule(CallCoreRuntime.T_DEADLINE, delay, .ringDeadline)
    case .ended:
      schedule(CallCoreRuntime.T_LINGER, CallCoreRuntime.ENDED_LINGER_MS, .lingerElapsed)
    case .reconnecting:
      schedule(CallCoreRuntime.T_RECONNECT, CallCoreRuntime.RECONNECT_BUDGET_MS, .reconnectBudgetElapsed)
    case .connecting:
      schedule(CallCoreRuntime.T_CONNECT, CallCoreRuntime.CONNECT_WATCHDOG_MS, .connectTimeout)
    case .ringingOut:
      schedule(CallCoreRuntime.T_RING_OUT, CallCoreRuntime.RING_OUT_BACKSTOP_MS, .allRingsResolved(outcome: "no_answer"))
    default: break
    }
  }

  private func runWaitingTimer(_ before: MachineState, _ after: MachineState) {
    let was = before.waiting?.callId
    let now = after.waiting?.callId
    if was == now { return }
    if was != nil { timers.cancel(key: CallCoreRuntime.T_WAITING) }
    guard let id = now, let deadline = waitingRingCtx?.ringDeadlineEpochMs else { return }
    let delay = max(deadline - timers.nowMs(), CallCoreRuntime.CLOCK_SLACK_MS)
    // Keyed to the waiting call, not the generation: the current call may
    // move on (connect, reconnect) while this one keeps waiting.
    timers.schedule(key: CallCoreRuntime.T_WAITING, delayMs: delay) { [weak self] in
      self?.post {
        guard let self = self, self.state.waiting?.callId == id else { return }
        self.dispatch(.waitingDeadline)
      }
    }
  }
}

/// The real TimerPort: DispatchQueue.main work items keyed by token.
/// `nowMs` is wall-clock epoch (compared against the server's ring_deadline);
/// the delay itself counts down monotonically.
public final class MainQueueTimerPort: TimerPort {
  private var pending: [String: DispatchWorkItem] = [:]
  private let queue: DispatchQueue

  public init(queue: DispatchQueue = .main) { self.queue = queue }

  public func nowMs() -> Int64 { Int64((Date().timeIntervalSince1970 * 1000).rounded()) }

  public func schedule(key: String, delayMs: Int64, fire: @escaping () -> Void) {
    cancel(key: key)
    var item: DispatchWorkItem!
    item = DispatchWorkItem { [weak self] in
      if let self = self, self.pending[key] === item { self.pending.removeValue(forKey: key) }
      fire()
    }
    pending[key] = item
    queue.asyncAfter(deadline: .now() + .milliseconds(Int(max(0, delayMs))), execute: item)
  }

  public func cancel(key: String) {
    pending.removeValue(forKey: key)?.cancel()
  }
}
