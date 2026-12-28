# ClientFlow architecture

ClientFlow is a client and project management SaaS platform for BASIXERA TECH. It is a
TypeScript monorepo with two npm workspaces:

- `client/` — React 19 single-page app (Vite, Tailwind CSS v4, React Router, Recharts).
- `server/` — Node.js API (Express 4, Zod, Prisma, PostgreSQL).

## High-level structure

```
Browser (React SPA)
   │  fetch /api with in-memory Bearer access token
   │  refresh cookie (httpOnly, SameSite=Strict, path=/api/auth)
   ▼
Express API (/api)
   ├─ helmet, CORS allow-list, structured request logger
   ├─ /api/health (public database check)
   ├─ rate limiter
   ├─ modules:
   │   auth, users, clients, enquiries, follow-ups, communications,
   │   projects, milestones, tasks, documents, notifications,
   │   dashboard, analytics, reports, search
   ├─ access service: shared visibility rules
   ├─ services: private file storage, database job lock
   └─ reminders: scheduler + reminder processor
   ▼
PostgreSQL (Prisma ORM) + private document folder on disk
```

## Backend modules

| Module | Path | Responsibility |
| --- | --- | --- |
| Auth | `server/src/modules/auth/` | Login, refresh rotation, logout, sessions, `/me` |
| Users | `server/src/modules/users/` | Admin-only user management |
| Clients | `server/src/modules/clients/` | Client CRUD, archive/restore, assignments |
| Enquiries | `server/src/modules/enquiries/` | Enquiry pipeline, status transitions, conversion |
| Follow-ups | `server/src/modules/follow-ups/` | Follow-up CRUD, scopes and summaries |
| Communications | `server/src/modules/communications/` | Manually logged interactions |
| Projects / milestones / tasks | `server/src/modules/projects/`, `milestones/`, `tasks/` | Project delivery, shared progress helpers in `projects/progress.ts` |
| Documents | `server/src/modules/documents/` | Private uploads, versions, download/preview, archive |
| Notifications | `server/src/modules/notifications/` | In-app notifications and unread counts |
| Dashboard | `server/src/modules/dashboard/` | Aggregated summary, trends, deadlines, activity |
| Access | `server/src/modules/access/access.service.ts` | One place for visibility filters (client, project, task, follow-up, communication, document) |
| Analytics | `server/src/modules/analytics/` | Date ranges and trend buckets (`analytics.period.ts`), six analytics endpoints (`analytics.service.ts`), routes |
| Reports | `server/src/modules/reports/` | Report schema, 10 report builders (`reports.service.ts`), CSV/PDF writers (`reports.export.ts`), routes |
| Search | `server/src/modules/search/` | Unified grouped search with per-module permissions and visibility |
| Reminders | `server/src/modules/reminders/`, `src/services/jobLock.ts` | Deduplicated in-app reminders with a database job lock |

### Request pipeline

1. `helmet()` sets security headers; `x-powered-by` is disabled.
2. `requestLogger` writes one JSON log line when the response finishes (method, path,
   status, duration, user id). Query strings, bodies, cookies and auth headers are not logged.
3. CORS checks the request `Origin` against `CLIENT_ORIGIN` (comma-separated). Unknown
   origins get no CORS headers.
4. `express.json({ limit: '100kb' })` and `cookieParser()`.
5. Rate limiter on `/api`, tighter limits on auth routes.
6. Router modules use `authenticate` (verifies JWT, loads the current user and role from
   the database, checks the session is active) then `requirePermission`.
7. `validate(schema, source)` validates params, query or body with Zod (strict objects).
8. Handlers call services and return `{ success: true, data }` or `{ success: false, error }`.
9. `errorHandler` maps known errors (`AppError`, body-parser errors, Prisma errors) to a
   single JSON error shape and hides internal details in production.

### Access control model

Permissions are declared once in `server/src/config/permissions.ts`
(`PERMISSIONS`, `permissionsForRole`). Roles are `ADMIN`, `MANAGER`, `EMPLOYEE`.
Permissions gate endpoints, while record-level visibility is applied in queries through
`access.service.ts`:

- Clients: employees see only clients assigned to them.
- Enquiries: employees see only enquiries assigned to them.
- Projects and tasks: employees see only projects where they are manager or a member.
- Follow-ups and communications: employees see records assigned to them or linked to their
  assigned clients/enquiries.
- Documents: employees see a document when at least one linked record is accessible.
- Analytics, reports and search reuse these same helpers, so they cannot reveal records
  the user cannot open in the normal pages.

