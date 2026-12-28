# ClientFlow deployment guide

This guide covers running ClientFlow in production on a single Linux host with nginx,
PostgreSQL and the local document storage driver.

## Prerequisites

- Node.js 20+ (tested on 22) and npm 9+
- PostgreSQL 17 (local service or Docker)
- A reverse proxy for HTTPS (nginx example below)
- Disk space for PostgreSQL and `DOCUMENT_STORAGE_DIR`

## 1. Build

```bash
npm ci
npm run typecheck
npm run build          # server -> server/dist, client -> client/dist
```

For production, install only runtime dependencies where practical
(`npm ci --omit=dev --workspace server --include-workspace-root` plus the built assets;
the exact workspace install depends on whether you build on the server).

## 2. Environment

Create `server/.env` from `.env.example`. Reference:

| Variable | Production guidance |
| --- | --- |
| `NODE_ENV` | `production` |
| `HOST` | `127.0.0.1` when nginx is on the same host; `0.0.0.0` only in a container or with a firewall |
| `PORT` | API port, default `4000` |
| `DATABASE_URL` | PostgreSQL URL with a strong password; use `?schema=public` |
| `JWT_ACCESS_SECRET` | 32+ random characters (for example `openssl rand -base64 48`) |
| `JWT_REFRESH_SECRET` | 32+ random characters and different from the access secret; the server refuses to start if they match in production |
| `ACCESS_TOKEN_TTL_SECONDS` | Default `900` (15 minutes) |
| `REFRESH_TOKEN_TTL_DAYS` | Default `7` |
| `CLIENT_ORIGIN` | Public HTTPS origin(s) of the UI, comma separated. No trailing slash. Example: `https://clientflow.example.com` |
| `TRUST_PROXY` | `1` behind one nginx hop. Keep `false` if the API is exposed directly |
| `REQUEST_LOGGING` | `true` (default) for JSON access logs; `false` to disable |
| `DOCUMENT_STORAGE_DIR` | Persistent private folder for uploaded files. Use an absolute path outside the release folder if deployments replace the folder, for example `/var/lib/clientflow/documents` |
| `MAX_UPLOAD_MB` | Max file size in MB, default `25` (1-200) |
| `REMINDER_ENABLED` | `true` to run reminders in the API process, or `false` when using cron on one host |
| `REMINDER_INTERVAL_SECONDS` | Default `60` (minimum 10) |
| `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Seed admin account; change the password after seeding |

Never commit `server/.env`. Restrict its permissions (`chmod 600 server/.env`).

## 3. Database

```bash
cd server
npx prisma migrate deploy
npx prisma generate
npm run seed          # only if the admin account does not exist yet
```

Run `seed` once for a new installation with a strong `ADMIN_PASSWORD`. Later sign in as
admin and change the password from the profile page.

## 4. Run the API

```bash
cd server
npm start             # node dist/index.js
```

The API listens on `HOST:PORT` and logs `ClientFlow API is running on ...`.
Health check: `curl http://127.0.0.1:4000/api/health` must return `status: "ok"` and
`database: "up"`.

Example systemd unit (`/etc/systemd/system/clientflow-api.service`):

```ini
[Unit]
Description=ClientFlow API
After=network.target postgresql.service

[Service]
Type=simple
User=clientflow
WorkingDirectory=/opt/clientflow/server
EnvironmentFile=/opt/clientflow/server/.env
ExecStart=/usr/bin/node dist/index.js
Restart=on-failure
RestartSec=3
# Limit write access to the storage folder
ReadWritePaths=/var/lib/clientflow/documents

[Install]
WantedBy=multi-user.target
```

`SIGTERM`/`SIGINT` stop the reminder timer and close the HTTP server before exiting.

## 5. Serve the UI and reverse proxy with nginx

The client is a static bundle in `client/dist`. Copy it to a web root or serve directly
from the deployment folder. SPA routes need a fallback to `index.html`, and `/api` goes to
the API.

```nginx
server {
    listen 443 ssl;
    http2 on;
    server_name clientflow.example.com;

    ssl_certificate     /etc/letsencrypt/live/clientflow.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/clientflow.example.com/privkey.pem;

    root /opt/clientflow/client/dist;
    index index.html;

    # Uploads up to MAX_UPLOAD_MB; keep this at or slightly above the server limit.
    client_max_body_size 30m;

    add_header X-Content-Type-Options nosniff always;
    add_header X-Frame-Options SAMEORIGIN always;
    add_header Referrer-Policy strict-origin-when-cross-origin always;

    location /api/ {
        proxy_pass http://127.0.0.1:4000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    # Do not cache the HTML shell
    location = /index.html {
        add_header Cache-Control "no-store";
    }

    # Long-term cache for hashed assets from Vite
    location /assets/ {
        expires 1y;
        add_header Cache-Control "public, immutable";
    }

    location / {
        try_files $uri $uri/ /index.html;
    }
}

server {
    listen 80;
    server_name clientflow.example.com;
    return 301 https://$host$request_uri;
}
```

