# Security Specification — Platen Correspondence

## 1. Data Invariants
1. Private user profiles (`/users/{userId}`) contain PII (`email`) and preferences (`readReceiptsEnabled`, `betaNoticeSeen`) and are strictly readable, writable, and deletable only by the verified owner `request.auth.uid == userId`. No list access is permitted.
2. Public handle discovery (`/publicHandles/{handle}`) stores zero PII (only `uid`, `handle`, `displayName`, `inkColor`, `updatedAt`) and can only be created/updated/deleted by `uid == request.auth.uid`. `allow list` is disabled (`false`) to prevent user directory scraping; discovery happens by exact `@username` lookup (`allow get`).
3. Correspondence threads (`/rooms/{roomCode}`) are strictly either 1-on-1 direct threads (`kind == 'direct'`, `memberIds.size() == 2`) or single-owner private notes (`kind == 'notes'`, `memberIds.size() == 1 && memberIds[0] == ownerId`), enforce `ownerId == request.auth.uid` on creation, deny list/get to non-members, allow deletion of `direct` threads by verified room members or `notes` threads strictly by `ownerId == request.auth.uid`, and enforce action-based `update` rules (including self-only `readCursors[request.auth.uid] == request.time`, self-only `typingCursors[request.auth.uid] == request.time` on `direct` threads, legacy paperclip `pinnedMessage` pin/unpin, self name/handle snapshot sync, and message-delete summary rollback).
4. Stamped messages (`/rooms/{roomCode}/messages/{messageId}`) and paperclip-pinned snapshots (`/rooms/{roomCode}/pinned/current`) enforce Master Gate membership against parent `/rooms/{roomCode}`. Messages enforce `senderId == request.auth.uid` on create, `text.size() <= 3000`, `createdAt == request.time`, `allow update` strictly limited to toggling the caller's own UID in `likedBy` (`size <= 2`, `affectedKeys().hasOnly(['likedBy'])`) while keeping all content/metadata fields immutable, and `allow delete` strictly for verified room members (`isRoomMember(roomCode)` and `uid in existing().memberIds`). Pinned snapshots enforce `pinnedId == 'current'`, `allow list: if false`, `pinnedBy == request.auth.uid`, `pinnedAt == request.time`, and `memberIds == getRoomDoc(roomCode).data.memberIds`. Parent room `messageCount` increments strictly by `+1` on message stamp updates and decrements safely on delete rollback.
5. User feedback (`/feedback/{feedbackId}`) allows verified users to submit feedback with `userId == request.auth.uid` and server timestamp `createdAt == request.time`. Only the verified admin (`request.auth.token.email == 'bygomk@gmail.com' && request.auth.token.email_verified == true`) can `get`, `list`, or `delete` feedback entries; all non-admin reads/updates/deletes are denied.
6. Unverified email tokens (`request.auth.token.email_verified != true`) are denied on all writes, and user profiles bind `email == request.auth.token.email`.
7. Real-time WebSocket (`/ws`) live typing verifies Firebase Auth ID tokens (`verifyIdToken`) and enforces deterministic 1-on-1 `DM-<uidA>-<uidB>` membership on the server.
8. Push registrations (`/pushRegistrations/{userId}`) store zero plaintext endpoints or device PII (only AES-256-GCM server-sealed tokens capped at 5 per user), forbid `list`, and allow create/update/delete strictly by `request.auth.uid == userId` with verified email.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated read/write** to `/users/usr1`, `/publicHandles/alice`, `/rooms/DM-A-B/messages/m1`, `/feedback/f1`, or WebSocket `/ws` join without a valid Firebase ID token.
2. **Unverified email write** (`email_verified: false`) creating a profile, handle, thread, message, or feedback, or spoofing the admin email with `email_verified: false`.
3. **PII cross-user read or delete**: User B reading or deleting `/users/userA`.
4. **Directory & feedback scraping**: Non-admin calling `list` on `/publicHandles` or `/feedback`.
5. **Shadow field injection**: Creating a thread or profile with an extra key such as `isAdmin: true`.
6. **Identity spoofing on message/feedback/profile**: User A creating a message/feedback with `senderId: "userB"` or setting someone else's email on `/users/userA`.
7. **Handle hijacking**: User B overwriting or deleting `/publicHandles/alice` owned by User A.
8. **ID poisoning**: Document ID exceeding 128 chars or containing invalid characters (`../etc`).
9. **Oversized message/feedback payload**: Message `text` > 3,000 chars or feedback `text` > 1,500 chars.
10. **Client timestamp forgery**: Setting `createdAt` or `readCursors[uid]` to a client timestamp instead of `request.time`.
11. **Forcing partner's read cursor or inflating messageCount**: User A updating `readCursors[userB]` or jumping `messageCount` by more than `+1`.
12. **Unauthorized thread/message deletion or mutation**: Attempting to `update` a stamped message, delete another user's `notes` room, delete a room/message as a non-member, or create a room with non-existent user IDs.
