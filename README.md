# ClientFlow

Client and Project Management SaaS platform for **BASIXERA TECH**.

This repository contains six completed phases: **Phase 1: Foundation, Authentication & User Management**, **Phase 2: Client & Enquiry Management**, **Phase 3: Follow-ups & Communication Management**, **Phase 4: Project Management, Milestones & Tasks**, **Phase 5: Document Management & Notifications** and **Phase 6: Analytics, Reports, Security Audit & Deployment Readiness**.

Detailed documentation lives in [`docs/`](docs/): architecture, database, security, API reference, deployment and the Phase 6 completion report.

## Tech stack

| Layer | Tools |
| --- | --- |
| Frontend | React 19, TypeScript, Vite, Tailwind CSS v4, React Router, Lucide React, Recharts (charts) |
| Backend | Node.js, Express, TypeScript, Zod, pdfkit (PDF exports) |
| Database | PostgreSQL 17, Prisma ORM |
| Auth | JWT access tokens (short-lived), rotating opaque refresh tokens in an httpOnly cookie, Argon2id password hashing, revocable sessions |
| Tests | Vitest + Supertest |

## Project structure

```
clientflow/
├── client/                 # React + Vite frontend
│   └── src/
│       ├── auth/           # AuthContext (session state, login/logout)
│       ├── components/     # UI primitives, layout, analytics charts, forms
│       ├── lib/            # API client, formatters (INR currency), date-input helpers, link-target hook
│       └── pages/          # Login, Dashboard, Analytics, Reports, Clients, Enquiries, Follow-ups, Communications, Projects, Tasks, Documents, Notifications, Users, Profile, NotFound
├── server/                 # Express + Prisma API
│   ├── prisma/             # schema.prisma, migrations, seed.ts
│   ├── src/
│   │   ├── config/         # env, prisma client, permission map
│   │   ├── middleware/     # auth, RBAC, validation, rate limits, request logger, errors
│   │   ├── modules/        # auth/, users/, clients/, enquiries/, follow-ups/, communications/, projects/, milestones/, tasks/, documents/, notifications/, access/, dashboard/, analytics/, reports/, search/, reminders/
│   │   ├── services/       # storage (private files), jobLock (background job lock)
│   │   └── utils/          # errors, responses, tokens, password, crypto, format
│   └── tests/              # API tests for all phases
├── docs/                   # architecture, database, security, API, deployment, Phase 6 report
├── .env.example
└── package.json            # npm workspaces (server + client)
```

## Roles and permissions

| Permission | ADMIN | MANAGER | EMPLOYEE |
| --- | :---: | :---: | :---: |
| `users:read`, `users:create`, `users:update`, `users:deactivate` | ✓ | | |
| `settings:manage` | ✓ | | |
| `clients:read` | ✓ | ✓ | assigned only |
| `clients:manage` | ✓ | ✓ | |
| `clients:assign` | ✓ | ✓ | |
| `clients:archive`, `clients:restore` | ✓ | | |
| `enquiries:read` | ✓ | ✓ | assigned only |
| `enquiries:manage` | ✓ | ✓ | |
| `enquiries:assign`, `enquiries:convert` | ✓ | ✓ | |
| `enquiries:archive`, `enquiries:restore` | ✓ | | |
| `follow-ups:read` | ✓ | ✓ | ✓ (assigned / linked records only) |
| `follow-ups:manage`, `follow-ups:assign` | ✓ | ✓ | |
| `communications:read` | ✓ | ✓ | ✓ (assigned / linked records only) |
| `communications:manage` | ✓ | ✓ | own records only (PATCH) |
| `projects:read`, `projects:manage` | ✓ | ✓ | read |
| `tasks:update`, `team:assign` | ✓ | ✓ | `tasks:update` |
| `documents:read`, `documents:upload` | ✓ | ✓ | ✓ (accessible records only) |
| `documents:manage` | ✓ | ✓ | |
| `analytics:read` | ✓ | ✓ | ✓ (accessible records only) |
| `reports:export` | ✓ | ✓ | ✓ (accessible records only) |

Permissions live in `server/src/config/permissions.ts`. The backend checks the **current role in the database** on every request, so a role change takes effect at once. Phase 4 adds: `projects:read` (all roles, employees see only their projects), `projects:manage` (ADMIN/MANAGER: project create/edit/archive/restore and milestones), `team:assign` (ADMIN/MANAGER: project team, users list) and `tasks:update` (all roles, employees restricted to their own tasks). Phase 5 adds: `documents:read` and `documents:upload` (all roles, employees only for records they can access) and `documents:manage` (ADMIN/MANAGER: edit metadata, archive and restore documents). Phase 6 adds `analytics:read` and `reports:export` for all roles; the data is always scoped by the existing visibility rules (employees see only accessible records, and team figures show only their own row).

## Database setup

PostgreSQL runs on `127.0.0.1:5436` for this project. With Docker:

```bash
docker run -d --name clientflow-db \
  -e POSTGRES_USER=clientflow \
  -e POSTGRES_PASSWORD=clientflow_dev_pw \
  -e POSTGRES_DB=clientflow \
  -p 127.0.0.1:5436:5432 \
  postgres:17-alpine

# Separate database for the automated tests
docker exec clientflow-db createdb -U clientflow clientflow_test
```

Or use any PostgreSQL instance and set `DATABASE_URL` in `server/.env`.

## Environment setup

```bash
cp .env.example server/.env
# Edit server/.env: set strong JWT secrets and a real ADMIN_PASSWORD
```

Server variables (see `.env.example`):

