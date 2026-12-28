# Dead code and modularity audit

This audit covers application pages/API routes, components, library modules, scripts, worker code, configuration, tests, and static asset references. It uses TypeScript import resolution, compiler unused-symbol checks, repository-wide references, and targeted inspection. The post-cleanup import inventory contains 244 source modules. Static reachability is evidence for review, not proof that a route, script, or public asset has no callers.

## Removed

- Unmounted `EnrichmentSection`. The existing enrichment endpoints and services remain available.
- Unimported eager environment-validator module. It never ran in the application; active authentication/database/email configuration is unchanged.
- Unimported placeholder logging module, including its always-empty log query.
- Unimported legacy client types, superseded by feature-specific types.
- Unused Goodreads column-map constant, personal-details schema, admin-session helper, and unused hook-return helpers. The actual CSV/Goodreads parsers, active validation, admin authorization wrappers/layout, onboarding completion, authentication, and offline searches remain in place.
- Compiler-confirmed unused imports and callback arguments. Positional arguments required by authenticated handlers are retained with underscore names.
- Five unreferenced Next.js starter SVGs. Branding, favicon, current icons, and older PWA icons remain.

## Modularized

- `useOnlineStatus` owns the identical online/offline subscription previously repeated by the offline banner, offline guard, and offline-library hook. The server and initial client render still assume online, then read `navigator.onLine` after mounting. Event handling and cleanup are preserved. Shopping/import connection handlers with additional refresh/cancellation work were deliberately not folded into this hook.
- `CsvMapping` contains the CSV column-mapping and sample-table presentation. Uploads, mapping state, change-file reset, import requests, errors, and completion/navigation remain in the parent. Display markup and available mapping fields are preserved.
- `npm run check:unused` runs TypeScript with unused-local and unused-parameter diagnostics. CI now uses this stricter version of its existing TypeScript check. Dependency versions and the lockfile are unchanged.

## Deliberately retained

- `lib/backup/transfer.ts` has no application importer, but is documented administrative tooling with database tests. It is the only remaining non-entry source module without a runtime importer in the inventory.
- Next.js routes/layouts/loading states, worker and branding entry points, public offline shell assets, and type declarations are loaded by framework/configuration conventions, not ordinary component imports.
- Authenticated compatibility APIs, legacy import paths, migrations, stored-data compatibility, backup fields, ownership and edition safeguards, and current manual metadata protections are retained.
- Different matching/normalization policies for ISBNs, covers, physical editions, wishlist identities, and series ownership were not combined: their differences prevent false matches or unintended data changes.
- Test-only helpers with meaningful regression coverage were not removed simply because they lack UI callers. Development/type/build dependencies were not removed based solely on the absence of a direct application import.

## Validation

- All 610 unit/component/auth/schema tests passed across 110 files, including new regression coverage for connection subscriptions, server rendering, offline fallback/reconnection, and the complete CSV upload/mapping/import path.
- Seven Python collection-manifest tests passed.
- `npm run check:unused` passed (TypeScript plus unused locals/parameters).
- Webpack production build passed, including all generated routes; `git diff --check` passed.
- Final transitive reachability and direct-import checks leave only the intentionally retained backup-transfer module outside application/script/worker reachability.
- Database and HTTP integration tests could not be rerun: Docker Desktop's Linux-engine pipe was unavailable when attempting to create a separate disposable database. No database was created and no existing library or production database was accessed.
- A physical camera scan, installed-phone offline cold launch, and a full browser walkthrough were not performed for this cleanup.

The build retains its pre-existing warning about importing the package version as a named JSON export in Settings. The existing `lint` script invokes `next lint`, which is not provided by the installed Next.js CLI; this audit used the explicit compiler checks, regression tests, and production build instead of claiming an ESLint pass. Those tooling issues were kept separate from the behavior-preserving cleanup.

No production database access, migration, deployment, dependency-version change, or existing-library changes are part of this audit.
