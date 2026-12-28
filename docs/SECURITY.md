# ClientFlow security

This document describes the security controls that are implemented in the codebase and
the findings of the Phase 6 security audit.

## Authentication and sessions

- **Passwords:** hashed with Argon2id (`server/src/utils/password.ts`). Password hashes
  are never returned by any endpoint.
- **Access tokens:** JWT (HS256), default 15 minutes, with issuer and audience checks.
  The client keeps the token in memory only.
- **Refresh tokens:** 256 bits of randomness (`sessionId.token`), stored only as a SHA-256
  hash. Sent in an `HttpOnly`, `SameSite=Strict`, `Secure` (production) cookie scoped to
  `/api/auth`.
- **Rotation and reuse detection:** each refresh issues a new token and replaces the stored
  hash. Presenting an old token revokes the session.
- **Concurrent refresh (Phase 6 fix):** rotation now uses a conditional `updateMany` on
  the session row (`refreshTokenHash = validatedHash`, `revokedAt IS NULL`,
  `expiresAt > now`). Only one of two racing refreshes can win. The loser revokes the
  session and gets 401 `SESSION_REVOKED`, so a stolen token cannot get a parallel session.
  This is covered by a test that fires two concurrent refreshes and expects `[200, 401]`
  with one active session.
- **Session checks on every request:** `authenticate` loads the user and session from the
  database, so deactivation, role changes and revoked sessions take effect immediately.
- **Login:** one generic error for wrong email or password, with equalised timing (a dummy
  Argon2 verify runs for unknown emails). Inactive accounts get 403 only after a correct
  password check.
- **No public registration:** only an ADMIN creates accounts.
- **Admin lockout protection:** an admin cannot deactivate or demote their own account.

## Authorization and data visibility

- **RBAC:** `server/src/config/permissions.ts` maps permissions to roles. Endpoints check
  permissions with `requirePermission`; hiding a button in the UI is not the boundary.
- **Record-level visibility:** `server/src/modules/access/access.service.ts` provides
  shared where-clauses used by list endpoints, detail endpoints, documents, dashboard,
  analytics, reports, search and notifications. An employee cannot open a record by
  guessing its id (tests cover documents, projects and notifications).
- **Analytics and reports:** scoped with the same helpers. Employee team analytics and
  team workload reports return only the caller's own row. Report exports apply filters
  including selected record ids inside the query, so selecting a hidden id returns nothing.
- **Search:** every group checks the matching read permission and visibility filter, and
  excludes archived records.
- **Notifications:** always filtered by `userId`; marking another user's notification
  returns 404.

## Input handling and output safety

- **Validation:** all params, query strings and bodies are validated with Zod strict
  schemas. Unknown fields are rejected (`VALIDATION_ERROR`, 400).
- **Body limits:** 100 kB JSON limit. Body-parser errors are mapped in `errorHandler.ts`:
  oversized bodies return 413 `PAYLOAD_TOO_LARGE` and malformed JSON returns 400
  `VALIDATION_ERROR` (Phase 6 fix; earlier they surfaced as 500).
- **LIKE wildcard escaping (Phase 6 fix):** global search escapes `\`, `%` and `_` before
  building Prisma `contains` filters, so a search like `%_` matches literally instead of
  matching every row.
- **CSV formula injection (Phase 6 fix):** exported CSV cells that start with `=`, `+`,
  `-`, `@`, tab or carriage return are prefixed with `'`. Cells with commas, quotes or
  newlines are quoted and internal quotes doubled.
- **CSV encoding:** UTF-8 BOM is added so spreadsheet software reads INR and non-ASCII
  text correctly.
- **Report downloads:** responses set `Content-Disposition: attachment`,
  `Cache-Control: private, no-store` and `X-Content-Type-Options: nosniff`. File names are
  built from the fixed report type and server date, not user input.
- **PDF output:** generated with pdfkit from report data; no HTML rendering, so no HTML
  injection path.
- **Uploads:** extension allow-list, size limit (`MAX_UPLOAD_MB`), MIME type and file
  signature checks. The stored MIME type comes from the validated extension. Files are
  stored with server-generated keys (`<uuid>.<ext>`) outside `client/`; storage keys are
  never returned by the API. Path traversal is blocked by key validation and root
  resolution.
- **Upload dependency (Phase 6 fix):** `multer` upgraded to `^2.5.0` to pick up fixes for
  separate denial-of-service advisories in multer 1.x/earlier 2.x releases.

## Transport, headers and rate limiting

- **Helmet** sets security headers (`X-Content-Type-Options: nosniff`,
  `X-Frame-Options: SAMEORIGIN`, Content-Security-Policy, etc.). `x-powered-by` is
  disabled.
