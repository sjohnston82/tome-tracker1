# Private ratings and finish reflections

Book details → Your rating & reflection offers optional half-star scores (0.5–5), a private reflection and an optional recommendation answer. Unrated is `null`, never zero. Completed reading sessions expose the same optional form after finishing. Panels load on first opening and retain drafts when collapsed; successful saves clear dirty state, failures keep drafts and allow explicit discard/reload.

Opinions attach to a user-scoped literary Work, with `overall` for undated opinions and a separate key for each completed reread. Matching physical editions share the overall opinion; physical condition is untouched. Saving may create a missing catalog work, but never replaces an existing edition/omnibus relationship. Ambiguous work identities require metadata resolution instead of an automatic merge. GET never creates work or reading history. Saving a historical rating does not invent a finish date.

Authenticated same-origin routes validate rating bounds, reason length, expected work/read context and optimistic versions. Serializable transactions prevent competing changes. Both changing edition relationships and finishing a read after opening the form invalidate the old context.

JSON backups include opinions, validate work/session relationships and remap their identifiers on restore and reviewed transfer. Existing empty-opinion backup fingerprints remain compatible. Removing a physical book retains its literary opinions, and removal undo reattaches any restored reading sessions. No public review feed or automatic email is introduced.