| Variable | Purpose |
| --- | --- |
| `NODE_ENV` | `development`, `test` or `production` |
| `HOST` | Interface the API listens on, default `127.0.0.1`. Set `0.0.0.0` only behind a reverse proxy or in a container |
| `PORT` | API port, default `4000` |
| `DATABASE_URL` | PostgreSQL connection string |
| `JWT_ACCESS_SECRET` | Signs access tokens (32+ characters) |
| `JWT_REFRESH_SECRET` | Reserved for refresh-token signing (32+ characters, must differ from the access secret in production) |
| `ACCESS_TOKEN_TTL_SECONDS` | Access token life, default `900` (15 minutes) |
| `REFRESH_TOKEN_TTL_DAYS` | Session and refresh token life, default `7` |
| `CLIENT_ORIGIN` | Allowed CORS origin(s), comma separated |
| `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Seed admin account |
| `DOCUMENT_STORAGE_DIR` | Private local folder for uploaded files, default `storage/documents` (resolved from `server/`, outside the frontend folder) |
| `MAX_UPLOAD_MB` | Maximum upload size per file in MB, default `25` |
| `REMINDER_ENABLED` | Set `false` to turn off the in-process reminder scheduler, default `true` |
| `REMINDER_INTERVAL_SECONDS` | How often the reminder processor runs, default `60` |
| `TRUST_PROXY` | Express "trust proxy" setting: `false` (default, direct access), `true` or a hop count such as `1` behind nginx/a load balancer |
| `REQUEST_LOGGING` | Set `false` to turn off the structured JSON request log, default `true` (off in tests) |

The frontend needs no environment file in development. Vite proxies `/api` to `http://127.0.0.1:4000`.

## Migrations

```bash
cd server
npx prisma migrate dev        # create and apply a migration in development (or: npm run prisma:migrate)
npx prisma migrate deploy     # apply existing migrations (production / test database)
npx prisma generate           # regenerate the Prisma client
```

Migrations:

- `20261226153821_init` — Phase 1: users and sessions.
- `20261226162305_phase2_clients_enquiries` — Phase 2 (additive): `clients` and `enquiries` tables plus the `ClientStatus`, `EnquirySource` and `EnquiryStatus` enums.
- `20261226164445_phase3_followups_communications` — Phase 3 (additive): `client_assignments`, `follow_ups` and `communications` tables plus the `FollowUpPriority`, `FollowUpStatus` and `CommunicationType` enums. CHECK constraints require each follow-up and communication to have a client or an enquiry.
- `20261227000000_phase4_projects_milestones_tasks` — Phase 4 (additive): `projects`, `project_members`, `milestones` and `tasks` tables plus the `ProjectStatus`, `ProjectPriority`, `MilestoneStatus`, `TaskPriority` and `TaskStatus` enums. CHECK constraints guard date ranges (`deadline >= startDate`, `dueDate >= startDate`), budgets and hours.
- `20261227074151_phase5_documents_notifications` — Phase 5 (additive): `documents`, `document_versions` and `notifications` tables plus the `DocumentCategory` and `NotificationType` enums. `document_versions` has a unique `(documentId, versionNumber)` constraint. CHECK constraints require at least one document association, version numbers of 1 or more and a file size above zero. Existing tables and data are unchanged.
- `20261227110150_phase6_analytics_job_locks` — Phase 6 (additive): `job_locks` table for the reminder job lock, plus indexes on `enquiries(convertedAt, createdAt)`, `follow_ups(createdAt, completedAt)`, `projects(completedAt)` and `tasks(createdAt, completedAt)` for analytics and report queries. Existing tables and data are unchanged.

## Development setup

Requirements: Node.js 20+ (tested on 22), npm 9+, PostgreSQL 17 (or Docker).

```bash
npm install                   # installs both workspaces
cd server && npx prisma migrate deploy && npm run seed && cd ..
npm run dev:server            # API on http://127.0.0.1:4000
npm run dev:client            # UI on http://127.0.0.1:5173
```

Sign in at `http://127.0.0.1:5173/login` with `ADMIN_EMAIL` / `ADMIN_PASSWORD` from `server/.env`.
There is **no public registration**: only an ADMIN can create users, from the Users page.

Seed an admin at any time with `npm run seed --workspace server`.

## Checks and tests

```bash
npm run typecheck             # strict TypeScript for server and client
npm run build                 # compile server to server/dist and build client to client/dist
npm test                      # Vitest API tests (uses the clientflow_test database)
```

The test suite applies migrations to the test database (`clientflow_test`) automatically. Set `TEST_DATABASE_URL` to use a different test database.

## API overview

Base URL: `/api`. All responses use one shape:

```json
{ "success": true, "data": { } }
{ "success": false, "error": { "code": "ERROR_CODE", "message": "Human readable message", "details": [] } }
```

List endpoints also return `meta: { page, pageSize, total, totalPages }`.

