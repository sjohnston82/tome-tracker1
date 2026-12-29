# Optional reading goals

Activity → Reading goals (optional) supports an annual finished-book target and a monthly logged-page target. Blank targets disable the corresponding goal. Rereads can count as additional completed sessions; with that option disabled, each library record counts once per year. The interface labels this distinction explicitly. Select a month to inspect its page target. Values can exceed a goal while the progress bar stops at 100%.

Goals use the existing activity calculation: undated historical Read labels do not count toward dated completions, baseline pages are excluded, revisited pages are not counted twice, and recorded DNF pages remain eligible for page goals. Targets never create reading logs or dates. The coverage explanation appears next to the form.

Goals are account/year scoped, optional by default and version checked in serializable writes. `GET/POST /api/reading/goals` requires authentication; writes validate same-origin requests and bounded numeric targets, rejecting forged user fields. CollectionImport stores `tome:reading-goals:YEAR` reports, which are validated and retained in backups. No production database migration is required for this feature.
