# Phase 3B frontend architecture review

**2026-12-01 · Africa/Casablanca**

Branch `AyDo-Task-22`, baseline `0a39d0a0750982ed64bbbbadff826b75a10b1c43`. The initial working tree was clean. The baseline frontend passed 32 tests and built before the extraction. The unchanged backend passed its full 154-test suite against a disposable UTF-8 PostgreSQL cluster. Baseline browser captures used the preserved Phase 3A Docker image and synthetic database.

## Summary

The request module now has separate manager, personal, and reservation entry points with feature-local dialogs. The authenticated application still coordinates startup, roles, routes, and refreshes. Five hooks own its navigation, notification, stock, procurement, and settings state. Inventory, purchases, analytics, collaborators, and settings each gained a narrower form, reporting, or state boundary. The Office design and API transport are unchanged.

The decomposition followed business ownership. The manager request queue still contains its two tables and bulk decision coordination. Purchases retains the receipt and decision paths alongside the listing. Splitting those pieces further would require passing selection, permission, dialog, mutation, and refresh state through additional interfaces.

## Before and after responsibilities

```mermaid
flowchart TD
  A[AuthenticatedApp] --> B[Session, startup, navigation, feature loaders and notification commands]
  A --> C[Request workflow module]
  C --> D[Manager queue, personal queue, reservations, decisions, details and forms]
  A --> E[Feature pages]
  E --> F[Page state, forms, charts and export preparation]
```

```mermaid
flowchart TD
  A[AuthenticatedApp] --> B[Session, startup, role gates, routes and refresh coordination]
  A --> C[Navigation, notification, stock, procurement and settings hooks]
  A --> D[Manager queue, personal queue and reservations]
  D --> E[Request selectors and feature dialogs]
  A --> F[Inventory, purchases, analytics, settings and collaborators]
  F --> G[Feature dialogs, settings draft and report preparation]
```

## Audit findings

| Finding | Result and ownership |
| --- | --- |
| ARCH-001 · Requests | `RequestsPage.tsx` owns the actionable manager queue, filters, decisions and bulk updates. `MyRequestsPage.tsx` owns personal history and return declaration. `reservations/ReservationsPage.tsx` owns reservation editing, borrowing and refreshes. The six request dialog files and `reservations/ReservationModal.tsx` own their existing local fields, default values, validation and controls. `requestWorkflow.ts` owns shared dates, sort order, detail type discrimination and comment policy. Existing `requestApi` and `WorkflowStatusBadge` remain in use. |
| ARCH-002 · Root | `StockDashboardApp.tsx` retains authentication, token-keyed mount, Axios binding, initial role-based requests, cross-feature reloads and page composition. `useAppNavigation.ts` owns active page, sidebar storage and notification target scrolling. `useNotificationSummary.ts` owns the normalized summary and read/delete commands. `useStockData.ts` owns parts, reservations and employees. `useProcurementData.ts` owns purchases and suppliers. `useSettingsData.ts` owns server settings and Admin user records. All hooks live inside each authenticated mount. |
| ARCH-003 · Inventory | `InventoryPage.tsx` owns listing, filters, selection and coordinated reloads. `PartModal.tsx`, `PartDetailsModal.tsx`, `BuyPartModal.tsx`, and `PartRequestModal.tsx` own their existing form and detail behavior. `inventoryWorkflow.ts` owns the empty part, shared division label, status thresholds and API error extraction. |
| ARCH-003 · Purchases | `PurchasesPage.tsx` retains filters, selection, status transitions and stock refresh orchestration. `PurchaseModal.tsx` owns purchase, supplier, and price input. `exportPurchaseList.ts` owns PDF/XLSX formatting for the current filtered rows. Existing per-purchase and bulk receipt reports retain their entry points. |
| ARCH-003 · Analytics | `AnalyticsPage.tsx` owns summary values, charts, palette, category ordering and table presentation. `downloadAnalyticsPdf.ts` owns PDF document preparation, chart capture, fallback tables and the filename. The download action supplies the same rendered data snapshot. |
| ARCH-003 · Settings | `SettingsPage.tsx` owns manager assignment, account verification, pagination and layout. `useSettingsDraft.ts` owns the five configuration drafts, synchronization from settings props, and saves with an authoritative reload. `SettingsListSection.tsx` owns the location and category edit dialogs, duplicates and validation. |
| ARCH-003 · Collaborators | `CollaboratorsPage.tsx` owns listing, filters, mutation coordination and Office profile integration. `CollaboratorModal.tsx`, `RatingHistoryModal.tsx` and `StarRating.tsx` own the edit form, history dialog and presentation respectively. Employee identity and reporting policy remain server-side. |
| ARCH-004 · Office | Reviewed the approved renderer and the dependency from collaborator profiles. The Office feature already separates map rendering, view helpers, assignment controls and scheduling. The denser rendering and layered CSS remain deferred. Source, geometry and style precedence match the approved baseline; the production bundle emits the identical CSS asset. |
| ARCH-005 · Time | Two UTC-day expressions in the inventory request and reservation workflows now use the existing equivalent `getTodayDate()`. Request dates remain calendar strings, sorting uses timestamp instants or the existing ID fallback, and timestamp presentation remains browser-local. Office derives its business date in Africa/Casablanca, uses date-only arithmetic for recurrence, and delegates booking restrictions and recurrence to the backend. |