### Auth

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/api/auth/login` | Public (rate limited) | Body `{ email, password }`. Returns `{ accessToken, user, permissions }` and sets the `clientflow_refresh` httpOnly cookie. |
| `POST` | `/api/auth/refresh` | Refresh cookie | Rotates the refresh token and returns a new access token. Reuse of an old token revokes the session. |
| `POST` | `/api/auth/logout` | Refresh cookie | Revokes the current session and clears the cookie. |
| `GET` | `/api/auth/me` | Bearer | Current user, permissions and session id. |
| `POST` | `/api/auth/logout-all` | Bearer | Revokes all sessions for the current user. |
| `GET` | `/api/auth/sessions` | Bearer | Lists the current user's sessions. |
| `DELETE` | `/api/auth/sessions/:id` | Bearer | Revokes one of the current user's sessions. |

### Users (ADMIN only)

| Method | Path | Permission | Description |
| --- | --- | --- | --- |
| `GET` | `/api/users` | `users:read` | Query: `page`, `pageSize` (max 100), `search`, `role`, `isActive`. |
| `POST` | `/api/users` | `users:create` | Body `{ name, email, password, role }`. |
| `GET` | `/api/users/:id` | `users:read` | One user. |
| `PATCH` | `/api/users/:id` | `users:update` | Body with any of `name`, `email`, `password`, `role`, `isActive`. Setting `password` or `isActive: false` revokes the user's sessions. |
| `POST` | `/api/users/:id/deactivate` | `users:deactivate` | Deactivates the user and revokes all their sessions. |
| `POST` | `/api/users/:id/activate` | `users:update` | Activates the user again. |

### Clients

| Method | Path | Permission | Description |
| --- | --- | --- | --- |
| `GET` | `/api/clients` | `clients:read` | Query: `page`, `pageSize`, `search`, `industry`, `status`, `includeArchived`, `sortBy` (`name` \| `createdAt`), `sortOrder` (`asc` \| `desc`). Archived clients are hidden unless `includeArchived=true` or `status=ARCHIVED`. Employees see only clients assigned to them. |
| `GET` | `/api/clients/industries` | `clients:read` | Distinct industry values for the filter. |
| `POST` | `/api/clients` | `clients:manage` | Create a client. Company names are unique (case-insensitive). |
| `GET` | `/api/clients/:id` | `clients:read` | Client details plus the enquiry it came from and the assigned team. Employees can open only assigned clients (403 otherwise). |
| `PATCH` | `/api/clients/:id` | `clients:manage` | Edit client fields. `null` or `''` clears optional fields. |
| `PATCH` | `/api/clients/:id/archive` | `clients:archive` | Sets status `ARCHIVED` and `archivedAt`. |
| `PATCH` | `/api/clients/:id/restore` | `clients:restore` | Sets status `ACTIVE` and clears `archivedAt`. |
| `GET` | `/api/clients/:id/assignments` | `clients:read` | Assigned users for the client. Employees can read it for assigned clients. |
| `PUT` | `/api/clients/:id/assignments` | `clients:assign` | Body `{ userIds: string[] }`. Replaces the assigned set in one transaction. |

Client statuses: `ACTIVE`, `INACTIVE`, `ARCHIVED`.

### Enquiries

| Method | Path | Permission | Description |
| --- | --- | --- | --- |
| `GET` | `/api/enquiries` | `enquiries:read` | Query: `page`, `pageSize`, `search`, `status`, `source`, `assignedToId` (user id or `unassigned`), `includeArchived`, `sortBy` (`receivedAt` \| `createdAt`), `sortOrder`. Employees see only their assigned enquiries. |
| `POST` | `/api/enquiries` | `enquiries:manage` | Create an enquiry (starts as `NEW`). |
| `GET` | `/api/enquiries/:id` | `enquiries:read` | Enquiry details. Employees can open only assigned enquiries. |
| `PATCH` | `/api/enquiries/:id` | `enquiries:read` | Edit fields or assignment. EMPLOYEE: only `internalNotes` on assigned enquiries. |
| `PATCH` | `/api/enquiries/:id/status` | `enquiries:read` | Body `{ status }`. Must be an allowed transition. EMPLOYEE: only on assigned enquiries. |
| `PATCH` | `/api/enquiries/:id/archive` | `enquiries:archive` | Archives the enquiry (`archivedAt`). |
| `PATCH` | `/api/enquiries/:id/restore` | `enquiries:restore` | Restores an archived enquiry. |
| `POST` | `/api/enquiries/:id/convert` | `enquiries:convert` | Body with optional client overrides. Converts the enquiry to a client in one transaction. |
| `GET` | `/api/users/assignable` | `team:assign` | Active users for assignment lists. |

Enquiry statuses: `NEW`, `CONTACTED`, `QUALIFIED`, `PROPOSAL_SENT`, `CONVERTED`, `LOST`.
Allowed transitions: `NEW → CONTACTED | LOST`, `CONTACTED → QUALIFIED | LOST`, `QUALIFIED → PROPOSAL_SENT | LOST`, `PROPOSAL_SENT → LOST`. `CONVERTED` is set only by the conversion endpoint. `CONVERTED` and `LOST` are final.

Enquiry sources: `WEBSITE`, `REFERRAL`, `SOCIAL_MEDIA`, `EMAIL`, `PHONE`, `DIRECT_CONTACT`, `OTHER`.

### Dashboard

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/dashboard/summary` | Real counts: clients, enquiries, follow-up reminders, recent enquiries/follow-ups/communications, plus Phase 4 figures: total, active, under review, completed, on-hold and overdue projects, upcoming deadlines (next 7 days), total tasks, overdue tasks and open tasks assigned to the current user. Phase 6 adds 30-day trend series (enquiry creation, client acquisition, project creation, task completion), an upcoming deadline list, overdue work across projects/tasks/follow-ups, recent activity and the caller's `scope` (`all` or `assigned`). Employees get figures only for their assigned clients, enquiries, follow-ups and projects. Archived records are excluded from enquiry counts. |

### Analytics (Phase 6)

All endpoints need `analytics:read` and return figures scoped to the records the caller can access. Query: `range` (`last7` \| `last30` \| `last90` \| `last12m` \| `custom`, default `last30`), and for `custom` both `from` and `to` in `YYYY-MM-DD` form (inclusive days, maximum 1830 days). Unknown query fields return 400.

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/analytics/overview` | Business overview counts and trends: clients, enquiries (with conversion rate), projects, tasks, follow-ups; trend series for enquiry creation, client acquisition, project creation, project and task completion and budget/cost. Buckets are daily for ranges up to 90 days and monthly for longer ranges and `last12m`. |
| `GET` | `/api/analytics/clients` | Client analytics with optional `industry` filter: active/inactive counts, clients with/without active projects, project completion summary, clients by industry, new client trend and top clients by project count. |
| `GET` | `/api/analytics/enquiries` | Enquiry analytics: status/source/service breakdowns, conversion rate, average days to conversion and a creation trend. Returns the formula text used. |
| `GET` | `/api/analytics/projects` | Project and task analytics: project status/priority counts, overdue and approaching deadlines, average task completion rate from the shared progress helper, task status/priority counts, completion trend and per-project summaries (first 100). |
| `GET` | `/api/analytics/team` | Team workload figures. ADMIN/MANAGER get every active user; EMPLOYEE gets only their own row and `scope: "self"`. Contains period metrics and current workload snapshot. Not a ranking. |
| `GET` | `/api/analytics/financial` | Estimated budget vs actual recorded cost by project and service category, variance and utilisation. `revenue.confirmedRevenue` is always `null` because confirmed revenue is not tracked. |

### Reports (Phase 6)

All endpoints need `reports:export` and apply the same access rules as the related list endpoints.

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/reports/types` | Lists the 10 report types and their labels. |
| `GET` | `/api/reports/:type/preview` | Returns `{ report }` with columns, rows (first 200), summary, notes, filters summary and generated time. Query filters: `from`, `to`, `status`, `category` (document inventory only), `clientId`, `projectId`, `includeArchived` (client directory, project overview, project progress, document inventory), `ids` (up to 500 record ids). Filters that do not apply to the report return 400. |
| `GET` | `/api/reports/:type/export` | Same filters plus `format=csv` (default) or `format=pdf`. Downloads an attachment. CSV has a UTF-8 BOM and formula-injection protection; PDF is A4 landscape with title, filters, summary, table, notes and page numbers. Up to 5000 rows per export. |

