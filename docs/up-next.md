# Up Next

Library → Reading overview → Up Next holds up to five owned unread books in an explicit order. The picker defaults to unread books at home. Already queued copies remain visible if subsequently lent or their reading status changes, with an availability/status notice. Opening a title opens the existing book details/reading tracker; removing a queue entry never removes a physical book. The shopping wishlist is unchanged.

The authenticated `/api/reading/up-next` GET/POST endpoint uses account-scoped `CollectionImport` data under `tome:up-next`. Strict UUID, uniqueness, size, ownership and version validation precede writes. Serializable transactions reject competing stale saves. Deleted copies are omitted from the visible queue and do not occupy a visible slot. No metadata or reading history is changed by queuing.

Backups validate the queue report and remap physical book IDs on restore/legacy transfer, omitting deleted identities. Native account IDs and credentials are never exported. Queue edits require a connection; existing offline library/shopping behavior is unchanged. The tab loads queue data only when selected, avoiding a request for every book in the library.
