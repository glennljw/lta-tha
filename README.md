# Rail Fault Desk

Station staff report faults on rail assets. Maintenance engineers pick them up and move them through a fixed lifecycle. Every status change is recorded, and two people editing the same fault cannot silently overwrite each other.

## 1. Quick start

You need Docker with Compose.

```bash
cp .env.example .env
docker compose up --build
```

- App: http://localhost:8080
- Health check: http://localhost:8080/api/health

On start, the backend applies the migrations and loads the seed data. Loading is skipped if the data is already there.

If port 5432 is already in use on your machine, change `DB_PORT` in `.env`, and the port in `DATABASE_URL` and `TEST_DATABASE_URL` to match.

### Switching user

Authentication is a stub. Pick a user from the **Acting as** menu in the header; the app sends that user's id as `X-User-Id` on every request.

To act as two users at once, open two tabs and pick a different user in each. Each tab keeps its own user; a new tab starts as the user picked last.

| User | Id | Role |
|---|---|---|
| Aisha | `u-rep-01` | Reporter |
| Daniel | `u-rep-02` | Reporter |
| Priya (default) | `u-eng-01` | Engineer |
| Marcus | `u-eng-02` | Engineer |

### Running the tests

The tests use a real Postgres database, `faultdesk_test`, which the `db` container creates the first time it starts. You need Node 20.6 or later.

```bash
docker compose up -d db
cd backend
npm ci
npm test
npm run typecheck
```

## 2. Stack and why

| Layer | Choice | Why |
|---|---|---|
| Frontend | React, Vite, TypeScript, React Router | Three screens need routing and little else. Vite keeps the setup small |
| Server data | TanStack Query v5 | Nearly all of the frontend's state is server data. It handles caching, loading and error states, and refetching |
| Backend | Node 20, Express 5, TypeScript | Express 5 sends errors from async handlers to the error middleware, so every route fails in the same way |
| Validation | Zod, in both apps | One schema gives both the runtime check and the TypeScript type |
| ORM | Prisma | Typed queries and versioned migrations |
| Database | PostgreSQL 16 | CHECK constraints, triggers and row locks do real work in this design |
| Run | Docker Compose | One command starts everything |

**Trade-off:** Prisma's schema can't express CHECK constraints or triggers, so I added them to the migration as raw SQL. `schema.prisma` alone doesn't describe the whole database; the migration does.

## 3. Database schema and why

```mermaid
erDiagram
  stations ||--o{ assets : has
  assets ||--o{ faults : "has (id + station_code)"
  users ||--o{ faults : reports
  users |o--o{ faults : "is assigned"
  faults ||--|{ fault_history : records
  users ||--o{ fault_history : "acts in"
```

**Links.** A fault points to an asset, and an asset belongs to one station. I also copy `station_code` onto the fault, so filtering by station needs no join. Copied data can drift, so the foreign key covers both columns: `(asset_id, station_code)` must match a real pair in `assets`.

**Constraints.** The API validates input, but the database is the last line of defence:

- CHECK constraints on severity, status, role and asset type. I chose these over Postgres enums because changing the allowed values is a small constraint change.
- A fault that isn't OPEN must have an assignee or a close reason.
- A description must be 10 to 2,000 characters after trimming spaces.

"The assignee must be an engineer" is not enforced by the database. The lifecycle module covers it, because only engineers can assign a fault, and only to themselves.

**History is only ever added to.** Triggers on `fault_history` reject UPDATE, DELETE and TRUNCATE, so a bug in the application can't rewrite the past. A database owner could still drop the trigger; production would also use a restricted database role. Each row has the fault's version after the change, and `(fault_id, version)` is unique. A fault's version therefore always equals its number of history rows.

**Indexes.** Each index serves one way of opening the list, and ends in `created_at DESC, seq DESC` to match the sort order. Postgres can read rows already sorted and stop after one page.

| Index starts with | Serves |
|---|---|
| `created_at, seq` | The unfiltered list |
| `status` | The status filter |
| `station_code` | The station filter |
| `reported_by` | A reporter's own list |

`seq` breaks ties when two faults have the same timestamp. Severity has no index: with only four values it narrows little, so Postgres filters it while reading another index. With 12 seeded faults none of this affects speed. I checked the plans with 100,000 generated rows, and each of these lists used its index.