Report types: `client-directory`, `enquiry-summary`, `enquiry-conversion`, `project-overview`, `project-progress`, `task-status`, `follow-up-summary`, `team-workload`, `document-inventory`, `financial-summary`.

### Global search (Phase 6)

| Method | Path | Permission | Description |
| --- | --- | --- | --- |
| `GET` | `/api/search` | Authenticated | Query: `q` (2-100 characters), `limit` (1-10, default 5). Searches clients, enquiries, projects, tasks, follow-ups and documents with the same visibility rules as the list endpoints, grouped by type with a total per group. Archived records are excluded. `%`, `_` and `\` are matched literally. |

### Follow-ups

| Method | Path | Permission | Description |
| --- | --- | --- | --- |
| `GET` | `/api/follow-ups` | `follow-ups:read` | Query: `page`, `pageSize`, `search`, `scope` (`all` \| `today` \| `upcoming` \| `overdue` \| `completed`), `status`, `priority`, `assignedToId` (user id, `me` or `unassigned`), `clientId`, `enquiryId`, `dateFrom`, `dateTo`, `sortBy` (`scheduledAt` \| `createdAt` \| `priority`), `sortOrder`. |
| `GET` | `/api/follow-ups/summary` | `follow-ups:read` | Counts for cards: `total`, `pending`, `inProgress`, `dueToday`, `upcoming`, `overdue`, `completed`, `cancelled`, `assignedToMe`. |
| `POST` | `/api/follow-ups` | `follow-ups:read` | Create a follow-up. Needs a client or an enquiry. EMPLOYEE: only for an assigned client or assigned enquiry, assigned to themselves. |
| `GET` | `/api/follow-ups/:id` | `follow-ups:read` | Follow-up details. Employees see only follow-ups assigned to them or linked to their assigned clients/enquiries. |
| `PATCH` | `/api/follow-ups/:id` | `follow-ups:read` | Edit or reschedule. EMPLOYEE: only `nextAction` on follow-ups assigned to them. Closed follow-ups return 409. |
| `PATCH` | `/api/follow-ups/:id/status` | `follow-ups:read` | Body `{ status }`. Allowed transitions only. EMPLOYEE: only on follow-ups assigned to them. |

Follow-up statuses: `PENDING`, `IN_PROGRESS`, `COMPLETED`, `CANCELLED`. Allowed transitions: `PENDING → IN_PROGRESS | COMPLETED | CANCELLED`, `IN_PROGRESS → COMPLETED | CANCELLED`. `COMPLETED` and `CANCELLED` are final and block edits (409). Repeating the current status is a no-op (200). `completedAt` is set only on completion.

Priorities: `LOW`, `MEDIUM`, `HIGH`, `URGENT`. A follow-up stores one `scheduledAt` timestamp: the chosen date with the optional time, or 23:59 local time when no time is given.

### Communications

| Method | Path | Permission | Description |
| --- | --- | --- | --- |
| `GET` | `/api/communications` | `communications:read` | Query: `page`, `pageSize`, `search`, `type`, `clientId`, `enquiryId`, `createdById`, `dateFrom`, `dateTo`, `sortBy` (`communicatedAt` \| `createdAt`), `sortOrder`. `?clientId=` also returns records logged on the client's converted enquiry. Employees see records for their assigned clients and enquiries. |
| `POST` | `/api/communications` | `communications:read` | Log a manual record. Needs a client or an enquiry. EMPLOYEE: only for assigned clients/enquiries. |
| `GET` | `/api/communications/:id` | `communications:read` | One communication record. |
| `PATCH` | `/api/communications/:id` | `communications:read` | Edit a record (the linked client/enquiry cannot change). EMPLOYEE: own records only. |

Communication types: `PHONE_CALL`, `EMAIL`, `MEETING`, `WHATSAPP`, `VIDEO_CALL`, `OTHER`. Records are entered manually; there are no external email, WhatsApp or phone integrations.

### Projects, milestones and tasks

| Method | Path | Permission | Description |
| --- | --- | --- | --- |
| `GET` | `/api/projects` | `projects:read` | Query: `page`, `pageSize`, `search`, `status`, `priority`, `clientId`, `projectManagerId` (user id, `me` or `unassigned`), `scope` (`all` \| `overdue` \| `upcoming`), `includeArchived`, `archived`, `sortBy` (`createdAt` \| `deadline` \| `startDate` \| `title` \| `priority` \| `updatedAt`), `sortOrder`. Archived projects are hidden by default. EMPLOYEE sees only projects where they are manager or a member. |
| `POST` | `/api/projects` | `projects:manage` | Create a project linked to a client. The project code is unique (stored upper case). |
| `GET` | `/api/projects/:id` | `projects:read` | Project details with client, manager, created by, team members, milestones (with progress), tasks (with `isOverdue`) and progress from tasks. |
| `PATCH` | `/api/projects/:id` | `projects:manage` | Edit project fields, dates, budget, priority, manager, client or status. Setting `COMPLETED` sets `completedAt`; leaving `COMPLETED` clears it. Archived projects return 409. |
| `PATCH` | `/api/projects/:id/archive` | `projects:manage` | Sets `archivedAt`. Idempotent. |
| `PATCH` | `/api/projects/:id/restore` | `projects:manage` | Clears `archivedAt`. Idempotent. |
| `GET` | `/api/projects/:id/team` | `projects:read` | Returns `{ projectManager, members }`. EMPLOYEE: only for accessible projects. |
| `PUT` | `/api/projects/:id/team` | `team:assign` | Body `{ projectManagerId?: uuid \| null, memberIds: uuid[] }`. Replaces members and sets or clears the manager in one transaction. |
| `GET` | `/api/projects/:id/milestones` | `projects:read` | Ordered milestones with task-based progress. |
| `POST` | `/api/projects/:id/milestones` | `projects:manage` | Create a milestone; `sequence` is set to the end of the list. |
| `PATCH` | `/api/milestones/:id` | `projects:manage` | Edit title, description, dates or `sequence` (moves the milestone and renumbers the list). |
| `PATCH` | `/api/milestones/:id/status` | `projects:manage` | Body `{ status }`. Allowed transitions only. |
| `GET` | `/api/tasks` | `projects:read` | Query: `page`, `pageSize`, `search`, `projectId`, `milestoneId`, `clientId`, `status`, `priority`, `assignedToId` (user id, `me` or `unassigned`), `scope` (`all` \| `open` \| `overdue` \| `completed`), `sortBy` (`dueDate` \| `createdAt` \| `priority` \| `title` \| `updatedAt`), `sortOrder`. EMPLOYEE sees tasks only in accessible projects. |
| `POST` | `/api/tasks` | `projects:manage` | Create a task in a project, with an optional milestone and assignee. Starts as `TODO`. |
| `GET` | `/api/tasks/:id` | `projects:read` | Task details with project, milestone, assignee and `isOverdue`. |
| `PATCH` | `/api/tasks/:id` | `tasks:update` | Edit fields, milestone, assignee, dates or hours. EMPLOYEE: only `actualHours` on tasks assigned to them. |
| `PATCH` | `/api/tasks/:id/status` | `tasks:update` | Body `{ status }`. Allowed transitions only. EMPLOYEE: tasks assigned to them or in a project they manage. |

Project statuses: `PLANNING`, `IN_PROGRESS`, `UNDER_REVIEW`, `COMPLETED`, `ON_HOLD`, `CANCELLED`. Project and task priorities: `LOW`, `MEDIUM`, `HIGH`, `URGENT`.

Milestone statuses: `NOT_STARTED`, `IN_PROGRESS`, `COMPLETED`, `BLOCKED`. Allowed transitions: `NOT_STARTED → IN_PROGRESS | BLOCKED | COMPLETED`, `IN_PROGRESS → NOT_STARTED | BLOCKED | COMPLETED`, `BLOCKED → NOT_STARTED | IN_PROGRESS`, `COMPLETED → IN_PROGRESS`.

Task statuses: `TODO`, `IN_PROGRESS`, `IN_REVIEW`, `COMPLETED`, `BLOCKED`. Allowed transitions: `TODO → IN_PROGRESS | BLOCKED`, `IN_PROGRESS → IN_REVIEW | COMPLETED | BLOCKED`, `IN_REVIEW → COMPLETED | IN_PROGRESS | BLOCKED`, `BLOCKED → TODO | IN_PROGRESS`, `COMPLETED → IN_PROGRESS`. Repeating the current status is a no-op (200). `completedAt` is set on completion and cleared on reopen.

### Documents

| Method | Path | Permission | Description |
| --- | --- | --- | --- |
| `GET` | `/api/documents` | `documents:read` | Query: `page`, `pageSize`, `search`, `category`, `clientId`, `enquiryId`, `projectId`, `taskId`, `uploadedById` (user id or `me`), `includeArchived`, `archived`, `sortBy` (`name` \| `category` \| `createdAt` \| `updatedAt`), `sortOrder`. Archived documents are hidden by default. EMPLOYEE sees only documents linked to accessible records. |
| `POST` | `/api/documents` | `documents:upload` | `multipart/form-data`: `file` plus optional `name`, `description`, `category`, `clientId`, `enquiryId`, `projectId`, `taskId`. At least one association is required. Creates version 1. Returns `{ document }` with 201. |
| `GET` | `/api/documents/:id` | `documents:read` | Document details with associations, latest version metadata and full version history. Storage keys are never returned. |
| `PATCH` | `/api/documents/:id` | `documents:manage` | Edit `name`, `description`, `category` and associations. The document must keep at least one association. Archived documents return 409. |
| `GET` | `/api/documents/:id/download` | `documents:read` | Download the latest version, or `?versionId=<uuid>` for a historical version. Sends an attachment disposition. |
| `GET` | `/api/documents/:id/preview` | `documents:read` | Inline preview for safe types only (PDF, PNG, JPG/JPEG, WEBP, TXT, CSV), optional `?versionId=`. Other types return 400. |
| `POST` | `/api/documents/:id/versions` | `documents:upload` | `multipart/form-data`: `file` and optional `description`. Adds the next sequential version. Archived documents return 409. Returns `{ document }` with 201. |
| `GET` | `/api/documents/:id/versions` | `documents:read` | Returns `{ versions }`, newest first. |
| `PATCH` | `/api/documents/:id/archive` | `documents:manage` | Sets `archivedAt`. Idempotent. |
| `PATCH` | `/api/documents/:id/restore` | `documents:manage` | Clears `archivedAt`. Idempotent. |

Allowed types: PDF, DOC, DOCX, XLS, XLSX, PPT, PPTX, PNG, JPG, JPEG, WEBP, TXT, CSV, ZIP. Maximum size: `MAX_UPLOAD_MB` (default 25 MB). Oversize uploads return 413 `PAYLOAD_TOO_LARGE`. Document categories: `CONTRACT`, `PROPOSAL`, `INVOICE`, `RECEIPT`, `DESIGN`, `REQUIREMENT`, `REPORT`, `PRESENTATION`, `REFERENCE`, `DELIVERABLE`, `OTHER`.

### Notifications

| Method | Path | Permission | Description |
| --- | --- | --- | --- |
| `GET` | `/api/notifications` | Authenticated | Own notifications only. Query: `page`, `pageSize`, `filter` (`all` \| `unread` \| `read`), `type`. Each item includes `entityAvailable` and `targetPath` so missing or inaccessible records are handled safely. |
| `GET` | `/api/notifications/unread-count` | Authenticated | Returns `{ unreadCount }`. |
| `PATCH` | `/api/notifications/:id/read` | Authenticated | Marks one own notification as read (idempotent; another user's id returns 404). |
| `PATCH` | `/api/notifications/read-all` | Authenticated | Marks all own unread notifications as read. Returns `{ updated, unreadCount: 0 }`. |

## Document storage, versioning and access (Phase 5)

- **Private storage:** `server/src/services/storage.ts` defines a small `StorageService` interface (`save`, `read`, `delete`) with a local disk driver. Files are written to `DOCUMENT_STORAGE_DIR` (default `server/storage/documents`), which is outside `client/` and is never served as a static folder. Each file gets a server-generated key (`<uuid>.<extension>`). The original filename is stored only as metadata. Keys are validated against a strict pattern and resolved inside the storage root, which blocks directory traversal. Files are opened with exclusive write so an earlier file can never be overwritten. A private object storage driver can replace the local driver without changing the documents module.
- **Upload validation:** the extension allow-list, size limit, browser-supplied MIME type and file signature are all checked (`server/src/modules/documents/documents.files.ts`). The stored MIME type comes from the validated extension, not from the browser. Signatures: PDF header, PNG/JPG/WEBP magic bytes, ZIP container for DOCX/XLSX/PPTX/ZIP, OLE header for DOC/XLS/PPT, and strict UTF-8 text without NUL bytes for TXT/CSV. Executable and unknown extensions are rejected. Filenames are cleaned of path parts and control characters.
- **No path exposure:** `storageKey` is stripped in every API serializer. Download and preview responses send the file bytes with `Content-Disposition`, `X-Content-Type-Options: nosniff` and `Cache-Control: private, no-store`.
- **Versioning:** the first upload creates version 1. `POST /api/documents/:id/versions` computes the next number inside a transaction, creates a new file and a new `DocumentVersion` row, and touches the document's `updatedAt`. The unique `(documentId, versionNumber)` constraint and a retry protect sequential numbering. Previous files are never overwritten and stay downloadable by version id. Version metadata (filename, size, MIME type, uploader, date, description) is kept per version; the latest version is marked in the UI.
- **Access rules:** ADMIN and MANAGER see all documents. EMPLOYEE sees a document only when at least one linked client (assigned), enquiry (assigned, or a converted enquiry of an assigned client), project (manager or member) or task (in an accessible project) is accessible. That rule is applied to list queries, detail, versions, download and preview. Knowing a document id is not enough. Uploading or changing associations as an employee also checks access to every linked record. Editing metadata, archiving and restoring need `documents:manage` (ADMIN/MANAGER). Archived documents can still be viewed and downloaded but reject edits and new versions with 409.
- **Associations:** at least one of client, enquiry, project or task is required, in the API schema and with a database CHECK constraint. All selected records must exist, and a task must belong to the selected project when both are given. Documents appear on client, enquiry, project and task screens.

## Notification events and reminder processing (Phase 5)

- **In-app notifications** are stored in `notifications` with `userId`, `type`, `title`, `message`, `entityType`, `entityId`, `isRead`, `readAt` and `createdAt`. Indexes cover `(userId, isRead)`, `(userId, createdAt)`, `(entityType, entityId)`, `type` and `createdAt`.
- **Events:** client created/assigned; enquiry created/assigned/converted; follow-up assigned/due/overdue; project created/assigned/manager changed/deadline approaching; milestone assigned (added to the project team), status changed and completed; task assigned/status changed/deadline approaching/overdue; document uploaded to a project and new document version uploaded.
- **Rules:** the user who performed the action is not notified. Notifications are created only on real changes (for example, saving the same assignee again creates nothing) and only for active users. Assignment notifications go to the new assignee/member only. Admins and managers are notified of new clients, enquiries, conversions and projects; the actor is excluded. Project team notifications go to the project manager and members. Milestone changes and task status changes go to the relevant project team/creator. Document uploads notify the project team; new versions also notify earlier uploaders. `notify()` never breaks the business action if a notification insert fails.
- **Reminder processor:** `server/src/modules/reminders/reminders.service.ts` (`runReminders(now)`) is separate from HTTP handlers and never changes a record's status. It creates reminders for:
  - open follow-ups due within 24 hours (`FOLLOW_UP_DUE`) or overdue (`FOLLOW_UP_OVERDUE`) — recipient: assignee, or creator when unassigned;
  - active non-archived projects with a deadline in the next 7 days (`PROJECT_DEADLINE_APPROACHING`) — recipient: project manager, or all active ADMIN/MANAGER users when the project has no manager;
  - open tasks in non-archived projects due within 7 days (`TASK_DEADLINE_APPROACHING`) or overdue (`TASK_OVERDUE`) — recipient: assignee.
- **Deduplication:** every reminder uses a unique `dedupeKey` made from the event, record id, record date/time and recipient user id (for example `reminder:TASK_OVERDUE:<taskId>:<dueDateIso>:<userId>`). Inserts use `skipDuplicates`, so running the processor again at the next interval creates nothing new. If a due date changes, a new reminder can be created for the new date. Event notifications have no dedupe key; they rely on the change checks above.
- **How it runs:** in development and production the API process starts the scheduler from `server/src/index.ts` (`server/src/reminders/scheduler.ts`). It runs once at startup and then every `REMINDER_INTERVAL_SECONDS` (default 60 seconds). The timer is unref'd and stops with the server. It is disabled in tests (`NODE_ENV=test`) and when `REMINDER_ENABLED=false`. For a cron/systemd timer setup, disable the in-process scheduler and run `npm run reminders --workspace server` (or `npx tsx src/scripts/runReminders.ts`) once per interval with the same environment. Reminders are in-app only: there is no email or SMS.
- **Multi-instance protection (Phase 6):** both the scheduler and the CLI script wrap the run in a database lock (`job_locks` row `reminders`, lease 10 minutes) through `server/src/services/jobLock.ts`. Only one process runs the reminder job at a time; a second instance skips its turn, and an expired lease can be taken over if a worker stops abruptly. This makes several API instances safe without a separate queue.
- **Notification centre (UI):** bell in the top bar with unread count, dropdown of recent notifications, full `/notifications` page with All/Unread/Read filters, mark one as read, mark all as read, timestamps, and navigation to the related record. If a related record was deleted or is no longer accessible, the API returns `entityAvailable: false` and `targetPath: null`, and the UI shows a note instead of a link. The unread count polls every 30 seconds and refreshes at once after read actions.

## Business analytics definitions (Phase 6)

- **Date ranges:** every analytics endpoint and report uses a half-open interval `[from, toExclusive)` on local-time day boundaries, like the rest of ClientFlow. `last7`, `last30` and `last90` include today; `last12m` starts on the first day of the month 11 months back. A custom range is inclusive of both dates and is limited to 1830 days (about 5 years).
- **Period vs current state:** period metrics use business dates: clients, projects, tasks and follow-ups use `createdAt`; enquiries use `receivedAt`; completions use `completedAt` (tasks, projects, follow-ups). Snapshot metrics (projects managed, open tasks, overdue tasks, open and upcoming follow-ups, approaching deadlines, overdue projects) show the current state.
- **Conversion rate:** converted enquiries / total non-archived enquiries received in the period × 100 (status-based), rounded to one decimal. It is 0 when there are no enquiries. The average time to conversion is the mean of `convertedAt - receivedAt` in days for enquiries received in the period that have a conversion date; it is `null` when none have one.
- **Progress:** project and milestone progress reuse the shared `computeTaskProgress` helper (`completed tasks / total tasks × 100`, whole number, `null` with no tasks). Overdue uses the shared `isTaskOverdue` helper. No derived progress is stored.
- **Archived records:** archived clients, enquiries, projects and documents are excluded from analytics and from default report rows (the reports that support `includeArchived` list them only when asked).
- **Team analytics:** ADMIN and MANAGER see active users; EMPLOYEE gets only their own row. The response says these are objective operational figures, not an employee ranking.
- **Financial analytics:** estimated project budget is a plan, actual project cost is a recorded cost, and neither is revenue. `confirmedRevenue` is always `null` with a note. Variance is budget minus cost; utilisation is cost / budget where budget is above zero.
- **Access scoping:** all analytics use the existing access helpers (`clientVisibilityWhere`, `projectVisibilityWhere`, `followUpVisibilityWhere`, document visibility and enquiry assignment), so an employee sees figures only for accessible records.
- **Charts:** the UI uses Recharts, loaded through a lazy route so the chart library is only downloaded when `/analytics` is opened. The palette comes from the existing design tokens.

## Reports and exports (Phase 6)

- The report centre (`/reports`) offers the 10 report types. A preview shows up to 200 rows with checkboxes; all rows start selected, and the export sends `ids` for the selected rows so the export contains exactly the selection. Changing any filter clears the preview and selection.
- Exports run through the server builder used by the preview, so summary figures match the exported rows. If a filter selects more than 5000 rows, the export stops at 5000 and adds a truncation note. CSV has a UTF-8 BOM, metadata lines (report, generated time, filters), a header row, summary lines and notes. Cells starting with `=`, `+`, `-`, `@`, tab or carriage return are prefixed with `'` to block spreadsheet formula injection. Money is formatted as `INR 1,23,456.78` (en-IN grouping). Percentages show one decimal only when needed (`50%`, `33.3%`). PDF is generated with pdfkit in A4 landscape with a title, generated date, filters, summary, table with repeated headers, notes and page numbers. Standard PDF fonts mean the rupee symbol is not used in PDF; the currency code `INR` is used instead.
- Reports always apply the caller's access scope, including record selection (`ids`) and team rows (an employee gets only their own row).

