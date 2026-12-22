# Shopping mode

Open `/shopping` from Library, Wishlist or Series. The screen combines explicit wishlist intentions with missing works from owned or followed series. Hidden and abandoned catalog-only series stay out. Shared works across series are deduplicated, and a matching wishlist keeps its shopping note and series memberships. Explicitly separate or contradictory ownership entries are flagged for review rather than silently treated as owned. Unknown/forthcoming publication details remain visible as checks, not verified release claims.

Wishlist picks appear first, followed by collapsed series rows with missing counts. Expand a series to load its cards, ordered by series position; unknown positions follow numbered entries. Series rows are filed by author surname. Search filters wishlist picks and collapsed series contents, and the source filter still supports wishlist-only or series-only browsing. A wishlist pick belonging to a series remains visible in both contexts; both use the same reviewed purchase target. Each expanded series and the wishlist paginate independently.

The collapsed Do I already own it? control searches physical books by title, author, ISBN10/ISBN13 and contained work titles. Missing search results describe only the snapshot; they do not assert that a user cannot own another edition. Existing scanning remains available through its normal review flow.

Bought it opens a review before writing anything. A confirmed purchase adds one Unread physical copy and links its known series work. Wishlist purchasing reuses the existing transaction, removes only that wishlist item, and retains its work link. Existing books, manual cover locks, source work metadata and reading history are untouched. Optimistic review versions, user-scoped queries, same-origin checks, serializable transactions and stable purchase import keys prevent stale/cross-account writes and duplicate copies on retries or concurrent confirmations. A successful purchase followed by a failed refresh stays successful and disables further stale-list purchases until refreshed.

## Offline preparation

Save for shopping refreshes the complete text/ownership snapshot and downloads currently available cover URLs using the existing authenticated cover-download/cache implementation. Series reference artwork loads lazily under the existing provider concurrency limits and auto-cover preference; resolved URLs are retained in the shopping snapshot for unchanged items. Saving does not trigger an unbounded metadata lookup for every missing book. Covers not yet found or downloaded remain placeholders with their titles and authors. The readiness count checks actual cached image variants rather than assuming every URL has been downloaded.

Snapshots are stored per verified account in the existing IndexedDB metadata store. No schema migration is needed. Cache-clear generations, request cancellation, account-keyed render state and authenticated response checks keep late requests and offline data isolated. A rejected authentication response cannot fall back to private cached data. Clearing the app cache removes shopping snapshots and images too; known corrupt snapshots are ignored.

Open and save Shopping mode while online before heading out, and keep that screen open if a connection is unavailable. Offline browsing/search is supported on the saved open screen; a fresh cold launch while completely offline is not guaranteed. This change does not introduce caching of private HTML or a new offline authentication mechanism. Saving purchases and signing in require a connection. Cached ownership may be stale and is labeled with its check time.

## Validation

- 460 unit/component/auth/schema tests passed across 83 files.
- 19 real PostgreSQL shopping/wishlist checks passed, including simultaneous/replayed purchases, work linking, stale reviews, account isolation, existing metadata preservation, omnibus ownership and hidden/followed series behavior.
- TypeScript and the Webpack production build passed.
- Phone-size browser checks used a disposable preview account: wishlist/series deduplication, purchase review and confirmation, changed ownership search, cover downloads/readiness, compact controls, navigation context and no horizontal overflow at 390px.
- Tests and preview used the separate `tome_shopping_verify` database, removed afterward. User library and production records were not changed. No production access or deployment was performed. Physical bookstore/offline cold-launch testing and the full unrelated HTTP/database suites were not run.
