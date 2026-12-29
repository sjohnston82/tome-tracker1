# Reading and collection roadmap

The fourteen features in `competitive-analysis-2026-12-29.md` are implemented in order. Each feature must pass its relevant unit/UI tests, database/security tests and TypeScript checks before work starts on the next feature. Deployment waits for all fourteen and final regression/build/CI checks.

1. Paused/DNF — complete. 627 unit/UI tests, 107 database tests, all 42 HTTP checks, TypeScript/unused checks, Prisma validation and seven Python import tests passed. Logged pages and ownership survive pause/DNF/resume; no DNF completions are invented; private state reasons and history round-trip in backups. Existing legacy backup fingerprints remain compatible. Use explicit IPv4 (`127.0.0.1`) for local database tests: Windows `localhost` connection startup exceeded Prisma's transaction acquisition timeout in concurrency tests. All previously failing concurrency suites pass with IPv4; no retries or test assertions were weakened.
2. Owned-book Up Next queue — complete. Full unit/UI regression: 631 passed, plus the additional proxy-origin regression passed (632 total). All 110 database tests and all 43 HTTP checks passed; TypeScript/unused checks passed. Five-copy ordered queue, stale/concurrent-save protection, account isolation, loan visibility and backup/transfer remapping verified.
3. Personal ratings and finish reflections — complete. 634 unit/UI tests, all 116 database tests and all 44 HTTP checks passed; TypeScript/unused checks passed. Shared overall opinions, separate rereads, ambiguity/context/version guards, private optional UI, backup/transfer remapping and removal undo validated.
4. Optional reading goals — complete. All 636 unit/UI tests, 118 database tests and 45 HTTP checks passed; TypeScript/unused checks passed. Defaults disabled, annual/page targets, explicit reread counting, honest historical coverage, account/year isolation, concurrent/stale writes and backup persistence verified. Run database and HTTP suites sequentially against the shared disposable database (CI uses separate job databases); concurrent suite writes exhausted retries in one bulk-import test, and the entire database suite passed serially without code/test weakening.
5. Owned-unread recommendations — in progress.
6. Searchable reading journal — pending.
7. Calendar and shareable recaps — pending.
8. Named saved filters — pending.
9. Richer Goodreads migration — pending.
10. Coordinated edition correction — pending.
11. Physical inventory audits — pending.
12. Loan history and due dates — pending.
13. Optional reading timer — pending.
14. Reading without owning — pending.

## Safety and validation

All database tests use an explicitly enabled disposable localhost database. Production migrations are reviewed and applied only as part of the final authorized deployment. Existing library records and manual corrections must be preserved. No feature is called complete until the checks listed above pass; test commands and results are recorded here.