**Known cost:** paging uses OFFSET and an exact total. Both slow down on very large tables. Cursor paging would fix the first, at the cost of "Page 2 of 7".

## 4. Lifecycle and roles

The rules are one table, `TRANSITIONS`, in `backend/src/domain/lifecycle.ts`. It is pure code with no database or HTTP, so every combination is easy to test.

| From | To | Who | Reason needed |
|---|---|---|---|
| OPEN | ASSIGNED | Any engineer, who becomes the assignee | No |
| OPEN | CLOSED | Any engineer | Yes |
| ASSIGNED | IN_PROGRESS | Assignee | No |
| IN_PROGRESS | RESOLVED | Assignee | No |
| RESOLVED | CLOSED | Assignee | No |
| RESOLVED | IN_PROGRESS (reopen) | Assignee | Yes |

The API returns `allowedTransitions` with each fault, and the UI draws its buttons from that list. The rules are never repeated in the frontend, and the server checks them again on every change.

Decisions the brief left open:

- **Engineers assign faults to themselves.** This matches the seed history, where engineers take their own faults.
- **Only the assignee can move a fault on.** One person is clearly responsible. The cost is that a fault is stuck if that person is away, because there is no reassign action yet.
- **Reopening needs a reason.** It means the first fix didn't hold, and the next reader needs to know why.
- **A reporter gets 404, not 403, for someone else's fault.** A 403 would confirm that the fault exists. Trying to change the status of their own fault gives 403.

## 5. Concurrent edits

Each fault has a `version`. The client sends back the version it last saw, and the update only applies if that is still current:

```sql
UPDATE faults SET status = ..., version = version + 1 WHERE id = ... AND version = ...
```

If no row matches, someone else got there first. The transaction rolls back, and the API returns 409 with the latest fault. The UI shows that data and a message saying who changed it and to what. It doesn't retry, because the engineer should look at the new state before deciding.

There are three layers:

1. **An early check in the service** compares versions before applying the lifecycle rules. This gives a stale client a clear 409 rather than a confusing 422. It can't stop two requests that read at the same moment.
2. **The `WHERE` clause** is the real guard. Postgres makes the second UPDATE wait for the first, then re-checks the condition, so only one can match.
3. **The unique `(fault_id, version)` key** on history is a backstop. Even with a bug in the second layer, two changes can't both record the same version.

**Why not lock the row while someone edits?** An engineer may leave a page open for an hour, and real conflicts should be rare. Checking at save time needs no lock clean-up.

**Why send `version` in the body?** The HTTP standard alternative is `ETag` with `If-Match`, returning 412. A body field is simpler to validate and to demonstrate.

## 6. Frontend state

Each kind of state has one home:

| State | Where | Why |
|---|---|---|
| Faults, history, assets, stations | TanStack Query cache | It belongs to the server; the browser only holds a copy |
| Filters and page | URL | Refresh, the back button and shared links all work |
| Form input | Component state | Nothing else needs it |
| Current user | React context, saved in `localStorage` | Every request and the header need it |

- The list's cache key contains every filter, so results for different filters never mix.
- After a status change, the API's response goes straight into the cache and the lists are refetched.
- On a 409, the latest fault from the error response replaces the cached one.
- Switching user clears the whole cache, so one user's faults don't appear for another.

I didn't use Redux or Zustand. Once server data and filters have their own homes, the current user is the only shared state left.

## 7. Data observations

Things I noticed in the seed data, and what the app does about them.

| Fault | Observation | Handling |
|---|---|---|
| F-2001, F-2002 | Same lift, same reporter, 35 minutes apart: probably duplicates | Both kept. An engineer can close one with a reason such as "duplicate of F-2001" |
| F-2004 | Reports smoke and a burning smell at a traction substation, but is marked LOW | Loaded as reported. The app does not flag it |
| F-2008 | "weird noise near platform end", logged against a CCTV camera: vague, and possibly the wrong asset | Loaded as reported |
| F-2009 | CLOSED after a full repair, but `assignedTo` is missing | Filled from its own history (`u-eng-01`). The `assignee_or_reason` constraint would reject the row otherwise |
| F-2012 | A passenger was trapped, and it is marked HIGH rather than CRITICAL | Loaded as reported |
| All | Dates are in January 2027, so new reports would sort below every seeded fault | On first load, all dates move by the same amount, so the newest fault is one hour old and the gaps are unchanged |
| All | `version` is one more than the number of history entries | A creation row is added as history version 1, so `version` always equals the number of history rows |

