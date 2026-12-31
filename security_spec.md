# Security Specification — InkFrame Studio Firestore Rules

## 1. Data Invariants
1. Every document in `/users/{userId}` MUST have `ownerId == request.auth.uid == userId` and `email_verified == true`.
2. Users cannot read, list, create, update, or delete any other user's `/users/{otherId}` document (PII isolation for `email`).
3. Every project in `/users/{userId}/projects/{projectId}` MUST have `ownerId == request.auth.uid == userId`, a valid parent `/users/{userId}` document owned by the caller (Master Gate), and strictly bounded fields (`scenes.size() <= 40`, string length limits, no arbitrary ghost fields).
4. `createdAt` and `ownerId` are immutable after document creation.
5. `createdAt` (on create) and `updatedAt` (on create and update) MUST equal `request.time`.
6. Document IDs (`userId`, `projectId`) MUST match `^[a-zA-Z0-9_\-]+$` and be `<= 128` chars.
7. Default-deny catch-all blocks all other collections and paths.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated read**: `GET /users/u1` with `auth = null`.
2. **Cross-user PII read**: `GET /users/u1` signed in as `u2`.
3. **Unverified email write**: `CREATE /users/u1` with `email_verified = false`.
4. **Owner spoofing on profile**: `CREATE /users/u1` with `{ ownerId: "u2", ... }` signed in as `u1`.
5. **Ghost/shadow field on profile**: `CREATE /users/u1` with extra field `{ isAdmin: true }`.
6. **Client-forged timestamp**: `CREATE /users/u1` with `createdAt: Timestamp(2020-01-01)`.
7. **Immutable field tampering**: `UPDATE /users/u1` changing `ownerId` or `createdAt`.
8. **Cross-user project list**: `LIST /users/u1/projects` signed in as `u2`.
9. **ID poisoning**: `CREATE /users/u1/projects/${"a".repeat(200)}`.
10. **Orphaned project write**: `CREATE /users/u1/projects/p1` when `/users/u1` does not exist.
11. **Array exhaustion**: `CREATE /users/u1/projects/p1` with `scenes` array of 41 items.
12. **Value poisoning on update**: `UPDATE /users/u1/projects/p1` setting `title: 12345` or a 5,000-char string.
