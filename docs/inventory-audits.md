# Physical inventory audits

Library actions → Inventory audit starts a snapshot of owned physical copies. Scan uses the existing book barcode reader, including legacy UPC supplements, and does not call metadata lookup or Add book. Printed ISBN entry and manual Mark seen checks are available without a camera. Loan/location labels are explicitly snapshot values, not assertions that loaned books should be at home.

A unique ISBN-equivalent copy is checked. Zero or multiple matches become review items; users can explicitly identify an existing snapshot copy or leave the code unmatched. No match changes a book's ISBN. Unknown scans never create books. Not yet checked never deletes, sells, or changes ownership/reading status. Later additions belong to a new audit.

Actions are owner-scoped, serializable, revision-checked and request-idempotent. A failed scan retains its text and retry identity; confirmed scans clear the field. Refresh resumes saved checks across visits. Offline writes are disabled rather than silently queued. Finish requires a second confirmation, retains unchecked/review counts, and a new audit archives the previous snapshot. All snapshots are included in full backups with physical IDs remapped on restore/transfer. Deleted copies keep their historical labels and become noninteractive snapshots after restore.

Integration coverage verifies ISBN-10/13 equivalence, ambiguous and unknown barcodes, manual resolution, concurrent/stale/foreign writes, unchanged physical records, retry behavior, archive retention and backup restoration. Camera behavior uses the existing tested reader; a physical-phone inventory scan has not yet been manually checked.