## Global search (Phase 6)

- The top bar has a debounced server-side search (250 ms, at least 2 characters) across clients, enquiries, projects, tasks, follow-ups and documents. Results are grouped by type with a count, and selecting a result opens the record. On small screens the search opens as an overlay from a search button in the top bar.
- The server enforces the caller's read permissions and visibility rules for every group, excludes archived records, and escapes SQL LIKE wildcards (`%`, `_`, `\`) so they match literally.

## Follow-up reminders, overdue logic and access

- **Overdue** is computed by query: status `PENDING` or `IN_PROGRESS` and `scheduledAt < now`. The status is never changed automatically. Completed (and cancelled) records are never overdue.
- Day boundaries use the server's local time: **today** = from start of today to start of tomorrow; **upcoming** = open and `scheduledAt >= start of tomorrow`; **due today** = open and scheduled today; **completed** = status `COMPLETED`.
- **Client assignment:** `PUT /api/clients/:id/assignments` replaces the assigned users in one transaction. ADMIN and MANAGER see all clients; EMPLOYEE sees only clients with an assignment row for them (list, detail, assignments and industries are all scoped on the server).
- **Employee follow-up access:** a follow-up is visible when it is assigned to the employee, or linked to an assigned client, an assigned enquiry, or the converted enquiry of an assigned client. Employees can create follow-ups only for assigned clients/enquiries and only assigned to themselves, edit only `nextAction`, and change status only on their own assigned follow-ups.
- **Employee communication access:** records for assigned clients, assigned enquiries or converted enquiries of assigned clients are visible and can be logged; employees can edit only records they created.
- **Currency:** amounts are displayed in INR (₹) through one central `CURRENCY_CONFIG` object in `client/src/lib/format.ts` (`locale: 'en-IN'`, `currency: 'INR'`, `symbol: '₹'`). Change that object to switch currency everywhere.

