# Changelog

All notable changes to `@poolse/react-ui` are documented here. Format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow
[semver](https://semver.org).

## [3.13.0] - 2026-12-03

### Added

- `ForumStatusFilter` (B031): a forum's status filter as a row of chips, "All"
  first, then the workspace's statuses (`useForumStatusFilter().options`;
  `value` is a tagged `ForumStatusFilter`, chips are matched by
  `forumFilterId`). `forumStatusChipProps(status, statuses)` for an app's own chip.

### Changed

- `ForumPostList`, `ForumPostView`, `ForumPostTitle` and `ForumPostStatusChip`
  take `statuses` (the workspace's list, B031): labels, colours (a status's
  `color`), the status picker's choices and which posts are struck through
  come from it. Without it, the four defaults as before. A status key the
  list doesn't have is shown as itself (its key made readable; the status
  picker lists it as the current choice), not as the first status;
  `ForumPost` gains `resolved` (the server's flag, used for such a key).

## [3.12.0] - 2026-12-02

### Fixed

- `VoiceMessagePlayer`: play and pause are SVG icons (new `PoolseIcon` names `play` and `pause`) instead of the '▶' / '❚❚' text, which wrapped the two bars onto two lines on macOS. (B004)
- `VoiceMessagePlayer` / `VideoMessagePlayer`: the transcript line follows `transcriptStateOf` — "No transcript" instead of "Transcribing…" for ever. (B002)
- Composer paste (`MessageComposer`, `MentionInput`): a pasted image that the browser hands only as a clipboard item (WebKit: Safari and the macOS desktop app's web view) is attached like a picked file; a pasted screenshot without a real name is called "Pasted image <date time>.png". New export `clipboardFiles(dataTransfer)` for apps with their own input. (B008)
- `EmojiPicker`: the category bar stays inside the picker — tabs shrink to fit and the bar scrolls sideways if there are still too many (workspace emoji + recent + nine sets used to spill past its right edge). (B023)
- Composer (`MessageComposer`, `MentionInput`): long text no longer turns the field into an egg — it is a pill on one line and a rounded rectangle once it wraps (`data-multiline` on the textarea; `--poolse-composer-radius` / `--poolse-composer-radius-multiline` to theme it); attach, emoji and send stay on the bottom line. (B025)

### Added

- `ConversationView` `openThread={{ rootId, messageId? }}` opens a thread's pane from outside (notifications, links, search hits, pins, tasks): older pages load until the root is there, then the pane opens and `messageId` scrolls into view and flashes (a new object opens it again; a missing root reports through `onFocusMessageNotFound`). `onThreadChange(rootId | null)` follows the pane. `ThreadView` gains `focusMessageId`.
- `ThreadView` marks its thread read on the server while open (`markThreadRead`, default true), so thread replies stay read after a restart and on other devices. (B021)
- Forum posts, one design with React Native (B024 / B027): `ForumPostList` shows each post's status chip, snippet and assignee, strikes done/closed titles through and counts comments; `ForumPost` gains optional `status`, `snippet`, `assigneeName`. New `ForumPostStatusChip`, `ForumPostTitle` and `ForumPostView` (title + status — a status picker when `onChangeStatus` is given — author, assignee, tags, the description, and the comments as the post's thread replies with a "Write a comment…" composer). `ThreadView` gains `title`, `rootContent`, `placeholder`, `emptyText`.
- `ThreadSummary` shows the thread's unread replies (`thread_unread_count`) as a badge (`.poolse-thread-summary__unread`). (B021)

### Changed

- `ForumPostList` says "comments" instead of "replies". (B027)

## [3.11.0] - 2026-12-01

### Changed

- Behaviour now matches React Native (one shared implementation in
  `@poolse/react`): a call shows over do-not-disturb on the presence badge,
  and `presenceText` adds " · Do not disturb" to Online / Away;
  `formatRelativeTime` says "yesterday" only for the calendar day before and
  names the weekday within a week (it said "yesterday" for anything 24–48 h
  old, then "4d ago"); the default message time is the locale's ("9:05 AM",
  not "09:05 AM"); file sizes read the same everywhere; the quick reactions
  are one set.
- The call timer and the agent-invite error text use the shared
  `formatClock` and `callAgentInviteErrorMessage` helpers instead of
  private copies (same output).
- `MentionInput`: a draft restored after switching conversations or a reload
  still notifies the people it @-mentions (their names are matched against
  the members at send time; the pick itself was not saved).

### Fixed

- `ConversationView`: a send that settles after the host switched
  `conversationId` in place no longer clears the new conversation's draft,
  reply chip or unread divider; its outcome goes to the draft of the
  conversation it was sent from (a failed text goes back there).
- `MessageComposer`: after "Send anyway" on a data-loss-prevention warning
  the files that went out leave the queue (they were sent again with the
  next message). `MentionInput` sweeps only the files of that send, and
  shows why a send failed instead of an unhandled rejection.
- Enter during IME composition (Chinese, Japanese, Korean input) no longer
  sends or saves a half-typed message: `MessageComposer`, `MentionInput`,
  `EditableMessageBubble`, the emoji search and the transcript search leave
  those keys to the input method.
- `AttachmentPreview` / the image viewer: file links and Download keep
  working in a chat open for more than an hour (the URL is re-signed before
  it expires, and again when an image fails to load).
- Message rows show a workspace (custom) emoji reaction as its image instead
  of the raw `:name:` text. A reaction that fails no longer becomes an
  unhandled promise rejection (the pill rolls back, as before).
- Names never show a raw id: message rows, bubbles, quote cards, the reply
  chip, mentions, the typing line, `UserName` / `useDisplayName`,
  `ChatHeader` and `ConversationList` fall back to "Unknown user" (thread
  avatars: "Someone") instead of the external id or `User 1a2b3c`. Every one
  uses the same order (`displayNameOf` from `@poolse/react`): `labelFor`,
  then the `userResolver` profile — bubble headers now use `labelFor` too,
  and the DM title in `ChatHeader` asks the resolver.
