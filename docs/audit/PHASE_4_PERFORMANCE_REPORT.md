# Phase 4 performance report

This report records the implementation snapshot. The
[independent final review](PHASE_4_FINAL_REVIEW.md) records the reviewed
bundle, follow-up fixes, repeated latency and write comparisons, and final
validation.

## Executive summary

Phase 3C passed independent review at
`9809672f8c84cca0094d2950af84c5669fc280a2`. The resumed validation used
that commit in a detached worktree and preserved the existing unstaged
candidate. Local HEAD and the cached origin reference matched the baseline.

Initial JavaScript fell 86.8% raw and 87.0% gzip. Large Manager employee and
Admin meeting-list reads fell from 1,256 and 7,202 SQL calls respectively to
3 and 7. Large Admin notification p95 fell 92%. All 33 sampled endpoint
responses matched in serialized length and normalized content. First visits
to Inventory and Office Map got slower as their code moved off the entry
path. No migration was added.

## Reproduction

The benchmark uses an AMD Ryzen 5 5600H, 12 logical processors, 15.9 GiB RAM,
Windows, Node 24.16.0, PostgreSQL 18.4 and Chrome 158.0.8127.38. API numbers
are medians and nearest-rank p95 from five sequential loopback requests per
endpoint. SQL time is median accumulated driver wall time, so concurrent
queries can sum to more than the HTTP latency. RSS is process-wide and depends
on preceding endpoints. The JSON also records CPU and heap changes. Browser
tests use a built frontend, same-origin API, 1440 × 1100 viewport and five cold
and five warm runs per role. Cold runs clear the Chrome HTTP cache and warm
runs reuse it. Meaningful load is the authenticated page heading with logout
available. Startup API bytes are decoded response bytes. The benchmark captures
LCP and sums the portion of each startup long task above 50 ms. Route timings run
from the click to the first corresponding feature element. A separate Chrome
DevTools trace counts requests started during navigation through 250 ms after
that element appears, so requests already issued by the previous page do not
count again. One additional navigation pass per role records the paths for
each available page after startup data has loaded.

Use a disposable PostgreSQL cluster bound to loopback on a nondefault port.
Set `PERF_PG_PORT`, `PERF_PG_USER` and `PERF_PG_PASSWORD` for a synthetic
role with permission to create databases. Copy both benchmark scripts into
the `tools` directory of a detached baseline worktree at `9809672`. Run
the following from each checkout using the same locked dependencies, cluster,
browser and sample count. Use `baseline` for `$revision` in that worktree.

```powershell
$env:VITE_API_URL = '/api'
npm.cmd --prefix frontend ci
npm.cmd --prefix backend ci
npm.cmd --prefix frontend run build
npm.cmd --prefix backend run build
$env:PERF_BROWSER = '1'
$revision = 'candidate'
foreach ($size in 'small', 'medium', 'large') {
    $env:PERF_SIZE = $size
    node tools/performance-benchmark.cjs "$revision-$size"
    if ($LASTEXITCODE -ne 0) { throw "Benchmark failed for $size" }
}
```

Set `PERF_CHROME` if Chromium is outside the default Windows location.
`PERF_SAMPLES` defaults to 5. Only the small run uses Chrome. Set
`PERF_BROWSER=census` to collect the per-page request trace without running the
cold and warm browser timing loops. The harness
applies migrations and seeds a unique database per run. Results, PNGs and
browser state go under ignored `.tmp/performance`. Response digests normalize
fixture-run creation/update timestamps and retain business dates. SQL plans
include the first observed parameters for each distinct endpoint SELECT shape
and are collected after the timed endpoint samples. The small,
medium and large fixtures have the following sizes.

| Records | Small | Medium | Large |
|---|---:|---:|---:|
| Employees | 50 | 300 | 1,000 |
| Inventory parts | 100 | 1,000 | 5,000 |
| Part requests | 200 | 5,000 | 25,000 |
| Purchases | 100 | 2,000 | 10,000 |
| Notifications | 500 | 10,000 | 50,000 |
| Workspace assignment records | 100 | 2,000 | 10,000 |
| Meeting booking records | 200 | 800 | 1,800 |

Meeting fixture sizes were capped because the baseline performs four reads per
historical item. The fixtures include four user roles, linked and unlinked
employee identities, division scopes, inventory images, mixed workflow states
and historical records. Existing integration tests cover empty results,
rounding, nullable inputs, recurrence, local dates and transactional scenarios.

## PERF-001 and PERF-002

| Production asset bytes | Before | After | Change |
|---|---:|---:|---:|
| Initial JS raw | 2,183,269 | 288,718 | −86.8% |
| Initial JS gzip | 701,115 | 91,377 | −87.0% |
| Total JS raw | 2,559,162 | 2,572,216 | +0.5% |
| Total JS gzip | 805,564 | 827,611 | +2.7% |
| CSS raw | 73,997 | 74,021 | +24 bytes |
| CSS gzip | 14,435 | 14,439 | +4 bytes |
| Image assets raw | 1,689,031 | 1,689,031 | 0 bytes |
| Image assets gzip | 1,643,141 | 1,643,141 | 0 bytes |

