# Changelog

All notable changes to `@poolse/crypto` are documented here. Format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow
[semver](https://semver.org).

## [3.13.0] - 2026-12-03

No changes; released with the other packages.

## [3.12.0] - 2026-12-02

No changes; released with the other packages.

## [3.11.0] - 2026-12-01

### Added

- Account key pinning: `unwrapAccountKeyForDevice(wrap, device, { accountId, expectedAccountKeyId })` refuses (`wrong-key`) a wrap holding any key but the pinned `AccountKey.id`, and `checkPinnedAccountKey(key, pinnedId)` does the same check for a key obtained another way. A wrap from the server proves nothing on its own (anyone can wrap to a device's public key); the README's threat model now says so and how to pin.
- `NoteOutbox.load({ ..., ifUnreadable: 'discard' })` starts empty over a queue it can't read (corrupt, or sealed under another account's key) instead of throwing on every start; `discardedUnreadable` says it happened.

## [3.10.3] - 2026-11-26

No changes; released with the other packages.

## [3.10.0] - 2026-11-23

### Added

- Workspace notes helpers on the NOTES.md contract: `sealNote`,
  `openNoteMeta`, `openNoteContent`, `envelopeKeyVersion`,
  `noteKeyForVersion` (NT8), `sealFolder` / `openFolderName`,
  `shareWrapsFor` (NT5, NT16), `rotateNoteKey` and `shareExpired` (NT15),
  the associated-data builders, `recoveryAuth`, `signForServer`,
  `deviceApprovalMessage`, `recoveryReplaceMessage`, `signedDeviceGrant`
  (NT10), `noteAsDocument` (NT12).
- `NoteSearchIndex` and `searchWords`: on-device search for encrypted notes,
  sealed under the account key (NT7).
- `NoteOutbox` and `MemoryOutboxStorage`: the offline queue for notes with
  conflict resolution, encrypted at rest (NT9).
- Frozen test vectors for all of them (`NOTES_V1`).

## [3.9.0] - 2026-11-22

### Added

- First release: end-to-end encryption for personal notes (NT3, NT5, NT8,
  NT10, NT15) and encrypted sync of your own data (ST6), on WebCrypto only
  (P-256 ECDH/ECDSA, HKDF-SHA-256, AES-256-GCM, HMAC-SHA-256). No dependencies.
- `DeviceKeys` (`generate`, `export`/`import` for the keychain, optionally
  wrapped with a 32-byte key), `DevicePublicKeys`, `encodeDevicePublicKeys` /
  `decodeDevicePublicKeys`, `deviceFingerprint`, `sameDevice`.
- `AccountKey`, `wrapAccountKeyForDevice` / `unwrapAccountKeyForDevice`
  (optionally signed; `requireSignatureFrom`).
- `ItemKey`, `rotateItemKey`, `wrapItemKey` / `unwrapItemKey`,
  `shareItemKey` / `shareItemKeyWithDevices` / `openSharedItemKey` (signed by
  the sharer), `wrapPreviousItemKey` / `unwrapPreviousItemKey`.
- `encryptItem` / `decryptItem` (title, body, metadata; padded) and
  `encryptBytes` / `decryptBytes`, bound to associated data (item id,
  version, …).
- Chunked attachments: `encryptAttachment` / `decryptAttachment` (streams),
  `encryptAttachmentBytes` / `decryptAttachmentBytes`,
  `encryptedAttachmentSize`.
- Recovery key: `generateRecoveryKey`, `parseRecoveryKey` (checksum),
  `wrapAccountKeyWithRecoveryKey` / `unwrapAccountKeyWithRecoveryKey`.
- QR device approval: `createDeviceRequest`, `readDeviceRequest`,
  `approveDeviceRequest`, `acceptDeviceGrant`.
- `EncryptedBlobStore` over a pluggable `BlobTransport` (`get`, `put`,
  `delete`, `update`, JSON variants, `list`, `getByKey`, tombstones, `purge`),
  with If-Match conflicts (`BlobConflictError`) and rollback detection
  (`RevisionStore`); `MemoryBlobTransport`. `list` passes `prefix`, and
  `changes` reads a change feed (writes and deletions since a cursor).
- `createHttpBlobTransport({ apiUrl, getToken, fetch? })` for the poolse
  server's `/v1/me/blobs` and `/v1/me/blob-changes` (ETag versions, If-Match /
  If-None-Match, 412/409 → `BlobConflictError`); `BlobTransportError` with
  codes `too_large`, `quota_exceeded`, `sync_disabled`, `rate_limited`
  (`retryAfterMs`), `invalid_key`, `unauthorized`, …; `isValidBlobKey`.
- Versioned envelope format 1 with algorithm ids, `inspectEnvelope`,
  `PoolseCryptoError` codes, `checkCryptoSupport`, base64url/base32/hex helpers.
