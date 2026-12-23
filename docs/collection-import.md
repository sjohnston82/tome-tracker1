# Direct Excel collection import

Open **Library > Import books > Excel (.xlsx)**. Series > Import collection also links to it. The CSV / Goodreads tab and original JSON/checklist import remain available.

1. Upload an `.xlsx` workbook (up to 4 MB). Choose a worksheet and header row, then map Title and Author plus any ISBN, Reading Status, Year, Publisher, Series, Series Number and Owned? columns. Suggested mappings use exact header aliases. Blank/unmapped reading statuses use your selected default (initially Unknown).
2. Review mapped rows. One row is one physical book; an omnibus remains one copy. Blank rows are omitted. If Owned? is mapped, No/Missing rows are excluded. This workflow does not invent missing works, omnibus contents or full series checklists. Incomplete rows, invalid identifiers/dates/statuses and ambiguous editions need correction or an explicit skip.
3. Preview against the library. No books/authors/works change. The report counts new/reused books, repeated rows counted once, skipped rows, unresolved matches and included reading statuses. Select an eligible existing copy when necessary, or deliberately add another edition. The current library schema permits only one copy per ISBN. Show only rows needing review helps with long sheets.
4. Correct or skip issues and preview again. Every edit invalidates confirmation. Confirm only after the preview is ready. Existing titles, authors, ISBNs, years, publishers, series metadata, covers/locks and reading statuses/sessions are preserved. Source/actual reading-count differences are explicitly reported. Successful inputs clear. Download the report for review; returning to the screen restores the last staged rows/report and requires another preview.

## XLSX safety and repeatability

Imports require authentication, the existing collection-import feature flag and same-origin POST submissions. Request bytes are bounded before multipart/JSON parsing. ZIP entries are streamed in small compressed chunks with limits on actual expanded bytes, entries and worksheet dimensions; unsupported/macro/entity-bearing, malformed, oversized or excessively sparse workbooks are rejected. Formulas are never executed; saved formula values and merged cells are called out for review. Pure zero-padding formats preserve leading zeros; rounded or incomplete ISBNs require correction instead of guessed digits. Limits: twenty worksheets, 20,000 workbook rows, 10,001 rows/64 columns/100,000 references per worksheet, 5,000 mapped book rows per import, and bounded text/response payloads.

Only a user-scoped 24-hour preview token can apply. A serializable transaction checks the latest library fingerprint and entire plan before writing. Changed, replaced, expired or foreign previews are rejected. Repeating an already applied current token returns its saved result, including after a lost response. Stable title/author/ISBN keys and a separate per-user source-to-copy ledger support reuploads after file renames, row reordering and manual library edits; legacy import keys are never overwritten. No records are deleted. Unowned rows are excluded rather than converted to physical books. Source values and unresolved questions remain in the staged import record/report. Original binary workbooks and irrelevant sheet columns are not retained in the database. No migration is required.

The supplied private spreadsheet was parsed and planned without database access: 259 books, 155 Read, 103 Unread and 1 Currently Reading. Mutation tests use synthetic data in a separate disposable localhost database.

---

# Repeatable collection import

The XLSX master defines physical ownership and reading status. DOCX checklists define literary works and series entries; their ownership labels never create physical books. The extractor uses Python's standard library and does not connect to a database.

## Extract and reconcile

```powershell
python scripts/collection_manifest.py --zip "Tome_Tracker_Collection_Files.zip" --output "collection-manifest.json"
python -m unittest discover -s scripts/tests
```

The manifest includes source-file hashes, source row locations, stable title/author keys, expected owned/status counts, original publication years where supplied, and a review queue. Source rows are retained rather than silently discarded. Duplicate physical identities or unknown reading statuses stop extraction. Omnibus contents link to one physical edition; differently titled split volumes remain different physical records. Excel series missing from Word are retained with unknown order/completeness.

The supplied collection reconciles to 245 physical books: 150 READ, 94 UNREAD, 1 READING, 0 UNKNOWN. It produces 71 series and 436 checklist entries. Four Word/Excel ownership discrepancies and six unconfirmed publication dates remain for manual review. Actual personal collection files and the generated manifest are kept outside this repository.

## Preview before applying

Use a disposable development PostgreSQL database. Do not point these commands at production. Apply migrations only to that disposable database and enable imports there:

```powershell
$env:DATABASE_URL = 'postgresql://test:test@localhost:5432/tome_test'
$env:COLLECTION_IMPORT_ENABLED = 'true'
npx prisma migrate deploy
npm run dev
```

