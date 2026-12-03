# Phase 3B independent frontend architecture review

**2026-12-01 · Africa/Casablanca**

**Verdict. Approved.** The incoming branch `AyDo-Task-22` was clean at `93cb1f78eae44917d1b8146a460791a09ff1065e`. Phase 3B was already committed, and its first parent exactly matched the requested baseline `0a39d0a0750982ed64bbbbadff826b75a10b1c43`. This review compared the entire Phase 3B diff with that parent and preserves the existing implementation commit. The review changes are suitable for a follow-up commit.

## Findings and corrections

| Severity | Finding | Correction and evidence |
| --- | --- | --- |
| Medium | An initial settings request could complete after a save and its reload, restoring stale configuration and resetting the form from those stale values. The race existed before extraction. | `frontend/src/app/useSettingsData.ts:41` now applies settings or errors only for the latest load in the current session. The browser holds the initial response body until after a successful save/reload. The incoming commit fails this counterexample and the reviewed frontend retains the saved threshold. `tools/auth-security-check.cjs:76`. |
| Low | The notification navigation timer could outlive its authenticated mount, retaining an old target across logout. | `frontend/src/app/useAppNavigation.ts:27` cancels pending scrolling during cleanup. Another notification cancels the former timer before scheduling its own. The browser holds a scroll across logout and account switch, confirms the first navigation selected its target, and verifies that the pending callback was canceled. `tools/auth-security-check.cjs:146`. |
| Low | A sequential refresh callback retained by the old application could call the shared Axios client after another session configured it. The callback belonged to the old mount even though the new request would use the new active credentials. | Entry guards in `frontend/src/app/useStockData.ts:54` and `frontend/src/app/StockDashboardApp.tsx:163` stop disposed stock and request loaders before Axios dispatch. The existing request-generation checks still govern in-flight responses. |
| Low | The architecture guide listed completed decomposition, stock tests, hardening and isolated Docker validation as pending and described tracked QA output. | `PROJECT_ARCHITECTURE.md:505` now distinguishes implemented protections and isolated validation from environment-specific work such as TLS, deployment and identity remediation. Historical audit reports are preserved. |

No unresolved critical, high or medium implementation findings. No production deployment or real application database access was involved.

## Source review and lifecycle

**ARCH-001 · Request workflows.** Compared the removed `requestWorkflowPages.tsx` against the direct page exports, local selectors and every extracted dialog. TypeScript syntax-tree comparison matched the printed bodies of the manager and personal queues, all seven request/reservation dialogs, and request selectors. The reservations page body differs only at the equivalent UTC date expression. Approval, rejection, missing-item creation, legacy reservations, good/damaged returns, selection, pagination and filtering retain their role gates, calls, payloads, error handling and refresh ordering. Existing keys and mount conditions still reset page and dialog state in the same places. The old module has no runtime consumers. `frontend/src/features/requests/RequestsPage.tsx:41`, `frontend/src/features/requests/MyRequestsPage.tsx:26`, `frontend/src/features/reservations/ReservationsPage.tsx:36`, `frontend/src/features/requests/requestWorkflow.ts:1`.

**ARCH-002 · Application.** The token-keyed authenticated mount owns the single scope for all five hooks. `useStockData` owns parts, reservations and collaborators; `useProcurementData` owns purchases and suppliers; `useSettingsData` owns settings and Admin users; `useNotificationSummary` owns summary operations; `useAppNavigation` owns navigation, highlights and sidebar storage. The root owns transport setup, role-gated bootstrap, request and analytics snapshots and page composition. Callback identity remains render-local as before, and the bootstrap effect remains token-scoped. Reviewed StrictMode replay, load call order, role gates, logout disposal, error guards and cancellation. Browser checks exercised real development replay and production behavior, pending-request cancellation and fresh role-specific data. The source comparison confirmed the original sidebar storage key and persistence effect. No additional startup request was introduced. `frontend/src/app/StockDashboardApp.tsx:58`, `frontend/src/app/StockDashboardApp.tsx:134`, `frontend/src/app/StockDashboardApp.tsx:187`.

**ARCH-003 · Feature pages.** Inventory and collaborator page bodies match their baseline versions after import resolution. Inventory forms, preview/detail rendering, purchase inputs, employee edit and rating components retain their controlled values and validation. The Add Part dialog was exercised through edit/cancel/reopen. Purchase list report functions carry the existing filtered rows and creator lookup into the same PDF/XLSX formatters. Analytics uses the same summary, charts, chart capture targets, fallback data and filename. The Settings split keeps server-backed values separate from local drafts, with the original save endpoints and validation. Purchase receipt and request processing retain their existing transaction-backed services. These extractions introduce explicit props and function inputs without new global state or policy engines. `frontend/src/features/inventory/PartModal.tsx:6`, `frontend/src/features/purchases/exportPurchaseList.ts:8`, `frontend/src/features/analytics/downloadAnalyticsPdf.ts:18`, `frontend/src/features/settings/useSettingsDraft.ts:8`, `frontend/src/features/collaborators/CollaboratorsPage.tsx:31`.

**ARCH-004 · Office.** Office geometry, room IDs, positions, furniture, layout and CSS ordering are unchanged relative to the approved references. The Office desktop/mobile harness passed map geometry, selection/zoom, assignments, recurrence, meetings and employee equipment. There are 80 workstations, seven enclosed offices and three meeting rooms. PostgreSQL suites cover scheduling and privacy rules. The matched map screenshots and built CSS asset are byte-identical. `docs/office/SCALIAN_OFFICE_DESIGN.md:528`.

