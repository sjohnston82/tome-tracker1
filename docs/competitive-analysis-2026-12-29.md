# Book-tracking competitors and a focused roadmap for Tome Tracker

Research date: 29 December 2026. This is a product research report, not an implementation change.

## Scope and evidence

Public information does not establish a definitive worldwide top five by active users. Account totals, app downloads, and web traffic measure different things. This report covers five large English-accessible, general-purpose reading/library trackers with substantial public adoption evidence: Goodreads, StoryGraph, Fable, LibraryThing, and Bookmory. It excludes ebook stores/readers and institutional circulation systems. This is not a claim that these are the five largest services in every country or by monthly active users.

| Platform | Public adoption evidence | Qualification |
| --- | --- | --- |
| Goodreads | More than 150 million members in its current publisher-supplied App Store description | Registered/community scale, not active readership. [Source](https://apps.apple.com/us/app/goodreads-book-tracker-more/id355833469?platform=ipad) |
| StoryGraph | About six million registered users in CodeNewbie's December 2026 founder interview coverage | Founder-reported accounts, not independently audited MAU. [Source](https://dev.to/codenewbie/what-breaks-after-you-ship-with-ai-1bb6) |
| Fable | More than five million registered users, reported August 6, 2026 | Publishers Weekly reporting a company claim. [Source](https://www.publishersweekly.com/pw/by-topic/digital/content-and-e-books/article/100996-fable-passes-5-million-users.html) |
| LibraryThing | Its current tour claims more than 3.25 million users | Undated site claim. Its older press page still says 2.5 million; neither establishes active usage. [Tour](https://www.librarything.com/tour/5), [press page](https://www.librarything.com/pressroom/) |
| Bookmory | Its website claims 5M+ total downloads; Google Play shows the 1M+ Android tier | Downloads are not unique users. It belongs in the large-adoption comparison cohort, but cannot be placed precisely against account totals. [Website](https://bookmory.net/), [Google Play](https://play.google.com/store/apps/details?gl=us&hl=en&id=net.tonysoft.bookmory) |

Other candidates were considered. Bookly's company profile claims over one million users; a January 2026 Hardcover founder interview reports nearly 50,000 members. Those figures do not prove today's exact ordering, but do not justify substituting either for an apparently larger comparator. [Bookly](https://ro.linkedin.com/company/bookly-readmore), [Hardcover founder interview](https://uptimerobot.com/blog/hardcover-uptimerobot-interview/). No defensible common active-user ranking was found.

Competitor capabilities were checked against official help, developer app-store descriptions, changelogs, and official product pages. Main appeal is my interpretation of the product's positioning and workflow, not a statistically measured explanation of its growth. Paid apps were not installed and every feature was not exercised hands-on. Roadmap requests were counted as features only where a shipped state or current documentation supports that conclusion.

Tome Tracker's comparison baseline is its current source and documentation, particularly the Prisma schema, reading and activity services, recommendation model, Goodreads importer, and library/shopping flows. Old project documents can lag behind later releases; executable code and newer feature documents take precedence.

## 1. Goodreads: social proof and a durable reading history

**Main appeal:** a familiar place to find opinions about almost any book, maintain a reading record, and encounter readers already using the service. Its network and accumulated reviews are much harder to reproduce than its individual controls.

Its current listing includes DNF, fractional ratings, progress logging, personal lists, challenges, recommendations and annual summaries. Importantly, older comparisons saying it only permits whole-star ratings or lacks DNF are now out of date. These claims should not guide our roadmap. [Current developer listing](https://apps.apple.com/us/app/goodreads-book-tracker-more/id355833469?platform=ipad)

Two less superficial behaviors matter:

- Custom shelves allow overlapping categories rather than forcing every reading intention into one exclusive status. That flexibility is useful, although a large taxonomy also becomes work to maintain. [Official shelf guide](https://www.goodreads.com/blog/show/1399-goodreads-hack-how-to-create-custom-bookshelves?tab=book)
- Rereading records another read and can contribute to a challenge; it is not simply overwriting the original completion. Goodreads also supports adding past read dates. [Official rereading announcement](https://www.goodreads.com/blog/show/817-rereading-is-here-let-s-say-it-again-rereading-is-here?page=16)

**Our real gaps:** personal ratings, an intentional reading queue, completion goals, and a more accessible lifetime reading record. Reread sessions, dated activity and private notes already exist in Tome Tracker; they need refinement rather than reinvention.

**What to take:** a small optional finish-book reflection, explicit read-history management, and deliberate prioritization of the next few reads. **What to leave aside:** public review feeds, popularity contests and groups. They require audience scale and moderation, and social functionality is outside the current product direction.

## 2. StoryGraph: choosing the right book and representing reading honestly

**Main appeal:** understanding personal reading patterns and deciding what fits today's interests, with more expressive reading states. Its value is partly in distinctions other trackers flatten.

Its official product material describes mood/theme-oriented recommendations, tags, content warnings, private journal entries, DNF, ownership independent of reading status, and a five-book Up Next queue. The queue is a small decision set, not another enormous TBR. [Official overview](https://www.thestorygraph.com/?lang=en), [shipped queue feature](https://roadmap.thestorygraph.com/features/posts/an-up-next-section-for-the-to-read-pile)

Useful deeper workflows:

- Pausing moves a read out of the active stack and can exclude pause periods from elapsed-reading statistics; its changelog also documents backdated pauses and private reasons. [Changelog](https://roadmap.thestorygraph.com/changelog)
- A shipped change credits recorded DNF pages toward page statistics without treating the book as completed. That distinction protects honest activity totals. [Shipped DNF-page feature](https://roadmap.thestorygraph.com/features/posts/pages-read-for-a-book-that-is-set-to-dnf-still-count-towards-a-p)
- Edition switching is an explicit operation with ISBN/format filtering and a path to add a missing edition. Audio requires different units rather than pretending minutes are print pages. [Edition guide](https://thestorygraph.freshdesk.com/support/solutions/articles/79000141927-switching-editions-formats-on-the-storygraph)
- Plus advertises custom charts, additional statistical filters and comparisons across periods or library segments. This is deeper than adding another pie chart. [Developer listing](https://play.google.com/store/apps/details?gl=us&id=com.thestorygraph.thestorygraph)

**Our real gaps:** pause/DNF, Up Next, taste-sensitive selection, segmented comparisons and coordinated edition correction. Tome Tracker already provides progress notes, separate ownership, edition-length suggestions and recaps. Its suggestions currently use genre/rating thresholds and series gaps, not a learned personal taste model.

**What to take:** reliable lifecycle states and a short owned-unread queue first. **What to defer:** machine learning and content-warning guarantees; the necessary labeled data is not already in our metadata feeds. Kobo synchronization is a real integration, but not an immediately reusable API assumption. [Integration FAQ](https://thestorygraph.freshdesk.com/support/solutions/articles/79000150322-kobo-integration-faqs)

## 3. Fable: motivation, identity and reading together

**Main appeal:** turning reading into an attractive, recurring social experience. Clubs and reading identity supply reasons to return between finishing books.

Its developer listing describes custom lists, daily progress/streaks, editable missed streak days, reminders, home-screen access, personalized discovery, a TBR picker, and exportable monthly reading wraps. Its interactive ebook reader and clubs add another layer beyond tracking. These are native app capabilities; they should not be assumed to work identically in our PWA. [Developer listing](https://apps.apple.com/ca/app/fable-track-discuss-books/id1488170618)

The club structure is more specific than a generic chat room: discussions can be separated by chapter, with milestones and polls. That is how it makes asynchronous discussion more manageable. We should understand the appeal without treating a social rebuild as a requirement. [Club feature description](https://fable.co/club/the-story-room-collective-with-the-story-room-collective-360837515286)

Reviews combine a score with optional reactions and tags about aspects such as writing, character or plot. This creates richer recall and taste signals than a bare star value. [Official review guide](https://fable.co/blog/how-to-post-ratings-and-reviews-on-fable)

The feature boundary matters: Fable Plus lists advanced stats, weekly/monthly goals for books/pages/days and extra Monthly Wrap customization. Those should not be represented as all being free core capabilities. [Plus documentation](https://help.fable.co/article/187-whats-included-in-fable-plus)

**Our real gaps:** optional goals, a quick habit check-in, a structured finish-book reflection, and a user-controlled share image for existing recaps. We already have monthly/quarterly activity views; a share card is an output of those calculations, not a new statistics engine.

**What to take:** optional positive reinforcement and a finish-book flow that leaves a useful memory. **What to defer:** clubs, public profiles, feeds, television tracking, an ebook reader and AI personality summaries.

## 4. LibraryThing: confidence in a real collection

**Main appeal:** depth and control over a catalog that corresponds to books someone actually owns. Of this group, its central use case is especially close to Tome Tracker's.

The official tour includes editable catalog information, collections, tags, lending, printable catalog output and inventory. The important distinction is that collections and ownership/read intentions need not be the same thing. [Tour](https://www.librarything.com/tour/7), [collections rationale](https://blog.librarything.com/category/collections/)

Its import/export workflow supports multiple structured formats and filtered exports rather than treating migration as just a list of ISBNs. Its catalog connects personal book records to shared work pages. [Import/export](https://www.librarything.com/import_export.php), [export options](https://www.librarything.com/export.php?export_type=xls), [catalog overview](https://www.librarything.com/quickstart.php)

Its most useful distinct workflow is **Take Inventory**: compare physical holdings against the catalog through successive scans or searches; handle ambiguous matches manually and surface uncataloged books. This is a separate job from adding a new purchase. The present export screen still exposes present/absent/unmarked inventory filters. [Official inventory explanation](https://blog.librarything.com/2015/06/new-feature-take-inventory/), [current export controls](https://www.librarything.com/export.php?export_type=xls)

**Our real gaps:** a non-destructive inventory audit, named reusable searches, filtered printable output and richer loan history. We already have work/edition separation, omnibus content links, manual corrections, metadata review, ownership checks, copy details, lending fields and backups. Calling all of that missing would be inaccurate.

**What to take:** catalog-confidence tools. **What to defer:** MARC/Dewey complexity and a public circulation system. Avoid adding another confusing shelf-management concept; saved filters can solve much of the practical organization need.

## 5. Bookmory: remembering a reading experience and building a habit

**Main appeal:** a private, tangible reading journal. Time, progress, notes and memory are brought together rather than existing as isolated counters.

Its website describes a pause/resume reading timer, calendar, goals, rich notes, saved quotes, OCR and resurfacing past notes. This forms a loop: read, capture a thought, later rediscover it. [Official website](https://bookmory.net/)

Its Google Play description goes further: different progress units, separate reread records, daily or weekly streaks, typed notes, purchase-source/price records and borrowed-book due dates. Its paid list includes broader statistics, multiple goals, monthly planning, custom home arrangement and deeper collections/series organization. Cross-device synchronization is also listed as premium. [Developer listing](https://play.google.com/store/apps/details?gl=us&hl=en&id=net.tonysoft.bookmory)

**Our real gaps:** measured reading duration, page/chapter-anchored annotations, a browsable calendar, optional reminders, purchase history analysis and loan deadlines. We have timestamped progress notes and personal copy notes, but they are not the same as structured annotations or a timer. Purchase price and borrower fields already exist.

**What to take:** a lightweight journal and optional timer. **What to defer:** OCR/photo storage until users demonstrate demand. A timestamp on a progress update cannot tell us how long someone read, and a cloud-synced library should not be marketed as a versioned backup.

## What Tome Tracker already covers

Code inspected: `prisma/schema.prisma`, `lib/reading/validation.ts`, `lib/reading/activity.ts`, `lib/recommendations/model.ts`, `lib/import/goodreads/model.ts`, `lib/hooks/use-library-memory.ts`, plus current feature documents.

| Capability | Current position | Remaining gap |
| --- | --- | --- |
| Physical ownership, wishlist and series gaps | Implemented, including omnibus links and different-edition checks | Better decision tools, not another wishlist input |
| Scanning, manual add and imports | Implemented; CSV, Excel, Goodreads and manifest flows | Preserve more source history and preferences where present |
| Progress and rereads | Sessions/logs and reread calculations exist | Paused/DNF lifecycle and a fuller multi-session history UI |
| Reading notes | Progress-note field and private copy notes exist | Typed, anchored annotations with cross-book search |
| Activity and recaps | Monthly/yearly totals and quarterly recaps exist | Comparison filters, calendar detail and share output |
| Ratings | External aggregate ratings used in discovery | No personal rating/review model |
| Recommendations | Genre/rating discovery, author/series logic | Owned-unread selection and personal taste feedback |
| Tags and filtering | Tags, status/location/availability and view memory exist | Named reusable searches; do not confuse session memory with saved searches |
| Copy details and lending | Format, condition, price/currency, notes, borrower/date exist | Loan history/deadlines and purchase-source analysis |
| Edition correction | Cover picker, page-count editions and manual details exist | Coordinated ISBN/publisher/format/length correction with provenance |
| Offline and backup | Saved shopping launch, cache ownership, manual JSON backup and CSV exist | Offline progress writes and versioned scheduled backups remain different projects |

## Recommended feature backlog

These are Tome-specific designs inspired by verified competitor capabilities, not claims that every competitor implements these exact workflows. Effort is relative complexity, not a delivery-time promise. Social features remain deferred, and the removed quick-capture form should not be reintroduced.

### 1. Paused and DNF reading states — highest priority, medium effort

Inspired by StoryGraph's pause/DNF behavior. Add Pause, Resume and Stop reading to the current tracker. Store the last page and optional reason; paused books leave the active stack but remain resumable. Stopped books retain actual progress. A DNF contributes logged pages but zero finished books. Ownership does not change.

Use explicit lifecycle events rather than replacing historical logs. Define how a resumed attempt differs from a new reread. Propagate status support through filters, imports, backups, statistics, series badges and undo. Do not map old Read labels to invented completion events. Acceptance test: DNF at page 120 remains owned, contributes only real progress after its baseline, and does not increase annual completions.

### 2. A short Up Next queue for books already owned — highest priority, low/medium effort

Inspired by StoryGraph's five-book queue and Fable's TBR selection. Add an action on existing book details/menus, not a competing top-of-page entry form. Keep a small ordered shortlist with Start reading and Remove. Default to owned, unread, available copies; keep acquisition Wishlist separate. Offer Pick one from this queue before expanding into a recommendation engine.

Never assume the earliest missing series volume is the next one the person should read. Collection order and reading order are different. Acceptance test: adding a title to Up Next changes neither ownership nor reading status; starting it creates the normal reading session.

### 3. Personal ratings and a small finish-book reflection — high priority, medium effort

Inspired by Goodreads and Fable. After finishing, optionally record a half-star score, a short private reaction and whether the reader would recommend/reread it. Allow Skip. Personal assessment should be associated with a work/read, not duplicated simply because the person owns two editions.

Keep edition/condition comments separate from literary opinions. Preserve changing opinions on rereads. A missing score is unrated, not zero. Existing copy notes stay where they are. Later recommendations can use these explicit signals without pretending that ownership means enjoyment.

### 4. Optional reading goals using honest completion data — high priority, medium effort

Inspired by the annual/personal challenges across the cohort and Fable's broader paid goals. Start with annual finished reads or monthly pages, with editable targets and an owned-unread goal if useful. Let people choose whether rereads count. Add weekly reading-day targets only after defining what evidence qualifies a day; a book being open is not proof of reading.

Use existing dated sessions, not imported Read labels. Show tracking coverage and exclude unknown historic dates. Keep goals inside the reading overview/Activity rather than another permanent library panel. Acceptance test: changing a goal never alters reading records or physical-book totals.

### 5. Better recommendations from the unread collection — high priority, medium effort

Inspired by StoryGraph's preference-led discovery and Fable's picker. Separate Read something I own from Discover something new. Let the former filter by genre, book length, availability and series context. Add lightweight Not now/Not for me controls and use optional personal ratings when available.

Keep the metadata summary as the card's main blurb, as previously requested. Put the reason for a suggestion behind a small explanatory control. Mood/pace filters should use explicit user input or labeled sources; do not manufacture psychological metadata from arbitrary descriptions.

### 6. Structured private journal and annotations — medium/high priority, medium effort

Inspired by Bookmory and StoryGraph. Build on current notes: distinguish Quote, Thought, Question and Summary; attach an optional page/chapter/percentage and reading session. Search across annotations and open their related book. Keep spoiler protection useful even in a private journal by separating a current reading view from future/reread notes.

Offer plain text/Markdown export and include annotations in backups. OCR is a later enhancement, not a prerequisite. Do not convert existing unstructured notes into guessed quotes or page locations.

### 7. A calendar and user-controlled shareable recap — medium priority, low/medium effort

Inspired by Bookmory's calendar and Fable's wraps. Add calendar drill-down to existing Activity, then a clean share/download image using the same verified totals. This can help users show someone the app without building social accounts or feeds.

Default to private. Preview the selected period, cover list and data before exporting; omit names, notes and loan information. Retain the distinction between unique physical records finished and completed reading sessions. Do not describe sparse logs as continuous reading history.

### 8. Named saved searches — medium priority, low/medium effort

Inspired by Goodreads shelves and LibraryThing's catalog controls. Save combinations such as Unread fantasy at home or Loaned out. The contents should update from rules automatically rather than becoming another manually maintained list.

Reuse the existing filter dialog and a compact saved-view selector. Account-key the preferences, allow rename/delete and distinguish a saved rule from the current ephemeral search. This gives organization without recreating the removed series shelf-management UI.

### 9. Preserve more Goodreads history on import — medium priority, medium/high effort

Inspired by competitors' richer migration pathways. The current importer intentionally retains only a subset; extend preview to offer source ratings, written reviews, dates and custom-shelf tags when the file actually supplies them. Let users choose which fields to import and show conflicts against current records.

Date-only data needs its own precision/provenance rather than a fabricated exact timestamp. A single export date cannot reconstruct multiple rereads. Importing a rating must not mark a book owned, and changing a previously imported record must remain idempotent. This matters for attracting established readers who otherwise lose years of history when switching.

### 10. Coordinated edition correction — medium priority, medium/high effort

Inspired by StoryGraph's edition workflow and LibraryThing's work/copy distinction. Make the current separate ISBN, publisher, format, cover and page-count choices available as a reviewed change set. Show current versus proposed values and allow selecting individual fields. Keep the physical book ID, manual locks, ownership links and reading history.

Changing a page count must not proportionally rewrite historical page logs without explicit review. Do not mistake selecting a different reference cover for proof that the underlying edition changed. This is an improvement of existing tools, not a replacement for them.

### 11. Inventory audit — useful collector extension, medium effort

Inspired directly by LibraryThing. Start a separate audit, scan/check existing copies, and mark Seen, Not yet checked or Needs review. Show unrecognized books and ambiguous matches for review. Resume the audit across visits.

An inventory scan must not run the Add book path or create duplicates. Not seen must never automatically mean deleted, sold or unowned. Keep lending/omnibus ownership distinct from a physical volume's presence. This is particularly valuable as collections grow, but less urgent than the everyday reading flow.

### 12. Loan deadlines and history — useful extension, medium effort

Inspired by LibraryThing circulation and Bookmory's due-date tools. Extend the current borrower/date fields with an optional return deadline, a loans list and historical lending events. Record return without clearing all past history. Reminders should go to the account owner only unless a separate sharing/contact feature is explicitly introduced.

Keep it inside the owned-copy model initially. Reading a borrowed book is a separate problem: it requires reading records attached to unowned works without inflating the physical library.

### 13. Optional reading timer and trustworthy finish estimates — later, medium/high effort

Inspired by Bookmory. A start/pause/resume timer can supply real duration and a personal reading-rate estimate. Provide manual correction and a minimum amount of evidence before estimating time remaining. Treat backgrounding, phone suspension and timezone boundaries explicitly.

Never infer duration from the gap between current progress timestamps. Avoid speed comparisons across different formats or wildly different books. Keep a timer optional; logging a stopping page must remain fast.

### 14. Reading without owning — later expansion, high effort

Inspired by independent ownership and reading lists in StoryGraph/LibraryThing, and Bookmory's multiple formats. Support a finished library book, borrowed copy or audiobook without inserting an owned physical book. A work-level reading identity must be distinct from edition ownership, lending and availability.

This has substantial effects on reading-session foreign keys, backup schemas, imports, search and statistics. It is attractive for wider adoption, but should be a deliberate model extension after the physical-library experience is stable.

## Suggested release order

1. Everyday reading: Pause/DNF, owned Up Next, optional ratings/reflection.
2. Motivation and choice: goals, owned-unread recommendations, structured notes.
3. Presentation and migration: calendar/share recap, saved views, richer reviewed imports.
4. Collector depth: coordinated edition changes, inventory audit, loan history.
5. Broader formats: measured time and reading without ownership, if user demand supports them.

Do not build the whole list at once. Put actions into the existing book dialog, reading overview, filter sheet and Activity screen. Keep less common workflows in the existing menus. Success should be measured by whether readers find their next book, resume an interrupted read, retain their history and trust ownership checks—not by how many controls we add to Library.

## What not to copy now

- Social feeds, public reviews, buddy reads, clubs and messaging: explicitly deferred.
- Native widgets as an assumed PWA feature: platform-specific capabilities require separate validation.
- Huge community rating/content-warning databases: they require sufficient data and permitted access, not just a UI toggle.
- A full ebook reader/store, TV tracking, personality roasts or extensive gamification: poor alignment with the current purpose.
- Additional top-level capture fields or a second competing Add workflow: the recent removal demonstrated the discoverability/confusion cost.
- Automatic replacement of manual metadata, guessed finish dates or silent edition merges: incompatible with Tome Tracker's reliability requirements.

The strongest positioning remains a calm, dependable physical-library companion that helps someone know what they own, choose what to read and buy the right missing book. Competitor features should reinforce that purpose.