Initial JavaScript sums the entry and module preloads referenced by the HTML.
Total JavaScript sums the emitted files, including deferred libraries and
optional export code. Startup loads the entry and its shared runtime/API
dependencies. Inventory,
requests, employee, settings, procurement, Office and Analytics code loads on
navigation. The largest deferred JavaScript assets are the XLSX library
(863 kB raw), jsPDF (400 kB), and Analytics with Recharts (366 kB). AutoTable
adds 30 kB on PDF export. The complete per-asset manifest and browser-observed
module requests are in the JSON.

| Role | Startup API calls | Startup bytes | Cold heading ms | Warm heading ms | Cold LCP ms | Cold blocking ms |
|---|---:|---:|---:|---:|---:|---:|
| Admin | 11 → 10 | 792,378 → 791,751 | 154 → 78 | 123 → 78 | 144 → 68 | 0 → 0 |
| Inventory Manager | 10 → 9 | 159,459 → 158,832 | 150 → 74 | 112 → 76 | 148 → 64 | 0 → 0 |
| Collaborator | 5 → 5 | 66,448 → 66,448 | 161 → 75 | 102 → 82 | 144 → 68 | 0 → 0 |
| Viewer | 6 → 6 | 115,485 → 115,485 | 160 → 79 | 115 → 85 | 160 → 60 | 0 → 0 |

Warm LCP for the four roles was respectively 108 → 64, 108 → 56, 96 → 56
and 116 → 56 ms. Median warm blocking time was 0 ms for all four roles on
both builds.

| Role | Inventory cold / warm ms | Office Map cold / warm ms | My Workspace cold / warm ms |
|---|---|---|---|
| Admin | 20 / 19 → 335 / 322 | 101 / 82 → 391 / 383 | 10 / 8 → 12 / 8 |
| Inventory Manager | 20 / 20 → 328 / 322 | 80 / 90 → 396 / 381 | 16 / 15 → 15 / 13 |
| Collaborator | 19 / 20 → 348 / 326 | 79 / 85 → 389 / 380 | 14 / 15 → 14 / 13 |
| Viewer | 17 / 17 → 342 / 322 | 87 / 85 → 381 / 378 | 14 / 15 → 15 / 13 |

The initial visit to a deferred page can include React's Suspense transition
and module evaluation even after warming HTTP cache. The local sample captures
that visible delay. The supplier request moves from startup to Purchase or
Suppliers for both management roles. Dashboard requests remain authoritative.
The map starts seven reads for the layout, room and employee catalogs,
workstation availability and three room calendars. The candidate defers the
map-specific reads on workspace and meeting tabs. A preliminary candidate
added a redundant layout request on Map-to-My Workspace navigation. The
mounted Office component now reuses the same layout revision for those
tabs. The component refreshes it on an Office change, explicit retry or
subsequent map entry, and the authenticated session owns the component.

The navigation pass measured these requests after startup. A dash indicates
a destination outside the role's navigation. For Meeting Room Reservations
the trace waited for room cards so the catalog-dependent calendar and Admin
history requests could start before the next navigation.

| Page | Admin | Inventory Manager | Collaborator | Viewer |
|---|---:|---:|---:|---:|
| Dashboard | 0 → 0 | 0 → 0 | — | 0 → 0 |
| Inventory | 1 → 1 | 1 → 1 | 1 → 1 | 1 → 1 |
| Reservations | 0 → 0 | 0 → 0 | — | 0 → 0 |
| Requests | 0 → 0 | 0 → 0 | — | — |
| My Requests | — | — | 0 → 0 | — |
| Collaborators | 1 → 1 | 1 → 1 | — | — |
| Suppliers | 0 → 1 | 0 → 1 | — | — |
| Purchase | 0 → 1 | 0 → 1 | — | — |
| Analytics | 0 → 0 | 0 → 0 | — | 0 → 0 |
| Settings | 0 → 0 | — | — | — |
| Office Map | 7 → 7 | 7 → 7 | 7 → 7 | 7 → 7 |
| Workstation Assignments | 1 → 1 | 1 → 1 | — | — |
| Meeting Room Reservations | 7 → 7 | 5 → 5 | 5 → 5 | 5 → 5 |
| My Workspace | 1 → 1 | 1 → 1 | 1 → 1 | 1 → 1 |
| Workspace Requests | 2 → 2 | 2 → 2 | 2 → 2 | 2 → 2 |

## PERF-003 through PERF-006

