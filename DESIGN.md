# Rail Fault Desk: Design Decisions

This is the spec. Code follows it. If something here turns out wrong, change this file first, then the code.

## Stack

| Layer | Choice | Why |
|---|---|---|
| Frontend | React + Vite + TypeScript, React Router, TanStack Query v5 (`@tanstack/react-query`), Zod | Server state handled by a server-state library; routing gives URL-driven filters |
| Backend | Node 20 + Express 5 + TypeScript, Zod | Express 5 passes rejected async handlers to the error middleware, so no wrapper is needed |
| ORM | Prisma | Type-safe queries and managed migrations. Constraints Prisma can't express are added as raw SQL in the migration |
| Database | PostgreSQL 16 | Real CHECK constraints, triggers, `timestamptz`, realistic concurrency |
| Tests | Vitest + Supertest against a real Postgres test database | Concurrency guarantees come from Postgres, so the database must be real |
| Run | Docker Compose (db, backend, frontend served by nginx with `/api` proxied) | One command to start |

## Domain rules

### Roles (stub auth)
- Every API request carries `X-User-Id`. Unknown or missing → 401.
- **REPORTER**: create faults; list and view **only their own**. Another reporter's fault → **404** (don't reveal that it exists).
- **ENGINEER**: list and view all faults, change status.

### Lifecycle

| From | To | Who | Extra |
|---|---|---|---|
| OPEN | ASSIGNED | any engineer | sets `assignedTo` = actor (self-assign, matches seed history) |
| OPEN | CLOSED | any engineer | **reason required** (e.g. "duplicate of F-2001"), stored in `closeReason` and the history note |
| ASSIGNED | IN_PROGRESS | assignee only | |
| IN_PROGRESS | RESOLVED | assignee only | note optional |
| RESOLVED | CLOSED | assignee only | |
| RESOLVED | IN_PROGRESS | assignee only | **reason required** (reopen), stored in the history note |
| CLOSED | (none) | | |

- The rules live in ONE pure module: `backend/src/domain/lifecycle.ts`. It does no I/O.
- The API returns `allowedTransitions: { to, requiresReason }[]` for the current user. The frontend renders buttons from that list and never re-implements the rules.
- Known limitation (documented in the README): there is no reassign action. If the assignee is away, the fault is stuck. This would be fixed with a reassign transition or a supervisor role.

### Concurrency: optimistic locking
- `faults.version` starts at 1 and goes up by 1 on every change.
- The client sends the `version` it last saw.
- Update: `prisma.fault.updateMany({ where: { id, version }, data: { ..., version: { increment: 1 } } })`. If `count === 0`, throw `VersionConflictError`, which rolls the transaction back. Respond **409** with the current fault, history and allowedTransitions.
- The guard is the version check in the WHERE clause. Under READ COMMITTED, the second concurrent UPDATE waits for the first one's row lock, re-checks `version = 2`, finds it is now 3, and matches 0 rows.
- The service also compares the version in JavaScript right after reading the fault, before the lifecycle rules. This is only a fast path: a stale client gets 409 instead of a misleading 422 (e.g. NOT_ASSIGNEE because someone else now owns the fault). It cannot stop two requests that read at the same moment; only the WHERE clause does that.

### History
- `version` on a history row = the fault's version after that change. Invariant: **fault.version = number of history rows**. Creation is history row 1 (`fromStatus` NULL, `toStatus` OPEN).
- Append-only: a database trigger rejects UPDATE, DELETE and TRUNCATE on `fault_history`. `@@unique([faultId, version])` is a second guard.
- The status change and its history insert run in one `prisma.$transaction(async (tx) => ...)`. Inside it, always use `tx`, never `prisma`.

## Database schema (`backend/prisma/schema.prisma`)

