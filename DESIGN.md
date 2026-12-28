# ClientFlow --- Vibrant Workspace Design System

**Version:** 1.0\
**Direction:** Vibrant & Playful\
**Inspiration:** monday.com-style workspaces, adapted for a professional
CRM and project-management SaaS\
**Theme:** Light, colourful, friendly, structured and business-ready

## 1. Design intent

ClientFlow should feel like a modern, colourful business workspace:
approachable and energetic without sacrificing clarity, trust or
productivity.

Use colour to communicate status, category, priority and emphasis. Keep
data-heavy areas calm, readable and predominantly neutral. Establish an
indigo-led brand identity with coordinated secondary accents. Preserve
clear information hierarchy, predictable interactions, accessibility and
responsive behaviour.

Avoid full-page gradients, neon colours, glowing borders, glassmorphism,
excessive pill-shaped controls, heavy shadows, decorative blobs,
unnecessary animation, low-contrast pastel text, and making every card a
different saturated colour.

## 2. Colour system

### Brand and foundation tokens

  --------------------------------------------------------------------------
  Token                      HEX                     Intended use
  -------------------------- ----------------------- -----------------------
  `--color-primary`          `#6161FF`               Main brand, primary
                                                     actions, active
                                                     navigation

  `--color-primary-hover`    `#4F4FE0`               Hover and pressed
                                                     primary actions

  `--color-primary-soft`     `#EEEEFF`               Selected states and
                                                     soft highlights

  `--color-secondary`        `#A25DDC`               Secondary emphasis

  `--color-coral`            `#FF784B`               Attention and warm
                                                     emphasis

  `--color-pink`             `#FF5AC4`               Occasional highlights

  `--color-yellow`           `#FFCB00`               Important highlights

  `--color-green`            `#00A968`               Success accents

  `--color-canvas`           `#F7F8FC`               Main application
                                                     background

  `--color-surface`          `#FFFFFF`               Cards, tables, panels
                                                     and menus

  `--color-surface-muted`    `#F1F2F8`               Secondary panels

  `--color-ink`              `#323338`               Main headings and
                                                     primary text

  `--color-text-secondary`   `#626477`               Supporting text

  `--color-text-muted`       `#85879A`               Metadata and timestamps

  `--color-border`           `#E5E6EF`               Borders and dividers

  `--color-border-strong`    `#D2D4E2`               Strong separators

  `--color-sidebar`          `#292A36`               Sidebar background

  `--color-sidebar-text`     `#F7F7FB`               Sidebar primary labels

  `--color-sidebar-muted`    `#B8B9C8`               Inactive sidebar labels
                                                     and icons
  --------------------------------------------------------------------------

For small text and status labels, use the darker accessible green
`#087A4B`; reserve vivid `#00CA72`-style greens for chart fills, icons
and larger accents.

### Semantic status tokens

  Meaning                        Foreground   Soft background
  ------------------------------ ------------ -----------------
  Success / completed / active   `#087A4B`    `#E5F7EF`
  Pending / awaiting action      `#805B00`    `#FFF5D6`
  In progress                    `#4F4FC4`    `#EEEEFF`
  Attention / due soon           `#A94320`    `#FFF0E9`
  Overdue / destructive          `#B42335`    `#FDECEF`
  Informational                  `#1769AA`    `#EAF4FF`
  Neutral / archived             `#626477`    `#EFF0F4`

Always pair status colours with readable text or an icon. Do not
communicate status through colour alone.

### Colour balance

Use approximately 60--70% neutral surfaces, 15--20%
typography/borders/dark structure, and 10--15% brand and semantic
colours. Indigo is the recognisable brand colour; other accents support
it rather than compete with it.

## 3. Typography

-   UI and body: **Inter**
-   Use Inter for headings too, with weight and size creating hierarchy.
-   Avoid decorative display fonts in data-heavy screens.

  Element                 Size     Weight
  ----------------- ---------- ----------
  Page title          28--32px   600--700
  Section heading     20--24px        600
  Card heading        15--17px        600
  Body                14--16px        400
  Navigation          13--14px   500--600
  Metadata            12--13px   400--500
  Button              13--14px        600
  Table header        12--13px        600

Use sentence case for headings and navigation. Keep labels concise.

## 4. Layout and spacing

Use a 4px base scale and an 8px primary rhythm.

  Token          Value
  ------------ -------
  `space-1`        4px
  `space-2`        8px
  `space-3`       12px
  `space-4`       16px
  `space-5`       20px
  `space-6`       24px
  `space-8`       32px
  `space-10`      40px
  `space-12`      48px
  `space-16`      64px

