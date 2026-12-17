# Input reset and reading-progress audit — 2026-12-17

## Reset policy

Clear action drafts after the server accepts the operation. Keep failed submissions for correction or retry. Search queries stay visible while the user compares results; active library filters and saved settings retain their values. Closing an editor or navigating to the saved record completes an edit.

## Surfaces reviewed

| Surface | Result |
| --- | --- |
| Login and registration | Clear credentials after successful authentication; retain rejected submissions. |
| Password-reset request and confirmation | Clear email/password drafts after success. |
| Manual book creation | Clear all book fields and duplicate suggestions after successful creation, before navigation. |
| Online book search | Keep the query while browsing; clear query/results after adding a book. |
| Camera/manual ISBN and title recovery | Clear printed ISBN after a successful lookup; starting a fresh scan clears ISBN and validation messages. Failed lookups do not erase the draft until the user explicitly starts over. Title recovery unmounts after selection. |
| Wishlist | Close successful editors; clear add-book query/results after saving a new wishlist item. Abort outstanding searches so old results cannot repopulate the cleared form. Preserve failed edits. |
| Series creation and checklist entries | Existing text resets retained; also reset entry type to MAIN after adding a checklist entry. |
| Series metadata corrections, merges and library metadata review | Successful edits close, navigate, or remount using the new record version. Review filters remain active. |
| Physical-copy ownership review | Clear selected copy and copy-search text after a confirmed link change. |
| Book-detail and cover editors | Successful metadata edits close; reopening metadata loads saved values. Cover search context remains available for comparing edition artwork. |
| CSV/manifest/backup upload | Reset native file chooser after capturing the File object, permitting selection of the same file again. Keep preview data until confirmed/cancelled; successful CSV import releases file/mapping state. Backup restore already clears its preview on success. |
| Account security/settings | Security fields already clear on success and remain after failure. Persistent preferences retain saved values. |
| Reading log and edition settings | Clear transient page/note/time/completion state after saving. Next log starts at the saved current page with a fresh timestamp. Keep saved baseline/total settings, failed drafts and idempotent retry identifiers. Switching books resets transient draft/edition state. |

## Reading progress

The existing native progress bar was conditional on a saved session page count. It now has explicit light/dark browser styles and a larger track. Unknown totals show an explanation and a Set page count shortcut that opens and focuses page settings; no percentage is invented. Readers can enter a count or choose an edition suggestion, then save. Suggestions do not silently update an existing session. A successful save followed by a failed library refresh is reported as saved, rather than as a failed submission.

Read-only inspection of the local Docker database found East of Eden at page 302 of 608 (50%). No page-count correction or migration is needed for that record.

## Validation

- 380 unit/component/auth/schema tests passed across 72 files, including successful clearing, failed-draft retention, retry identifiers, unknown-count setup and progress-bar values.
- TypeScript checking passed.
- Production build passed (Webpack). The restricted first attempt could not download Google Fonts; rerunning with network access succeeded.
- No production access or data changes. Database/HTTP integration suites were not rerun because these changes are client UI/state only.