At 23:30 UTC during Casablanca's UTC+1 period, Office may already show the next calendar day while an inventory date minimum still permits the UTC date. A regression test demonstrates the difference over New Year and verifies Monday recurrence anchors. The policies retain their original semantics. Tests also cover request status sorting, legacy date fallbacks, and required rejection comments.

Session-generation checks, cancellation and role filters remain in their existing boundaries. Feature dialogs retain the original conditional mounts, handlers and JSX. API methods, payloads, status transitions, notification routing and reload call order were preserved. Backend policies, migrations, dependencies, CSS and branding have no changes.

## Measurements

Runtime counts include both src trees and normalize line endings before counting bytes. Component counts measure named JSX-returning function declarations, while the file measurements include imports and helpers. Bundle figures use equivalent local builds and Python gzip level 9.

| Measure | Baseline | Phase 3B |
| --- | ---: | ---: |
| Request entry files | 2,480-line workflow module plus three one-line forwards | 774-line manager page, 337-line personal page, 458-line reservations page, separate dialogs and selectors |
| `StockDashboardApp.tsx` | 840 | 439 |
| `InventoryPage.tsx` | 1,336 | 594 |
| `PurchasesPage.tsx` | 1,239 | 790 |
| `AnalyticsPage.tsx` | 813 | 471 |
| `SettingsPage.tsx` | 788 | 534 |
| `CollaboratorsPage.tsx` | 655 | 415 |
| JSX component functions over 500 / 1,000 lines | 6 / 0 | 4 / 0 |
| State / effect calls directly in `AuthenticatedApp` | 33 / 3 | 8 / 2 |
| State / effect calls directly in `SettingsPage` | 12 / 2 | 7 / 1 |
| Runtime files | 183 | 208 |
| Runtime lines | 20,907 | 21,256 |
| Runtime source bytes, normalized | 893,578 | 906,472 |
| Backend / frontend tests | 154 / 32 | 154 / 35 |
| Lint errors / warnings | 31 / 7 | 31 / 7 |
| Largest JS entry, raw bytes | 2,179,928 | 2,183,062 |
| Largest JS entry, gzip bytes | 703,532 | 702,451 |

Six hooks and 17 extracted component functions give the existing state and UI responsibilities named homes. Source totals grew by 349 lines and 12,894 normalized bytes, including explicit module interfaces and imports. Static relative TypeScript import analysis found the same existing backend entity cycle and no new cycles. The largest component is Purchases at roughly 740 lines, followed by the manager queue and Inventory. Bundle figures are informational. No runtime performance benchmark was run.

## Validation