-   Desktop sidebar: 240--256px expanded; 72--80px collapsed.
-   Desktop content padding: 28--32px.
-   Tablet content padding: 20--24px.
-   Mobile content padding: 16px.
-   Standard card gap: 16--20px.
-   Keep forms at a readable maximum width.
-   Use consistent page headers with title, description and primary
    action.
-   Prevent horizontal overflow at all breakpoints.

## 5. Shape, borders and elevation

  Element   Guidance
  --------- -----------------------------------------
  Cards     12--16px radius
  Dialogs   14--18px radius
  Buttons   8--10px radius
  Inputs    8--10px radius
  Badges    6--8px radius; pills only where useful
  Borders   1px solid `--color-border`
  Shadows   Subtle and limited to elevated surfaces

Suggested shadow: `0 3px 14px rgba(50, 51, 56, 0.06)`. Use surface
contrast and borders as the primary grouping tools.

## 6. Navigation and application shell

### Sidebar

-   Use `#292A36` as the sidebar background.
-   Use near-white primary labels and muted grey-lavender inactive
    icons.
-   Use indigo for active navigation, with a subtle tinted surface or
    slim indicator.
-   Keep existing navigation labels, routes and information
    architecture.

### Header

-   White or near-white surface.
-   Show page context, global search, notifications and account
    controls.
-   Keep it compact and avoid duplicate controls.

### Mobile

-   Compact header and accessible navigation drawer.
-   Search overlay must be easy to open and dismiss.
-   Keep primary actions reachable and touch targets around 44px.

## 7. Component guidance

### Buttons

-   Primary: indigo background with white text; hover `#4F4FE0`.
-   Secondary: white/transparent background, ink text and neutral
    border.
-   Tertiary: text button with clear hover state.
-   Destructive: accessible red with confirmation for irreversible
    actions.
-   Include visible focus, disabled, loading and pressed states. Do not
    make every button primary.

### Cards

-   White surface, subtle border, 12--16px radius and 16--24px padding.
-   Use coloured icon containers or small accent bars rather than fully
    saturated card backgrounds.
-   Reserve tinted cards for meaningful highlights or warnings.

### Forms

-   Persistent labels, required-field indicators, visible focus rings
    and concise inline validation.
-   Distinguish disabled, error and success states with text/icons as
    well as colour.
-   Never use placeholder text as the only label.

### Tables

-   White surface, restrained row separators, clear column labels and
    subtle hover/selected states.
-   Use semantic status badges.
-   Preserve search, filters, sorting, pagination and bulk-selection
    behaviour.
-   On mobile, use stacked records or deliberate horizontal scrolling.

### Badges and notifications

-   Soft semantic backgrounds and compact labels.
-   Include icons where useful.
-   Show unread state, notification text, actor and time clearly.
-   Avoid saturated fills for every badge.

### Tabs and filters

-   Neutral default state; indigo text and subtle indigo surface for
    selected state.
-   Preserve keyboard navigation and visible focus.

## 8. ClientFlow screen-specific guidance

### Dashboard

-   Clear title and concise supporting description.
-   Keep existing dashboard metrics and real data.
-   Give metric cards coordinated accent colours; prefer coloured icon
    containers or small top-edge accents.
-   Use indigo as the main chart series and purple, blue, green, coral
    and yellow for supporting series.
-   Keep chart gridlines and labels neutral.
-   Preserve follow-ups, tasks, upcoming deadlines, overdue work, recent
    activity and quick links.
-   Do not turn every panel into a brightly coloured block.

### Clients

-   Keep the client directory table as the primary view.
-   Use muted colourful industry and status badges.
-   Make company name and primary contact easy to scan.
-   Preserve search, filters, sorting, pagination, archive and restore.

### Enquiries

-   Make status and next action easy to scan.
-   Use semantic status colours consistently.
-   Visually distinguish converted enquiries without hiding history.
-   Preserve assignment, conversion actions and permissions.

### Follow-ups and communications

-   Use a clear chronological activity layout.
-   Distinguish overdue, due soon, completed and cancelled states.
-   Use small category accents for communication types.
-   Keep actor, timestamp, associations and next action readable.

### Projects and milestones

-   Use restrained project cards or practical tables/lists.
-   Make project status, manager, deadline and progress easy to scan.
-   Use indigo for progress bars and semantic colours for
    warnings/overdue states.
-   Keep milestone timelines chronological.

### Tasks

-   Use clear priority and status indicators.
-   Make assignee and due date easy to find.
-   Use the same semantic colours across task lists, project details and
    dashboard summaries.

### Documents

-   Keep previews and filenames visually neutral.
-   Use small category icons or restrained accents.
-   Make version, upload date, uploader and associated record easy to
    scan.
-   Preserve safe preview/download and version history.

### Notifications

-   Use a clear unread indicator and small semantic category icons.
-   Keep notification text, actor and time readable.

### Analytics and reports

