# DARK — Firestore Security Specification

## 1. Data Invariants
1. A public visitor may read `/config/public` (wallet address, QR code, instructions, price, global download switch), and no other document.
2. A buyer submission under `/submissions/{submissionId}` can only be created by a signed-in, email-verified user whose `uid` matches `buyerUid` and whose `email` matches `buyerEmail`.
3. Every newly created submission MUST start with `status: "under_review"`, `downloadGranted: false`, and `adminNote: ""`. Buyers can never self-approve or self-grant downloads.
4. Payment screenshots live in `/submissions/{submissionId}/proof/image`, are immutable after creation, validated to contain only raster image data URLs (`png`, `jpeg`, `webp`), and are readable only by the owning buyer or an administrator.
5. Only an administrator (`runtimeany@gmail.com` with `email_verified == true`, or a UID present in `/admins/{uid}`) may update submission status, toggle download access, write `/config/public`, write `/entitlements/{buyerUid}`, or update `/vault/master`.
6. `/vault/master` is readable only by an administrator or a signed-in, email-verified buyer whose `/entitlements/{uid}` document has `granted == true` while `/config/public.downloadsEnabled == true`.
7. Bitcoin receiving addresses must match standard public Bitcoin address syntax (`bc1...`, `1...`, or `3...`). Private keys and seed phrases are rejected by both client validation and security rules.
8. All timestamps (`createdAt`, `updatedAt`, `addedAt`) must equal server `request.time`.

## 2. The Dirty Dozen Adversarial Payloads
1. **Self-Approval on Create**: Buyer submits `/submissions/sub1` with `status: "approved"` -> DENIED.
2. **Self-Grant Download on Create**: Buyer submits `/submissions/sub1` with `downloadGranted: true` -> DENIED.
3. **Identity Spoofing on Create**: Buyer A submits `/submissions/sub1` with `buyerUid: "buyerB"` -> DENIED.
4. **Email Spoofing Admin**: User with unverified email `runtimeany@gmail.com` (`email_verified: false`) attempts to update `/config/public` -> DENIED.
5. **Shadow Field Injection**: Buyer submits `/submissions/sub1` with extra field `isVerified: true` -> DENIED (`hasOnly` check).
6. **Direct Vault Access Without Entitlement**: Signed-in buyer with no `/entitlements/{uid}` reads `/vault/master` -> DENIED.
7. **Vault Access After Revocation**: Buyer with `entitlements/{uid}.granted == false` reads `/vault/master` -> DENIED.
8. **Global Download Pause Bypass**: Approved buyer reads `/vault/master` while `/config/public.downloadsEnabled == false` -> DENIED.
9. **Cross-Buyer Proof Read (PII Leak)**: Buyer A attempts `get` on `/submissions/buyerBSub` or `/submissions/buyerBSub/proof/image` -> DENIED.
10. **Blanket List Scraping**: Buyer A runs `list` query on `/submissions` without `where('buyerUid', '==', buyerA)` -> DENIED.
11. **Malformed TXID / XSS Screenshot**: Buyer submits `txId: "javascript:alert(1)"` or proof `dataUrl: "data:image/svg+xml;base64,..."` -> DENIED.
12. **Client Timestamp Forgery / ID Poisoning**: Buyer sends `createdAt: "2020-01-01T00:00:00Z"` or a 500-char submission ID with special characters -> DENIED.
