# ClientFlow database

ClientFlow uses PostgreSQL 17 with Prisma ORM. The schema lives in
`server/prisma/schema.prisma`, migrations in `server/prisma/migrations/`, and the seed in
`server/prisma/seed.ts`.

## Configuration

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string used by the API and Prisma CLI |
| `TEST_DATABASE_URL` | Optional override used by the automated tests (default database `clientflow_test`) |

Tests run migrations on the test database automatically (`server/tests/globalSetup.ts`)
and clear all tables before each test.

## Tables

All primary keys are UUIDs (`@db.Uuid`) except `job_locks`, which uses the lock name.

### Phase 1

- **`users`** — name, unique email, Argon2id `passwordHash`, role (`ADMIN`, `MANAGER`,
  `EMPLOYEE`), `isActive`, timestamps. Indexes: `role`, `isActive`.
- **`sessions`** — belongs to a user (cascade delete). Stores `refreshTokenHash` (unique),
  `expiresAt`, `revokedAt`, `createdAt`. Indexes: `userId`, `expiresAt`, `revokedAt`.

### Phase 2

- **`clients`** — company name and `companyNameNormalized` (unique, prevents duplicate
  companies), contact details, optional industry/location/address/requirements/description,
  `status` (`ACTIVE`, `INACTIVE`, `ARCHIVED`), `archivedAt`, timestamps.
  Indexes: `status`, `industry`, `companyName`, `createdAt`.
- **`enquiries`** — title, company/contact details, `requestedService`, `source`
  (`WEBSITE`, `REFERRAL`, `SOCIAL_MEDIA`, `EMAIL`, `PHONE`, `DIRECT_CONTACT`, `OTHER`),
  description, optional budget and timeline, `status` (`NEW`, `CONTACTED`, `QUALIFIED`,
  `PROPOSAL_SENT`, `CONVERTED`, `LOST`), assignee, `receivedAt`, `convertedAt`,
  `convertedClientId` (unique, links to the created client), `archivedAt`, timestamps.
  Indexes include `status`, `source`, `assignedToId`, `receivedAt`, `convertedAt`,
  `createdAt`.

### Phase 3

- **`client_assignments`** — links users to clients for employee visibility. Unique
  `(clientId, userId)`; tracks who made the assignment.
- **`follow_ups`** — title, description, optional `clientId` or `enquiryId`, assignee,
  creator, `scheduledAt`, `priority`, `status`, `nextAction`, `completedAt`, timestamps.
  A CHECK constraint requires a client or an enquiry. Indexes include `clientId`,
  `enquiryId`, `assignedToId`, `status`, `priority`, `scheduledAt`, `createdById`,
  `createdAt`, `completedAt`.
- **`communications`** — type, subject, description, `communicatedAt`, optional duration,
  participants, outcome, next action, optional `clientId` or `enquiryId`, creator. A CHECK
  constraint requires a client or an enquiry.

### Phase 4

- **`projects`** — unique upper-case `projectCode`, title, client, dates (`startDate`,
  `deadline`), optional budget and actual cost (`Decimal(12,2)`), priority, status,
  project manager, creator, `completedAt`, `archivedAt`, timestamps. CHECK constraints
  guard dates and amounts. Indexes include `clientId`, `projectManagerId`, `status`,
  `priority`, `deadline`, `archivedAt`, `createdById`, `createdAt`, `completedAt`.
- **`project_members`** — project team members; unique `(projectId, userId)`.
- **`milestones`** — ordered milestones per project with status and dates; unique ordering
  by `(projectId, sequence)` index.
- **`tasks`** — task in a project with optional milestone, assignee, creator, priority,
  status, start/due dates, estimated/actual hours, `completedAt`, timestamps. CHECK
  constraint `tasks_dates_check` requires `dueDate >= startDate`, plus hours/amount checks.
  Indexes include `projectId`, `milestoneId`, `assignedToId`, `status`, `priority`,
  `dueDate`, `createdById`, `createdAt`, `completedAt`.

### Phase 5

