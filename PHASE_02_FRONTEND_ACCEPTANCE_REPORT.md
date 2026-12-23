# Phase 02 Frontend Acceptance Report

## Acceptance summary

Reviewed the completed frontend implementation and performed browser checks against the Vite application. Public pages, client-side form validation, unauthenticated route protection, theme controls, and global-search failure handling were exercised in the integrated browser. Frontend component tests cover successful API-backed flows with mocked responses.

The backend API was not running for the browser session. Calls through the Vite `/api` proxy returned HTTP 500, so successful live authentication, live company/industry data, and live dashboard metrics could not be verified. No database was started or contacted.

## Browser checks

| Area | Result |
| --- | --- |
| Public landing page | Opened at `http://127.0.0.1:5173/`; Vite returned HTTP 200. Page title, public links, and the explicit illustrative-preview label were present. |
| Protected route | Navigating directly to `/dashboard` without a session redirected to `/admin/login`. |
| Login form | Login page rendered with labelled e-mail and password fields. Submitting blank fields displayed client-side validation and did not require a backend call. |
| Successful login / sign-out | Not verified against a live backend. Existing frontend tests exercise successful login and sign-out using mocked API responses. |
| Global search | Browser search requests received API 500 responses and displayed an error alert. Component tests cover successful suggestions, empty results, pending/loading feedback, HTTP errors, outside-click dismissal, and navigation. |
| Company discovery / industries | The discovery page rendered its filters/results loading and retryable error states when API requests failed. Live records and industry navigation could not be verified without the API. Existing mocked-API tests passed. |
| Dashboard | API-derived metrics and retryable dashboard failure behavior were verified in frontend tests; live metrics were unavailable in this browser session. |
| Onboarding / theme | Component tests verify onboarding completion and theme persistence. In the browser, dark theme was toggled and then returned to light. |
| Company profile navigation | Component tests verify that section links target existing profile sections. A live profile could not be loaded without the API. |
| Account / help | Reviewed the pages: account data is read-only and shows no token or password; help text describes unsupported account features without promising them. |

### Viewport limitation

The integrated browser exposed navigation and interaction tools but no viewport-resize/emulation control. The local Computer Use service was unavailable in the sandbox. Therefore the exact 1440×900, 768×1024, and 390×844 viewports were **not tested**, and no measured horizontal-overflow claim is made. A default desktop browser rendering was visually inspected; tablet/mobile menu behavior was not manually exercised.

## Accessibility findings and fixes

Acceptance review found and fixed these issues:

- The sign-in page had two level-one headings. The decorative tagline is now styled as a paragraph, leaving one page-level heading.
- The account popover used ARIA `menu` semantics without menu keyboard behavior. It now uses native links and buttons, with an expanded-state control and a consistently available hidden target.
- The global-search dismiss overlay introduced an invisible keyboard-focusable control. It was removed in favor of outside-pointer dismissal; search-result links remain native links, and the controlled results region is present while hidden.
- The global-search input had its focus outline suppressed. The search form now shows a visible focus-within indicator.
- Small text in the illustrative landing-page preview had insufficient contrast. The affected foreground colors were darkened; sampled corrected ratios are 5.2:1 or higher.
- The reduced-motion rule previously extended animations to two seconds. It now reduces animation and transition duration and disables smooth scrolling.

Labels, button names, heading structure, and route landmarks were checked in the browser accessibility snapshots and component tests. Reduced-motion behavior and focus styling were verified in CSS. The contrast calculation covered the affected preview text and representative theme colors, not every color combination in the application. No full screen-reader or automated WCAG audit was run.

## Security review

- Frontend route protection is treated as presentation only. The backend mounts `requireAdmin` for admin routes, and `/api/auth/me` also requires an authenticated administrator.
- The token is read from `sessionStorage` by the existing auth/session layer and is attached only to authenticated API calls. The new local-storage values are display/onboarding preferences; no token is written there.
- The account page displays the administrator name, e-mail, role label, and session expiry, but no password, token, or password hash.
- A scan of the built frontend found no `AUTH_TOKEN_SECRET`, `DATABASE_URL`, or `password_hash` server-only identifiers.
- No credentials were submitted to the browser. No new authentication architecture or account capabilities were added.

## Defects fixed during acceptance

- Removed duplicate sign-in page `<h1>`.
- Replaced incomplete ARIA menu semantics with native keyboard-operable controls.
- Removed the invisible search-dismiss button and added pointer-based outside dismissal.
- Kept the search results region target available while hidden and cleared stale search data when the query changes.
- Restored a visible focus indicator for global search.
- Corrected low-contrast small text in the landing-page preview.
- Corrected the reduced-motion animation rule.
- Added focused regression tests for dashboard retry, search loading/error/empty states, and company-profile section targets.

## Regression and build verification

Commands run after the acceptance fixes:

| Command | Result |
| --- | --- |
| `npm test` | Backend: 31 passed, 86 skipped. Frontend: 44 passed. |
| `npm run typecheck` | Backend and frontend passed. |
| `npm run build` | Backend TypeScript build and frontend production build passed. |
| `git diff --check` | Passed. |
| Frontend bundle identifier scan | No server-only identifiers found. |
| Auth-storage source scan | No authentication token stored in `localStorage`. |

The 86 skipped backend tests are database integration tests gated by `ATLAS_IT_READ_DATABASE_URL` and `ATLAS_IT_WRITE_DATABASE_URL`. Those variables were not configured, so the read/write integration databases were not accessed. No migration or database operation was run.

## Files changed for acceptance

- `frontend/src/components/AppLayout.tsx`
- `frontend/src/components/GlobalSearch.tsx`
- `frontend/src/pages/admin/LoginPage.tsx`
- `frontend/src/styles.css`
- `frontend/src/test/admin.test.tsx`
- `frontend/src/test/discovery.test.tsx`
- `frontend/src/test/workspace.test.tsx`
- `PHASE_02_FRONTEND_ACCEPTANCE_REPORT.md`

Other worktree changes were present before acceptance and were preserved. No research CSV, database record, migration, or unrelated application file was changed during this acceptance pass.

## Remaining limitations

- A live backend was unavailable, so real login/logout, live company/industry discovery, and live dashboard data were not exercised in-browser.
- The exact desktop, tablet, and mobile viewport sizes could not be set with the available browser tools.
- Database integration tests were skipped because no disposable test database targets were configured.
- The checks do not establish production readiness.

No commit, push, deployment, migration, or database write was performed.
