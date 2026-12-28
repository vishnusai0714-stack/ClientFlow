# ClientFlow API reference

Base URL: `/api`. The full endpoint tables for every phase also appear in `README.md`.
This document is the reference for the Phase 6 endpoints and the shared conventions.

## Conventions

All responses use one shape:

```json
{ "success": true, "data": {} }
{ "success": false, "error": { "code": "ERROR_CODE", "message": "Human readable message", "details": [] } }
```

- Authentication: `Authorization: Bearer <accessToken>` on every route except
  `/api/auth/login`, `/api/auth/refresh`, `/api/auth/logout` and `/api/health`.
- List endpoints return `meta: { page, pageSize, total, totalPages }`.
- Unknown query/body fields are rejected (400 `VALIDATION_ERROR`).
- Error codes: `VALIDATION_ERROR` (400), `INVALID_TRANSITION` (400), `INVALID_CREDENTIALS`
  (401), `UNAUTHORIZED` (401), `SESSION_REVOKED` (401), `FORBIDDEN` (403), `NOT_FOUND` (404),
  `CONFLICT` (409), `PAYLOAD_TOO_LARGE` (413), `RATE_LIMITED` (429), `INTERNAL_ERROR` (500).
- Dates in query strings use `YYYY-MM-DD`. Day boundaries use server local time.

## Analytics

Permission: `analytics:read` (ADMIN, MANAGER, EMPLOYEE). Data is scoped to the caller's
accessible records.

### Range query (all analytics and report endpoints)

| Parameter | Values | Notes |
| --- | --- | --- |
| `range` | `last7`, `last30` (default), `last90`, `last12m`, `custom` | Presets include today. `last12m` starts on the first day of the month 11 months back. |
| `from` | `YYYY-MM-DD` | Required with `to` when `range=custom`; also accepted by reports without a preset |
| `to` | `YYYY-MM-DD` | Must not be before `from`; inclusive day |

Ranges resolve to `[from, toExclusive)` and are limited to 1830 days. Trend buckets are
daily up to 90 days and monthly for longer ranges (and `last12m`). The resolved range is
returned in every analytics response as:

```json
{
  "preset": "last30",
  "from": "2026-11-29T00:00:00.000Z",
  "toExclusive": "2026-12-29T00:00:00.000Z",
  "fromDate": "2026-11-29",
  "toDate": "2026-12-28",
  "days": 30,
  "bucket": "day"
}
```

### `GET /api/analytics/overview`

Returns:

```json
{
  "range": { "...": "resolved range" },
  "overview": {
    "totalClients": 0, "activeClients": 0,
    "totalEnquiries": 0, "newEnquiries": 0, "qualifiedEnquiries": 0,
    "convertedEnquiries": 0, "conversionRate": 0,
    "totalProjects": 0, "activeProjects": 0, "completedProjects": 0, "overdueProjects": 0,
    "totalTasks": 0, "completedTasks": 0, "overdueTasks": 0,
    "pendingFollowUps": 0, "overdueFollowUps": 0
  },
  "trends": {
    "enquiryCreation": [{ "bucket": "2026-12-01", "count": 0 }],
    "clientAcquisition": [{ "bucket": "2026-12-01", "count": 0 }],
    "projectCreation": [{ "bucket": "2026-12-01", "count": 0 }],
    "projectCompletion": [{ "bucket": "2026-12-01", "count": 0 }],
    "taskCompletion": [{ "bucket": "2026-12-01", "count": 0 }],
    "budget": [{ "bucket": "2026-12-01", "estimatedBudget": 0, "actualCost": 0 }]
  },
  "formulas": { "conversionRate": "..." },
  "currency": "INR"
}
```

### `GET /api/analytics/clients`

Optional query: `industry` (exact, case-insensitive). Returns `range`, `filters`,
`industries`, `summary` (active/inactive clients, clients with/without active projects,
`projectCompletionSummary`), `clientsByIndustry`, `newClientsTrend` and
`topClientsByProjectCount` (up to 10).

### `GET /api/analytics/enquiries`

Returns `range`, `summary` (`totalEnquiries`, `newEnquiries`, `qualifiedEnquiries`,
`convertedEnquiries`, `lostEnquiries`, `conversionRate`, `averageDaysToConversion`,
`convertedWithConversionDate`), `byStatus`, `bySource`, `byRequestedService` (up to 15) and
`trend`, plus `formulas` with the conversion rate and average time formulas.

### `GET /api/analytics/projects`

Returns:

- `projects`: `summary`, `byStatus`, `byPriority`, `approachingDeadlines`,
  `projectSummaries` (first 100 projects, `projectSummariesTotal`,
  `projectSummariesTruncated`), `progressFormula`.
- `tasks`: `summary`, `byStatus`, `byPriority`, `completedTrend`.
- `currency`: `INR`.

Progress values come from the shared task progress calculation and are whole numbers or
`null` when a project has no tasks.

### `GET /api/analytics/team`

Returns `range`, `scope` (`team` for ADMIN/MANAGER, `self` for EMPLOYEE), `members` and
`notes` (period metrics, snapshot metrics, usage note). Each member has:

`id`, `name`, `role`, `isActive`, `projectsManaged`, `tasksAssigned`, `completedTasks`,
`overdueTasks`, `openTasks`, `followUpsCompleted`, `upcomingFollowUps`, `openFollowUps`,
`workload: { openTasks, overdueTasks, openFollowUps, upcomingFollowUps, totalOpenItems }`.

### `GET /api/analytics/financial`

Returns `range`, `currency: "INR"`,

```json
"revenue": { "confirmedRevenue": null, "tracked": false, "note": "..." }
```