## 8. Diagrams

### System architecture

```mermaid
flowchart LR
  browser["Browser<br/>React + TanStack Query"]

  subgraph compose["Docker Compose"]
    nginx["nginx<br/>static files, /api proxy"]

    subgraph backend["Express backend"]
      auth["stubAuth middleware<br/>X-User-Id to req.user"]
      routes["Routes<br/>parse with Zod, respond"]
      service["Service<br/>visibility, transactions"]
      lifecycle["lifecycle.ts<br/>pure rules, no I/O"]
      errors["Error middleware<br/>problem+json"]
      prisma["Prisma Client"]
    end

    db[("PostgreSQL 16<br/>constraints, append-only trigger")]
  end

  browser -->|"HTTP :8080"| nginx
  nginx -->|"/api"| auth
  auth --> routes
  auth -->|"load user"| prisma
  routes --> service
  service -->|"canTransition<br/>allowedTransitions"| lifecycle
  service --> prisma
  prisma --> db
  auth -.->|"401"| errors
  routes -.->|"400"| errors
  service -.->|"400, 403, 404, 409, 422"| errors
```

### An engineer changes a status

Priya starts work on a fault that is assigned to her and is at version 2.

```mermaid
sequenceDiagram
  actor Priya
  participant UI as React UI
  participant API as Express (auth + route)
  participant S as changeStatus (service)
  participant L as lifecycle.ts
  participant DB as Postgres

  Priya->>UI: Start work, then Confirm
  UI->>API: POST /api/faults/:id/transitions<br/>{ to: IN_PROGRESS, version: 2 }
  API->>DB: SELECT user by X-User-Id
  DB-->>API: Priya, ENGINEER
  API->>API: Parse body with Zod
  API->>S: changeStatus(user, id, body)

  rect rgba(128, 128, 128, 0.15)
    note over S,DB: One transaction
    S->>DB: BEGIN
    S->>DB: SELECT fault (only if visible to the user)
    DB-->>S: ASSIGNED, version 2
    S->>L: canTransition(fault, IN_PROGRESS, user)
    L-->>S: ok, with the matching rule
    S->>DB: UPDATE faults SET status, version = version + 1<br/>WHERE id AND version = 2
    DB-->>S: 1 row
    S->>DB: INSERT fault_history (version 3)
    S->>DB: SELECT fault and history
    DB-->>S: version 3, 3 history rows
    S->>L: allowedTransitions(fault, user)
    L-->>S: RESOLVED
    S->>DB: COMMIT
  end

  S-->>API: FaultDetail
  API-->>UI: 200 FaultDetail
  UI->>UI: Update the cached fault, invalidate lists
  UI-->>Priya: New status, history and buttons
```

### Two engineers change the same fault at once

Priya and Marcus both have the same OPEN fault on screen at version 1, and both click **Assign to me**.

```mermaid
sequenceDiagram
  actor Priya
  actor Marcus
  participant UI as Marcus's browser
  participant API as Express + service
  participant DB as Postgres

  Priya->>API: POST transitions { to: ASSIGNED, version: 1 }
  Marcus->>UI: Assign to me, then Confirm
  UI->>API: POST transitions { to: ASSIGNED, version: 1 }

  API->>DB: Priya: BEGIN, SELECT fault
  DB-->>API: OPEN, version 1
  API->>DB: Marcus: BEGIN, SELECT fault
  DB-->>API: OPEN, version 1
  note over API: Both pass the lifecycle rules

  API->>DB: Priya: UPDATE ... WHERE id AND version = 1
  DB-->>API: 1 row (row lock held)
  API->>DB: Marcus: UPDATE ... WHERE id AND version = 1
  note over DB: Marcus's UPDATE waits for the row lock
  API->>DB: Priya: INSERT fault_history (version 2), COMMIT
  API-->>Priya: 200, version 2

  note over DB: Lock released. Postgres re-checks the WHERE:<br/>version is now 2, so nothing matches
  DB-->>API: Marcus: 0 rows
  API->>DB: Marcus: ROLLBACK (no history row written)
  API->>DB: SELECT latest fault and history
  DB-->>API: ASSIGNED to Priya, version 2
  API-->>UI: 409 VERSION_CONFLICT with current
  UI->>UI: Put current in the cache, no retry
  UI-->>Marcus: Banner: changed by Priya to Assigned,<br/>now seeing the latest version
```

