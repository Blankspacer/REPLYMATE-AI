/**
 * Firestore Security Rules Test Specification (Dirty Dozen Verification)
 * Run with @firebase/rules-unit-testing against local Firestore emulator when installed.
 */

export const DIRTY_DOZEN_TESTS = [
  { id: 1, name: 'Cross-user profile read', op: 'get /users/userA as userB', expected: 'PERMISSION_DENIED' },
  { id: 2, name: 'Shadow field on profile create', op: 'create /users/userA with isAdmin:true', expected: 'PERMISSION_DENIED' },
  { id: 3, name: 'Unverified email write', op: 'create /products/p1 with email_verified:false', expected: 'PERMISSION_DENIED' },
  { id: 4, name: 'Spoofed ownerId on product create', op: 'create /products/p1 with ownerId:userB', expected: 'PERMISSION_DENIED' },
  { id: 5, name: 'OwnerId hijack on product update', op: 'update /products/p1 changing ownerId', expected: 'PERMISSION_DENIED' },
  { id: 6, name: 'Unbounded product description', op: 'create /products/p1 with 2000-char description', expected: 'PERMISSION_DENIED' },
  { id: 7, name: 'Blanket list query on replies', op: 'list /replies without ownerId filter', expected: 'PERMISSION_DENIED' },
  { id: 8, name: 'Cross-user reply delete', op: 'delete /replies/replyOfUserA as userB', expected: 'PERMISSION_DENIED' },
  { id: 9, name: 'Fake timestamp on reply create', op: 'create /replies/r1 with past createdAt', expected: 'PERMISSION_DENIED' },
  { id: 10, name: 'Invalid category enum on reply create', op: 'create /replies/r1 with invalid category', expected: 'PERMISSION_DENIED' },
  { id: 11, name: 'Value poisoning on reply update', op: 'update /replies/r1 with non-string generatedReply', expected: 'PERMISSION_DENIED' },
  { id: 12, name: 'ID poisoning on product create', op: 'create /products/bad!id$ with invalid chars', expected: 'PERMISSION_DENIED' },
] as const;