- **CORS:** strict allow-list from `CLIENT_ORIGIN`, credentials enabled only for allowed
  origins. Unknown origins receive no CORS headers. Requests without an `Origin` header
  (server-to-server, same-origin) are allowed as before.
- **Rate limits:** 600 requests / 15 minutes per API client, 10 login attempts / 15
  minutes, 120 refreshes / 15 minutes. Counters are in memory (per instance).
- **Trust proxy (Phase 6 fix):** `TRUST_PROXY` defaults to `false`. Behind a reverse proxy,
  set the hop count (usually `1`) so Express uses the forwarded client IP for rate limiting.
  Do not expose the API directly while `TRUST_PROXY` is enabled, or clients could spoof
  `X-Forwarded-For`.
- **Bind address (Phase 6 fix):** `HOST` defaults to `127.0.0.1`. The API listens only on
  loopback unless an operator sets `HOST=0.0.0.0` for a proxy or container.

## Logging and error handling

- **Request log:** `server/src/middleware/requestLogger.ts` writes one JSON line per
  request with method, path (no query string), status, duration and user id when
  authenticated. Bodies, cookies, authorization headers and query parameters are never
  logged. Disabled in tests; `REQUEST_LOGGING=false` turns it off.
- **Errors:** `errorHandler.ts` returns one shape `{ success: false, error: { code, message, details? } }`.
  Unknown errors return 500 `INTERNAL_ERROR`; stack traces and internal messages are hidden
  in production.

## Background job safety

- **Reminder job lock (Phase 6 fix):** the scheduler and CLI acquire a database lease in
  `job_locks` before running reminders. Only one worker runs the job at a time, and the
  lease expires after 10 minutes if a worker stops. Reminder inserts still use unique
  `dedupeKey` with `skipDuplicates`, so a retry does not create duplicate notifications.

## Dependencies and `npm audit`

`pdfkit` (server), `recharts` (client) and `multer` `^2.5.0` are current Phase 6
dependencies/updates. `npm audit` still reports items that come from transitive
dependencies or need a major upgrade:

| Package chain | Advisories | Suggested fix | Decision |
| --- | --- | --- | --- |
| `prisma` / `@prisma/client` 6 (`@prisma/config` → `deepmerge-ts`, `effect`) | Transitive advisories | Prisma 8 (major) | Not forced; plan a separate Prisma major upgrade |
| `vitest` 3 (`tinypool`, `@vitest/mocker`) | Development-only tooling advisories | Vitest 5 (major) | Not forced; test runner only |
| `zod` < 4.6.6 | Validation library advisory fixed in a later release | Zod 4 (major) | Not forced; track for a planned major upgrade |

These items are documented rather than fixed with forced major upgrades because a major
version change could alter validation, Prisma client or test behaviour across the project.
For production, run `npm audit --omit=dev` to review runtime dependencies and plan the
Prisma/Zod major upgrade.

## Phase 6 audit findings (fixed)

1. **Concurrent refresh race** — two parallel refresh calls with the same token could both
   rotate and keep two access tokens valid. Fixed with atomic conditional update; the
   loser revokes the session.
2. **Oversized/malformed JSON returned 500** — body-parser errors reached the generic
   handler. Fixed to return 413 and 400 respectively.
3. **Search wildcard injection** — `%` and `_` in search text acted as SQL LIKE wildcards.
   Fixed with escaping.
4. **CSV formula injection** — values starting with spreadsheet formula characters were
   written unchanged. Fixed in `csvCell`.
5. **Rate limiting behind a proxy** — all requests could share the proxy IP. Fixed with
   configurable `TRUST_PROXY`; default remains `false`.
6. **API bind address** — server bound to all interfaces by default. Now defaults to
   `127.0.0.1`, configurable with `HOST`.
7. **Noisy/unsafe request logging** — added structured logger that omits query, body,
   cookies and auth headers.
8. **Multer advisories** — upgraded to `^2.5.0`.
9. **Reminder double-run in multi-instance setups** — added database job lock with lease.
10. **Report row-selection vs summary mismatch** — record selection is now applied inside
    each report query before summary calculation.

## Security test coverage

`server/tests/security.test.ts` covers:

- reminder job lock exclusivity, lease takeover, race handling and release on failure;
- concurrent refresh rotation (`[200, 401]`, one active session);
- 413 for oversized bodies and 400 for malformed JSON;
- security headers, absent `x-powered-by`, CORS refusal for an unknown origin and allowance
  for the configured origin;
- employees blocked from reading, downloading or previewing hidden documents and projects;
- notifications private to their owner, including cross-user read attempts and read-all.

Existing test files cover RBAC for every module, validation errors, rate limits (where
tested), upload validation and document access rules. The full suite runs all of them.