Set `CLIENT_ORIGIN=https://clientflow.example.com` and `TRUST_PROXY=1`.
HTTPS is required for the `Secure` refresh cookie to work in production. The API and the
UI must be reachable under the same host as configured in `CLIENT_ORIGIN`.

## 6. Document storage

- `DOCUMENT_STORAGE_DIR` is resolved relative to `server/` unless absolute. Use a
  persistent absolute path owned by the API user with `0700` directory permissions.
- Files are never served directly by nginx or Express; downloads go through authenticated
  API routes that apply access control.
- Back up the folder together with the database (see below). Database rows store document
  metadata and version records; files are keyed by UUID and not referenced by any public
  URL.
- Moving to private object storage later only needs a new `StorageService` driver
  (`server/src/services/storage.ts`); the documents module does not change.

## 7. Reminder worker

Two options:

1. **In-process scheduler (default):** keep `REMINDER_ENABLED=true`. The API runs reminders
   at startup and every `REMINDER_INTERVAL_SECONDS`.
2. **Cron/systemd timer on one host:** set `REMINDER_ENABLED=false` on all API instances and
   schedule the CLI once per interval:

```cron
* * * * * cd /opt/clientflow/server && REMINDER_ENABLED=false /usr/bin/npx tsx src/scripts/runReminders.ts >> /var/log/clientflow-reminders.log 2>&1
```

Both paths use the `job_locks` row `reminders` with a 10-minute lease, so even if several
API instances run the scheduler or cron overlaps, only one run executes at a time. The
lock is released after each run. A crashed worker holds the lock until the lease expires.

## 8. Backups, restore and upgrades

- Database: `pg_dump --format=custom` on a schedule; keep several daily copies off the host.
- Documents: archive `DOCUMENT_STORAGE_DIR` on the same schedule. Database and files must be
  restored as a matching pair.
- Restore procedure: see `docs/DATABASE.md`.
- Upgrade: back up, deploy new code, run `npm ci`, `npm run build`,
  `cd server && npx prisma migrate deploy`, restart the API, then reload nginx if the web
  assets changed.
- Verify after each deploy: `/api/health`, sign in, open Dashboard, Analytics, Reports and
  a document download.

## 9. Logging and monitoring

- Request logs are JSON lines on stdout (`msg: "http_request"`, `level`, `method`, `path`,
  `status`, `durationMs`, `userId`). Collect them with journald, Docker logs or your log
  agent. Query strings, bodies, cookies and tokens are not logged.
- Application errors are logged to stderr by the API process.
- Health endpoint for uptime checks: `GET /api/health` (200 healthy, 503 when the database
  is down). Point the monitor at `http://127.0.0.1:4000/api/health` from the host or at
  the public HTTPS `/api/health`.
- Monitor disk space for PostgreSQL and `DOCUMENT_STORAGE_DIR`.

## 10. Security checklist for production

- [ ] `NODE_ENV=production`; access and refresh JWT secrets are random, different and not
      in version control.
- [ ] Database password is strong; PostgreSQL is not publicly reachable.
- [ ] `HOST=127.0.0.1` with nginx in front; HTTPS certificate valid and HTTP redirects.
- [ ] `TRUST_PROXY=1` and nginx overwrites `X-Forwarded-For` as shown.
- [ ] `CLIENT_ORIGIN` lists only the real public origin(s).
- [ ] `server/.env` permissions are `600`, owned by the service user.
- [ ] Default seed admin password changed; no test users left active.
- [ ] `DOCUMENT_STORAGE_DIR` is persistent, private and backed up.
- [ ] Backups tested by restoring into a separate database.
- [ ] `npm audit --omit=dev` reviewed; see `docs/SECURITY.md` for known transitive items.

## Known limitations

- Single-node guidance only: rate limiter counters are in memory per instance, and the
  upload storage driver is local disk. Multiple API instances share the database (and the
  reminder job lock works across instances), but uploaded files need shared storage (for
  example a mounted volume) and rate limits apply per instance.
- No built-in TLS termination or process manager; use nginx/systemd, Docker or a platform
  ingress.
- No automated database migration rollback; restore from backup if a deploy must be undone.
- The PDF export uses standard fonts and the `INR` currency code instead of the rupee
  glyph.
- There is no email/SMS reminder delivery, so reminders appear only in the app.
