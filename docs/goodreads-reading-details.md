# Goodreads reading history

The existing CSV upload, editable preview and explicit confirmation remain the entry point. Reading details are optional, with separate switches for ratings, reviews, private notes, custom tags and finish dates. A rating never implies ownership. Only rows explicitly destined for the physical library receive these details; wishlist and skipped rows do not create owned copies or reading history.

Full supplied calendar dates are stored as dates, with Goodreads provenance and a stable import key. They count as completions on that calendar day in every timezone. They create no page logs, start times or guessed duration. Partial dates and reread counts are retained for review; a single last-read date cannot reconstruct previous reads. Imported completion dates can be corrected in Reading progress.

Quarter-star personal ratings and reviews attach to the shared work's overall opinion. They are not assigned to an assumed reread. Private notes become private journal entries. Existing opinions, reading sessions, edited tags and notes win over later exports. Oversized text and conflicting duplicate rows are held for review without truncation. New physical records can receive custom shelf tags; existing organization is preserved.

The full reviewed source manifest remains account-scoped. “Review saved Goodreads source” exposes original source fields and archived applied/review reports. Source IDs survive full backup/restore with remapped physical IDs, allowing safe reruns even when titles change. Applying a stale preview fails rather than replacing intervening manual changes. Confirmation and all detail writes are one serializable transaction.

Validation covers precision, impossible dates, quarter stars, raw-text retention, preview isolation, field selection, retry idempotence, duplicate conflicts, manual corrections, backup restore, timezone statistics and HTTP authentication/source privacy. No real Goodreads account is needed for the synthetic fixtures.