```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

model Station {
  code   String  @id
  name   String
  assets Asset[]

  @@map("stations")
}

model Asset {
  id          String  @id
  type        String
  stationCode String  @map("station_code")
  description String
  station     Station @relation(fields: [stationCode], references: [code])
  faults      Fault[]

  @@unique([id, stationCode])
  @@map("assets")
}

model User {
  id       String         @id
  name     String
  role     String
  reported Fault[]        @relation("reporter")
  assigned Fault[]        @relation("assignee")
  actions  FaultHistory[]

  @@map("users")
}

model Fault {
  id          String         @id @default(dbgenerated("('F-'::text || nextval('fault_no'::regclass))"))
  seq         Int            @unique @default(autoincrement())
  assetId     String         @map("asset_id")
  stationCode String         @map("station_code")
  reportedBy  String         @map("reported_by")
  assignedTo  String?        @map("assigned_to")
  severity    String
  status      String         @default("OPEN")
  description String
  closeReason String?        @map("close_reason")
  createdAt   DateTime       @default(now()) @map("created_at") @db.Timestamptz(3)
  updatedAt   DateTime       @default(now()) @map("updated_at") @db.Timestamptz(3)
  version     Int            @default(1)
  asset       Asset          @relation(fields: [assetId, stationCode], references: [id, stationCode])
  reporter    User           @relation("reporter", fields: [reportedBy], references: [id])
  assignee    User?          @relation("assignee", fields: [assignedTo], references: [id])
  history     FaultHistory[]

  @@index([createdAt(sort: Desc), seq(sort: Desc)])
  @@index([status, createdAt(sort: Desc), seq(sort: Desc)])
  @@index([stationCode, createdAt(sort: Desc), seq(sort: Desc)])
  @@index([reportedBy, createdAt(sort: Desc), seq(sort: Desc)])
  @@map("faults")
}

model FaultHistory {
  id         Int      @id @default(autoincrement())
  faultId    String   @map("fault_id")
  version    Int
  fromStatus String?  @map("from_status")
  toStatus   String   @map("to_status")
  actorId    String   @map("actor_id")
  note       String   @default("")
  at         DateTime @default(now()) @db.Timestamptz(3)
  fault      Fault    @relation(fields: [faultId], references: [id])
  actor      User     @relation(fields: [actorId], references: [id])

  @@unique([faultId, version])
  @@map("fault_history")
}
```

### Raw SQL added by hand to the first migration
`CREATE SEQUENCE` goes **before** `CREATE TABLE "faults"`. Everything else goes at the end.

```sql
CREATE SEQUENCE IF NOT EXISTS fault_no START 2013;

ALTER TABLE assets ADD CONSTRAINT asset_type_valid CHECK (type IN
  ('LIFT','ESCALATOR','PLATFORM_SCREEN_DOOR','TICKET_GATE','POINT_MACHINE',
   'TRACK_CIRCUIT','CCTV','TRACTION_POWER','PUBLIC_ADDRESS'));
ALTER TABLE users  ADD CONSTRAINT role_valid     CHECK (role IN ('REPORTER','ENGINEER'));
ALTER TABLE faults ADD CONSTRAINT severity_valid CHECK (severity IN ('LOW','MEDIUM','HIGH','CRITICAL'));
ALTER TABLE faults ADD CONSTRAINT status_valid   CHECK (status IN ('OPEN','ASSIGNED','IN_PROGRESS','RESOLVED','CLOSED'));
ALTER TABLE faults ADD CONSTRAINT assignee_or_reason
  CHECK (status = 'OPEN' OR assigned_to IS NOT NULL OR close_reason IS NOT NULL);
ALTER TABLE faults ADD CONSTRAINT description_len
  CHECK (length(btrim(description)) BETWEEN 10 AND 2000);
ALTER TABLE faults ADD CONSTRAINT version_positive CHECK (version >= 1);

CREATE FUNCTION history_append_only() RETURNS trigger LANGUAGE plpgsql AS
$$ BEGIN RAISE EXCEPTION 'fault_history is append-only'; END $$;
CREATE TRIGGER no_update_delete BEFORE UPDATE OR DELETE ON fault_history
  FOR EACH ROW EXECUTE FUNCTION history_append_only();
CREATE TRIGGER no_truncate BEFORE TRUNCATE ON fault_history
  FOR EACH STATEMENT EXECUTE FUNCTION history_append_only();
```

### Why these choices
- **Strings with CHECK constraints instead of Postgres enums**: adding a status (e.g. ON_HOLD) is a one-line constraint change. Altering an enum type is awkward.
- **`stationCode` copied onto faults, with a composite FK to `assets(id, station_code)`**: the station filter needs no join and gets its own index, and the FK means it can never disagree with the asset.
- **`seq`** gives a stable tie-breaker for "newest first" paging. Text ids like `F-2013` don't sort numerically.
- **Indexes**: each one covers a list query and ends in `created_at DESC, seq DESC`, so Postgres reads rows in page order and stops at the limit. No severity-only index: it has only 4 values, so it narrows too little; Postgres filters severity on rows found through the other indexes. With 12 rows Postgres scans the whole table anyway; the indexes are for scale.
- **Not enforced in the database**: "the assignee must be an ENGINEER". That is checked in the lifecycle module.
- **Required relations default to Restrict on delete**, so a fault with history can't be deleted.

