# Saved library views

Library → Filters includes live genre/tag selectors and account-scoped named views. Save current filters as a view, choose its name, then select it later to restore search, reading status, availability, location, genre and tag. New matching books appear automatically because views store rules rather than IDs. Update the selected view after adjusting rules, or remove it without changing books. Up to 20 distinct names are supported. Existing Clear all behavior keeps the search text; individual chips remain removable.

Views live inside the existing filter sheet/popover rather than adding another shelf taxonomy. The dialog includes text inputs in its keyboard focus trap, respects viewport height and retains selected metadata values even if no current copies use them. Capture names clear after successful saves, not failed requests. Offline library filters and session view memory remain usable; loading/saving named views needs a connection.

The private/no-store `/api/library/saved-filters` endpoint uses authenticated, same-origin, bounded and strict requests. Account-scoped serializable writes enforce revision checks and unique names; an identical create replay returns the saved view. UUIDs from other accounts cannot target their views. Validated `tome:saved-library-filters` reports are included in full backups and need no book-ID remapping.
