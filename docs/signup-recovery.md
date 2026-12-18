# Signup outcome and recovery

Registration previously committed the User record before starting its session, but treated a later session error as a failed registration. The browser also caught response parsing and router errors in the same block and displayed "Network error" for all of them. These paths reproduce the reported symptom; the exact production incident was not identified from logs.

## Outcomes

- A successfully created account returns HTTP 201, with `authenticated` indicating whether automatic sign-in succeeded. A session failure preserves the account and directs the user to sign in with an explicit creation-confirmed message.
- Existing emails, including concurrent unique-constraint conflicts, return the same `EMAIL_EXISTS` outcome. No existing password or account details are overwritten.
- After a lost/malformed signup response, server error or existing-email response, the browser makes one normal login attempt with the submitted credentials. Recovery succeeds only if that endpoint verifies the password and returns the authenticated user. It does not submit registration again or store credentials.
- If recovery cannot confirm the outcome, the form preserves its draft and explains that the account may already exist. A known existing email gets sign-in/password-reset guidance.
- Confirmed creation or authentication stays successful if client routing fails. The UI offers a normal same-site Continue link; returning from login cannot point to another origin.
- An in-flight guard prevents concurrent client submissions. The database email constraint remains the authority across clients.

## Verification

Targeted tests reproduce session failure, lost response, malformed JSON, server failure, duplicate email, incorrect recovery password, routing failures, simultaneous clicks and unsafe return URLs. Database tests use a separate disposable local PostgreSQL database and real password hashing/JWT verification to check retained accounts after cookie failure, correct/wrong-password login and simultaneous registration. No production access or account modifications are needed for these tests.

Results on 2026-12-18: 422 unit/component/auth/schema tests passed, and the production build including TypeScript passed. Six real-database checks (signup and existing single-use password reset) passed using `127.0.0.1` and `connection_limit=5` in disposable database `tome_signup_verify_20261218`, which was removed afterward. Two earlier runs using localhost/default pool settings hit P2028 transaction-start timeouts in the existing reset-concurrency check; the new signup integration tests passed on every run. Production settings were not changed. The full HTTP and unrelated database suites were not rerun.