## Project progress, overdue logic and access

- **Project progress** is always calculated on the server from task records: `completed tasks / total tasks × 100`, rounded to a whole number. With no tasks, progress is `null` and the UI shows **Not started** (not 0%). Milestone progress uses the tasks linked to that milestone with the same formula. The calculation lives in one shared helper (`server/src/modules/projects/progress.ts`) used by the project API, task API and dashboard. Users cannot enter a progress value: unknown fields are rejected.
- **Overdue tasks** are computed by query: status is not `COMPLETED` and `dueDate < now`. The status is never changed automatically. Projects are overdue when not archived, not `COMPLETED` or `CANCELLED`, and `deadline < now`. "Upcoming deadlines" means a non-closed project with a deadline in the next 7 days.
- **Task and milestone dates:** start dates begin at 00:00 local time; due dates and deadlines end at 23:59:59 local time, so a task becomes overdue only after its due day. A due date cannot be before its start date. The database also enforces this with CHECK constraints.
- **Project access:** ADMIN and MANAGER see and manage all projects. EMPLOYEE sees only projects where they are the project manager or a team member (list, details, team, milestones and tasks are scoped on the server). Only ADMIN and MANAGER create/edit/archive projects, manage teams and milestones, and create/edit/assign tasks. An EMPLOYEE can move the status of a task assigned to them (or in a project they manage) and update actual hours on their own tasks.
- **Archived projects** are hidden from lists by default, block edits/milestone/task changes (409), and can be restored by ADMIN or MANAGER.
- **Currency** for estimated budget and actual cost uses the same central INR (₹) formatter as Phase 2.