## Seed loading (`backend/prisma/seed.ts`, reading `backend/prisma/seed.json`)
1. **Shift the dates**: the seed dates are in Jan 2027, so new reports would sort below every seeded fault. Add `offset = (now − 1h) − max(createdAt)` to every `createdAt` and history `at`, keeping the gaps between them. Documented in the README.
2. **Fill F-2009's missing `assignedTo`** from its history (`u-eng-01`). Otherwise the `assignee_or_reason` constraint rejects the row.
3. **Add a creation history row** (version 1, `fromStatus` null, `toStatus` OPEN, actor = reporter, at = createdAt) to every fault. The seed's history entries then become versions 2..n. Check that the result equals the seed's `version`.
4. Copy `stationCode` from the asset.
5. Insert seeded faults with their explicit ids (`F-2001`…). The sequence starts at 2013.
6. Idempotent: if stations already exist, skip.

Data observations for the README: F-2001/F-2002 duplicates, F-2004 smoke report marked LOW, F-2008 vague and possibly the wrong asset, F-2012 "passenger trapped", the 2027 dates, F-2009's missing assignee.

## API

Base `/api`. Errors are RFC 7807 `application/problem+json`: `{ type, title, status, detail, code, errors? }`.

| Method | Path | Notes |
|---|---|---|
| GET | `/me` | current user |
| GET | `/stations`, `/assets` | for filters and the form |
| GET | `/faults?status=&severity=&station=&page=1&pageSize=20` | → `{ items, page, pageSize, total }`. Reporters are forced to `reportedBy = me`. pageSize max 100. Sort `createdAt desc, seq desc` |
| POST | `/faults` | `{ assetId, description, severity }` → 201 `FaultDetail` |
| GET | `/faults/:id` | → `FaultDetail = { fault, history[], allowedTransitions[] }` |
| POST | `/faults/:id/transitions` | `{ to, version, note?, reason? }` → 200 `FaultDetail` |

| Status | `code` | When |
|---|---|---|
| 400 | `VALIDATION_FAILED` | Zod failure; `errors: [{ path, message }]` |
| 401 | `UNAUTHENTICATED` | missing or unknown `X-User-Id` |
| 403 | `FORBIDDEN` | role can't do this (e.g. a reporter changing status) |
| 404 | `NOT_FOUND` | doesn't exist **or** not visible to this user |
| 409 | `VERSION_CONFLICT` | version mismatch; body includes `current: FaultDetail` |
| 422 | `INVALID_TRANSITION` / `REASON_REQUIRED` / `NOT_ASSIGNEE` | lifecycle rule broken |

Why `POST /transitions` instead of `PATCH { status }`: a status change is an action with rules and a side effect (the history row), not a field edit. Why `version` in the body instead of `If-Match`: simpler to demo. `ETag` + `If-Match` → 412 is the HTTP-standard alternative.

## Backend layout
```
backend/src/
  app.ts                 createApp(): express app (no listen), used by tests
  server.ts              listen
  config.ts              env parsing with Zod
  db.ts                  PrismaClient singleton (query logging when LOG_SQL=true)
  auth/stubAuth.ts       X-User-Id → req.user
  errors/                AppError classes, problem+json error middleware
  domain/lifecycle.ts    pure rules: canTransition, allowedTransitions
  faults/
    faults.schemas.ts    Zod request schemas
    faults.service.ts    business logic + transactions (uses lifecycle)
    faults.routes.ts     HTTP only: parse → call service → respond
```
Routes contain no business rules. The service contains no HTTP.

## Frontend state
- **Server data** (faults, history, assets, stations, me): TanStack Query. Keys `['faults', filters]`, `['fault', id]`, `['assets']`, `['stations']`.
- **Filters and page**: URL search params are the only source of truth; the query key is built from them.
- **Form**: local state + Zod. Server field errors are mapped back onto the fields.
- **Current stub user**: a small React context, saved in localStorage, sent as `X-User-Id`. **Switching user calls `queryClient.clear()`** so one user's cached data never shows for another.
- **Conflict (409)**: `setQueryData(['fault', id], body.current)` plus a banner saying who changed it and to what. No automatic retry.
- Lists use `placeholderData: keepPreviousData` so paging doesn't flash empty.
- No Redux or Zustand: there is no app-wide browser-only state.

## Tests (minimum)
- `lifecycle.test.ts`: table-driven; every (from, to) pair plus role, assignee and reason rules.
- `transitions.api.test.ts`: happy path writes a history row; invalid transition → 422; reporter → 403.
- `concurrency.test.ts`: two parallel transitions with the same version → exactly one 200 and one 409, and exactly one new history row.
- `history.test.ts`: UPDATE or DELETE on `fault_history` throws.
- `roles.test.ts`: a reporter's list contains only their own faults; another reporter's fault → 404.
- `validation.test.ts`: bad body → 400 with field errors.

Test database: `faultdesk_test`. Global setup runs `prisma migrate reset --force` once, then seeds. **Never clean up with TRUNCATE** (the trigger blocks it, which is the point). Each test creates its own faults. `fileParallelism: false`.