`summary` (`totalEstimatedBudget`, `totalActualCost`, `budgetVariance`,
`budgetUtilisationPercent`, `totalProjects`, `projectsWithBudget`,
`projectsWithActualCost`), `budgetByServiceCategory` and `projects` (each with
`estimatedBudget`, `actualCost`, `variance` and `budgetUtilisationPercent`; null when the
source value is missing). Budgets are plans, not revenue.

## Reports

Permission: `reports:export` (ADMIN, MANAGER, EMPLOYEE). Access scope matches the related
list endpoints.

### `GET /api/reports/types`

```json
{ "types": [{ "type": "client-directory", "label": "Client directory" }] }
```

Ten types: `client-directory`, `enquiry-summary`, `enquiry-conversion`, `project-overview`,
`project-progress`, `task-status`, `follow-up-summary`, `team-workload`,
`document-inventory`, `financial-summary`.

### Filters

| Parameter | Applies to | Notes |
| --- | --- | --- |
| `from`, `to` | All | Inclusive dates on the record's business date (clients/projects/tasks/follow-ups `createdAt`, enquiries `receivedAt`). Omit for all time |
| `status` | client-directory, enquiry-summary, enquiry-conversion, project-overview, project-progress, task-status, follow-up-summary, financial-summary | Must be a status of that report's record type |
| `category` | document-inventory only | `DocumentCategory` value |
| `clientId` | All except team-workload | UUID |
| `projectId` | project-overview, project-progress, task-status, document-inventory, financial-summary | UUID |
| `includeArchived` | client-directory, project-overview, project-progress, document-inventory | `true` includes archived records |
| `ids` | All (team-workload uses user ids) | Comma-separated UUIDs, up to 500 |

Filters that do not apply to the requested report return 400.

### `GET /api/reports/:type/preview`

```json
{
  "report": {
    "type": "client-directory",
    "title": "Client directory",
    "generatedAt": "2026-12-28T10:00:00.000Z",
    "filtersSummary": ["Dates: all time"],
    "columns": [{ "key": "companyName", "label": "Company" }],
    "rows": [{ "id": "uuid", "cells": { "companyName": "Acme" } }],
    "summary": [{ "label": "Clients", "value": "1" }],
    "notes": ["..."],
    "totalRows": 1,
    "truncated": false,
    "previewLimit": 200,
    "previewTruncated": false
  }
}
```

The preview returns at most 200 rows. `summary` and `totalRows` are calculated from all
matching rows up to the 5000-row export cap, after the filters (including `ids`).

### `GET /api/reports/:type/export`

Adds `format=csv` (default) or `format=pdf`. Returns a file download:

- CSV: `text/csv; charset=utf-8`, UTF-8 BOM, `Report`, `Generated`, `Filters` lines, header
  row, data rows, blank line, summary rows, notes. Formula-like cells are prefixed with `'`.
- PDF: `application/pdf`, A4 landscape, title, generated time, filters, summary, data
  table with repeated headers, notes and `Page X of Y` footer.

File name: `<type>-report-<YYYY-MM-DD>.csv|pdf`. Maximum 5000 rows; larger results add a
truncation note. Money uses `INR 1,23,456.78` format in both formats.

## Search

### `GET /api/search?q=<text>&limit=<1-10>`

Requires authentication. `q` must be 2-100 characters after trimming; `limit` defaults
to 5.

```json
{
  "query": "harbor",
  "total": 3,
  "groups": [
    {
      "type": "clients",
      "label": "Clients",
      "total": 1,
      "items": [
        { "id": "uuid", "title": "Harbor Dental", "subtitle": "Contact · Healthcare · Active", "targetPath": "/clients/uuid" }
      ]
    }
  ]
}
```

Groups: `clients`, `enquiries`, `projects`, `tasks`, `follow-ups`, `documents`. Each group
applies its read permission and visibility rules; archived records are excluded. LIKE
wildcards in `q` are matched literally.

## Dashboard

### `GET /api/dashboard/summary`

Authenticated. Returns counts and lists for the caller's scope (`scope: "all"` for
ADMIN/MANAGER, `"assigned"` for EMPLOYEE):

- Client and enquiry counts (`totalClients`, `activeClients`, `totalEnquiries`,
  `newEnquiries`, `qualifiedEnquiries`, `convertedEnquiries`, `conversionRate`,
  `recentEnquiries`). Archived enquiries are excluded from all counts and recent lists.
- Follow-ups (`followUpsDueToday`, `followUpsUpcoming`, `followUpsOverdue`,
  `followUpsCompleted`, `followUpsAssignedToMe`, `pendingFollowUps`, `myFollowUps`,
  `recentCommunications`).
- Projects and tasks (`totalProjects`, `activeProjects`, `projectsUnderReview`,
  `completedProjects`, `onHoldProjects`, `overdueProjects`, `upcomingDeadlines`,
  `totalTasks`, `completedTasks`, `overdueTasks`, `tasksAssignedToMe`).
- Phase 6 additions: `trends` (last 30 days: `enquiryCreation`, `clientAcquisition`,
  `projectCreation`, `taskCompletion`), `upcomingDeadlineList` (projects and tasks, up to
  8), `overdueWork` (projects, tasks and follow-ups, up to 8), `recentActivity` (up to 10
  items with `type`, `title`, `description`, `at`, `targetPath`).
- `unreadNotifications`, `recentNotifications`, `recentDocuments`.

## Health

### `GET /api/health`

Public. Runs `SELECT 1`. Returns `{ success: true, data: { status: "ok", database: "up", timestamp } }`
or 503 with `INTERNAL_ERROR` when the database is unreachable.