### Health

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Returns `{ status: "ok", database: "up" }` or 503. |

### Error codes

`VALIDATION_ERROR` (400), `INVALID_TRANSITION` (400), `INVALID_CREDENTIALS` (401), `UNAUTHORIZED` (401), `SESSION_REVOKED` (401), `FORBIDDEN` (403), `NOT_FOUND` (404), `CONFLICT` (409), `PAYLOAD_TOO_LARGE` (413), `RATE_LIMITED` (429), `INTERNAL_ERROR` (500).

## Enquiry-to-client conversion

`POST /api/enquiries/:id/convert`:

1. The enquiry must not be archived, must not be converted, and must be `QUALIFIED` or `PROPOSAL_SENT` (otherwise 409).
2. The company name (from the body or the enquiry) must not match an existing client. This is checked in the service and enforced by the unique `companyNameNormalized` column. A match returns 409 and nothing is created.
3. The enquiry is claimed with a conditional update (`status → CONVERTED`, `convertedAt` set). If another request already claimed it, the request returns 409.
4. The client is created from the enquiry fields plus any reviewed overrides.
5. The enquiry gets `convertedClientId` and stays in the database.

All steps run in one database transaction, so any failure rolls everything back.

## Security measures

- Argon2id password hashing. Password hashes are never returned by any endpoint.
- Access tokens: JWT (HS256), 15 minutes, with issuer and audience checks. Kept in memory on the client only.
- Refresh tokens: 256 bits of randomness, stored only as a SHA-256 hash. Sent in an `HttpOnly`, `SameSite=Strict`, `Secure` (production) cookie scoped to `/api/auth`.
- Refresh rotation: each refresh issues a new token. Reuse of an old token revokes the session.
- Every authenticated request checks the session in the database. Revoked sessions and inactive users fail at once.
- RBAC is enforced on the backend with `authenticate`, `requirePermission` and `requireRole`. Hiding a button is not the security boundary.
- All body, query and params input is validated with Zod. Unknown fields are rejected.
- Rate limits: 600 requests / 15 min per API client, 10 login attempts / 15 min, 120 refreshes / 15 min.
- Helmet security headers, strict CORS allow-list with credentials, and a 100 kB JSON body limit. Oversized bodies return 413 `PAYLOAD_TOO_LARGE`; malformed JSON returns 400 `VALIDATION_ERROR`.
- Refresh-token rotation is a conditional database update, so two concurrent refreshes with the same token cannot both succeed; the losing request revokes the session (tested).
- `TRUST_PROXY` defaults to `false`. Set it only behind a trusted reverse proxy so rate limiting sees the real client IP without letting clients spoof it.
- Structured request logs (one JSON line per request: method, path, status, duration, user id) never include query strings, bodies, cookies or authorization headers.
- CSV report exports guard against spreadsheet formula injection; report response headers set `Cache-Control: private, no-store` and `X-Content-Type-Options: nosniff`.
- Global search escapes LIKE wildcards and applies per-module read permissions and visibility rules.
- Uploads use multer 2.x.
- Generic login error for a wrong email and a wrong password, with equalised timing.
- Error handler hides internal details in production and never sends stack traces.
- Admins cannot deactivate or demote their own account (prevents lockout).

