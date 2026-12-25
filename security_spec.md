# Security Specification & Payload-First TDD (`security_spec.md`)

## 1. Data Invariants & Relationship Mapping

- **Master Source of Truth**: `users/{userId}` is the owning officer's root document (`ownerId == userId`).
- **Subcollection Master Gate**: Every dossier under `users/{userId}/analyses/{analysisId}` belongs strictly to the parent `users/{userId}` document. Read, list, create, update, and delete on `analyses` require:
  1. Authenticated user (`request.auth != null`), and verified email (`request.auth.token.email_verified == true`) on all writes.
  2. Valid path IDs (`isValidId(userId)`, `isValidId(analysisId)` on single-document operations).
  3. Parent Master Gate verification (`exists(/databases/$(database)/documents/users/$(userId)) && get(/databases/$(database)/documents/users/$(userId)).data.ownerId == request.auth.uid`).
  4. Document-level ownership (`resource.data.ownerId == request.auth.uid` on reads/lists/updates/deletes; `request.resource.data.ownerId == request.auth.uid` on creates/updates).
- **PII Isolation**: `users/{userId}` holds `email` (PII). Reads (`get`) are strictly restricted to `isOwner(userId)`. `list` on `/users` is explicitly denied (`allow list: if false;`).
- **Immutability & Temporal Integrity**:
  - `ownerId` and `createdAt` on `UserProfile` are immutable after creation.
  - `id`, `ownerId`, `created_at`, and `createdAt` on `SyncedAnalysis` are immutable after creation.
  - `createdAt == request.time` on `create`; `updatedAt == request.time` on `create` and `update`.
- **Volumetric Bounds**: Every string has an explicit `.size()` ceiling; every array has an explicit `.size()` ceiling plus element-type guard on index 0 when non-empty. No raw artwork image/PDF binaries are permitted in Firestore documents.

## 2. The "Dirty Dozen" Adversarial Payloads (All Must Return PERMISSION_DENIED)

1. **Identity Spoofing on User Create**: User `uid-A` creates `/users/uid-A` with `{ "ownerId": "uid-B", ... }`.
2. **Unverified Email Write**: User `uid-A` with `email_verified: false` creates `/users/uid-A`.
3. **Shadow / Ghost Field Injection (UserProfile)**: User `uid-A` creates or updates `/users/uid-A` including `{ "isAdmin": true }` or `{ "role": "superadmin" }`.
4. **Cross-User PII Read**: User `uid-B` attempts `get` on `/users/uid-A` or `list` on `/users`.
5. **Orphaned Analysis Creation (Master Gate Bypass)**: User `uid-A` attempts to create `/users/uid-A/analyses/an-1` before `/users/uid-A` exists.
6. **ID Poisoning Attack**: User `uid-A` attempts to create `/users/uid-A/analyses/bad$id..with spaces` or an ID exceeding 128 characters.
7. **Shadow Field Injection on Analysis Update**: User `uid-A` updates `/users/uid-A/analyses/an-1` with `{ "officer_notes": "ok", "isVerified": true, "updated_at": "...", "updatedAt": request.time }`.
8. **Immortal Field Tampering**: User `uid-A` updates `/users/uid-A/analyses/an-1` attempting to change `ownerId`, `id`, or `createdAt`.
9. **Client Timestamp Forgery**: User `uid-A` creates `/users/uid-A/analyses/an-1` with a backdated `createdAt` or `updatedAt` instead of `serverTimestamp()`.
10. **Value Poisoning on Whitelisted Key**: User `uid-A` updates `/users/uid-A/analyses/an-1` setting `compliance_status: "Approved-Bypass"` or `officer_notes` to a boolean/100KB string.
11. **Array Type / Bound Poisoning**: User `uid-A` creates `/users/uid-A/analyses/an-1` with `suggested_corrections: [12345]` (non-string element) or `gazetteBookmarks` with > 70 entries.
12. **Cross-User Analysis List / Scrape**: User `uid-B` attempts `list` or `get` on `/users/uid-A/analyses`.
