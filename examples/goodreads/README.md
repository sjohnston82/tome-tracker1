# Mock Goodreads import

These files contain invented books, Goodreads-shaped columns and a UTF-8 byte-order mark. No Goodreads account is required. Every title starts with `[TOME TEST]`. The main file has blank ISBNs so it will not accidentally match an existing real edition by ISBN. Nothing has been imported into your real account.

## Main sample: mock-goodreads.csv

Open Library → Add → Import collection → Goodreads, choose the CSV, then choose Preview against my library and wishlist. Preview does not add books. You can stop there to inspect the workflow without changing your collection. For a full manual test, use a separate test account and choose Confirm only after checking the preview.

In an empty account, without changing the destinations, expect:

| Result | Count |
| --- | ---: |
| Source rows | 9 |
| New physical books | 5 |
| New wishlist entries | 1 |
| Repeated entries counted once | 2 |
| Skipped, unowned read books | 1 |
| Rows needing correction | 0 |

Physical reading statuses: **2 Read · 1 Currently reading · 1 Unread · 1 Unknown**.

- The Lantern Archive: owned/Read; extracts Tome Test Chronicles, position 0.
- Clockwork Harbor: owned/Currently reading; extracts position 1 and preserves three distinct authors.
- The Glass Orchard: owned/Unread even though its Goodreads shelf is to-read.
- The Paper Moon: wishlist only; its repeated row is counted once.
- The Borrowed Atlas: skipped because Read does not establish ownership.
- The Unfinished Voyage: owned/Unknown with a visible unsupported did-not-finish note.
- The repeated Lantern Archive row is counted once.
- Three Stories (Collected Edition): retains its parenthetical title and stays one edition. Its Owned Copies value of 2 produces an explanatory note, not an invented second edition.

Ratings, review columns, page counts and finish dates exercise realistic export columns, but these fields are not imported by the current implementation. They do not create reading sessions or completed-reading dates.

After confirmation, uploading and previewing the same file again should show **0 new physical books, 0 new wishlist entries**. Existing records are kept. The report may classify the repeated wishlist row as another existing-record reuse on this second run; the important check is that no new records are created.

## Validation sample: mock-goodreads-needs-review.csv

This contains two rows, including one deliberately invalid wishlist ISBN (`NOT-AN-ISBN`). Preview should show **1 new physical book and 1 row needing review**, and confirmation should remain disabled. Clear the bad ISBN or skip the row, then preview again. No physical book should be added while that error is unresolved.

To inspect sample entries later, search for `TOME TEST` in Library and Wishlist. A separate test account avoids mixing these entries with your collection.

Verified locally: all nine parser/planning checks and seven Goodreads database checks passed, including importing this exact sample into a disposable database, verifying its five owned books and one wishlist entry, and importing it again without adding records. The disposable database was removed afterward. No real account or production data was changed.
