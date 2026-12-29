# Bug reports and feedback

Settings → Report a bug / Send feedback opens the existing responsive editor dialog. Choose a bug report or suggestion and enter 10–4,000 characters. Account email is excluded unless the sender checks the reply option. No library records, reading history, logs, page URLs, screenshots, passwords, or tokens are attached automatically. Drafts survive a failed send or Keep draft and close, but are held only in memory; reloading or switching accounts clears them. Successful submissions clear the form.

The authenticated `POST /api/feedback` route accepts only the category, message, reply-email choice, and a UUID retry identity. The destination is fixed server-side to `mossy82nd@gmail.com`. Reply-to, when requested, comes from the authenticated session rather than client-supplied identity. The endpoint rejects cross-origin requests, bounds streamed request bodies, and uses the existing per-instance rate limiter (five attempts per account per hour, not a distributed quota). Retries of unchanged drafts use the same Resend idempotency key; editing the draft creates a new key. Provider rejection, missing sender configuration, or a missing provider message ID is reported as failure rather than a confirmed send. Provider acceptance does not guarantee inbox delivery.

Delivery reuses the existing server-only `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, and validated application-URL configuration already used by password-reset email. No additional secret, database table, or migration is needed. Email content is plain text, and provider error payloads are not logged. The existing password-reset flow is unchanged.

Tests mock Resend; they do not send real email. Physical inbox delivery should be checked through the deployed form after release.

Validation: all 619 unit/component/auth/schema tests across 113 files passed, including nine new feedback tests. The strict TypeScript/unused-symbol check and Webpack production build passed. No real email or production request was sent during testing. No database access or migration was required.