If Marcus's request arrives after Priya's has committed, the service sees the old version on its first read and returns the same 409 without attempting the UPDATE.

## 9. Testing

Backend tests run with Vitest and Supertest against real Postgres. Nothing is mocked, because the locking, constraints and triggers being tested belong to the database.

| File | Covers |
|---|---|
| `lifecycle.test.ts` | Every (from, to) pair, plus the role, assignee and reason rules |
| `transitions.api.test.ts` | Status changes through the API: history rows, 401, 403, 404, 409, 422 and bad input |
| `concurrency.test.ts` | Parallel requests with the same version: exactly one succeeds and one history row is added |
| `history.test.ts` | `fault_history` rejects UPDATE, DELETE and TRUNCATE; database constraints reject bad rows |
| `roles.test.ts` | Authentication, and reporters seeing only their own faults |
| `validation.test.ts` | 400 responses with field errors |
| `faults.api.test.ts` | Creating, reading, filtering and paging faults |
| `seedPlan.test.ts` | Date shift, the F-2009 fix and the creation history rows |
| `health.test.ts` | Health endpoint |

- Each `npm test` run first resets and re-seeds the test database. It refuses to run if the database name doesn't end in `_test`.
- Tests create the faults they change and never clean up `fault_history`, because it is append-only.
- Test files run one at a time, since they share a database.
- The concurrency tests fail if the version check is taken out of the UPDATE's `WHERE` clause.
- There are no automated frontend tests. The frontend is only type-checked.

## 10. What I cut, and what I'd do with two more weeks

**Cut**

- **AI triage (the stretch goal).** I put the time into the core. As a result nothing flags dangerous reports automatically, and F-2004 (smoke, marked LOW) still looks like any other LOW fault.
- **Reassigning a fault**, so a fault is stuck if its assignee is away.
- **Linking duplicates.** "Duplicate of F-2001" is only text in the close reason.
- **Real authentication.** Anyone can send any `X-User-Id`, so this must not be exposed as it is.
- **Frontend tests.**

**With two more weeks, in this order**

1. A hazard rule in our own code that flags words such as smoke, burning, sparks or trapped for human review. It needs no AI model and covers the biggest safety gap.
2. Reassignment, with a supervisor role.
3. Browser tests for the main flow and the conflict message.
4. Real sign-in, with roles taken from a verified token.
5. AI triage in the background: suggestions stored apart from the engineer's severity, with a timeout, limited retries and a fake provider for tests.
6. Links between duplicate faults, and cursor paging if the list grows.

## 11. AI usage

I used Claude heavily. A Claude chat session turned the brief into `DESIGN.md` (the spec), `CLAUDE.md` (rules for the coding agent) and `BUILD_GUIDE.md` (the step-by-step plan). Claude Code then wrote the code, tests and this README from them.

**Where it helped most:** turning the rules into table-driven tests, writing the migration and seed loader, drawing the diagrams, and testing the design by breaking it on purpose.

**Where it was wrong:**

- **It told the API the wrong user.** The generated frontend read the current user from `localStorage` on every request, and all tabs share `localStorage`. With Priya in one tab, switching a second tab to Marcus made the first tab act as Marcus while still showing Priya. The tests missed it because they only cover the backend. It came up when tracing where `X-User-Id` comes from, and a small script with two simulated tabs confirmed it. I fixed it by keeping the user in memory for each tab and reading `localStorage` only once, when the page loads, so a new tab still starts as the user picked last.
- **Its spec contradicted its code.** `DESIGN.md` said versions are never compared in JavaScript beforehand, but the service does compare them. Comparing the README's claims with the code showed the mismatch. Removing each check in turn showed that both matter: without the early check, the losing request often gets 422 instead of 409; without the `WHERE` check, it can get a 500. I kept the code and corrected `DESIGN.md`.

More detail is in [AI_NOTES.md](AI_NOTES.md).