| Endpoint | Small SQL calls | Medium SQL calls | Large SQL calls | Large median ms | Large p95 ms |
|---|---:|---:|---:|---:|---:|
| Manager workspace employees | 69 → 3 | 381 → 3 | 1,256 → 3 | 531 → 22 | 607 → 27 |
| Manager workspace assignments | 70 → 4 | 382 → 4 | 1,257 → 4 | 631 → 132 | 653 → 151 |
| Admin meeting history | 802 → 7 | 3,202 → 7 | 7,202 → 7 | 3,194 → 112 | 3,330 → 142 |
| Admin meeting calendar | 112 → 8 | 112 → 8 | 112 → 8 | 49 → 12 | 86 → 15 |
| Manager meeting calendar | 202 → 8 | 202 → 8 | 202 → 8 | 81 → 12 | 93 → 12 |
| Admin analytics | 6 → 6 | 6 → 6 | 6 → 6 | 1,486 → 782 | 1,559 → 826 |
| Manager analytics | 6 → 6 | 6 → 6 | 6 → 6 | 1,096 → 419 | 1,173 → 465 |
| Admin notifications | 11 → 11 | 11 → 11 | 11 → 11 | 444 → 41 | 506 → 42 |
| Manager notifications | 5 → 5 | 5 → 5 | 5 → 5 | 2,321 → 421 | 2,463 → 441 |
| Viewer notifications | 2 → 2 | 2 → 2 | 2 → 2 | 4.98 → 4.98 | 5.61 → 5.30 |
| Admin inventory | 105 → 3 | 1,005 → 3 | 5,005 → 3 | 954 → 140 | 1,018 → 146 |

Workspace batches account identity resolution with the original normalized
email match and ambiguity rules. Availability groups assignments by workstation.
Schedule predicates, ordering and access scope use the existing rules.

Meeting reads batch room, requester and interval data and index approved
intervals in memory for overlap checks. Current calendars retain date filtering.
The list preserves full history and sent 1,089,787 bytes for the large fixture.
Pagination would require a separately approved contract and UI change.

Analytics narrows collaborator, request-join and purchase projections. Large
Admin median accumulated SQL time fell from 1,169 to 596 ms, with RSS at that
point falling from 539 to 418 MiB. CPU time over the five measured requests
fell from 8,406 to 4,281 ms. The complete Admin payload stayed at
3,356,010 bytes because the contract returns full low-stock items. Small Manager
analytics took 15.32 → 16.65 ms in the final small run. Inventory list resolves
the configured threshold once per read. RSS measured after the large
inventory samples fell from 679 to 476 MiB, including retained allocations
from preceding endpoints.

The Admin notification summary reads one limited page and full-history unread
counts from one snapshot. SQL workflow counts and narrower Manager reads
reduce hydration. Role filtering and reminder transactions remain active.
Small Viewer notifications were slightly slower (2.25 → 2.76 ms median).

## DB-004 and concurrent writes

The harness inventories existing indexes and saves PostgreSQL
`EXPLAIN (ANALYZE, BUFFERS)` JSON. These large-fixture nodes are taken from
the observed endpoint SELECT shapes or from the common room/date probe.

| Query | Baseline plan | Candidate plan | Execution time | Shared buffer hits |
|---|---|---|---:|---:|
| Admin notification page | Sequential scan and sort, 25,008 rows returned | Sequential scan, window counts, sort and limit, 50 rows returned | 47.16 → 60.38 ms | 770 → 778 |
| Analytics request joins | Hash join, 25,008 rows | Hash join, narrower joined columns | 25.59 → 14.95 ms | 436 → 436 |
| Meeting room/date probe | Bitmap heap scan with room filtering | Bitmap heap scan with room filtering | 0.056 → 0.082 ms | 5 → 5 |
| Workspace account lookup | Sequential scan of four accounts per lookup | One batched scan of four accounts | 0.031 → 0.063 ms | 1 per lookup → 1 total |

The notification window still scans the recipient history to count all unread
items. It returns far fewer rows for hydration even though the sampled SQL
statement alone took longer. The synthetic recipient distribution and four
accounts limit what these plans establish about lookup selectivity.
Existing partial indexes serve approved room intervals, active dated
maintenance blocks and active workspace assignment relationships. The
normalized account index supports identity resolution. The fixture exposed no
case where a new index was necessary to realize the measured gains. A
recipient/order index merits reconsideration under a distribution with many
recipients and with write costs measured. Aggregate workflow statuses,
analytics-wide projections and workspace history would each need separate
selectivity and overhead measurements before index changes.

