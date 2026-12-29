# Optional measured reading time

Reading progress includes a collapsed Optional reading timer. It samples a monotonic clock while the app is foregrounded, excludes sample gaps longer than two seconds, and pauses on hidden/blur/offline/pagehide. Resume is explicit. The visible timer never infers duration from progress timestamps or from time spent away. An eight-hour cap bounds a draft.

Unsaved drafts are scoped to the account and reading session in browser-tab session storage. Reopening restores them paused, without adding elapsed time. Failed saves retain the draft/request ID; confirmed saves clear it. Storage failure is visible. Sign-out/account changes do not expose another account's draft. Drafts must be saved before the tab's storage is cleared and are not part of a server backup.

Saved intervals are private and request-idempotent, checked against real wall intervals and session ownership, with a per-read limit. Overlapping saved time for the account is rejected instead of double-counted. Optional start/end pages describe the measured interval and do not create progress logs. Absolute page bounds remain validated. Duration corrections are versioned and labeled manual; removals require confirmation.

Finish estimates use only measured, non-overlapping, forward page-paired intervals from the same read. They require three intervals, twenty measured minutes and twenty pages. Unknown lengths, insufficient evidence and corrected durations do not produce estimates. No rate is inferred across books or formats.

Full backups, transfer and physical removal undo preserve saved intervals with remapped session IDs. Tests cover foreground samples, suspension, hidden/reopened drafts, evidence thresholds, ownership, impossible durations, overlaps, retry/correction conflicts, page isolation and backup/undo persistence. Real-device phone suspension behavior still needs manual verification; the sampling rule deliberately undercounts uncertain gaps.
