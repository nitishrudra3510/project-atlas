# Phase 03 Section D — Authentication and Access Management Report

Date: 2026-12-21.

## Summary

| Requirement | Result | Meets acceptance? |
|---|---|---|
| D1 Verify authentication | Implementation verified with automated tests on a disposable database and live rejection checks. **Sign-in with the real administrator account was not tested** (no password available; none requested) | **Not fully.** The automated and live checks pass. The real-account sign-in needs the manual procedure in section 6 |
| D2 Appropriate permissions | Public read, administrator-only changes, no registration and no extra roles. Enforced by the backend, and verified per route | Yes |
| D3 Management restricted to authorised users | All 23 admin routes refuse unauthenticated and invalid-token requests | Yes |
| D4 Protected routes and endpoints tested | Automated and live tests, backend and frontend, including direct API access | Yes, for automated and anonymous checks. The authenticated browser flow was not repeated in this task (section 5) |

**Section D is not marked complete:** one manual step remains, the real-account sign-in in section 6.

No authentication code changed. The existing design was kept. Coverage gaps were closed with two new tests, and the permission matrix was documented.

## 1. Authentication implementation (as found)

| Part | Implementation |
|---|---|
| Login | `POST /api/auth/login`. Strict body (e-mail lowercased, password 1–256 characters). Unknown e-mail, wrong password and inactive account give the same `401 INVALID_CREDENTIALS` |
| Passwords | scrypt (N = 2^15, r = 8, p = 1), random salt, constant-time comparison. Accounts are created only with `npm run admin:create`; there is no registration endpoint |
| Token | Compact HS256 JWT signed with `AUTH_TOKEN_SECRET` (at least 32 characters, required in production). Claims: `sub`, `iat`, `exp`, `iss: project-atlas`, `aud: project-atlas-admin`. Lifetime `AUTH_TOKEN_TTL_MINUTES` (default 60) |
| Validation | `requireAdmin` accepts only `Authorization: Bearer <token>`. It checks the exact header (so `alg: none` and other algorithms are refused), the signature (constant-time), issuer, audience and expiry. Then it reads the admin row: the account must exist, be active, and not have changed since the token was issued, so a password reset or deactivation revokes older tokens |
| Rate limit | 5 failures per client IP and per e-mail within 15 minutes give `429` with `Retry-After`. Counters are kept in PostgreSQL (migration 012), shared by all instances, and stored as HMAC hashes |
| Session in the browser | Token kept in `sessionStorage` (one tab, gone when the tab closes). Rechecked with `GET /api/auth/me` on load. A timer ends the session at expiry. Any `401` from an admin request ends the session |
| Sign-out | Clears the browser session only. **There is no server-side logout: the token stays valid until it expires (default 60 minutes)** if it was copied elsewhere |
| Logs | Pino redacts the `Authorization` and `Cookie` headers, and `password`, `token` and `password_hash` fields |

## 2. Permission matrix

| Operation | Endpoints | Anonymous | Administrator |
|---|---|---|---|
| Company list, search, filters, sorting, paging | `GET /api/companies`, `GET /api/filters` | Allowed | Allowed |
| Company profile | `GET /api/companies/:companyId` | Allowed | Allowed |
| Industries and subcategories | `GET /api/industries[/:industry]`, `GET /api/subcategories` | Allowed | Allowed |
| Health | `GET /api/health`, `/api/health/ready` | Allowed | Allowed |
| Sign in | `POST /api/auth/login` | Allowed, rate-limited | Allowed |
| Current session | `GET /api/auth/me` | 401 | Allowed |
| Create, edit, classify, business types, locations, offerings, contacts, sources, verification, identity, evidence review, drafts, CSV retry | 23 `/api/admin/*` routes | 401 | Allowed |
| Archive or delete a company | Not implemented (register ARC-1) | — | — |
| Admin pages in the web app (`/dashboard`, `/account`, `/onboarding`, `/admin/*`) | — | Redirect to sign-in | Shown |