| Concurrent operations per second | Small | Medium | Large |
|---|---:|---:|---:|
| Manager notification reads | 65.23 → 62.36 | 3.80 → 9.36 | 0.66 → 2.23 |
| Stock requests | 109.89 → 100.00 | 77.13 → 66.17 | 78.25 → 80.29 |
| Procurement receipts | 114.94 → 91.06 | 121.59 → 82.42 | 105.15 → 106.37 |
| Workspace assignments | 97.23 → 88.77 | 30.12 → 25.23 | 8.24 → 8.98 |
| Meeting approvals | 87.12 → 72.19 | 59.30 → 53.62 | 47.98 → 52.46 |

| Advisory-lock statement p95 ms | Small | Medium | Large |
|---|---:|---:|---:|
| Stock requests | 36.96 → 39.49 | 61.33 → 58.49 | 41.56 → 57.48 |
| Procurement receipts | 48.55 → 62.24 | 48.38 → 70.87 | 59.42 → 57.45 |
| Workspace assignments | 64.31 → 69.00 | 226.36 → 257.91 | 830.06 → 767.20 |
| Meeting approvals | 62.53 → 76.96 | 90.22 → 101.26 | 117.90 → 107.88 |

The read batch uses 12 concurrent summary reads. Write batches submit eight
independent operations at once per workflow. Stock requests and receipts use
distinct inventory parts. Workspace assignments use distinct desks and
employees. Meeting approvals use distinct dates in the same room. The
benchmark measures each advisory-lock SQL statement as observed by the
driver, including statement overhead. Both versions issued eight notification
insert statements in each stock, procurement and meeting batch and one per
workspace batch. Throughput varied across the single eight-operation waves.
Workspace history produced the longest lock delays. The tests separately
exercise competing writes, conflicts and rollback.

## Validation and change inventory

- Production TypeScript/Vite and backend builds passed. Backend unused-symbol
  checks passed. Frontend lint reported 30 errors and seven warnings
  compared with Phase 3C's 31 errors and seven warnings.
- All 167 backend tests and 35 frontend tests passed. The backend run used
  fresh PostgreSQL fixtures and included migration, authorization, rollback,
  concurrency and bounded workspace and meeting query-count coverage.
  It exercised JWT verification, proxy and CORS rules, rate limiting,
  division and ownership checks, ambiguous identities, stock conservation,
  notification privacy, workspace recurrence and competing room approvals.
  A 75-item Admin notification fixture verifies history-wide
  counts and the 50-item page. Vite and built CSP
  authentication/session checks and Office desktop/mobile acceptance passed.
  The built browser test verifies deferred route and export assets, holds
  the Requests chunk to exercise notification scrolling after it renders,
  and releases a deferred Admin navigation after logout and Collaborator
  login to verify that the new session retains its own page. It also verifies
  Office layout reuse and invalidation on a workspace revision.
- Fresh development and production Docker Compose projects reached healthy
  state. Production used internal PostgreSQL and API, loopback-only Nginx,
  nonroot runtime and synthetic credentials. Migration restart, auth, role
  navigation, employee/settings, inventory, approval, rejection and return,
  procurement receipt, charts and PDF/XLSX exports passed. The procurement
  export rerun used an empty download directory and parsed the new workbook
  to verify the received purchase.
- Matched Office Map screenshots were byte-identical at 1440 × 1100 and
  390 × 1000. Browser checks covered 80 workstations and 10 combined enclosed
  offices and meeting rooms. The room catalog confirms the three meeting IDs.
- `StockDashboardApp.tsx`, `PageLoadBoundary.tsx`, `useAppNavigation.ts` and
  `useProcurementData.ts` own route loading, deferred notification targets and
  supplier reads. `OfficeManagementPage.tsx` owns Office read gating.
  `AnalyticsPage.tsx`, `PurchasesPage.tsx`, `PurchaseReportModal.tsx` and
  `exportPurchaseList.ts` own deferred export calls.
- `workspace.service.ts`, `meeting-rooms.service.ts` and
  `meeting-read-context.ts` own batched Office reads. `analytics.service.ts`
  owns projections. `parts.service.ts` owns threshold reuse.
  `notifications.service.ts` and `notification-workflow-summary.ts` own
  bounded summary retrieval and workflow counts.
- `meeting-rooms.postgres.test.cjs`, `workspace.postgres.test.cjs` and
  `division-api.postgres.test.cjs` cover bounded queries, authorization and
  notification history. `auth-security-check.cjs` covers lazy browser resources.
  `performance-benchmark.cjs` and `performance-browser.cjs` reproduce the
  metrics. This report and `PROJECT_ARCHITECTURE.md` describe the changes.

The Git diff contains 19 modified and five new files, with no staged changes.
`git diff --check` and Node syntax checks for the benchmark and browser
regression scripts passed.
Benchmark data, screenshot captures and synthetic credentials are ignored.

The synthetic loopback timings do not establish production network latency.
The main follow-up is first-visit latency for deferred pages. Other candidates
are a paginated meeting history contract, recipient-distribution index
measurements and a versioned compact Analytics response if consumers can
adopt it. All changes remain unstaged.
