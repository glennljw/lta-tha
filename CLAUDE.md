# Rules for Claude Code in this repo

- Read `DESIGN.md` before every task. It is the spec. Do not change the schema, API contract or lifecycle rules unless I ask. If you think the spec is wrong, stop and say so.
- Work only on the step I give you. Do not add features, pages or dependencies I didn't ask for. Ask before adding any npm package not listed in DESIGN.md.
- Before writing code for a step, give me a short plan: files to create or change, and anything unclear.

## Non-negotiables
- Lifecycle rules live ONLY in `backend/src/domain/lifecycle.ts` (pure, no I/O). The frontend never re-implements them; it renders `allowedTransitions` from the API.
- A status change and its history insert run in one `prisma.$transaction(async (tx) => ...)`. Inside the callback, use `tx` only, never `prisma`.
- Optimistic locking uses `tx.fault.updateMany({ where: { id, version } })` and checks `count === 0`. Never compare versions in JavaScript as the guard.
- `fault_history` is append-only. Never UPDATE, DELETE or TRUNCATE it, including in tests.
- Roles are enforced in backend middleware and the service. Hiding a button in the UI is cosmetic only.
- Reporters get 404, not 403, for faults that aren't theirs.
- Routes do HTTP only (parse, call service, respond). Business logic lives in the service.
- All errors go through the problem+json error middleware with a `code` from DESIGN.md.
- Tests run against the real Postgres test database. No mocking Prisma or the database.
- Use `@tanstack/react-query` v5 APIs (`isPending`, `gcTime`, `placeholderData: keepPreviousData`, object-form `useQuery`). Never the old `react-query` package.
- Use `timestamptz`; send ISO strings; format as Asia/Singapore in the UI.

## Style
- TypeScript strict mode. No `any` without a comment explaining why.
- Small, focused files. Name tests so the list of test names reads like a spec.
- After each step: run the tests and the type-check, then tell me what you changed in 3–5 bullets.
