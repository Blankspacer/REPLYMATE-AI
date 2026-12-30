# ReplyMate AI Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Identity Isolation**: Every `users/{userId}` document belongs exclusively to `request.auth.uid == userId`. No other authenticated or unauthenticated user can read or write a seller's profile or email.
2. **Product Ownership**: Every `products/{productId}` document must have `ownerId == request.auth.uid`, validated on create, immutable on update, and enforced on `get`, `list`, `update`, and `delete`.
3. **Reply History Ownership**: Every `replies/{replyId}` document must have `ownerId == request.auth.uid`, validated on create, immutable on update, and enforced on `get`, `list`, `update`, and `delete`.
4. **Verified Auth Gate**: All create, update, and delete operations require `request.auth != null && request.auth.token.email_verified == true`.
5. **Strict Key & Volumetric Boundaries**: No shadow/ghost fields are allowed (`hasAll` + `hasOnly` on create, `affectedKeys().hasOnly(...)` on update). All strings enforce exact blueprint `maxLength` caps and `missingFacts` is bounded to at most 12 entries.
6. **Temporal Integrity**: `createdAt == request.time` on create (immutable thereafter) and `updatedAt == request.time` on both create and update.
7. **ID Poisoning Guard**: All document IDs (`userId`, `productId`, `replyId`) match `^[a-zA-Z0-9_\\-]+$` and are `<= 128` characters.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Cross-user profile read**: User B attempts `get /users/userA`.
2. **Shadow field on profile create**: User A creates `/users/userA` with extra field `isAdmin: true`.
3. **Unverified email write**: User with `email_verified: false` attempts to create `/products/p1`.
4. **Spoofed ownerId on product create**: User A creates `/products/p1` with `ownerId: "userB"`.
5. **OwnerId hijack on product update**: User A updates `/products/p1` attempting to set `ownerId: "userB"`.
6. **Unbounded product description**: User A creates `/products/p1` with `description` length 2000 (> 1500).
7. **Blanket list query on replies**: User A runs `list /replies` without filtering by `ownerId == userA`.
8. **Cross-user reply delete**: User B attempts `delete /replies/replyOfUserA`.
9. **Fake timestamp on reply create**: User A creates `/replies/r1` with client-forged `createdAt`.
10. **Invalid category enum on reply create**: User A creates `/replies/r1` with `category: "Fake category"`.
11. **Value poisoning on reply update**: User A updates `/replies/r1` setting `generatedReply` to integer `12345` or > 4000 chars.
12. **ID poisoning**: User A creates `/products/bad!id$with*spaces` or a 150-char document ID.