The matrix is also documented in the [backend API documentation](docs/api/BACKEND_API_DOCUMENTATION.md#permission-matrix).

**How the backend enforces it:**

- **Admin routes:** `adminRouter.use(requireAdmin)` runs before every admin route.
- **Public routers:** they define only `GET` routes.
- **The frontend's redirects** are presentation only. The tests below call the API directly.

## 3. Tests added (coverage gaps only)

| Test | File | Gap closed |
|---|---|---|
| Admin routes read from the router itself: exactly 23 found. Each, plus `/auth/me`, refused with `401 UNAUTHORIZED` for missing, wrong-scheme (`Basic`), malformed, other-secret, tampered (extended `exp`), expired and unsigned (`alg: none`) tokens. **No database query is made** for any of them | `backend/src/app.test.ts` | The existing integration list named only 18 of 23 routes. It missed CSV retry, editing and deleting offerings, and editing and deleting contacts |
| A correctly signed token for an admin that does not exist is refused | `backend/src/app.test.ts` | Not covered without a database |
| Public routers define only `GET`; the auth router has exactly `POST /login` and `GET /me` | `backend/src/app.test.ts` | Protects against a write route being added to a public router |
| Signed out, each of `/dashboard`, `/account`, `/onboarding`, `/admin`, `/admin/companies`, `/admin/companies/new` and a company edit page redirects to sign-in, with no API call | `frontend/src/test/admin.test.tsx` | Only `/admin/companies` was tested |

**The new tests catch the defect they target.** With `adminRouter.use(requireAdmin)` removed, three backend tests fail, including the new route-wide test. The file was then restored byte-for-byte (checksum `1af5239b5604`).

## 4. Results

| Suite | Result |
|---|---|
| Backend, all 8 files, with both integration databases | **139 passed**, 0 failed (135 before + 4 new) |
| Frontend, 4 files | **50 passed**, 0 failed (49 + 1 new) |
| Type checks | 0 errors |
| Production builds | Backend and frontend built |

**Already existing and passing.** In `backend/src/test/integration/admin.integration.test.ts`:

- login without exposing the hash;
- identical answers for wrong password, unknown user and inactive user;
- input validation;
- missing, malformed, tampered, foreign and expired tokens;
- revocation after deactivation and after a password change;
- per-client and per-e-mail rate limiting.

In `backend/src/test/integration/shared-login-rate-limiter.integration.test.ts`:

- the shared limiter across processes.

In `frontend/src/test/admin.test.tsx`:

- return to the requested page after sign-in;
- rejected and rate-limited logins;
- session ended by a rejected token, by expiry and by sign-out;
- token never shown on the page.

### Live checks on 2026-12-21 (running site, `project_atlas_1000_verify`; no sign-in attempted)

| Check | Result |
|---|---|
| 23 admin routes + `/auth/me` × no token, malformed, forged signature, unsigned (`alg: none`) | **96 of 96 refused, `401 UNAUTHORIZED`** |
| Public reads without a token (list, profile, industries, industry, subcategories, filters, health, readiness) | 200 |
| Write attempts on public paths (`POST /companies`, `PATCH`/`DELETE /companies/:id`, `PUT /industries`) | 404: no such routes |
| Browser, signed out: 7 protected pages | All redirected to `/admin/login`; no admin endpoint called; no page errors |
| Browser: forged token placed in `sessionStorage` | Rejected by `/api/auth/me`; session cleared; "Your session has ended" shown |
| Log redaction (logger run with test values in the `Authorization` and `Cookie` headers, and password, token and hash fields) | All replaced by `[REDACTED]`; none of the test values in the output |
| Database | All 29 fingerprints of `project_atlas_1000_verify` identical before and after the live checks and the test run |

No login was attempted against the live database, so no rate-limit counters were written there.

## 5. Test accounts and databases

- **Disposable write database:** `project_atlas_1000_api_test`.
  - The existing integration suite creates its own short-lived test administrators there (e-mails ending `@example.test`, random passwords generated in memory) and deletes them at the end. After the run, the database holds 0 admin accounts and 0 rate-limit rows.
  - No account was created by hand, and none in `project_atlas_1000_verify`.
- **Primary database:** `project_atlas_1000_verify`, read and probed only with requests that are refused before any query.
- **Authenticated browser checks:** not repeated in this task, because they would need an account. Earlier verification on 2026-12-21 (Task 02 and Task 05 reports) used temporary copies of this database with throwaway accounts that were deleted afterwards:
  - sign-in, return to the requested page, admin pages, saving and discarding a draft, sign-out.

  That was **not** the real administrator account.

## 6. Security limitations and unverified items

1. **Real administrator sign-in on the live database: not verified** (register TST-1). The password was changed on 2026-12-20 and is not known to the verifier. Manual procedure for the account owner, using only your own browser:
   1. Open `http://localhost:5173/admin/login` and sign in. Expect the dashboard (or the introduction on first use).
   2. Open "Manage companies" and one company's edit page. Expect them to load.
   3. Reload the page. Expect to stay signed in.
   4. Use the account menu → "Sign out". Expect the sign-in page; then `/admin/companies` should redirect back to sign-in.
   5. Optionally enter one wrong password. Expect "Invalid e-mail or password". This counts toward the limit of 5 per 15 minutes, so do not repeat it.

   Do not share the password or the token in reports or chats.
2. **Sign-out does not revoke the token on the server** (register AUTH-2). A token copied before sign-out stays valid until it expires. Mitigations: a short `AUTH_TOKEN_TTL_MINUTES`, or a future server-side revocation.
3. **One administrator role.** Every active admin can do everything. This is the agreed baseline, not a defect.
4. **`access_token` is not on the redaction list.** Response bodies are not logged today, so the token does not reach logs. Add the key to the redaction list if body logging is ever enabled.
5. **Production deployment not verified:** TLS, the proxy's forwarded client addresses (`TRUSTED_PROXY_CIDRS`) and secret rotation (register OPS-2).

## 7. Files changed

| File | Change |
|---|---|
| `backend/src/app.test.ts` | Route-wide access tests (4 tests) |
| `frontend/src/test/admin.test.tsx` | Signed-out redirect test for every protected page |
| `docs/api/BACKEND_API_DOCUMENTATION.md` | Permission matrix |
| `docs/KNOWN_LIMITATIONS_AND_ISSUES.md` | AUTH-1 resolved by the Section D decision (RES-16); counts updated. TST-1 and AUTH-2 stay open |
| This report | New |

No application code, authentication logic, API contract or database data changed. No account was created by hand, and no session or password was changed. Nothing was committed, pushed or deployed. No password, token or secret appears in this report or the test output.
