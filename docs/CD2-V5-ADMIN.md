# CD2 V5 — Admin workspace

Requires V4 (including V3.1 and V2B). Apply at project root, not inside backend or frontend. No new npm packages. Existing local TypeORM synchronize creates app_admin_audit; back up database first. Do not use synchronize in production.

Routes (ADMIN only): /admin, /admin/users, /admin/audit. Backend: GET /admin/overview, GET /admin/users/directory, GET /admin/audit; existing GET /admin/users and PATCH /admin/users/:id preserved. The guards reject USER and unauthenticated requests. Mutations retain origin check, self-edit prevention and session revocation. Audit is transactional and records successful role/lock changes from V5 only; no secrets or session tokens are stored. It is not an immutable external audit log. The directory uses parameterized queries, 15 rows/page, no avatar blobs. The audit list uses 20 rows/page. Counts are snapshots, not realtime. OAuth counts overlap for linked accounts. Analysis counts include stored attempts, not unique calls; summary may be stored separately. n8n reachability is not probed; no workflows are modified.

## Smoke tests
1. Stop frontend/backend; backup both src trees and pg_dump. Extract patch from ~/code/CD2. Start backend, check compile and new table, start frontend.
2. Admin visits /admin; compare totals with DB and existing calls. Open /admin/users, search by name/email, filter role and locked state. Verify detail includes call count and login methods. Test lock/unlock on test USER only; confirm audit record and revoked session. Do not change your own role.
3. With separate private browser USER, verify all three admin routes deny access; in DevTools verify API responses 403 (401 if not logged in). Confirm user can still upload a non-sensitive test audio and n8n processes it. Check Google login remains working.
4. Check dark mode and narrow screen. No real secrets belong in screenshots or Git.