Sign in to the development app and open **Series → Import collection**. Upload the manifest, inspect the preview and review items, then apply. The API requires authentication and scopes all records to that user. Import POST is disabled by default in all environments, including production and Vercel previews. Production must remain disabled until the owner explicitly approves a production import.

`POST /api/collection-import` accepts `{ "mode": "preview" | "apply", "manifest": ... }`. Preview stages the source/review record without changing books or works. Blocking edition/status ambiguity returns HTTP 409 and the review report. Apply uses one serializable transaction, unique per-user source keys and upserted memberships. A concurrency conflict returns HTTP 409; preview again before retrying.

Reruns never overwrite existing title, author, year, reading status, series position, or entry type, and never remove records. Import keys preserve links after manual title/author edits. Existing untracked reading-status conflicts block initial import. Later reading-status edits are retained and reported as differences from the original source counts. The persisted report includes actual physical/status counts and whether they reconcile. Extra existing physical books are counted separately and are preserved.

## Manual review and metadata

Open a series entry's **Edit** form to correct titles, publication years, positions and entry types. **Link edition** connects an existing physical book to a work without adding a book. An omnibus can link to several works, and a work can appear in several series. Unknown positions remain unknown until verified. Metadata lookup only proposes Open Library work-level values; it never writes automatically or claims to establish a complete series list. Review a candidate, put its values in the form, and save deliberately. Source data and review messages remain available in the import manifest/report.

An entry is owned if the current user's physical editions are linked to it, directly or as omnibus contents. Multiple linked split volumes must all be READ for the work to count as read. Physical library totals never include unowned works.

## Validation

- `npm ci`: reproducible dependency installation; the lockfile includes the missing peer dependencies.
- `npm run test:unit`: unit, component, route authorization, schema and metadata-contract tests.
- `python -m unittest discover -s scripts/tests`: extraction and source-policy tests.
- `RUN_DATABASE_TESTS=true npx vitest run __tests__/database`: guarded, localhost-only disposable PostgreSQL tests for migrations, reruns, corrections, ownership, user isolation and 245-edition reconciliation.
- The older `npm run test:integration` HTTP tests additionally require a running application and configured test database; they are separate from the unit suite.

GitHub Actions runs unit/TypeScript/Python/build checks, a PostgreSQL service for database tests, and an application server for HTTP tests. The HTTP suite covers collection import, series access isolation, edition links, reading-status sync, and existing account, import, registration and login endpoints. Password-reset email delivery, live external metadata providers, camera scanning and browser visual checks have not been exercised in this session.

The actual private manifest passed the application's Zod validation and pure import planner: 245 new physical editions, 434 unique works, 71 series, 436 entries and ten nonblocking source-review items. A known publication year can fill an unknown year across overlapping source memberships; two different known years require review. This was a dry run, without a database connection. Database reconciliation and rerun tests use synthetic 245-edition fixtures, not the personal collection.

Local Windows Prisma/Vitest execution encountered sandbox `EPERM` path-resolution failures, so Linux CI is the source of executed Node test results for this development session. No production migration or import has been performed.


## Direct Excel release verification

- Clean `npm ci` passed with the XLSX reader/ZIP dependencies and an explicit Testing Library DOM peer dependency.
- 511 unit/component/auth/schema tests passed across 91 files.
- 85 unique PostgreSQL checks passed across 15 files: the full suite passed, followed by the expanded six-case Excel suite, including a synthetic 259-book import/rerun, concurrent/replayed confirmation, manual metadata/reading-session preservation, stale/foreign/expired previews and no partial imports.
- All 38 HTTP checks passed across 13 files against the production build, including real multipart XLSX parsing, authenticated staging/apply/replay and cross-account rejection. The test URL was aligned with its Origin rather than attempting to override the HTTP Host header.
- Seven Python extraction tests, Prisma validation, TypeScript and the Webpack production build passed.
- The private 259-book spreadsheet passed a parser/planner dry run without database writes (155 Read, 103 Unread, one Currently Reading).
- Browser checking used an isolated account/database and the production build: pending rows restored after reload, preview showed one new/one reused/one skipped/one repeated row, the library/source status discrepancy was visible, confirmation processed two distinct copies while preserving the existing status, and all mapped/file inputs cleared afterward. The origin check was verified for both localhost and the loopback IP. Browser file selection was interrupted by the automation connection; final multipart parsing was checked through the real HTTP endpoint and the resumed review/confirmation UI was exercised directly.
- The disposable database was removed after verification. No production records were imported or modified and no migration was required. Camera/device-specific testing was outside this change.
