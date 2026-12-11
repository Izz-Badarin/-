# Security Specification & Data Invariants

## 1. Authentication & Email Verification
- Google Authentication ONLY via Firebase Auth.
- All privileged rule checks require `request.auth != null && request.auth.token.email is string && request.auth.token.email_verified == true`.
- Email matching in Firestore rules normalizes via `.lower()` against lowercased document IDs in `/user_directory/{emailId}`.

## 2. Role Hierarchy (RBAC)
1. **Super Admin (`super_admin`)**:
   - Bootstrap account: `eng.izzbadarin@gmail.com` (cannot be deleted or downgraded/disabled via rules or UI).
   - Full read/write/delete across `user_directory`, `workspace_settings`, `public_showcase`, `public_inquiries`, and all `erp_*` collections.
2. **Admin (`admin`)**:
   - Initial bootstrap accounts: `hraibat.malek@gmail.com`, `emoalb96@gmail.com` (default `'admin'` unless explicitly modified or disabled in `user_directory` by a Super Admin).
   - Can read/list `user_directory`, create/edit/disable/delete ONLY `editor` and `viewer` accounts (STRICTLY BLOCKED from modifying, creating, elevating to, or deleting `super_admin` or `admin` records).
   - Can read `workspace_settings` (STRICTLY BLOCKED from writing `workspace_settings`).
   - Can create/update/delete operational `erp_*` collections, `public_showcase`, and `public_inquiries`.
3. **Editor (`editor`)**:
   - Can read/create/update operational `erp_*` records, `public_showcase`, and `public_inquiries`.
   - STRICTLY BLOCKED from deleting records, reading `user_directory` list, or modifying `workspace_settings`.
4. **Viewer (`viewer`)**:
   - Read-only across operational `erp_*` records and `workspace_settings`.
   - STRICTLY BLOCKED from all writes/deletes and from `user_directory` listing.
5. **Regular / Disabled / Unauthenticated (`user` / `disabled` / `null`)**:
   - Can ONLY `get` `/public_showcase/main` (Zero-PII) and `create` `/public_inquiries/{inquiryId}`.
   - Can ONLY `get` their own `/user_directory/{ownEmail}` and read/write non-privileged display metadata in `/users/{ownUid}`.
   - STRICTLY BLOCKED from reading/listing/writing any `erp_*` collection, `workspace_settings`, or `public_inquiries` reads.

## 3. Data Invariants & Timestamp Integrity
- All creates enforce `createdAt == request.time && updatedAt == request.time`.
- All updates enforce immutable `createdAt == resource.data.createdAt` and `updatedAt == request.time`.
- All ERP documents require `workspaceId == 'rawafid-main'`, `id == docId`, bounded field sizes, and strict `hasOnly`/`hasAll` allowlists.
- `public_inquiries` creates force `status == 'new'` and bounded string lengths.

## 4. Red Team "Dirty Dozen" Attack Vectors Tested
1. Unauthenticated read/list of `erp_clients`, `erp_invoices`, `user_directory`, `public_inquiries`.
2. Unauthenticated write to `erp_products` or `workspace_settings`.
3. Regular signed-in Google user (not in `user_directory`) reading `erp_projects` or `public_inquiries`.
4. Regular user writing `/users/{uid}` or `/user_directory/{email}` to escalate role to `admin` or `super_admin`.
5. `disabled` user attempting to read or mutate `erp_*` collections.
6. `viewer` attempting to create/update/delete `erp_invoices`.
7. `editor` attempting to delete `erp_projects` or list `user_directory`.
8. `admin` attempting to delete or disable `super_admin` (`eng.izzbadarin@gmail.com`).
9. `admin` attempting to promote any user (or themselves) to `super_admin`.
10. `admin` attempting to write critical `workspace_settings/main`.
11. Timestamp spoofing (`createdAt` or `updatedAt` != `request.time`) or mutating `createdAt` on update.
12. `public_inquiries` spoofing `status: 'closed'` on create or injecting unexpected fields / oversized payloads.
13. Unauthenticated or viewer attempting to read/list `ai_logs` or `ai_usage_logs`, or update immutable logs.
14. Unauthenticated user attempting to list unpublished `solar_knowledge_base` documents without `.where('isPublished', '==', true)`.

