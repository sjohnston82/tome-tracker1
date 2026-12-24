# Library quality-of-life release

## User flows

- **Undo:** after removing an owned book, manually changing reading status, bulk editing, saving copy details, or confirming a wishlist/shopping purchase. The notice remains for one minute; server receipts expire after ten minutes. Undo is account-scoped, transactional and idempotent. It refuses to overwrite a newer edit or discard reading sessions started after a purchase. Removed-book recovery restores the copy, its omnibus links and reading sessions/logs. Undo does not manufacture completion dates or reverse arbitrary reading-log operations.
- **Bulk editing:** Library > three-dot menu > Edit multiple books. Select up to 200 copies and explicitly choose reading status, replacement tags and/or shelf location. Blank location/tags clear those fields only when their checkbox is selected. Successful selections and inputs clear; errors retain drafts. Versions are captured when selecting copies, so a background refresh cannot silently approve a newer version.
- **Shelf locations, edition details and lending:** open a book > Your copy > Edit copy details. Optional location, binding/format, condition, purchase price/currency, personal notes, borrower and date lent. Mark returned clears the lending fields only after Save. Prices are integer minor units with an explicit three-letter currency. On-loan badges appear in author lists and bookshelves. The Library filter panel supports reading status, location and availability.
- **Excel template:** Library > Add > Import collection > Download Excel template. Books starts empty; Examples and Read me are separate worksheets. Reading-status and ownership dropdowns cover 5,000 rows, ISBN cells use Text formatting, and the first row is frozen. Only Title and Author are required. Existing imports remain preview-and-confirm; template examples do not populate the default import sheet.
- **Return to your shelves:** search, filter values, series-detail choice, expanded authors and vertical scroll are remembered in session storage per account and tab. Existing view/sort preferences remain in their existing account-scoped preferences. The scroll restore stops on user interaction and tolerates early layout changes. No search or view state is shared between accounts.

## Data and compatibility

The additive migration adds eight nullable Book columns and an UndoAction journal with owner foreign key and expiry index. It does not change existing books, credentials, reading history or ownership. All new fields are optional. JSON backups and CSV exports include copy details; old JSON backups still validate and restore with these fields unset. Undo receipts are transient and are not restored as executable tokens from backups. Existing authentication, barcode, import, series, cover and offline flows are exercised by the regression suites. Offline library snapshots include shelf locations and current lending indicators; mutations require an online server round-trip.

## Verification

- Unit/component tests, real PostgreSQL integration tests, production-build HTTP checks, Prisma validation, TypeScript, Python extraction tests and the production build are required before release.
- Database mutation tests run only against disposable localhost fixtures. The full database suite uses one suite worker, while tests retain their internal simultaneous requests. On this Windows/Docker host, using 127.0.0.1 avoids the transaction-start delays seen with localhost address resolution.
- Browser verification uses a disposable account and synthetic books, isolated from the normal localhost account: bulk update and Undo, copy details and lending, status Undo, removal recovery with reading history intact, wishlist purchase Undo, template discovery, filter/author expansion memory, and phone-width layout.

Local verification: 537 unit/component checks across 98 files; 93 PostgreSQL checks across 16 files; 40 HTTP/account/import checks across 14 files; seven Python checks; Prisma validation; TypeScript through the production build. Browser fixtures confirmed all seven workflows without modifying the normal local or production library.