- **`documents`** — document metadata, category, optional client/enquiry/project/task
  associations (CHECK requires at least one), uploader, `archivedAt`, timestamps. Indexes on
  each association, uploader, category, `archivedAt`, `createdAt`.
- **`document_versions`** — one stored revision; sequential `versionNumber` per document
  (unique `(documentId, versionNumber)`), unique `storageKey`, original filename, MIME type,
  file size above zero (CHECK), uploader, timestamps.
- **`notifications`** — per-user in-app notification with type, title, message, entity
  reference, read state, unique nullable `dedupeKey`, `createdAt`. Indexes:
  `(userId, isRead)`, `(userId, createdAt)`, `(entityType, entityId)`, `type`, `createdAt`.

### Phase 6

- **`job_locks`** — `name` (primary key), nullable `lockedBy`, nullable `lockedUntil`,
  `updatedAt`. Used by the reminder scheduler and CLI so only one worker runs reminders at a
  time; an expired lease can be taken over. No foreign keys.
- Additional indexes for analytics and report queries:
  - `enquiries_convertedAt_idx` on `enquiries(convertedAt)`
  - `enquiries_createdAt_idx` on `enquiries(createdAt)`
  - `follow_ups_createdAt_idx` on `follow_ups(createdAt)`
  - `follow_ups_completedAt_idx` on `follow_ups(completedAt)`
  - `projects_completedAt_idx` on `projects(completedAt)`
  - `tasks_createdAt_idx` on `tasks(createdAt)`
  - `tasks_completedAt_idx` on `tasks(completedAt)`

## Relationships and delete behaviour

- Deleting a user cascades sessions, assignments, memberships and notifications; business
  records that reference a creator/uploader use `RESTRICT` so history is not lost.
- Deleting a client cascades its assignments, follow-ups, communications, projects and
  documents, except where projects restrict client deletion. Business actions archive
  records instead of deleting them; users are deactivated.
- Removing a project cascades milestones, tasks, members and project-linked documents.
- Assignees and project managers use `SET NULL` so a record survives a removed user.

## Migrations

```bash
cd server
npx prisma migrate deploy     # apply pending migrations (production/test)
npx prisma migrate dev        # create a migration in development
npx prisma generate           # regenerate the Prisma client after schema changes
```

All migrations are additive; no existing table or column was dropped or rewritten in
Phases 2-6.

| Migration | Phase | Contents |
| --- | --- | --- |
| `20261226153821_init` | 1 | users, sessions |
| `20261226162305_phase2_clients_enquiries` | 2 | clients, enquiries |
| `20261226164445_phase3_followups_communications` | 3 | client assignments, follow-ups, communications |
| `20261227000000_phase4_projects_milestones_tasks` | 4 | projects, members, milestones, tasks |
| `20261227074151_phase5_documents_notifications` | 5 | documents, versions, notifications |
| `20261227110150_phase6_analytics_job_locks` | 6 | job_locks table and analytics indexes |

## Backup and restore

Use `pg_dump` / `pg_restore` (custom format recommended) for the database, and copy the
document storage folder (`DOCUMENT_STORAGE_DIR`, default `server/storage/documents`) at the
same time so database metadata and files stay in sync.

```bash
# Backup
pg_dump --format=custom --file=clientflow-$(date +%F).dump "$DATABASE_URL"
tar -czf clientflow-docs-$(date +%F).tar.gz -C server storage/documents

# Restore into a fresh database
createdb -h 127.0.0.1 -p 5436 -U clientflow clientflow_restore
pg_restore --dbname=postgresql://clientflow:clientflow_dev_pw@127.0.0.1:5436/clientflow_restore --clean --if-exists clientflow-YYYY-MM-DD.dump
# Point DATABASE_URL at the restored database, then:
cd server && npx prisma migrate deploy
# Restore files into DOCUMENT_STORAGE_DIR with the same permissions
```

`prisma migrate deploy` is safe on a restored backup: all migrations are recorded in
`_prisma_migrations`, so already-applied migrations are skipped.