- `ForwardDialog` shows an error when the forward fails and keeps the
  picks and the comment; it used to stay open with no message.
- `BlockRenderer` shows an error when a button, menu or form action
  fails, and renders a link button whose `url` is not
  `http:`/`https:`/`mailto:` as plain text (a `javascript:` URL used to
  run on click under React 18). Block images with a non-web URL are not
  loaded.
- `LobbyAdmitList` shows the lobby error when Admit, Deny or Admit all
  fails; the host used to see nothing.
- `MeetingCard` disables the answers while one is saving, so a quick
  second click can no longer roll back to a stale answer when the first
  fails.
- `ClipPlayer` renews a broken link at most three times a minute and
  then shows "The clip couldn’t be played."; it used to fetch a new link
  on every media error, forever. `RecordingPlayer` says the recording
  couldn't be played once its renewals run out instead of going quiet.
- The call device menus (microphone, camera, speaker) close when their
  own button is pressed again; they used to close and reopen at once.
  `CallControlButton` takes `opensMenu` for a button that opens a menu
  itself, and its caret is marked `aria-haspopup="menu"`.
- The floating self-view in `CallVideoGrid` no longer switches the
  camera on a release that started outside it or on a cancelled gesture,
  and can be used from the keyboard (Enter / Space).
- `CallPictureInPicture` keeps the `<PoolseTheme>` colours and
  light/dark scheme in the PiP window, and reopening the window can no
  longer leave the new one empty.
- `useFullscreen` reports `supported: false` where the page may not go
  full screen (an iframe without `allowfullscreen`, fullscreen turned
  off) even when a fallback video is passed, so the button is hidden
  instead of doing nothing.
- `MentionInput`: a draft restored after switching conversations or a reload
  still notifies the people it @-mentions (their names are matched against
  the members at send time; the pick itself was not saved).
- `PoolseInbox`: a "New chat" or "New group" that can't be created says so
  over the list (it failed silently). `EditableMessageBubble`: a save that
  fails keeps the draft and shows why, instead of an unhandled rejection.

## [3.10.3] - 2026-11-26

No changes; released with the other packages.

## [3.10.2] - 2026-11-23

### Added

