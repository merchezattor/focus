# Deployment

Focus self-hosts as three containers on one host: PostgreSQL, the Hono API, and
Caddy serving the React SPA. Everything is built from source in this repo — there
is no registry image and no PaaS involved.

Our own instance is deployed by Komodo: see [Our instance](#our-instance-komodo). The
other sections cover running Focus with plain Docker Compose, and how it works.

## Our instance (Komodo)

Komodo clones `main` and runs `docker-compose.yml` as the stack and Compose project
`focus`. [ADR 0005](adr/0005-deploy-through-komodo.md) records why.

| What | Where |
|---|---|
| Secrets | Komodo Variables `FOCUS_POSTGRES_PASSWORD` and `FOCUS_BETTER_AUTH_SECRET`; only a Komodo admin can change them |
| Settings | The stack's environment in Komodo |
| Data | Named volume `focus_pgdata` |
| Backups | `~/backups/focus/focus-<UTC time>.dump` plus `.sha256`, on the same disk |

To update, merge to `main`, then run this on the host from any checkout:

```bash
pnpm komodo:deploy
```

It dumps the database, asks Komodo to build and deploy, and waits for the result. It
uses the Komodo key in `~/.config/komodo/agent-claude.env`; set `KOMODO_ENV_FILE` for
another. A deploy started in Komodo itself takes no dump, so run `pnpm db:backup`
first when the change has a migration.

To roll back:

1. If the update ran a migration, stop `web` and `api` in Komodo and restore the dump
   taken before it. Never run older code against a newer schema.

   ```bash
   docker exec -i focus-db-1 pg_restore -U focus -d focus --clean --if-exists --single-transaction < <file>.dump
   ```

2. In Komodo, set the stack's commit to the previous one and deploy. Clear it once
   `main` is fixed.

On that host:

- Do not run `docker compose up`, `down` or `stop` in a checkout. It acts on the
  deployed project.
- Do not delete the volume `focus_pgdata`, or destroy the stack with its volumes.
- Keep `auto_pull` off in the stack, or a deploy can replace the Postgres image and
  restart the database.

## Architecture

```
client ──> reverse proxy (TLS) ──> 127.0.0.1:3077 ──> web (Caddy)
                                                       ├── /api/*  ──> api (Hono :3001)
                                                       └── /*      ──> SPA static files
                                                                          │
                                                                    db (Postgres :5432,
                                                                     compose network only)
```

The SPA and the API share a **single origin**. That is the whole point of putting
Caddy in front: the better-auth session cookie stays first-party, so the frontend
needs no CORS, no API base URL, and no build-time public env var.

`Dockerfile` is multi-stage with two runtime targets, both built by compose:

| Target | Base | Contents |
|---|---|---|
| `api` | `node:24-slim` | tsup-bundled Hono server + the `drizzle/` SQL migrations |
| `web` | `caddy:2-alpine` | `Caddyfile` + the built SPA in `/srv/web` |

`@focus/core` ships as TypeScript source and is bundled into the API by tsup
(`noExternal`), so the API image carries no `node_modules` at all.

**Building with `--target` is required.** A plain `docker build .` with no target
produces the *last* stage — a Caddy image with no application in it.

### Production dependency versions must be exact

The `api` target's final `node_modules` comes from `pnpm --prod deploy --legacy`,
not from `pnpm-lock.yaml`. That step resolves fresh against the npm registry on
every build — it explicitly does not read or write the lockfile — so a `^`/`~`
range on a runtime dependency of `apps/api` or `packages/core` can silently
float to a new version on a later rebuild, with no code change to review.

This already happened once: an unpinned `better-auth` range floated to a
version whose Drizzle schema required a DB column ours didn't have, and broke
sign-up/sign-in in production for over a week before anyone noticed.

**Every runtime dependency in `apps/api/package.json` and
`packages/core/package.json` must be an exact version, not a range** (`pnpm.overrides`
in the root `package.json` pins the same set as defense in depth). If you add a
new one, pin it exactly and re-run `pnpm install` to update the lockfile —
don't rely on `^`/`~` for anything that ends up in the API's production image.

### Migrations

The API image sets `RUN_MIGRATIONS=true`, so `apps/api/src/index.ts` calls
`runMigrations()` (`apps/api/src/migrate.ts`) before the server starts, applying
everything in `MIGRATIONS_DIR` (`/app/drizzle`). Compose gates `api` on the
database healthcheck and `web` on the API healthcheck, so a cold `up` orders
itself: db ready → migrations → API listening → Caddy accepting traffic.

Local development migrates separately with `pnpm db:migrate`.

## Deploying

```bash
# 1. Secrets (compose loads .env automatically)
cp .env.docker.example .env
chmod 600 .env
```

Set at minimum:

- `POSTGRES_PASSWORD` — **must be URL-safe**; it is interpolated verbatim into
  `DATABASE_URL`, so `@ / : # ?` break it. Use `openssl rand -hex 32`.
- `BETTER_AUTH_SECRET` — `openssl rand -base64 32`.
- `BETTER_AUTH_BASE_URL` — the origin users actually reach. An `https://` value
  turns on `Secure` cookies automatically; an `http://` one leaves them off so
  plain-LAN access still works.
- `APP_PORT` / `APP_BIND` — host port and interface. Keep the bind on loopback.
- `CGROUP_PARENT` — optional systemd slice that caps what the stack may use.
- `FOCUS_TIMEZONE` — optional IANA timezone (default `Asia/Bangkok`) that decides
  what "today" is for MCP agents: the future-date check on Check-ins, the date a
  status change freezes a Habit on, and the date Streaks are counted to. The web
  app sends its own local date and ignores it. An invalid name fails the MCP call
  with a clear error. On our instance, set it in the stack's environment in Komodo.

```bash
# 2. Build and start
docker compose up --build -d

# 3. Watch the first boot apply migrations
docker compose logs -f api
```

## Verifying

```bash
docker compose ps                                   # all three healthy
curl -fsS http://127.0.0.1:3077/api/health          # {"status":"ok"}
curl -fsS http://127.0.0.1:3077/ | head             # SPA HTML
ss -lntH | grep 3077                                # bound to 127.0.0.1 only
docker compose exec db psql -U focus -d focus -c '\dt'
```

Then open the app, register the first account, and create a task. A session that
survives a reload confirms `BETTER_AUTH_BASE_URL`, the cookie's `Secure` flag,
and `trustedOrigins` all agree.

## Remote access

Publish through a TLS-terminating reverse proxy rather than widening `APP_BIND`.
With Tailscale, a tailnet-only service needs no certificate management:

```bash
tailscale serve --service=svc:focus --https=443 http://127.0.0.1:3077
```

Then set `BETTER_AUTH_BASE_URL=https://focus.<your-tailnet>.ts.net` and recreate
the API container so it picks the value up.

## Updating

```bash
git pull
docker compose up --build -d
```

Pending migrations apply on API start. Before an update that changes the schema,
snapshot the database — `pgdata` is the only copy:

```bash
docker compose exec -T db pg_dump -U focus focus | gzip > focus-$(date +%F).sql.gz
```

Restoring: `gunzip -c focus-YYYY-MM-DD.sql.gz | docker compose exec -T db psql -U focus -d focus`.

## Operational notes

- `docker compose down` stops the stack and keeps the data. **Never `down -v`** —
  that deletes the `pgdata` volume.
- Only `web` publishes a host port. The API is reachable only through Caddy, and
  the database only from the API.
- Google OAuth is optional: leave `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`
  blank and the provider is not registered, leaving email + password.
- Container logs are capped at 3 × 10 MB per service.

## Troubleshooting

| Symptom | Cause |
|---|---|
| API restart-loops on `DATABASE_URL is not set` or an auth failure | `POSTGRES_PASSWORD` contains a URL-reserved character, or was changed after the volume was initialized |
| Logged out on every reload | `BETTER_AUTH_BASE_URL` scheme/host doesn't match the URL in the browser |
| `bind: address already in use` | `APP_PORT` is taken; pick another |
| SPA loads but every request 502s | API unhealthy — check `docker compose logs api` for a failed migration |
| Deep links 404 | Caddy's `try_files` fallback in `Caddyfile` was modified |
| Sign-up/sign-in breaks after a rebuild with no related code change | A `^`/`~`-ranged runtime dependency in `apps/api` or `packages/core` floated to a new version via `pnpm deploy --legacy` (see [Production dependency versions must be exact](#production-dependency-versions-must-be-exact)) — pin it to an exact version and rebuild |
