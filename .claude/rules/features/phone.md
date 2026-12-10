---
paths: ["**/lib/phone/**", "**/components/phone/**", "**/lib/server/phone-*.ts", "**/app/api/phone/**"]
trigger: touching customer phone verification or its gate
---
# Phone

Feature doc: `docs/features/phone.md` (flag `phone_verify`, hash, mask, tombstones, 409 `phone_required`).

- The number is confirmed only in the Telegram bot by "Share number" (the contact's `user_id` must equal `from.id`). Never store or log the number: only `phone_hash` (HMAC-SHA256 of E.164 with `PHONE_HASH_KEY`) and `phone_mask`.
- With the flag on, a customer without a number gets 409 `phone_required` on reading or setting response statuses, opening a chat, reading or sending messages and photos, offering and accepting a deal (`permissionGate` in `lib/server/permissions.ts`, actions in `lib/permissions/types.ts`). Publishing a request does not ask for a number. The client reads `GET /api/me/permissions` through `usePermission(action)`; the server stays the source of truth. Without the key, confirmation answers 503 `phone_hash_key_missing`.
- The hash is unique among living accounts; a tombstone keeps the hash. A number in `phone_blocks` is refused; confirming a deleted debtor's number moves the commission debt to the confirming account in the same batch (`lib/server/fee-heir.ts`).