- `ConversationView` / `ThreadView`: `composerProps` (passed through to the
  composer; `onValueChange` / `onTyping` run alongside the view's own),
  `composerAccessory` (rendered above the composer), `composerHandle` (ref:
  `focus`, `insertText`, `setText`, `getText`, `clear`, `addFiles`) and
  `beforeSend` (`async (draft) => draft | false`: change or cancel a send;
  cancelled, the text and files stay). `ConversationView` passes
  `composerProps` and `beforeSend` on to its thread pane.
- `MessageComposerHandle` (exported) gains `insertText` and `clear`; a
  composer's `onSend` resolving to `false` keeps the draft. Types
  `BeforeSend`, `ComposerPassThroughProps`.

### Fixed

- `Avatar` works outside a `PoolseProvider` (a public booking page):
  `presence={true}` then draws no badge instead of throwing, and a broken
  `src` falls back to the initials.

### Changed

- `MessageComposer` keeps sent files' chips until the send finishes
  (they used to vanish as Send was pressed), so a held-back send keeps them.

## [3.10.0] - 2026-11-23

### Added

- Agents in calls: `CallAgentTag` (the Agent badge with "Taking notes" /
  "Listening" / "Speaking"), `InviteAgentMenu`, `WhisperPanel` ("Only you
  see this"), `EscalationCard`, `EscalationList`. `CallVideoGrid` and
  `StagePanel` name agents by their label with the badge (an `agents` prop
  fills in what metadata lacks); agent tiles show no mute icon.
- `MessageComposer` / `MentionInput`: `formattingToolbar` (MS4), `commands`
  (IN3), the data-loss-prevention dialog with Send anyway (AD6,
  `DlpWarningDialog`); `MentionInput` `groups` (MS9).
- `PollCard` (MS3), `BlockRenderer` (IN4), `PinsList`, `ForwardDialog`,
  `ForwardedLabel` (MS13), `FilesList` (MS18), `ForumPostList` (MS7),
  `CatchUpCard` (MS20), `TranslatedText` (MS21), `NoteCard` and
  `noteIdFromLink` (NT6).
- `VoiceRecorder`, `VoiceMessagePlayer`, `VideoMessagePlayer` with 1×,
  1.5×, 2× and transcripts (MS15, MS16).
- `MessageActions`: `onTogglePin` / `pinned`, `onForward`, `onTranslate` /
  `translated`, `customEmoji`. `EmojiPicker`, `ReactionStrip`,
  `ReactionPicker` take the workspace's emoji (`EmojiGlyph`).
- `ThreadView`: Follow button and Also send to channel (`follow`,
  `alsoSendToChannel`, MS19).

- Live meetings: `StagePanel`, `QuestionsPanel`, `BreakoutBanner`,
  `BreakoutHostPanel`, `LobbyWaiting`, `LobbyAdmitList`, `CaptionsOverlay`,
  `MarkMomentButton`, `ConnectionIndicator`, `NetworkBanner`,
  `RoomPresence`, `AgendaPanel`, `ReactionsOverlay`, `ReactionBar`,
  `InCallChatPanel` (tags messages with `call_id`), `CaptionsButton`,
  `BackgroundMenu`, `MoveCallHereBar`.
- `MeetingCard` (RSVP through `PUT /meetings/:id/rsvp` by default, and
  Join) and `formatMeetingTime`.
- `ConversationView` `sendDefaults`: fields merged into every send.
- `Whiteboard`, `WhiteboardItemSvg`, `AnnotationOverlay`.
- `usePictureInPicture` and `CallPictureInPicture` (Document PiP, video
  PiP fallback).
- Peers: `react-dom`; optional `yjs` and `@livekit/track-processors`.

- `AgentBadge`; `Avatar agent`; the badge on `UserName`, `MemberList`,
  `MentionInput` suggestions, sender labels (all layouts) and `ChatHeader`.
- `ApprovalCard`, `MessageApproval` (under an agent message with
  `agent_meta.approval_id`), `ApprovalList`.
- `MessageCitations` under agent answers; `ConversationView` /
  `MessageExtrasProvider` `onOpenCitation` (message sources of the
  conversation are focused by default).
- `SummaryCard` (rendered for `call_summary` messages, live),
  `SummaryMessageRow`, `AskMeetings`, `ClipPlayer` (attachment, `clipId` or a
  range), `RecordingPlayer` (speeds, skip silence, chapters, synced
  transcript); `onOpenMoment(moment: MeetingMoment)`.

## [3.9.0] - 2026-11-22

### Added

- `RecordingBanner`, `RecordingIndicator`, `ConsentPrompt` (`onAnswer`,
  `onAccepted` — bring the microphone and camera back — `onDeclined`),
  `RecordingNoticeRow`, `LiveTranscriptPanel`, `TranscriptViewer` (speakers,
  timestamps, search, speaker rename). Same props in `@poolse/react-native`.
- `MessageRow` renders the `{"kind":"recording"}` system message as a line
  instead of raw JSON (`nameForUserId` names people; `ConversationView`
  passes it from the members), and conversation lists word it in previews.
- `RoomStage` shows the recording banner, indicator and consent prompt
  (`capture`, default `true`) and can offer a Record control (`allowRecord`).
- poolse's transcript assistant and the recorder no longer appear in
  `CallVideoGrid` / `RoomStage`.

## [3.8.0] - 2026-11-21

### Added

- Keyboard shortcuts scoped to the focused view, overridable: `keymap`,
  `sendOn`, `keyboardShortcuts`, `confirmDelete` on `ConversationView`;
  `keymap` / `onEditLast` on `MessageComposer` and `MentionInput`;
  `DEFAULT_KEYMAP`, `resolveKeymap`, `matchesKey`.
- Unsent rows (`<SendStatus>`): "Waiting for network…" or "Not sent" with
  Retry / Delete.
- `<EmptyState>` defaults for an empty channel, conversation list, thread
  and `ConversationList query` with no results (`noResultsState`);
  `emptyState` on `ConversationView` may be a function of `{ readOnly }`.
- Automated accessibility check (axe-core in vitest).

### Changed

- Drafts are per client (`draftsOf(chat)`), keyed by its namespace; the
  pre-3.8 key is moved on first read, and `destroy({ clearStorage: true })`
  removes them.
- `ThreadView` closes on Esc only while it has focus (it listened on the
  document), so views side by side don't close each other.
- Message rows are focusable `article`s named "Message from …"; the mention
  textarea drops the invalid `combobox` role; the hidden file input is
  labelled; list sections use valid group markup. Reduced motion disables
  animation and smooth scrolling.

## [3.7.1] - 2026-11-21

### Fixed

- `list` layout: the hover time in the gutter fits in 40px ("10:00PM"),
  instead of running into the message.
- @-mention suggestions show only the person's name, not their id next to it.

## [3.7.0] - 2026-11-21

- No changes; released with the other `@poolse/*` packages at 3.7.0.

## [3.6.2] - 2026-11-21

### Fixed

- The thread pane follows `ConversationView`: replies get its `showAvatars`,
  `showPresence` and `linkPreviews`. `ThreadView` takes those plus `density`
  for use on its own.
- Re-exports `tokensFromFlat` and `FlatThemeTokens` from `@poolse/theme`.

## [3.6.1] - 2026-11-21

### Fixed

- A direct chat in `ConversationList` and the sender of a quoted message
  show the provider's resolved display name, not the external id, when no
  `labelFor` is passed.

## [3.6.0] - 2026-11-21

### Added

- Presence: `<PresenceBadge state doNotDisturb? size?>` — online (`--poolse-success`),
  away (`--poolse-warning`), in a call (`--poolse-accent`, with a phone glyph),
  do not disturb (a moon); offline draws nothing. `Avatar presence` takes a
  state, a `Presence`, or `true` to look it up with `useUserPresence(userId)`
  (new `Avatar userId`); `Avatar size="xs"` (20px). Helpers `presenceText`
  ("Online", "Away", "In a call", "Last seen 5m ago"), `presenceStateLabel`,
  `formatRelativeTime`.
- `showPresence` on `ConversationList` (direct rows, default `true`),
  `MemberList` (badge and state under each name, default `true`), `ChatHeader`
  (direct chats: badge and state as the subtitle, default `true`) and
  `ConversationView` / `MessageRow` (message avatars, default `false`).

- Link previews: `<LinkPreviewCard preview onRemove?>` — a web page's image,
  site name with favicon, title (2 lines) and description (3 lines), or an
  image link drawn inline. `ConversationView`, `MessageRow` and `MessageBubble`
  draw `message.link_previews` under the text in every layout (prop
  `linkPreviews`, default `true`); nothing is reserved until they arrive. The
  sender gets a × that hides the card and calls
  `messages.update(id, { remove_link_previews: [url] })` (the card returns if
  that fails). Only `http(s)` links are drawn.
- Thread summaries: `<ThreadSummary message onOpen? maxAvatars?>` — up to three
  stacked avatars of the people who replied (`thread_participants`) and
  "N replies · last reply 5m ago" (`last_reply_at`). It replaces the reply
  count under thread roots in every layout (same classes and accessible name)
  and opens the `ThreadView`; `thread:updated` keeps it live.
- Edit history: the "edited" mark on a message (every layout) is a button that
  opens a popover with the earlier versions from `messages.edits(id)`, oldest
  first ("Original · …"). A 403 (not the sender or a conversation admin) turns
  it back into plain text. `<EditedLabel messageId label?>` and
  `useEditHistory(messageId)` (`{ label(), popover }`) for custom rows.
- `<EmojiPicker onPick onClose? autoFocus?>`: search (by Unicode name and a few
  aliases), recently used (memory + `localStorage`, guarded), category tabs,
  arrow-key navigation; ~800 emoji with no dependency. The list is a separate
  module loaded on first open (its own chunk in the ESM build);
  `loadEmojiData()` warms it.
- `ReactionPicker` ends with a "+" (More emoji) that opens the full picker, so
  the message toolbar's React button and `ReactionStrip`'s "+" reach every
  emoji. Picks are remembered as recent.
- An emoji button in `MessageComposer` and `MentionInput` (`emojiPicker`,
  default `true`) inserts at the caret; `ConversationView emojiPicker` passes
  it through.
- Uploads: pasting files (a screenshot, files copied in the OS) into
  `MessageComposer` / `MentionInput` queues them like the paperclip; image
  chips show a local thumbnail before sending (`UploadQueueStrip previewFor`,
  `UploadQueueStripProps` exported). `maxFileSize` (bytes) and
  `acceptFileTypes` (MIME types, `image/*`, `.ext`; also the picker's
  `accept`) on both composers, `ThreadView` and `ConversationView` refuse other
  files before upload with an error chip ("Larger than 25 MB", "This file type
  isn't allowed"). Dropping files on the conversation (overlay) goes through
  the same checks.
- Drafts: `ConversationView` keeps an unsent draft per user and conversation —
  the text and the message being quoted, not files — in memory across
  conversation switches and in `localStorage` (guarded; key
  `poolse:draft:<userId>:<conversationId>`), cleared on send. Props
  `persistDrafts` (default `true`) and `draftStorage` (`DraftStorage`: sync or
  async `get` / `set` / `remove`); `localDraftStorage`, `ConversationDraft`
  exported. The composer is now keyed by conversation, so its text no longer
  carries over to the next conversation.
- `MessageComposer` / `MentionInput` `onValueChange(text)`.
- "New messages" divider: opening a conversation with unread messages draws a
  divider above the first one, from the viewer's read position when the
  conversation opened (their membership's `last_read_sequence` /
  `last_read_message_id`, so `members` must load — on by default). Marking
  read doesn't move it; it goes when the conversation is reopened or the
  viewer sends. While it's off-screen (or older than the loaded pages) a
  "Jump to first unread" pill at the top of the feed scrolls to it, loading
  older pages with `loadUntil` first when needed; it can be dismissed. The
  "↓ N new" button is unchanged. Every layout, and with `renderMessage`. The
  view now marks the conversation read only after it has the members (the read
  position), so the divider can't lose the race.
- Mark unread: a "Mark unread" message action on other people's messages (a
  button in `bubbles`, under More in `list` / `compact`) calls
  `conversations.one(id).markUnread(messageId)`; the divider moves above that
  message and the view doesn't re-mark it read until a newer message arrives
  (badges follow from the server's `conversation:read`). A failure shows a
  notice. `MessageActions onMarkUnread`, `MessageRow onMarkUnread`.
- `ConversationList` (S6): infinite scroll — the next page of
  `useConversations()` loads as the list nears its end (`loadMore`,
  `hasMore`, `loadingMore`; a "Loading…" row meanwhile); controlled lists pass
  `hasMore`, `loadingMore`, `onLoadMore`. `density` (`'comfortable'` |
  `'compact'`: one line, small avatar, no preview); `sections`
  (`ConversationListSection[]`, `{ title, filter }`: each conversation under
  the first section that takes it, empty sections hidden) or `groupBy="type"`
  ("Channels", "Direct messages"); a `header` slot above the list.
- `MessageComposerHandle` (the `MessageComposer` / `MentionInput` ref) gains
  `getText()`, `setText(text)` and `focus()`.
- `ConversationView` shows a notice when a send is refused because the quoted
  message was deleted (`quoted_message_deleted`): the quote is dropped and the
  text is put back to send again.

### Changed

- `MentionInput` suggestions match a member's resolved display name
  (`labelFor`, else the SDK's `userResolver`, resolved when the menu opens) or
  their external id, best matches first, at most 8; each shows an avatar and
  the external id. The viewer isn't offered. Hovering moves the selection. A
  picked member whose `@name` is deleted before sending is no longer sent in
  `mentions`. The listbox ids are unique per input (`useId`).
- Deleted messages (tombstones) read "This message was deleted" (muted, italic)
  in every layout, with no actions, reactions, quote or attachments, and keep
  their thread link while the thread has replies. A quote of a deleted message
  reads "Original message deleted" (italic). A reply chip whose message is
  deleted meanwhile is dropped.
- `MemberList` reads each member's presence with `usePresenceMany` (online /
  away / in a call / last seen) instead of who has the conversation open;
  `onlineExternalIds` still gives the old green dot.
- `ChatHeader` takes a direct chat's subtitle from the other person's presence,
  falling back to "Online" while they have the conversation open.

- `ConversationList` renders inside a `.poolse-conversation-list` wrapper
  (header, then the `.poolse-list`), and takes its colours from the theme's
  sidebar tokens (`--poolse-sidebar`, `--poolse-sidebar-text`,
  `--poolse-sidebar-active`, `--poolse-sidebar-active-text`; badges from
  `--poolse-badge` / `--poolse-badge-text`), falling back to the surface /
  brand tokens it used before. A failed refresh keeps the rows on screen
  instead of replacing them with the error.

### Deprecated

- `Avatar online` — use `presence="online"`.

## [3.5.0] - 2026-11-21

- No changes; released with the other `@poolse/*` packages at 3.5.0.

## [3.4.0] - 2026-11-21

### Added

- `PoolseTheme` applies a `@poolse/theme` theme: `theme` takes a built-in id
  (`coral`, `ocean`, `forest`, `grape`, `slate`, `sunset`, `rose`, `mono`) or a
  `Theme`, `colorScheme` takes `'light' | 'dark' | 'system'` (default
  `'system'`, follows the OS live). The theme's `--poolse-*` variables go on
  the provider's own wrapper (`display: contents`), not `:root`; switching
  restyles without remounting children. `useTheme()` returns
  `{ theme: ResolvedTheme | null, colorScheme }`; `useSystemColorScheme()`.
- Re-exports `BUILT_IN_THEME_IDS`, `DEFAULT_THEME_ID`, `createTheme`,
  `encodeTheme`, `decodeTheme` and the theme types from `@poolse/theme`.
- Stylesheet: a `[data-theme='light']` block, so a light-pinned subtree stays
  light under a dark OS or a dark ancestor.
- `ConversationView` chat layouts: `layout="bubbles" | "list" | "compact"`
  (default `bubbles`, unchanged). `list` is Slack-style — full-width
  left-aligned rows, avatar + name + time once per run, later messages show
  their time in the gutter on hover, a hover toolbar (React · Reply · Thread ·
  More with Copy / Edit / Delete), "N replies" under thread roots. `compact` is
  Discord/IRC-style — time, the name in the sender's `userColor`, and the text
  on one line, small avatars only with `showAvatars`. Both mark messages that
  @-mention the viewer with an accent bar and draw day dividers as a rule.
- `ConversationView` props `density` (`'comfortable' | 'compact'`),
  `showAvatars` (overrides `avatars`; defaults `list` on, `compact` off),
  `timeFormat` (`'12h' | '24h' | (date) => string`), `groupWindowMinutes`
  (default 5), and `slots` — `header`, `body`, `attachments`, `reactions`,
  `thread`, `actions`, each `(props) => ReactNode` receiving the message,
  sender, layout, `isRunStart` and its default rendering as `children`; they
  apply in every layout. Types `ChatLayout`, `ChatDensity`, `TimeFormat`,
  `MessageSlots`, `MessageSlot`, `MessageSlotProps`, `RenderMessageContext`.
- `renderMessage` gets a third argument, `{ layout, groupPosition, isRunStart,
renderDefault }`; return `renderDefault()` to keep the built-in row.
- `MessageActions` `moreMenu` (Copy / Edit / Delete behind a "More" button);
  `MessageBubble` `timeFormat`, `slots` / `slotContext`; `ThreadView` `layout`,
  `timeFormat` (ConversationView passes its own).

### Deprecated

- `ConversationView` `groupingWindowMs` — use `groupWindowMinutes` (still
  honoured when that is unset).

### Changed

- Bubbles, bubble links and the modal backdrop read the theme-only variables
  `--poolse-own-bubble(-text)`, `--poolse-other-bubble(-text)`,
  `--poolse-link`, `--poolse-overlay` and `--poolse-radius-bubble`, falling back
  to the variables they read before — no visual change without a theme.

## [3.3.0] - 2026-11-20

### Added

- `ConversationView` props: `focusMessageId` (load older pages until the
  message is there, scroll to it and flash it) with `onFocusMessageNotFound`;
  `onSenderPress(user)` and `onAvatarPress(user)` (`MessageUser`, exported);
  `composer={false}` / `readOnly` hide the composer (and quote-reply and
  file dropping with it).
- `MessageRow` `onSenderPress` / `onAvatarPress`, `MessageBubble`
  `onSenderPress`.

### Changed

- After `ConversationView` marks a conversation read, its badge clears in
  every `ConversationList` under the same provider (shared state in
  `@poolse/react`), not just through `onMarkedRead`.

### Fixed

- `MessageRow` resolved the avatar's profile by the poolse user id instead of
  your user id (`external_id`), so avatars next to group messages fell back to
  initials.

## [3.2.0] — 2026-11-17

Stable release of everything in the 3.2.0 prereleases below (streaming agent replies, screen sharing, full screen, the redesigned call screen, screen sharing from iOS).

## [3.2.0-dev.5] — 2026-11-17 (prerelease, npm tag `dev`)

No changes; released with the other packages.

## [3.2.0-dev.4] — 2026-11-16 (prerelease, npm tag `dev`)

### Changed

- A redesigned call screen. `RoomStage`'s controls are one floating dock of
  round glass buttons with filled icons; they never wrap to a second row, so
  Leave stays on screen on a phone, and they shrink when the room is narrow.
  A control you turned off (muted, camera off) turns red; screen sharing
  lights up blue. Device menus open from a chevron in the same pill as their
  button. Labels became tooltips and accessible names.
- The room's header shows a live clock with a red dot and a people count as
  chips. Tiles are rounder, the speaking ring sits inside the tile, and the
  name captions are frosted.
- A shared screen stacks above the faces whenever the room is narrow, not
  only when the window is.

### Added

- `CallControlButton` takes `highlight` for something you turned on, and
  shows its label as a tooltip.
- Filled call icons: `mic-fill`, `mic-off-fill`, `video-fill`,
  `video-off-fill`, `screen-share-fill`, `screen-share-off-fill`,
  `phone-off-fill`, `speaker-fill`.

## [3.2.0-dev.3] — 2026-11-16 (prerelease, npm tag `dev`)

### Added

- Full screen in calls. `RoomStage` has a Full screen button in its header that
  takes the whole room (video, controls) full screen; a shared screen has its
  own button (and double-click) to watch just the screen full screen. On iPhone
  Safari, which has no element full screen, the screen opens in the native video
  player. The button is hidden where neither works.
- Icons `fullscreen` and `fullscreen-exit`.

## [3.2.0-dev.2] — 2026-11-16 (prerelease, npm tag `dev`)

### Added

- Screen sharing in `RoomStage`: a Share button where the browser and the
  workspace allow it, a "You are sharing your screen · Stop sharing" bar, and
  `CallVideoGrid` draws a shared screen large and uncropped with faces in a strip.
- Icons `screen-share` and `screen-share-off`.

## [3.2.0-dev.1] — 2026-11-04 (prerelease, npm tag `dev`)

### Added

- Moves with `@poolse/react` 3.2.0-dev.1.

## [3.2.0-dev.0] — 2026-11-04 (prerelease, npm tag `dev`)

### Added

- `<ConversationView>` shows AI agent replies as they're written: the
  agent appears as typing, then its reply streams into a bubble with a
  caret, and is replaced by the finished message.

## [3.1.0] — 2026-10-27

### Changed

- Moves with `@poolse/sdk` and `@poolse/react` 3.1.0 (reconnect catch-up,
  user-channel call events). README rewritten against the code;
  `CallControlButton` docs corrected (it is styled by `styles.css`).

## [3.0.0] — 2026-10-26

### Changed

- **License.** From 3.0.0 this package is under the poolse SDK License
  (see `LICENSE`): free to use, including commercially, in apps built on
  poolse; not for use with other backends or to build a competing
  service. Versions before 3.0.0 remain MIT.
- First stable release; all `@poolse/*` packages move to 3.0.0 together.
  Earlier versions are deprecated. See `MIGRATING.md`.

## [2.25.0] — 2026-10-22

### Removed

- **`CallProvider` / `useCallInvite`** — the legacy ringing call surface,
  built on the removed `useCalls`. Rooms are `RoomJoinBar` + `RoomStage`
  over `useRoom`; `useRoom().join(media, { ring: true })` rings phones.

## [2.20.0] — 2026-10-13

### Changed

- **The message bubble, rebuilt.** Same props, new rendering:
  - The timestamp (with `edited` and the read ticks) sits on the last
    line of plain-text bodies — an invisible spacer twin reserves its
    exact footprint, so it shares the line or wraps flush right.
  - Media bleeds to a 3px frame of bubble color, capped at 420px
    (`.poolse-message--has-media`), and squares its bottom corners
    into a following caption. Mosaic seams carry the bubble's color
    instead of a grey backing. Bubble radius 16px → 18px.
  - 1–3 emoji and nothing else render large, without bubble chrome
    (`.poolse-message--jumbo`).
  - Markdown bodies no longer inherit `white-space: pre-wrap`, which
    rendered react-markdown's inter-element newlines as phantom blank
    lines in lists.
  - The hover actions chevron floats half outside the bubble's
    top-right corner as a bordered disc, instead of a translucent
    stamp overlapping the corner radius. The bubble no longer clips
    its contents (`overflow: hidden` removed); the mosaic clips
    itself.
  - Quote cards: 10px radius; deleted messages read "Message deleted".

### Fixed

- **In-bubble file cards overflowed the bubble** — `width: 100%` plus
  padding with no `box-sizing: border-box`, previously masked by the
  bubble's overflow clip.

## [2.19.0] — 2026-08-25

### Changed

- Version bump to stay in step with the rest of the workspace.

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

### Fixed

- Same edge seam as `@poolse/react-native@2.15.2`: the floating preview's
  inner tile is borderless, so the bubble owns the only rounding.

### Changed

- `CallVideoGrid`'s tile takes `fit` separately from `bleed`. The two
  were coupled, but the spotlight and the floating preview are both
  bleed tiles that want opposite fits — the spotlight letterboxes so a
  phone's portrait frame survives a landscape window, while the preview
  is a small fixed-ratio bubble that should be filled edge to edge.

## [2.15.1] — 2026-08-23

### Fixed

- Picks up the camera-on-answer fix from `@poolse/react@2.15.1`.

## [2.15.0] — 2026-08-23

### Added

- **`CallProvider` and `useCallInvite`** — the web counterpart to
  `@poolse/react-native`'s `CallScreen`. Mount `CallProvider` once at
  the root and it owns ringing, answering, media and the call UI;
  buttons anywhere below reach it through `useCallInvite`.

  This exists because the alternative kept going wrong: a call surface
  mounted inside a conversation view means the app cannot be called at
  all while no conversation is open, and unmounts the call state machine
  if the user navigates back to the list mid-call. Both present as
  calling being unreliable rather than as a mounting mistake.

### Changed

- The camera control is disabled when the machine has no camera, instead
  of being a button that reports an error each time it is pressed.

## [2.14.1] — 2026-08-23

### Changed

- `CallDeviceMenu` renders a single-entry list instead of hiding. One
  entry answers "is my microphone even being seen?", which a hidden
  control does not. Only an empty list renders nothing.

## [2.14.0] — 2026-08-23

### Fixed

- **A phone's video is no longer cropped to a sliver.** The spotlight
  tile filled its box with `object-fit: cover`, so portrait video in a
  landscape window was cropped to roughly the caller's nose. The
  spotlight now letterboxes; fixed-ratio tiles still crop, where the
  alternative is a grid of pillarboxed slivers. Set on the element
  rather than left to host CSS — it is behaviour, not theme.

### Added

- **`CallControlButton`** and **`CallDeviceMenu`** — round call controls
  and a device picker, matching `@poolse/react-native`'s controls so the
  two platforms read the same. Still no CSS: the host owns the look.
- **`CallVideoGrid`'s local preview is draggable**, snapping to the
  nearest corner, with an `onLocalClick` prop for switching camera.
- New class hooks: `.callstage__pip--c0…c3`, `.callstage__pip--dragging`,
  `.calldevices*`, `.callbtn__caret`, `.callbtn__wrap`.

## [2.13.1] — 2026-08-23

Republished in lockstep with `@poolse/react-native@2.13.1`. No changes
to this package.

## [2.13.0] — 2026-08-23

### Changed

- **`CallVideoGrid` is now layout-aware.** One other person gets the
  whole frame with your own camera in a corner tile; three or more get a
  grid, two columns up to six and three beyond that. Splitting a
  two-person call into equal boxes spent most of the screen on
  letterboxing.
- Camera-off participants render a coloured initials avatar rather than
  a bare letter, matching the mobile SDK.
- Mute is shown with the `mic-off` icon instead of the word "muted".

### Added

- Call icons: `phone`, `phone-off`, `mic-off`, `video`, `video-off`,
  `speaker`, `speaker-off`, `camera-flip`, `bluetooth`, `headphones`,
  `chevron-up`.
- New class hooks: `.callstage`, `.callstage__pip`,
  `.callgrid__tile--bleed`, `.callgrid__avatar`. No CSS ships with the
  component — the host app still owns the look.

## [2.0.0] — 2026-06-03

Lockstep release with `@poolse/sdk@2.0.0` and `@poolse/react@2.0.0`.

### Breaking

- **`UserNameProps.externalId`** — was `userId`. Same applies to
  `useDisplayName(externalId, …)`.
- **`MemberListProps.labelFor: (externalId) => string`** — was keyed
  by uuid. Same change to `avatarFor`.
- **`MemberListProps.onlineExternalIds`** — was `onlineUserIds`.
- **`TypingIndicatorProps.labelFor: (externalId) => string`**.
- **`MessageBubbleProps.labelFor: (externalId) => string`** — both
  the main `labelFor` and the QuotedCard's. The bubble reads
  `message.sender_external_id` to drive `useUser`.
- **`MessageComposerProps.labelFor: (externalId) => string`**.
- **`MentionInputProps.labelFor: (externalId) => string`**. The
  dropdown filters and inserts by external_id; the wire `mentions`
  array stays uuid-keyed (backend storage hasn't changed there).
- **`ConversationViewProps.labelFor: (externalId) => string`** —
  passes through to every consuming child.

### Migration

See `MIGRATING.md` at the repo root.

## [1.1.0] — 2026-06-02

Lockstep release with `@poolse/sdk@1.1.0` and `@poolse/react@1.1.0`.
`@poolse/react-ui` carries the actual feature work this version; the
other two packages bumped to keep the three in sync, so customers can
pin one version across the whole client surface.

### Added — attachments inside the bubble (WhatsApp-style)

- `<MessageBubble>` now renders attachments INSIDE the bubble rather
  than as a separate block underneath. Images compose a mosaic at the
  top of the bubble, file cards stack below the mosaic, and the
  message body (if any) sits beneath them all. Layout chooses a grid
  template by image count: n1 → single full-bleed tile (natural
  aspect, capped at 360px), n2 → two equal squares, n3 → one 16:9
  hero + two squares beneath, n4+ → 2×2 grid with the 4th tile
  showing a `+N more` overlay. The bubble has `overflow: hidden` so
  the mosaic is clipped to the bubble's rounded corners and the
  asymmetric tail.
- `<MessageBubble showAttachments?: boolean>` — new prop, defaults
  to `true`. Pass `false` if you want the bubble to skip the
  in-bubble attachments (so you can render them yourself).
  `<MessageRow>` forwards its existing `attachments` flag to this
  prop, and `<ConversationView>`'s `attachments` flag forwards to
  `<MessageRow>`. Existing callers don't need to do anything to get
  the new layout.
- New CSS classes: `.poolse-message__media`,
  `.poolse-message__media--n1` / `--n2` / `--n3` / `--n4`,
  `.poolse-message__media-tile`, `.poolse-message__media-overflow`,
  `.poolse-message__files`, `.poolse-message__meta--overlay`, plus
  the parent-state modifiers `.poolse-message--has-media` and
  `.poolse-message--media-only`.
- When a message has only images (no body text and no file cards),
  the meta (time + read tick) renders as a small dark pill overlaid
  on the bottom-right of the mosaic, matching the WhatsApp
  convention.
- File-card attachments on self bubbles get a tinted white-on-coral
  variant so they read against the brand colour.

### Changed

- `<MessageRow>` no longer renders the standalone attachments block
  below the bubble — attachments now live inside the bubble via the
  new `showAttachments` plumbing.
- README rewritten as a full component reference with the in-bubble
  attachment layout documented, the migration note for the removed
  CSS class, the full design-token list, the customization layers,
  and the accessibility surface.

### Removed

- CSS class `.poolse-message-row__attachments` and its `--self`
  modifier are no longer rendered or defined. Any customer rule that
  selected on them will silently no-op. Re-target the new classes
  above to restore custom styling.

### Migration notes

- If you never touched the `.poolse-message-row__attachments`
  selector and you don't pass `attachments={false}` to
  `<ConversationView>` / `<MessageRow>`, nothing changes for you —
  attachments still appear, just inside the bubble.
- If you styled the old class, switch your selectors to
  `.poolse-message__media` / `.poolse-message__files`. The new
  classes carry the same semantic content (images and file cards
  respectively), and the design-token-driven defaults already match
  the surrounding bubble styling.
- If you previously rendered your own attachments outside the bubble
  while passing a `<MessageBubble>` directly, pass
  `showAttachments={false}` to keep that arrangement.

### Internal

- Test harness: `XMLHttpRequest` is undefined'd in `test/setup.ts`
  so the bundled Phoenix LongPoll fallback can't schedule a
  setTimeout that fires after happy-dom teardown. Resolves the
  unhandled-error exits previously seen on `pnpm test`.

## [1.0.0-beta.0] — 2026-06-01

First beta of the stable component surface. Promotes the full 0.2.x
UI kit (ConversationView with reactions / mentions / attachments /
threads / quotations / readReceipts flags, MessageRow with thread
pill + quote card, MessageComposer / MentionInput with the quote
chip, MessageBubble with the WhatsApp-style QuotedCard + fallback
placeholder, ConversationList with unread badges) to a stable
namespace. No breaking changes relative to `0.2.0-alpha.7`.

## [0.2.0] — 2026-06-01

### Changed — quote card polish

- WhatsApp-style quote card visuals: compact padding, 4px Pulse Coral
  accent stripe flush with the bubble edge, body text at 0.62 opacity
  so the eye lands on the actual message. Self-bubble variant tints
  with a dark overlay; other-bubble variant tints slightly darker than
  the surface for visual "depth."
- Optimistic quote preview: when you quote-reply, the card renders
  immediately on the locally-inserted bubble (looked up from the
  in-memory message list) instead of flashing in once the realtime
  echo arrives ~100ms later.

### Added — quote replies (WhatsApp-style)

- `<ConversationView quotations?>` (default `true`) — new feature
  toggle. Adds a "Reply" action to the hover menu distinct from
  "Reply in thread". Reply pre-fills the composer with a quote chip
  above the input; on send, the new message carries `quoted_message_id`
  and stays in the main feed (no thread promotion).
- `<MessageBubble>` renders a small quoted-message card above the body
  when `message.quoted_message` is set. Click → scroll-to-original
  with a 1.6s highlight pulse on the target row.
- `<MessageComposer>` + `<MentionInput>` gain controlled
  `replyingTo?: Message` and `onCancelReply?: () => void` props.
  Renders a quote chip above the input with an (x) to cancel; Esc
  also dismisses.
- `<MessageActions>` gains `onQuote?: () => void` — wired in
  `<MessageRow>` to call back to the caller's quote state.

### Added — unread badges on `<ConversationList>`

- `<ConversationList unreadCounts>` now accepts a per-conversation
  unread map and renders a small Pulse Coral pill on each row when
  `unread > 0`. Auto-falls-back to `useConversations().unreadCounts`
  when the component runs in uncontrolled mode, so sidebars work
  out of the box with no extra wiring.

### Added — thread pill + copy action

- `<MessageRow>` renders a subtle "💬 N replies" pill below any message
  whose `reply_count > 0`. Clicking the pill opens the thread side-pane
  via the existing `onOpenThread` callback. Hidden in `<ThreadView>`
  (threads-within-threads aren't supported in 0.2).
- `<MessageActions>` gains an optional `onCopy` action. `<MessageRow>`
  wires it to `navigator.clipboard.writeText(message.body)` whenever
  the message has a non-empty body.

### Changed — better error visibility

- `<MemberList>` now renders `error.message` under the "Failed to load
  members." headline so callers see the actual cause without opening
  DevTools.

### Added — new components

- `<MessageActions>` — hover-triggered popover with react / reply
  (open thread) / edit / delete affordances. Built on `PoolseIcon`
  and reuses the existing `ReactionPicker`.
- `<EditableMessageBubble>` — extends `MessageBubble` with an
  inline-edit mode (controlled `editing` prop, textarea with
  Enter-to-save / Esc-to-cancel).
- `<ThreadView>` — side-pane component for thread replies.
  Composes `useThread` + `MessageBubble` + `MessageComposer` with
  the same brand styling as the main view. Includes a root-message
  preview at the top.

### Added — `<ConversationView>` feature toggles (all default ON)

- `reactions` — render `<ReactionStrip>` under each message.
- `mentions` — swap `<MessageComposer>` for `<MentionInput>` when
  the conversation has loaded members.
- `attachments` — paperclip icon in the composer triggers a file
  picker → presigned upload → send with `attachment_ids`. Inline
  renders attached images / file cards via `<AttachmentPreview>`.
- `actions` — hover-revealed `<MessageActions>` next to each message,
  with edit/delete only shown for own messages.
- `threads` — clicking "reply in thread" from a message opens a
  right-side `<ThreadView>`.
- `readReceipts` — check-double glyph on own messages once another
  member's `last_read_message_id` advances past them. Auto-computed
  from `useMembers`. Now updates in real time via the new
  `member:read` realtime event.

Each toggle defaults to `true`, so dropping in
`<ConversationView conversationId={id} />` gets you the full chat
surface out of the box. Set any to `false` to slim down the view.

### Added — new props

- `<ConversationView onMarkedRead={(convId) => ...}>` — fires once
  per fresh tail after auto-mark-read commits. Pair with
  `useConversations().markConversationRead` to clear a sidebar
  unread badge immediately (before the realtime echo).

## [0.1.2] — 2026-06-01

### Added

- `<ConversationList>` gains optional controlled-mode props:
  `conversations`, `loading`, `error`. When passed, the component
  renders from those instead of calling `useConversations()`
  internally. Lets a parent own the conversations list state — useful
  when the host app creates conversations via a custom backend route
  (e.g., the showcase's `/api/conversations`) and needs to push the
  new conversation into the list immediately, without waiting for
  the realtime push. When omitted, auto-fetches as before (no
  breaking change for existing callers).

## [0.1.1] — 2026-06-01

### Fixed

- `<ConversationView>` no longer wraps each rendered message in a
  `<div>`. The wrapper was a block-level element that took 100% of
  the flex row width, which pinned every bubble (self + other) to
  the left regardless of `MessageBubble`'s `align-self` rule. Now
  using a `<Fragment>` so the bubble is the direct flex child.
- Pulls `@poolse/react@^0.1.1` for the matching `useMessages`
  sender_id fix on optimistic sends.

## [0.1.0] — 2026-06-01

First publishable release.

### Added

- Composed `<ConversationView>` — full chat surface in one drop-in.
- Individual pieces: `<MessageBubble>`, `<MessageComposer>`,
  `<TypingIndicator>`, `<Avatar>`.
- Conversation + member panels: `<ConversationList>`, `<MemberList>`.
- Rich content: `<AttachmentPreview>` (image / file),
  `<ReactionStrip>` + `<ReactionPicker>`, `<MentionInput>`.
- Brand chrome: `<PoolseIcon>` (41 icons), `<PoolseLogo>` (mark / lockup
  / wordmark / mono), `<PoolseFonts />` (auto-loaded by
  `<ConversationView>`).
- Full `--poolse-*` CSS variable system mirroring the brand kit:
  colors, type, radii, warm-tinted shadows, light + dark themes.
- Render-prop escape hatches on every list/conversation component.
