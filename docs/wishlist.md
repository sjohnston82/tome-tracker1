# Shopping wishlist

Wishlist entries are user-owned intentions, not physical `Book` records. Saving or removing one does not change library ownership, authors, series ownership, reading statuses, or statistics.

## Using it

Open Wishlist from the desktop or mobile navigation. Search by title, author, or ISBN, choose a result, check its details, optionally select a reference cover and enter a shopping note, then save. Manual entry works without a catalog match. Use the list filter and author-last-name, title, or recent sorting while shopping.

The separate cover chooser uses existing Open Library and Google Books search. It prefers English covers in its ordering, displays language/provider information and partial failures, and changes only the reference image after explicit selection. Coverless search results can still be saved. Spine images are not provided by the current metadata integrations; reference covers may differ from the editions found in a shop.

“Bought it” opens a review form. Confirm the actual title, author, ISBN and reference cover before submitting; clear the ISBN if it does not describe the purchased copy. This atomically creates one Unread physical book and removes that wishlist entry. A retry reuses the resulting book. Shopping notes belong to the wishlist and are removed with it; they are not copied into reading logs or book metadata. Existing owned matches are shown with a library link, and duplicate purchases are rejected without modifying the existing copy.

## Offline shopping

The list is cached after a successful load/save. “Save for offline shopping” also downloads available reference covers and reports failures. Open the page online on the device first; the installed production PWA supplies the cached page shell. Without a connection, list filtering and sorting work, while catalog searches and all writes are disabled. Reconnect to refresh ownership status and make changes. Browser storage can be cleared or evicted; this is a convenience copy, not a backup. Covers are shared with the app's existing offline cover cache and can be cleared from Settings.

Cached list records are scoped to the authenticated owner and guarded against late requests after cache clear. A cached list is never read for an unknown user or another account. Account changes abort pending page writes/searches.

## Persistence and safety

Migration `20261212120000_wishlist` creates only `wishlist_items`, with a user foreign key and unique user/title-author identity and user/ISBN indexes. It does not update or remove existing books. Users' wishlist records cascade when their account is deleted.

All endpoints require authentication and filter by session user ID. Client-supplied ownership fields are ignored. Repeated saves preserve existing notes and metadata. Edits and removals use optimistic versions; competing edits require a refresh. Purchase and duplicate checks run together in a serializable transaction, with retry handling and a stable purchase key. Matching is conservative: normalized title/author or matching ISBN, not fuzzy guessing about different works or editions.

JSON backups now include wishlist entries and notes; old version-1 backups without a wishlist remain valid. Restore still requires an empty destination, including an empty wishlist, and creates new IDs. CSV continues to describe physical owned books only. Legacy account-transfer tooling refuses nonempty wishlists instead of silently discarding them and preserves pre-wishlist empty-backup fingerprints.

## Validation and rollout

Use a disposable localhost database for database and HTTP tests; never production. Coverage includes normalization, invalid metadata and covers, per-account access, stale versions, idempotent add/purchase, simultaneous purchase, backup restoration, offline cache isolation and clearing, page interactions, and cover selection/provider failures. Local browser verification exercises live search, selecting a reference cover, notes, saved cards, and offline cover download. A real Android airplane-mode/PWA check remains a device test after deployment.

Apply the reviewed additive migration to production only after the owner's explicit approval, then deploy the feature branch. Verify the existing library count remains unchanged and the empty wishlist endpoint is authenticated. No production data should be imported from test accounts.

## Quick capture

Remember a book accepts a rough title, title by author, printed ISBN or public http(s) link, with an optional author. Save for later posts directly to the existing idempotent wishlist endpoint without waiting for catalog metadata. A missing author is explicitly Unknown author. Links stay visibly unverified as Book link: <URL>; the original reference is retained in the shopping note. Tracking parameters and fragments are removed. Links containing embedded login credentials and overly long links are rejected. No arbitrary URL is fetched by the app.

Edit an entry and choose Find details for this entry to prefill the catalog search from its ISBN, rough title, or link path. Link paths are search hints only. Choosing a result updates the editor draft; Save wishlist book updates the original entry with its optimistic version and preserves its shopping note. Cancel never writes, and failed saves retain the draft. Missing covers can be chosen with the existing cover picker. These captures remain unowned wishlist intentions and are included in ordinary backups; no schema migration is needed. Existing manual details are never silently replaced by a background lookup.
