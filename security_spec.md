# HydroWatch Firestore Security Specification

## 1. Data Invariants
1. **Zero PII Storage**: `FloodReport` documents MUST never store email addresses, phone numbers, home addresses, or raw image blobs. `authorName` is a short public display label (max 60 chars).
2. **Verified Commuter Identity**: All writes (`create`, `update`, `delete`) require a Google-authenticated user (`request.auth != null && request.auth.token.email_verified == true`), and `authorUid` / `voterUid` MUST match `request.auth.uid` and remain immutable after creation.
3. **Server Timestamp Integrity**: `createdAt` (on create) and `updatedAt` (on create/update) MUST equal `request.time`. `createdAt` is immutable on update.
4. **Geographic & Physical Bounds**: Latitude (`12.6..13.35`), longitude (`77.2..78.0`), and `depthCm` (`0..500`) are strictly bounded to Bengaluru flood reporting limits.
5. **Single-Vote Atomicity**: Each verified commuter may create at most one `FloodVote` document under `/floodReports/{reportId}/votes/{uid}` where `uid == request.auth.uid`, atomically batched (`existsAfter` / `getAfter`) with incrementing the corresponding counter (`stillFloodedCount` or `clearedCount`) by exact `+1` on the parent `/floodReports/{reportId}` document.
6. **Strict Schema Enforcement**: Every write validates exact required + allowed keys via `hasAll` / `hasOnly` and `affectedKeys().hasOnly(...)`, bounding every string and array size to prevent payload exhaustion.

## 2. "Dirty Dozen" Adversarial Payloads (Must All Yield `PERMISSION_DENIED`)
1. Unauthenticated `create` on `/floodReports/rep-1`.
2. Unverified token (`email_verified: false`) `create` on `/floodReports/rep-2`.
3. Identity spoofing: `create` on `/floodReports/rep-3` with `authorUid != request.auth.uid`.
4. Shadow field injection: `create` on `/floodReports/rep-4` adding extra `"isAdmin": true` or `"email": "x@y.com"`.
5. Client timestamp spoofing: `create` with `createdAt` set to a past client timestamp instead of `request.time`.
6. Resource exhaustion: `create` with 1MB `summary` string (> 400 chars) or oversized `location` (> 140 chars) or unbounded `passableFor` array (> 6 items).
7. Malformed ID poisoning: document ID containing `/` or spaces or > 128 chars.
8. Out-of-bounds coordinates or negative/absurd depth (`lat: 55.0`, `depthCm: -10` or `99999`).
9. Detached counter spoofing: `update` incrementing `stillFloodedCount` by `+50` without a batched `/votes/{uid}` document (`existsAfter` fails).
10. Orphaned / cross-user vote: `create` on `/floodReports/{id}/votes/otherUserUid` where `{userId} != request.auth.uid`.
11. Immutable field tampering: `update` changing `authorUid` or `createdAt` on `/floodReports/{id}`.
12. Privilege delete attempt: `delete` on `/floodReports/{id}` by a commuter who is NOT `existing().authorUid`.
