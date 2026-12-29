# Lending history and deadlines

Your copy & lending now includes an optional calendar return deadline. Saving a loan records a private lending event with borrower, known date lent, deadline, physical-copy identity and title/author snapshot. Returning closes the event and clears current availability fields; it retains earlier loans. Changing borrowers closes the previous loan and requires reviewing the new dates. Unknown old dates remain unknown.

Library actions → Loans & returns lists current copies and owner-visible Overdue/Due today reminders, with a Mark returned action using the existing versioned undo workflow. The copy editor also offers collapsed lending history. No email, borrower contact or permission sharing is added.

Lending changes and their undo are transactional. Undo restores both current fields and the exact previous history, and refuses to overwrite newer book changes. Removing a copy retains its history; removal undo reconnects it. Deleted-copy snapshots are excluded from the active loan list. Full backups/restore and library transfer remap loan copy IDs and retain history. CSV export includes return deadlines. Older backups still load and their fingerprints remain compatible.

Tests cover successive loans, legacy unknown dates, return/undo, invalid deadlines, borrower/account/version guards, copy removal/undo, backup mapping, optional UI fields and private HTTP reads.
