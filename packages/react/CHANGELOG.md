# Changelog

All notable changes to `@poolse/react` are documented here. Format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow
[semver](https://semver.org).

## [3.13.0] - 2026-12-03

### Added

- `useForumStatuses({ load, initial?, onRemapped? })` (B031): the workspace's
  forum statuses, the defaults until loaded, replaced on `workspace:updated`
  `{kind: "forum_statuses"}` (with `onRemapped` when posts changed status) and
  loaded again after a reconnect.
- `useForumStatusFilter(forumId, statuses, { storage?, extra? })` (B031): a
  forum list's status filter — "All" first and the default, then every status
  — remembered per forum through an injectable `ForumFilterStorage`
  (`get` / `set`, sync or async; `DraftStorage` fits; default localStorage on
  the web, memory elsewhere). Returns `filter` (a tagged `ForumStatusFilter`,
  the same object while the choice doesn't change), `filterId`, `setFilter`,
  `options`, `query` (for `GET …/posts`, stable like `filter`),
  `matches(post)` and `ready` (the stored choice has been read). Stored as
  `forumFilterId` (`status:<key>`), so a status keyed `resolved` stays that
  status. A stored status the workspace removed falls back to All.

## [3.12.0] - 2026-12-02

### Fixed

- `useUnreadQueue().markRead` (and `next()`) marks thread replies read too (`messages.markAllRead`): a forum whose comments are newer than any post stayed unread. On newer servers this also marks the conversation's threads read in the same request (`include_threads`), so their badges clear on every device.
- `useMessages` and `useThread` apply `attachment:processed`: a voice or video message's transcript (or its failure), summary and thumbnail show up without a reload. (B002)

### Added

- `useFeatures({ load, initial? })` → `{ catalogue, loading, error, isEnabled(key, fallback = true), stateOf(key), refresh }`: the workspace's feature states (B003), replaced live on `workspace:updated` `{kind: "features"}` and reloaded after a reconnect. `load` is the app's Workspace call (`GET /workspace/v1/features`, or `/admin/features`, whose `catalogue` is read and updated instead of its boolean `features`). A feature not named yet (before the first load, an older server) is shown, as the apps did; `isEnabled(key, false)` keeps it hidden.
- `useDirectConversation(externalId)` → `{ conversation, loading, error, isDraft, send(attrs), ensure() }`: a DM view that is a local draft until the first `send` creates the DM with the message (B006); `ensure()` creates it for a call or file share started from the draft. The new DM joins `useConversations()`. When the other person writes first, the draft switches to the DM their message creates (`conversation:created`).
- `useCallRoom(...).endReason`: why the server ended the call you are in (`call:finished` `reason`, e.g. `alone` — word it with `callEndReasonText`), null while it runs; cleared by the next `join()`. (B007)
- `useThread(conversationId, rootId, { markRead })` and `useThread().markRead(messageId?)`: mark the thread read on the server (B021) — with `markRead: true` once the replies load and on every new reply. With `markRead` the first mark goes at once, later ones `THREAD_READ_DEBOUNCE_MS` (0.8 s) after a burst of replies settles, and a pending or failed one is sent on close (unmount, `markRead` off, another root), so replies seen live don't come back as unread after a restart; an own reply still on its way is not marked until the server has it. `useMessages` keeps a root's `thread_unread_count` live: +1 for a reply by someone else in a thread the user follows (`thread_following` when the server sends it — kept current by `thread:updated`, kept across edits — or a reply that mentions the user; else: the user wrote the root or a recent reply, is mentioned in the root or the reply, or the thread already has unread replies), and the server's remaining count (0 when it has none) when the thread is read here or on another device (`thread:read`).
- `useCallRoom({ aloneGraceMs: 'server' })`: follow the server's `alone_timeout_s` (see `@poolse/sdk`); the default stays 1.5 s. (B007)

## [3.11.0] - 2026-12-01

### Added

- `displayNameOf(externalId, sources)` and
  `useUserLabel(externalId, labelFor?, fallback?)`: the one order
  every web and React Native component now uses to name a user — the host's
  `labelFor`, then the `userResolver` profile, then an agent's name, then
  `UNKNOWN_USER_LABEL` ("Unknown user"). A source that only echoes the
  external id counts as no name.
- Shared chat helpers, so web and React Native decide the same way (both UI
  packages now use them): `isImageContentType` (any case),
  `partitionAttachments` (images / clips / files), `formatBytes` ("1.5 KB",
  "47 KB", "3.2 MB"), `userColor` / `USER_COLORS`, `hasMarkdown` /
  `emojiOnlyCount` / `emojiFontSize`, `mentionsViewer`, `QUICK_REACTIONS`,
  `formatTimeOfDay` / `formatMessageTime` / `gutterTime` and the
  `TimeFormat` type, `relativeTime` (calendar "yesterday", the viewer's
  locale) and `useNow`, `presenceStateLabel` / `presenceBadgeKind` /
  `presenceText`.
- `displayNameOf(externalId, { labelFor, profileName, agentName, fallback
})` and `useUserLabel(externalId, labelFor?, fallback?)`: the one order
  every web and React Native component now uses to name a user — the host's
  `labelFor`, then the `userResolver` profile, then an agent's name, then
  `UNKNOWN_USER_LABEL` ("Unknown user"). A source that only echoes the
  external id counts as no name.
- `useMediaRenewal(refresh, key, { max, windowMs })`: renew an expiring
  media link from a player's `onError`, at most `max` times (default 3)
  a minute, with `exhausted` once the cap is reached. Used by
  `ClipPlayer` and `RecordingPlayer` on both platforms.
- `callAgentInviteErrorMessage` re-exported from `@poolse/sdk`, next to
  `escalationErrorMessage` and `whisperErrorMessage`.

### Changed

- README lists every exported hook; `useOptionalPoolse` is public.
- `formatDayLabel`: across the spring daylight-saving change the day labels
  are no longer one day off (the day before said "Today").
- `mentionedUserIdsIn(text, picked, members?)`: who a message mentions — the
  people picked from the menu, plus members whose name is written out after
  "@" (a name two members share is left out).

### Fixed

- `PoolseProvider` with `config` works under React StrictMode in development: the client it built is destroyed right after unmount (a tick later), and StrictMode's remount cancels that.
- `useMessages`: `refetch`, `loadMore`, `loadUntil` and `send` that settle after a conversation switch no longer write into the conversation now shown. The first page keeps a `message:new` that arrived before it.
- `usePins`, `useFiles`, `useScheduledMessages`, `useTranslation`, `useCatchUp`: an answer for the previous conversation (or language) is dropped and the list is cleared on a key change; `useFiles` keeps files that arrived live while the first page loaded; `useScheduledMessages` follows the user topic once the user is known, not only when known at mount. Their actions keep their identity across renders.
- `useMe` mounts share one `GET /v1/me` (about ten at once when a conversation opens) and send none once the user is known.
- `useReactions` follows the message's `reactions` when they change after mount (a reconnect catch-up), so changes missed while offline show.
- `usePresence` keeps a user online while another of their tabs is open.
- Live hooks (`useStage` and the other meeting values, `useLobby`, `useLiveCall`, `useRecording`, `useTranscript`, the capture lists, `useCallSummary`) drop a read still in flight when the call or conversation changes.
- `useCallRoom` clears the previous call's error when the room changes. `useAgents`/`useMemory`/`useFollowups` load again for a new client. `useRoom`'s `join`/`leave` keep their identity. A thread reply's optimistic row shows on the sender's side at once. `uploadAll` rejects only after every upload settled, as documented.
- `useAttachmentUrl`: the URL is fetched again before the server's one-hour
  signature expires (`ATTACHMENT_URL_REFRESH_MS`, 50 min), so links and
  images in a chat left open keep working; a new `refresh()` fetches one now
  (ignored within 5 s of the last fetch). When the id changes, `url` is null
  until the new one arrives instead of showing the previous attachment.

## [3.10.3] - 2026-11-26

### Changed

- `useCallRoom`: a problem during the call (`CallRoom.onError`: switching a
  device, screen sharing, remote audio…) no longer stays in `error` until
  you rejoin; it clears by itself after `ROOM_ERROR_MS` (8 s, exported). A
  failed `join()` still stays until the next attempt.

## [3.10.1] - 2026-11-23

### Changed

- `useCallReactions` and `useScreenAnnotations` take any `CallDataChannel`
  — `useCallRoom(…).room`, or @poolse/native's `callData` on phones.

## [3.10.0] - 2026-11-23

### Added

- Agents in calls: `useCallAgents(conversationId, callId)` (the agents in
  the call, `available` ones to invite, `invite`, `setMode`, `remove`,
  `agentFor(userId)`, `said`), `useWhisper(callId)` (on/off, history and
  live hints, `latest`), `useEscalations({ callId? })` (pending and answered,
  `reply`, `agentNameOf`) and `useAgentBrief({ scheduledMeetingId | callId })`.
- Composer helpers shared by both UI packages: `applyFormat`,
  `FORMAT_ACTIONS`, `formatForShortcut` (MS4); `slashQuery`,
  `filterSlashCommands`, `applySlashCommand`, `parseSlashCommand`,
  `slashCommandsFromWorkspace` (IN3); `rankMentionGroups`,
  `mentionGroupMeta` (MS9); `readDlpError` (AD6);
  `MESSAGE_PLAYBACK_RATES`, `nextPlaybackRate`, `waveformBars` (MS15).
- Custom emoji (MS10): `CustomEmojiProvider`, `useCustomEmoji`,
  `customEmojiToken`, `parseCustomEmojiToken`, `findCustomEmoji`,
  `searchCustomEmoji`.
- Hooks: `usePoll`, `usePins`, `useThreadFollow`, `useCatchUp`,
  `useTranslation`, `useScheduledMessages`, `useFiles`.

- Live meeting hooks: `useStage`, `useQuestions`, `useBreakouts` (`auto`
  follows the split), `useLobby` (the conversation's, before a call too),
  `useMoments`, `useAgenda`, `useCaptions`, `useCallMeeting`,
  `useCallReactions`, `useScreenAnnotations`, `useCallQuality` (`callId`
  reports to the server), `useWhiteboard` (Yjs passed in) and
  `useRoomPresence` (`GET /me/rooms` + `room:participants`) for sidebars.
- `useOptionalPoolse` is exported.
- `useCallRoom`: `room`, `background` / `setBackground` /
  `backgroundSupported`, `noiseSuppression` / `setNoiseSuppression`,
  `reconnecting`, `disconnectReason`; options `trackProcessors`,
  `noiseSuppression`.

- `useAgent`, `useAgents`, `useConversationAgents` (`setScope`,
  `resetScope`), `useMemory`, `useFollowups`; `useUser` returns `agent`.
  `useMembers`, `useMessages` and `useThread` tell `poolse.users` which rows
  are agents.
- `useApprovals` (pending, live; loads the directory for names) and
  `useApproval(id | approval)`.
- `useCallSummary`, `useAskMeetings({ callId, conversationId })`, `useClip`,
  `useRecordingPlayback`, `useRecordingUrl`.
- Re-exports of the SDK's agent, meeting and doc-relay helpers and types.

## [3.9.0] - 2026-11-22

### Added

- `useRecording(callId, conversationId, initial?)` — recording and consent
  state from the call snapshot (late joiners see it at once) kept live by
  events: `available`, `active`, `capturing`, `consentRequired`, `myConsent`,
  `needsConsent`, `notice`, `lastRecording`, `start(mode?)`, `stop()`,
  `consent(decision)`, `pending`, `error`.
- `useLiveTranscript(callId, { enabled?, maxSegments? })` — the live
  transcript topic: `segments` / `finals` / `interim`, `transcript`, `live`,
  `joined`, `start()`, `stop()`.
- `useTranscript(callId)` (`transcript`, `missing`, `renameSpeakers`, live
  `transcript:speakers`), `useTranscripts(conversationId)`,
  `useRecordings(conversationId)`.
- `useLiveCall().call.recording` / `.transcription` follow the events.
- `useCallRoom`: `canPublish`, `republish()`, `republishOnPermission` option.

## [3.8.0] - 2026-11-21

### Added

- `<PoolseProvider client={…}>` takes a client it never destroys (several
  workspaces side by side; a hidden or unmounted provider keeps its client
  connected and warm) and `background` (`client.setBackground`). `config`
  is optional when `client` is given.
- The conversation store lives with the client, so a remounted provider is
  warm; its rows feed `client.unread` and `client.cache`.
- `useMessages`: cached history at once (`fromCache`), readable offline;
  sends through the outbox with `retry(id)` / `discard(id)`.
- `useUnreadTotals(client?)`, `useUnreadQueue()` / `orderUnread`,
  `useOutbox()`, `useClientTimings()`, `filterConversations()`. Re-exports
  `Poolse`, `createIndexedDbStorage`, `memoryStorage`, `MessageQueuedError`.

### Changed

- A send that fails no longer disappears: queued offline, or kept as failed
  (see `@poolse/sdk` `outbox`). `outbox: false` restores the old behaviour.

## [3.7.1] - 2026-11-21

- No changes; released with the other `@poolse/*` packages at 3.7.1.

## [3.7.0] - 2026-11-21

- No changes; released with the other `@poolse/*` packages at 3.7.0.

## [3.6.2] - 2026-11-21

- No changes; released with the other `@poolse/*` packages at 3.6.2.

## [3.6.1] - 2026-11-21

- No changes; released with the other `@poolse/*` packages at 3.6.1.

## [3.6.0] - 2026-11-21

### Fixed

- `useMessages().loadMore()` no longer inserts a page twice when it overlaps
  another `loadMore()` or `loadUntil()` (e.g. scrolling up while jumping to
  the first unread).

## [3.5.0] - 2026-11-21

### Added

- `useUserPresence(id)` → `Presence | null` and `usePresenceMany(ids)` →
  `Record<id, Presence>`: people's presence (`online` / `away` / `in_call` /
  `offline`) by user id or external id, from the one `poolse.presence` store
  per provider — hooks mounted together make a single lookup, and
  `presence:changed` keeps them live.
- `<PoolseProvider trackActivity>`: reports the browser tab `active` / `idle`
  for presence (`poolse.presence.trackActivity`). On by default; a no-op
  without `document` (React Native: call `usePoolse().presence.setActivity()`
  from `AppState`); `false` turns it off, or pass `{ idleAfterMs }`.
- `useConversationPresence(conversationId)`, the same hook as
  `usePresence(conversationId)` under a name that says what it lists (who has
  the conversation open).
- Re-exported `Presence`, `PresenceState`, `PresenceActivity`,
  `PresenceChangedEvent`, `TrackActivityOptions`.

- Conversation list paging: `useConversations().loadMore()`, `hasMore` and
  `loadingMore`. The first page loads as before; `loadMore()` appends the
  next (deduped by id, one request at a time; a failure rejects and keeps the
  cursor). A quiet reload (remount, reconnect) refreshes the first page and
  keeps rows of later pages already loaded.

- Re-exported `LinkPreview`, `LinkPreviewType`, `ThreadParticipant`,
  `ThreadUpdatedEvent`, `MessageEdit`, `MessageEditList`,
  `MessageUpdateRequest`, `ApiErrorCode`, and the helpers `isTombstone`,
  `mergeMessage`, `toTombstone`.

### Changed

- `useMessages` handles `thread:updated`: the root's `reply_count`,
  `last_reply_at` and `thread_participants` follow the server.
- `message:updated` (an edit, or link previews arriving) is merged into the
  row instead of replacing it, in `useMessages` and `useThread`, so fields a
  payload leaves out survive; `edit()` merges the server's row the same way.
- A deleted message — from `message:deleted` or an optimistic `delete()` —
  becomes the server's tombstone (no body, mentions, reactions, attachments,
  link previews or quote; thread fields kept), and messages quoting it get
  `quoted_message.deleted_at` / `body: null`. A deleted reply lowers its
  root's `reply_count` using the event's `thread_root_id` (it never did for
  replies before, as replies aren't in the main list).

## [3.4.0] - 2026-11-21

- No changes; released with the other `@poolse/*` packages at 3.4.0.

## [3.3.0] - 2026-11-20

### Added

- `useConversations().mentionUnreadCounts`.
- `useMessages().loadUntil(messageId, maxPages?)`: pages back until a message
  is loaded; resolves whether it was found.
- `useAppEvent(handler)` for `app:event`.
- Re-exported types `AppEvent`, `ConversationReadEvent`, `NotifyLevel`,
  `NotificationPreferences`, `OwnMembership`, `OwnMembershipUpdateRequest`.

### Changed

- `useConversations()` state is shared by every caller under one
  `<PoolseProvider>` (one fetch, one list). `markConversationRead` and a
  successful `useMessages().markReadUpTo` zero the unread and mention counts
  in every view; `conversation:read` from the user channel applies the
  server's counts. A remount shows the rows it had at once and refreshes
  quietly.
- `useUser` keeps the previous profile on screen while an invalidated one
  re-resolves.

## [3.2.0] — 2026-11-17

Stable release of everything in the 3.2.0 prereleases below (streaming agent replies, screen sharing, full screen, the redesigned call screen, screen sharing from iOS).

## [3.2.0-dev.5] — 2026-11-17 (prerelease, npm tag `dev`)

No changes; released with the other packages.

## [3.2.0-dev.4] — 2026-11-16 (prerelease, npm tag `dev`)

No changes; released with the other packages.

## [3.2.0-dev.3] — 2026-11-16 (prerelease, npm tag `dev`)

No changes; released with the other packages.

## [3.2.0-dev.2] — 2026-11-16 (prerelease, npm tag `dev`)

### Added

- `useCallRoom` returns `screenSharing`, `sharingParticipant`, `canShareScreen`,
  `setScreenShareEnabled()` and `toggleScreenShare()`.

## [3.2.0-dev.1] — 2026-11-04 (prerelease, npm tag `dev`)

### Added

- `useMessageStreams` exposes the tool an agent is running as `stream.tool`.

## [3.2.0-dev.0] — 2026-11-04 (prerelease, npm tag `dev`)

### Added

- `useMessageStreams(conversationId)`: AI agent replies being written,
  built from `message:stream`; each is dropped when its finished message
  arrives.

## [3.1.0] — 2026-10-27

### Fixed

- `useMessages` and `useConversations` reload from REST when the socket
  reconnects, so messages and conversation updates sent while it was
  down (a network drop, or a mobile app in the background) appear
  without a manual `refetch()`. The socket's first connect is not treated
  as a reconnect (no duplicate fetch on mount); `useLiveCall` follows the
  same rule.

## [3.0.0] — 2026-10-26

### Changed

- **License.** From 3.0.0 this package is under the poolse SDK License
  (see `LICENSE`): free to use, including commercially, in apps built on
  poolse; not for use with other backends or to build a competing
  service. Versions before 3.0.0 remain MIT.
- First stable release; all `@poolse/*` packages move to 3.0.0 together.
  Earlier versions are deprecated. See `MIGRATING.md`.

## [2.29.0] — 2026-10-22

### Removed

- **`useCalls` and `useVoiceRoom`** — the legacy socket-ringing calls and
  the peer-to-peer voice room, both retired on the server. Use `useRoom`
  (rooms, opt-in ringing) and `useLiveCall` on the web; phones use
  `@poolse/react-native-calls`.

## [2.24.0] — 2026-10-14

### Fixed

- **Group calls survive any hang-up path.** `hangUp` is the one
  chokepoint every end-path shares — the in-call button, CallKit's
  end event, the OS back gesture — and it now consults
  `reportOthersOnCall`: with two or more others on the call, hanging
  up leaves quietly; the end-the-call signal is reserved for the last
  pair. The earlier guard lived only in CallScreen's button, so
  CallKit's end event still tore down group calls for everyone.

### Added

- `reportOthersOnCall(count)` — hosts (CallScreen does it
  automatically) keep the hook's picture of the call current.

## [2.23.0] — 2026-10-14

### Fixed

- **Answering is optimistic.** `accept()` moves local state before the
  server's ack, so a slow socket no longer strands the user on the
  ring screen behind a red "call:accept timed out" while the call was
  in fact connecting. A lost ack is swallowed — the call proves itself
  through media — while an explicit server rejection still stands the
  call down with the error.

## [2.20.0] — 2026-10-13

### Changed

- Version bump to stay in step with `@poolse/react-ui` and
  `@poolse/react-native`, which carry this release's message-bubble
  redesign.

## [2.19.0] — 2026-08-25

### Fixed

- **A call cancelled by the caller left the callee's phone ringing.**
  A ring delivered by VoIP push was shown by CallKit without the state
  machine ever hearing about it, so `call:cancelled` was matched against
  an `incoming` that had never been set, failed the guard, and did
  nothing. The phone rang on until its own 45-second timeout. New
  `ring()` registers a ring that arrived off-socket; `onIncoming` now
  recognises the same call arriving by both routes instead of answering
  your own ring with `call:busy`.

- **Declining a call before the socket was ready told nobody.** The
  hook builds nothing until it has a user id, and host apps get that
  from `useMe()` — a network round trip. A VoIP push launches the app
  cold and CallKit lets you answer or refuse from the lock screen well
  before that returns, so both actions hit `if (!calls) return` and were
  dropped. They are now queued and sent the moment the resource exists.
  `accept()` had the identical hole.

### Changed

- **A group ring no longer ends on the first refusal.** Declines and
  busies accumulate per callee, and the call ends only once nobody is
  left who might still pick up. All busy reports busy; any outright
  refusal reports declined. A decline arriving after somebody answered
  no longer ends the active call.

### Added

- `dropped(callId)` — a call torn down from outside the state machine,
  which is how the end of a call reaches a device whose socket isn't up.

## [2.18.0] — 2026-08-24

Republished in lockstep.

## [2.17.1] — 2026-08-24

Republished in lockstep.

## [2.17.0] — 2026-08-24

Republished in lockstep.

## [2.16.3] — 2026-08-24

Republished in lockstep.

## [2.16.2] — 2026-08-24

Republished in lockstep.

## [2.16.1] — 2026-08-24

Republished in lockstep.

## [2.16.0] — 2026-08-24

Republished in lockstep with `@poolse/react-native@2.16.0`.

## [2.15.2] — 2026-08-23

Republished in lockstep. No changes to this package.

## [2.15.1] — 2026-08-23

### Fixed

- **A video call opened with the camera off for whoever answered it.**
  `media` was derived from `incoming ?? outgoing`, and `accept()` clears
  `incoming` in the same batch that flips the phase — so the callee fell
  back to `'audio'` and its room never opened the camera, while the
  caller (which keeps `outgoing`) did. The default looked random; it was
  really "whichever end of the call you were on". The media type of the
  call in progress is now tracked in its own right.

## [2.15.0] — 2026-08-23

### Fixed

- **Answering a call then hanging up left the other side in it.**
  `accept()` clears `incoming`, and a callee never had an `outgoing`, so
  `hangUp()` resolved no call id and returned before signalling. The
  call id of the call in progress is now tracked in its own right.
- **A late `call:cancelled` tore down a live call.** The guard fell
  through whenever `incoming` was null — exactly the state `accept()`
  leaves behind — so a caller's ring timeout firing as the callee
  answered dropped the callee straight out of the call.
- **Every call signal is now matched to the call it belongs to.**
  `accepted`, `declined`, `busy`, `ended` and `cancelled` are ignored
  unless they name the call this client is actually in. A signal about a
  previous call could previously end the current one.
- **A room could be left connected with nothing holding it.** If a call
  ended while its media was still connecting, the cleanup ran before
  `join()` resolved, found nothing to release, and the connection
  completed into a room no component held — audio still flowing, no UI,
  and no way to hang up. Both `useCallRoom` and `useVoiceRoom` now
  release a room that was superseded mid-connect.
- **`markBusy` could reject a call the user was being shown.** The
  decision ran inside a `setPhase` updater; updaters must be pure, and
  React may run them more than once.

## [2.14.1] — 2026-08-23

### Added

- **`useCallRoom().refreshDevices`** — re-read the device list on
  demand. Devices are already re-read on connect and on hardware
  changes; this covers the case neither does, which is that a browser
  only reveals device ids and labels once the page holds a matching
  permission, and that moment is not subscribable. Call it when opening
  a picker.

### Fixed

- Device lists inherited the `MediaDeviceInfo` spread bug from
  `@poolse/sdk`. See its 2.14.1 entry.

## [2.14.0] — 2026-08-23

### Added

- **`useCallRoom().devices` / `.activeDevices` / `.selectDevice`** —
  camera, microphone and audio-output selection, refreshed as devices
  come and go. Enumeration is deferred until the call connects, because
  a browser withholds device labels from a page that does not yet hold
  the matching permission.

## [2.13.1] — 2026-08-23

Republished in lockstep with `@poolse/react-native@2.13.1`. No changes
to this package.

## [2.13.0] — 2026-08-23

### Fixed

- **Video calls now open with the camera on.** `useCallRoom` pinned its
  options to the first render, but a call screen mounts long before a
  call exists — so the room was always built from options captured when
  nothing was ringing, i.e. audio. Cameras never opened on a video call
  and the toggle looked broken.

### Added

- **`useCallRoom().alone`** — everyone else has left and is not coming
  back. Wire it to your hang-up path; see `@poolse/sdk`'s
  `CallRoom.onAlone` for the guards that keep it from firing on an
  unanswered outbound call.
- **`useCallRoom().switchCamera` / `.facingMode`** — front/rear camera.
- **`useCallRoom`** options `facing` and `aloneGraceMs`.
- **`useVoiceRoom().alone`** — the same signal for the peer-to-peer mesh
  fallback, so both transports end an abandoned call.

## [2.0.0] — 2026-06-03

Lockstep release with `@poolse/sdk@2.0.0` and `@poolse/react-ui@2.0.0`.

### Breaking

- **`useUser(externalId)`** — was `useUser(userId)`. The hook now
  consumes the tenant's own user id. Pass the value from
  `message.sender_external_id`, `membership.external_id`, or any
  other external_id-shaped field on the wire.
- **`useTyping(conversationId).typing`** now returns `Set<externalId>`
  (was `Set<userId>`). Same for `usePresence(conversationId).online`.
- **`useMembers(conversationId).removeMember(externalId)`** — was
  `removeMember(userId)`. The hook translates external_id → user_id
  internally; the DELETE endpoint still takes user_id but you don't
  see it.

### Migration

See `MIGRATING.md` at the repo root.

## [1.1.0] — 2026-06-02

Lockstep release with `@poolse/sdk@1.1.0` and `@poolse/react-ui@1.1.0`.
No API changes in `@poolse/react` itself — version bumped to keep the
three packages in sync, so customers can pin one version across the
whole client surface.

### Changed

- README rewritten with a full per-hook reference: signatures, return
  shapes, the realtime channels each hook subscribes to, the optimistic
  send + thread routing strategy in `useMessages`, the buffered-reads
  race fix in `useMembers`, the cache + dedup semantics in `useUser`,
  and the synchronous-snapshot rollback pattern used by edits and
  optimistic removes.
- Repo-wide prettier formatting fixes (whitespace only).

## [1.0.0-beta.0] — 2026-06-01

First beta of the stable API. Promotes the full 0.2.x hook surface
(useMessages with reply_count routing, useThread with full-thread
fetch, useMembers with buffered read-receipt events,
useConversations with unreadCounts + markConversationRead) to a
stable namespace. No breaking changes relative to `0.2.0-alpha.7`
— version bump + removed verbose diagnostic logs.

## [0.2.0] — 2026-06-01

### Fixed

- Realtime read receipts now actually fire. The server-side broadcast
  call in `Messaging.do_mark_read` was missing — the alpha.2 commit
  added the channel handler and the SDK subscription but the broadcast
  itself never made it into the commit, so no `member:read` event was
  ever sent. Fixed in the matching server release; `useMembers` also
  logs received events as `[poolse] member:read received` for easy
  observability.

### Changed — thread replies routed to reply_count only

- `useMessages` no longer adds incoming thread replies to the main
  feed — replies belong to the side-pane that `useThread` populates.
  Realtime `message:new` with `thread_root_id` set now bumps the
  root's `reply_count` and skips the upsert. Matches the new server
  behavior (`WHERE thread_root_id IS NULL` on `list_messages`), so
  refresh and realtime stay consistent.
- `useThread` default page size raised from 50 → 500 so a typical
  thread loads in one round-trip. `loadMore` remains as an escape
  hatch.
- `useMembers` now buffers `member:read` events that fire before the
  initial fetch lands, then replays them once members are loaded.
  Fixes the realtime read-receipt race where reads arriving in the
  subscribe → fetch-response window were silently dropped.

### Added

- `useMessages` now maintains `Message.reply_count` live — increments
  on inbound thread reply, decrements on reply soft-delete. No server
  round-trip; the thread pill in `<MessageRow>` updates immediately.

### Fixed

- `useMembers` catch path now `console.error`s the underlying error
  with a `[poolse]` prefix so silent failures are debuggable from
  DevTools.

### Added (continued)

- `useMessages.edit(messageId, body)` — optimistic edit with rollback
  on server error. Server enforces sender-only authorization.
- `useMessages.delete(messageId)` — optimistic soft-delete (sets
  `deleted_at` + null body locally, rolls back on error).
- `useMessages.markReadUpTo(messageId)` — wraps
  `chat.conversations.one(id).messages.markRead`; advances the
  caller's read cursor and triggers server-side read-receipt
  broadcasts to other members.
- `useConversations` now exposes `unreadCounts: Record<convId, number>`
  plus `markConversationRead(convId)` for sidebar-badge UIs.
- `useThread.edit(messageId, body)` / `useThread.delete(messageId)`
  for inline reply editing inside `<ThreadView>`.

### Changed

- `useMembers(conversationId)` now treats an empty string id as
  "skip fetch" (returns `{ members: [], loading: false }`) so
  callers can conditionally enable member loading without wrapping
  in a `enabled ?` guard.
- `useMembers` subscribes to the new `member:read` realtime event
  and advances the matching membership's `last_read_message_id` /
  `last_read_at` in place. The sender's check-double glyph now
  flips in real time without a refetch.
- Provider auto-resolves the SDK's new default `apiUrl` when none
  is passed in config.

## [0.1.1] — 2026-06-01

### Fixed

- `useMessages.send()` now stamps the optimistic temp message's
  `sender_id` with the current user's id (via `useMe` internally).
  Without this, self-sent messages briefly rendered on the "other"
  side of the chat until the realtime echo replaced them.

## [0.1.0] — 2026-06-01

First publishable release.

### Added

- `<PoolseProvider>` — mount-once SDK instance with ref-stable callbacks
  (safe to pass `config={{getToken: () => ...}}` inline on every render).
- `usePoolse()` — raw `Poolse` instance escape hatch.
- Realtime hooks: `useMe`, `useConversations`, `useConversation`,
  `useMembers`, `useMessages`, `useThread`, `useReactions`, `useTyping`,
  `usePresence`, `useRealtimeStatus`.
- Attachments: `useAttachmentUpload`, `useAttachmentUrl`.
- Real-time conversation list — `useConversations` subscribes to the
  user's `user:<id>` channel and prepends on `conversation:created`
  push (no manual refetch needed).
- Optimistic message send with id-based dedup: `useMessages.send()`
  inserts under the same id the server will assign, so realtime echo
  upserts in place.
