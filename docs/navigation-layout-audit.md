# Header and page-entry audit

The desktop issue was reproduced by navigating from a slightly scrolled import page to Series: the old scroll offset was retained, leaving the page kicker at 53px behind an 81px sticky header. The header already occupies normal layout space; adding a second full header-height padding would create unnecessary whitespace on every page.

The shared RouteScroll component resets fresh pathname navigation to the document top. It does not reset same-page interactions, explicit hash targets, initial document loads, or history navigation. Browser back/forward restoration and the account-scoped library's remembered browsing context remain active. The library saves its last outgoing position before the next page can overwrite it and captures navigation intent between animated scroll events.

All 21 page routes share RootLayout. Direct loads and/or actual navigation were inspected at desktop (1280×720) and phone (390×844) sizes:

| Routes | Inspection |
| --- | --- |
| `/library`, `/series`, `/wishlist`, `/activity`, `/settings` | Main navigation and initial header clearance |
| `/library/import` | Excel/Goodreads/CSV controls visible below the header |
| `/library/review`, `/library/search`, `/series/merge` | Secondary-page headings and entry positions |
| `/shopping`, `/recommendations`, `/install` | Links and page headings clear the header |
| `/`, `/login`, `/register`, `/forgot-password`, `/reset-password` | Public/account page header clearance; no forms submitted |
| `/scan` | Heading/layout only; no camera permission granted or scan performed |
| `/library/book/[id]` | Read-only inspection of an existing book's detail page |
| `/library/add` | Empty dialog remained inside the viewport and closed without a write |
| `/admin` | Access gate redirected the ordinary account to Library; admin layout source reviewed, privileged UI not rendered |

After the fix, desktop page headings started below the 81px header, and import controls began at 97px. At phone size the header ended at 73px and import controls began at 81px. Alphabet jumps kept their heading below the sticky header; returning from Settings restored the Library browsing section. Exact pixel restoration may vary as asynchronously loaded reading details settle. Native dialogs intentionally overlay the header rather than being forced beneath it.

Regression coverage includes fresh route resets, same-page interaction, hash anchors, history navigation, history events on unchanged paths, outgoing library memory and navigation between scroll events. The audit did not change library data, accounts, production settings or deployments.

Final validation: all 596 unit/component tests, TypeScript and the production build passed. The final test run used two workers. No database migration or production deployment was performed.