| Check | Result |
| --- | --- |
| Complete automated suites | 154 backend and 35 frontend passed, with zero failures or skips. PostgreSQL migration, role/identity, privacy, rollback, stock and Office concurrency cases passed. |
| Builds and static checks | Both production builds and backend unused-symbol checks passed. Frontend lint remains at 31 errors and 7 warnings. Git whitespace check passed. |
| Browser session and CSP | Vite and the built frontend passed authentication, logout, pending cancellation, account switching and CSP. Actual production Nginx browser checks also passed. |
| Browser workflows | Inventory details, keyboard focus inside the inventory form, employee creation and server settings save passed. A Collaborator submitted borrow and reservation requests. A Manager approved and rejected them, with required rejection comment verified. Return declaration and confirmation were exercised through their dialogs. |
| Procurement and exports | Browser order, in-transit and receipt actions passed. Purchase list PDF and XLSX downloaded, with PDF signature and received XLSX row confirmed. Analytics PDF and the existing receipt report export passed under Nginx CSP. |
| Office | Approved desktop and mobile map matched. Browser assertions confirmed 80 desks and ten enclosed room shapes, with seven enclosed offices and three meeting rooms from the protected geometry. Assignment, hybrid recurrence, profile, and Casablanca meeting creation and approval passed. |
| Docker development and production | Actual Compose images and runtime passed with fresh synthetic credentials, independent PostgreSQL 16 volumes and isolated ports. Development reached the API and verified applied migrations. Production verified internal database/API, loopback Nginx, nonroot runtime, fresh startup, migrations, synthetic Admin initialization and restart retention. |

## Visual comparison

Compared the baseline and candidate at 1440×1100 and 390×1000 for Dashboard, Inventory, Requests, Reservations, Purchases, Analytics, Settings and Collaborators. Used the same synthetic data for the matched comparison by forwarding candidate API traffic to the baseline review backend while serving the candidate's production frontend. All eight desktop page PNGs, four mobile page PNGs, both Office Map PNGs, and four desktop dialog PNGs were byte-identical. The remaining four mobile page pairs were visually equivalent in side-by-side inspection. Inventory, reservation, purchase and collaborator forms used their existing controls and were included in the dialog captures.

The tests sampled empty queues, populated tables, responsive scrolling, disabled rejection, keyboard focus, role-limited actions and office controls. Browser captures are representative. They do not enumerate every loading or error state, every role/page combination, or all keyboard paths. Existing lint diagnostics, large-bundle and development stream warnings remain.

## Git change summary

- Modified `PROJECT_ARCHITECTURE.md`, `frontend/src/app/StockDashboardApp.tsx`, and the Inventory, Purchases, Analytics, Settings and Collaborators page files.
- Replaced the existing forwarding implementations in `frontend/src/features/requests/RequestsPage.tsx`, `frontend/src/features/requests/MyRequestsPage.tsx` and `frontend/src/features/reservations/ReservationsPage.tsx`. Removed `frontend/src/features/requests/requestWorkflowPages.tsx` after updating its consumers.
- Added in `frontend/src/app/` the five hooks `useAppNavigation.ts`, `useNotificationSummary.ts`, `useStockData.ts`, `useProcurementData.ts` and `useSettingsData.ts`.
- Added in `frontend/src/features/requests/` the files `requestWorkflow.ts`, `ActionCommentModal.tsx`, `ConfirmReturnModal.tsx`, `DeclareReturnModal.tsx`, `MissingItemRequestModal.tsx`, `RequestDetailsModal.tsx` and `ReturnReportModal.tsx`. Added `frontend/src/features/reservations/ReservationModal.tsx`.
- Added in `frontend/src/features/inventory/` the files `inventoryWorkflow.ts`, `BuyPartModal.tsx`, `PartDetailsModal.tsx`, `PartModal.tsx` and `PartRequestModal.tsx`.
- Added `frontend/src/features/purchases/PurchaseModal.tsx`, `frontend/src/features/purchases/exportPurchaseList.ts`, and `frontend/src/features/analytics/downloadAnalyticsPdf.ts`.
- Added `frontend/src/features/settings/SettingsListSection.tsx`, `frontend/src/features/settings/useSettingsDraft.ts`, and the collaborator feature's `CollaboratorModal.tsx`, `RatingHistoryModal.tsx` and `StarRating.tsx`.
- Added `frontend/test/request-workflow.test.mjs` and this report. All changes remain unstaged. Screenshots, exports, logs and synthetic credentials are ignored.