## Phase 6 design

### Date ranges and trends (`analytics.period.ts`)

- Presets: `last7`, `last30`, `last90`, `last12m`, `custom`.
- All ranges resolve to a half-open interval `[from, toExclusive)` on local-time day
  boundaries. Custom ranges are inclusive of both date inputs and limited to 1830 days.
- Trend buckets cover the range exactly: one point per day up to 90 days, otherwise one per
  month.
- Helpers `countTrend` and `moneyTrend` fill empty buckets with zero so charts align.

### Analytics service

Six functions (`getOverviewAnalytics`, `getClientAnalytics`, `getEnquiryAnalytics`,
`getProjectAnalytics`, `getTeamAnalytics`, `getFinancialAnalytics`) run live Prisma
queries with the access helpers. Period metrics filter on a business date; snapshot
metrics show current state. Project and milestone progress reuse `computeTaskProgress` and
`isTaskOverdue` from the projects module. `computeTeamMetrics` is shared between team
analytics and the team workload report. Financial analytics never reports revenue;
`confirmedRevenue` is `null` with an explanatory note.

### Reports

`reports.service.ts` builds report data with one builder per report type. Each builder
applies visibility, date and report-specific filters (including selected record ids)
before computing rows and summary, so the summary always matches the rows. The result is
a `ReportData` object with columns, rows (`{ id, cells }`), summary pairs, notes, filters
summary, generated time, total rows and a truncation flag. Previews return the first 200
rows; exports allow up to 5000 rows. `reports.export.ts` turns the same object into CSV
(UTF-8 BOM, metadata lines, formula-injection guard, INR code formatting) or a PDF
(pdfkit, A4 landscape, repeated table headers, notes, page numbers).

### Search

`search.service.ts` runs six grouped queries in parallel. Each group checks the caller's
read permission, applies the matching visibility filter, excludes archived records, escapes
LIKE wildcards and returns a total plus up to `limit` items. Each item carries a
`targetPath` that opens the record in the UI.

### Dashboard

`getDashboardSummary` keeps all earlier counts and adds Phase 6 data: 30-day trend series
for enquiries, clients, projects and completed tasks; the next upcoming deadlines across
projects and tasks; overdue work across projects, tasks and follow-ups; a combined recent
activity feed; and a `scope` value (`all` or `assigned`). Archived enquiries are excluded
from every enquiry count, including converted enquiries.

### Background job lock

`services/jobLock.ts` implements a lease-based lock on the `job_locks` table:
`INSERT` claims a new lock (unique name), a conditional `UPDATE ... WHERE lockedUntil IS
NULL OR lockedUntil < now` takes an expired or free lock atomically, and release clears
only the row owned by the caller. The reminder scheduler and the `runReminders` CLI both
use `withJobLock('reminders', owner, 10 minutes, runReminders)`.

## Frontend structure

- `client/src/App.tsx`: routes. `/analytics` and `/reports` are lazy-loaded so Recharts
  and report code are separate chunks.
- `client/src/auth/AuthContext.tsx`: session state, access token in memory, refresh flow,
  `can(permission)` helper.
- `client/src/lib/api.ts`: fetch wrapper, error handling, blob download helper.
- `client/src/components/layout/`: `AppShell`, `Sidebar`, `Topbar`, `GlobalSearch`,
  `NotificationBell`, `UserMenu`.
- `client/src/pages/AnalyticsPage.tsx`: six section tabs (Overview, Clients, Enquiries,
  Projects & tasks, Team, Financial) stored in the `?section=` query parameter, with the
  range filter shared across sections. Sections and charts live in
  `components/analytics/{AnalyticsFilters,AnalyticsSections,Charts}.tsx`.
- `client/src/pages/ReportsPage.tsx`: report type selection (`?type=`), filters that adapt
  to the selected report, preview table with row selection, CSV and PDF download buttons.
- `client/src/pages/DashboardPage.tsx`: overview cards, follow-up and task cards,
  compact trend charts, upcoming deadlines, overdue work, recent activity and quick links
  to Analytics and Reports for users with permission.

## Shared rules

- Currency comes from one place: `CURRENCY_CONFIG` in `client/src/lib/format.ts` and
  `server/src/utils/format.ts` (locale `en-IN`, currency `INR`).
- Progress is always computed from task records, never stored.
- Archived records are excluded from default lists, analytics, search and report rows unless
  a report filter explicitly includes them.
- Day boundaries use the server's local time zone throughout the application.
