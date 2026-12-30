# Audible library import

Open **Import collection → Audible**, or choose **Import Audible** from Other reading.

## Prepare the export

Use [Audible Library Extractor](https://joonaspaakko.gitbook.io/audible-library-extractor) in your browser. In its gallery, open **Extension tools → CSV export → Raw data**. Export your library, rather than your wishlist. Include Title, Authors, ASIN, Narrators, Length, Progress and Cover. Format, Language and From Plus Catalog are optional supported fields.

Upload the `.csv` or `.txt` file (up to 4 MB and 5,000 rows). Google Sheets formula exports and Goodreads-formatted exports need to be exported again as Raw data. Tome Tracker never needs your Audible credentials or audio files. This is a file import, not automatic account synchronization.

## Review and confirm

Uploading only reads the file. Choose **Preview Audible import** to compare it with this account's saved records. Resolve or skip rows needing review, then confirm. Any edit requires another preview. A preview also expires after 24 hours or when the relevant saved records change.

Every new entry is an **Audiobook / Digital access** record in Other reading. Physical books, owned-series indicators, wishlist purchases and page statistics remain unchanged. Subscription-catalog entries do not imply permanent ownership.

ASIN identifies the audiobook edition. Distinct ASINs stay separate even when they share a work. Without an ASIN, the importer uses title, author, narrator and edition information; later changes can require explicit matching. A matching manually added audiobook requires choosing the existing record or explicitly keeping a separate edition. Repeated conflicting source identifiers require review.

Existing metadata, covers, statuses and listening history are preserved on repeated imports. Source differences remain available under **Review saved Audible source**, including earlier saved reports. Unsupported extra CSV columns are not imported.

## Durations and history

Lengths must state units, for example `17h 59m`, `45m`, or `17:59:00` (hours:minutes:seconds). Bare numbers are ambiguous and require correction or clearing. Exact source seconds are preserved; progress tracking uses whole minutes.

The exporter represents not-started progress with a blank value. A missing Progress column means unknown status. Finished entries remain undated: no completion date is invented. Reliable remaining-time values can optionally become starting positions for new in-progress audiobooks. This baseline earns no historical listening statistics. Unclear percentages or progress text do not create an exact position.

Saved edition metadata is included in full backups and account transfers; links are remapped when records are restored. This feature needs no database migration.

## Verification

Synthetic fixtures use the exporter's actual Raw data headers and value shapes. Coverage includes parsing, duration/status handling, duplicate and conflicting identifiers, explicit matching, repeated and concurrent confirmation, manual corrections, stale previews, account isolation, backup restoration, HTTP upload/confirmation, and the upload/review interface. No real Audible account or audio download is needed to run the tests.

Local verification passed: 681 unit/UI tests, followed by the expanded eight-test parser/catalog suite (two additional cases); 158 database tests; 55 HTTP tests; seven Python tests; TypeScript's unused-code check; Prisma schema validation; and the production build. The build retains existing settings-module warnings about the package version import. Database and HTTP checks used the isolated PostgreSQL database on port 5434, preserving the existing development library on port 5433. A real user's Audible export has not yet been tested.

Reference: [exporter's CSV export documentation](https://joonaspaakko.gitbook.io/audible-library-extractor/gallery/csv-export).