**ARCH-005 · Dates.** `getTodayDate()` returns the same ISO UTC date as both replaced expressions. Request dates remain calendar values, timestamps retain browser-local presentation, and Office derives its scheduling day in Africa/Casablanca. The midnight/year boundary and Monday anchor assertions pass. During UTC+1, between midnight Casablanca time and midnight UTC, inventory date controls can still accept a date that is already yesterday for Office. This existing difference was preserved. `frontend/src/features/inventory/PartRequestModal.tsx:20`, `frontend/src/features/reservations/ReservationsPage.tsx:145`, `frontend/test/request-workflow.test.mjs:26`.

## Independent visual comparison

Re-rendered both builds in Chrome with matching fixture data, authentication state, viewport and navigation. The preserved baseline Nginx build and the candidate Nginx assets used the same disposable backend for these comparisons. The desktop viewport was 1440×1100 and the mobile viewport was 390×1000.

- All eight desktop pages matched byte-for-byte (Dashboard, Inventory, Requests, Reservations, Purchases, Analytics, Settings and Collaborators). Six of eight mobile pages matched byte-for-byte. Mobile Inventory differed at 42 pixels around control edges with a maximum RGB delta of one. Mobile Reservations differed at three sidebar pixels with a maximum channel delta of four.
- Independently decoded the four previous mobile differences. Inventory had 33 differing pixels, Collaborators 11, Purchases 47 and Reservations 33. All channel deltas were at most one and clustered around control edges. The identity of the affected pages varied on rerun, consistent with browser rasterization.
- Both Office Map views and the reservation, purchase and collaborator dialog images matched byte-for-byte. The entire Add Part dialog was pixel-identical. Its full-screen capture had differences only in the dimmed background, while the standalone Inventory page was byte-identical. The visible text, layout, fields and controls matched on inspection.
- Sampled populated and empty queues, form dismissal, settings success, required rejection comments, disabled actions and keyboard focus. Also verified account isolation with canceled loading work. Comparisons are representative and do not enumerate every error state or browser/platform combination.

## Verification and measurements

| Check | Result |
| --- | --- |
| Backend | Production build and unused-symbol checks passed. All 154 tests passed, including migration, identity, stock, rollback, notification privacy, recurrence and concurrency in disposable UTF-8 PostgreSQL. |
| Frontend | All 35 Node tests and the production build passed. The three implementation tests cover meaningful pure behavior. Separate browser assertions now cover stale settings refresh, notification cleanup across account switches and add-dialog remount. |
| Lint and Git | 31 errors and seven warnings on both baseline and final frontend. No tests removed or weakened. Git whitespace checks passed. |
| Browser workflows | Authentication and cancellation in Vite and built frontend passed. Request creation, approval, rejection, return declaration and confirmation, employee creation, settings save, inventory details/image, procurement order/transit/receipt and focus checks passed in isolated runs. |
| CSP and export | Built-frontend and actual Nginx CSP runs passed. Analytics and purchase-list PDFs, per-purchase XLSX and list XLSX passed, including the received row in the list workbook. |
| Docker | Fresh development and production Compose images built and ran with separate projects, PostgreSQL 16 volumes, synthetic credentials and loopback frontend ports. Development API connectivity and applied migrations passed. Production isolation, nonroot backend, health, startup/restart, bootstrap and existing request checks passed. |

| Measure | Baseline | Reviewed result |
| --- | ---: | ---: |
| Application file | 840 | 440 |
| Request module / direct pages | 2,480 lines plus forwarding files | 774 / 337 / 458 lines, with local dialogs and selectors |
| Inventory / Purchases page files | 1,336 / 1,239 | 594 / 790 |
| Analytics / Settings / Collaborators page files | 813 / 788 / 655 | 471 / 534 / 415 |
| JSX component functions over 500 / 1,000 lines | 6 / 0 | 4 / 0 |
| State / effect calls in authenticated root | 33 / 3 | 8 / 2 |
| Extracted hooks / component functions | 0 / 0 | 6 / 17 |
| Runtime files / lines / normalized UTF‑8 bytes | 183 / 20,907 / 893,578 | 208 / 21,267 / 907,024 |
| Dependency cycles | one existing entity cycle | same entity cycle |
| Backend / frontend Node tests passed | 154 / 32 | 154 / 35 |
| Largest JS entry, raw / Python gzip level 9 bytes | 2,179,928 / 703,532 | 2,183,290 / 702,563 |

Measured TypeScript, TSX and CSS in both runtime source trees with LF normalization. Component sizes exclude top-level imports. The additional source represents named responsibilities and contracts, including settings and notification lifecycle guards. No new runtime dependency, circular import or `any` was introduced. Bundle results are informational and imply no runtime performance change.

## Scope and remaining limitations

The complete Phase 3B diff is 11 modified, 29 added and one deleted path. The implementation commit adds the five app hooks, settings draft hook, component and report modules, request selectors, three Node tests in one file and the implementation report. It updates the app and eight feature page files, replaces the request/reservation forwarding modules with direct implementations and deletes the old combined request module. This review changes `PROJECT_ARCHITECTURE.md`, `StockDashboardApp.tsx`, `useAppNavigation.ts`, `useSettingsData.ts`, `useStockData.ts`, `tools/auth-security-check.cjs` and this report. Backend code, package manifests, lockfiles, migrations, entities, CSS, Office source and assets, branding and tracked screenshots match the baseline. Screenshots, logs, exports and synthetic credentials are ignored.

The existing lint debt and large-chunk and tooling warnings remain. The two historical duplicate employee-email groups remain outside this phase. Production ingress TLS, CI/CD, identity remediation and deployment remain separate from isolated validation.