Use this coordinated chart palette:

  Purpose      HEX
  ------------ -----------
  Primary      `#6161FF`
  Secondary    `#A25DDC`
  Tertiary     `#1ABCFE`
  Success      `#00A968`
  Attention    `#FF784B`
  Highlight    `#D6A900`
  Neutral      `#A5A7B5`
  Grid lines   `#E5E6EF`
  Labels       `#626477`

Use colours consistently for the same metric. Prefer readable legends,
direct labels and useful tooltips. Avoid 3D charts, unnecessary
gradients and decorative animation. Preserve report previews, row
selection, CSV/PDF exports, date filters and role-based data visibility.
Clearly label budgets and costs; never imply planned budgets are
confirmed revenue.

## 9. Motion and interaction

-   Typical transitions: 140--200ms.
-   Prefer subtle opacity, border, background and elevation changes.
-   Use motion to confirm interaction, not decorate the interface.
-   Avoid bounce-heavy movement and continuous animation.
-   Respect `prefers-reduced-motion`.
-   Keep keyboard focus visible.
-   Provide hover, active, selected, disabled, loading and error states.

## 10. Accessibility

-   Target WCAG 2.2 AA contrast.
-   Check text contrast on every coloured surface.
-   Do not use vivid accent colours for small text unless contrast is
    sufficient.
-   Pair status colours with text labels or icons.
-   Maintain keyboard access for menus, dialogs, tabs, tables and
    controls.
-   Use touch targets around 44px on mobile.
-   Ensure charts are understandable through labels, legends and
    summaries, not colour alone.

## 11. CSS token starter

``` css
:root {
  --color-primary: #6161FF;
  --color-primary-hover: #4F4FE0;
  --color-primary-soft: #EEEEFF;
  --color-secondary: #A25DDC;
  --color-coral: #FF784B;
  --color-pink: #FF5AC4;
  --color-yellow: #FFCB00;
  --color-green: #00A968;

  --color-canvas: #F7F8FC;
  --color-surface: #FFFFFF;
  --color-surface-muted: #F1F2F8;

  --color-ink: #323338;
  --color-text-secondary: #626477;
  --color-text-muted: #85879A;

  --color-border: #E5E6EF;
  --color-border-strong: #D2D4E2;

  --color-sidebar: #292A36;
  --color-sidebar-text: #F7F7FB;
  --color-sidebar-muted: #B8B9C8;

  --color-success: #087A4B;
  --color-success-soft: #E5F7EF;
  --color-warning: #805B00;
  --color-warning-soft: #FFF5D6;
  --color-danger: #B42335;
  --color-danger-soft: #FDECEF;
  --color-info: #1769AA;
  --color-info-soft: #EAF4FF;

  --radius-card: 14px;
  --radius-dialog: 16px;
  --radius-control: 9px;

  --shadow-subtle: 0 3px 14px rgba(50, 51, 56, 0.06);
}
```

## 12. Implementation instructions for coding agents

1.  Inspect the existing React, TypeScript, Tailwind and
    shared-component setup before changing anything.
2.  Read existing routes, page components, design tokens and component
    conventions.
3.  Centralize tokens; do not scatter raw colour values throughout
    components.
4.  Apply the system consistently to shared components first: app shell,
    sidebar, header, buttons, cards, inputs, tables, badges, dialogs and
    charts.
5.  Apply it to every existing page: dashboard, clients, enquiries,
    follow-ups, communications, projects, milestones, tasks, documents,
    notifications, analytics and reports.
6.  Preserve every route, API integration, database interaction,
    permission, validation rule and existing feature.
7.  Do not rebuild the application, change its architecture or replace
    working components unnecessarily.
8.  Do not alter backend code, Prisma schema, migrations, API contracts,
    authentication or business logic for a visual redesign.
9.  Do not add mock data or replace real API-driven figures with
    placeholders.
10. Preserve ADMIN, MANAGER and EMPLOYEE experiences and their existing
    access rules.
11. Preserve report filters, previews, row selection, CSV/PDF exports
    and financial labels.
12. Keep search, sorting, pagination, archive/restore, upload/download
    and notification behaviour working.
13. Verify desktop, tablet and mobile layouts.
14. Run existing tests, typechecks and production builds after changes.
15. Check contrast, keyboard navigation, focus states and reduced-motion
    behaviour.
16. Review all screens for consistency; do not stop after redesigning
    only the dashboard.

## Definition of done

ClientFlow should feel like a polished, colourful productivity SaaS
product: energetic but not chaotic, friendly but professional,
expressive but easy to use. Its indigo-led identity should be
recognisable across every module, while semantic colours make business
status and analytics easier to understand.

The redesign is successful only when the existing application remains
fully functional and all current workflows, permissions, data and
integrations are preserved.