## Known limitations (after Phase 6)

- Analytics and reports use the server's local time zone for day boundaries and date ranges (no per-user time zone).
- Confirmed revenue is not tracked: financial analytics and reports show estimated budget and actual cost only, and say so in the response.
- Analytics trends and project summaries are computed from live queries on every request (no pre-aggregated tables or cache). Per-project summaries are limited to the first 100 projects in the period; the overview figures are not limited. Reports are capped at 5000 rows per export and 200 rows in previews.
- Team analytics give ADMIN/MANAGER figures for active users only. Inactive users are not listed. Workload figures are objective counts, not a performance score.
- Reports are generated on demand as CSV or PDF; there are no scheduled or emailed reports, and no saved report definitions.
- Global search covers clients, enquiries, projects, tasks, follow-ups and documents only. It does not search users, communications or notifications.
- The browser PDF export uses the standard PDF fonts (Helvetica); the rupee glyph is not available there, so the PDF uses the `INR` currency code. The web UI shows `₹`.
- `npm audit` reports transitive advisories with major-version fixes (Prisma 6 `deepmerge-ts`/`effect` chain needing Prisma 8, Vitest 3 `tinypool`/`@vitest/mocker` needing Vitest 5, Zod 3 needing Zod 4). These are development/transitive tools and were not force-upgraded; plan a major upgrade separately. See `docs/SECURITY.md`.

- No password reset by email, no self-service profile editing (an admin edits accounts).
- Sessions show created and expiry times only; user-agent and IP are not recorded.
- Rate limit counters are in memory, so they reset on restart and are not shared between instances.
- Refresh tokens are not bound to a device fingerprint.
- No login audit log.
- Notifications and reminders are in-app only: no email, SMS, WhatsApp or push notifications. Reminder processing runs inside the API process (or as a cron job) and is not a distributed job queue, so with several API instances set `REMINDER_ENABLED=false` on all but one and use `npm run reminders` or keep one scheduler.
- Document files are stored on the local disk through the `StorageService` abstraction. Private object storage (for example S3) is not wired in yet; moving to it needs only a new driver. There is no virus scanning, no content inspection beyond file signature checks, and no preview for Office documents or ZIP files (download only).
- Documents are not hard-deleted; archive and restore are offered instead. Removing the linked client, enquiry, project or task cascades the document metadata row, while the stored file is left on disk (there is no cleanup job yet).
- Notification read state is per user; there is no per-event subscription setting, mute or digest.
- The notification bell polls every 30 seconds; there are no websocket realtime updates.
- Communication records are manual entries; there are no external email, WhatsApp or telephony integrations, and no attachments on follow-ups or communications.
- A follow-up stores one `scheduledAt` timestamp: there is no recurrence and no separate all-day flag. Without a time, it is due at 23:59 server local time.
- "Today", "upcoming" and overdue boundaries use the server's local time zone, not each user's time zone.
- EMPLOYEE user management, client edit/archive, enquiry management and follow-up assignment stay restricted to ADMIN and MANAGER. EMPLOYEE users can update only internal notes and the status of their assigned enquiries.
- Company-name uniqueness applies to archived clients too. Restore the archived client instead of creating a duplicate.
- Project progress is recalculated from tasks on every request; it is not stored, so it can never drift from task records.
- Milestone status is set by a user (with transition rules) and is not changed automatically when its tasks complete; milestone progress always reflects its tasks.
- Projects, milestones and tasks have no delete action; projects are archived and restored instead, and milestone/task removal is not offered.
- Project and task dates use day boundaries in the server's local time zone.
- No pagination cursors, no realtime updates, no bulk actions. Document management is implemented in Phase 5 as described above; follow-ups and communications do not carry their own attachments (files are linked to clients, enquiries, projects and tasks).
