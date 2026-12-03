# Phase 4 independent performance review

**2026-12-02 · Africa/Casablanca**

**Branch** `AyDo-Task-22` · **Phase 3C baseline** `9809672f8c84cca0094d2950af84c5669fc280a2`

**Verdict. Approved for local commit.** The review reproduced the main
read-performance improvements, corrected the first-visit delay and the
verified correctness issues below, and passed isolated validation. No
critical or high-severity finding remains.

## Findings and corrections

| Severity | Finding and correction |
|---|---|
| Medium | Purchase and Suppliers now initiate reads on navigation. An older read could settle after a newer read, replacing the list refreshed after a mutation or page change. A per-session request sequence now guards data, errors, and loading state. `frontend/src/app/useProcurementData.ts:47`. |
| Medium | A failed deferred report import rejected from event handlers without visible recovery. Analytics and procurement exports now report a failure in the page. The built browser regression deliberately fails the Analytics export module request. `frontend/src/features/analytics/AnalyticsPage.tsx:121`, `frontend/src/features/purchases/PurchasesPage.tsx:366`. |
| Medium | A keyed Suspense boundary revealed a loading fallback for each cold route. The navigation transition now keeps the current page visible while its replacement loads, using a stable Suspense boundary around the page-scoped error boundary. Office tabs retain their common reconciliation key. `frontend/src/app/StockDashboardApp.tsx:280`, `frontend/src/app/useAppNavigation.ts:34`. |
| Low | A section scroll stopped observing even when a notification linked to an individual row that had yet to render. The observer now stays active until the row appears, a newer navigation starts, the session unmounts or the grace period ends. `frontend/src/app/useAppNavigation.ts:54`. |
| Low | PostgreSQL can return a different subset of rows with identical read state and creation time when a full sort becomes a limited sort. Both notification endpoints now use ascending ID within those previously unspecified ties. This keeps the limited summary aligned with the first 50 items in the full list. `backend/src/modules/notifications/notifications.service.ts:44`, `backend/test/division-api.postgres.test.cjs:368`. |
| Low | The browser harness could accept the previous document's heading after starting navigation. It now checks the new document's time origin. SQL plan capture moved to untimed warm-up, per-sample measurements are retained, and fixture timestamp normalization is restricted to timestamps generated during database setup. `tools/performance-browser.cjs:90`, `tools/performance-benchmark.cjs:120`. |

## Source and scope review

The incoming 19 modified tracked files and five new files all belong to
Phase 4. Local HEAD and the cached origin branch resolved to the baseline.
The detached baseline worktree supplied the control sources and build.
Runtime entities, migrations, lockfiles, deployment and HTTP security
configuration, Office geometry, floor-plan assets, branding, and stylesheet
sources match the baseline. The incoming compiled CSS differs only by the
generated `.static{position:static}` utility, with the same order of existing
rules. No application element uses that utility.

- **PERF-001.** The Dashboard and Login still load with the entry. React keeps
  the Office page instance across its tabs. The authenticated subtree is keyed
  to the session. Vite creates shared module dependencies and deferred
  route chunks. Chart code loads with Analytics. jsPDF, AutoTable and XLSX
  enter the module graph only on export.
- **PERF-002.** Startup supplier requests for Admin and Inventory Manager
  move to Purchase and Suppliers. The Office wrapper reuses only the layout
  for its mounted session and revision. A mutation or retry invalidates it.
  Authoritative dashboard and inventory reads retain their entry points.
- **PERF-003.** Workspace batches normalized account matching, preserves
  ambiguity rejection, and applies the existing employee and workstation
  predicates before returning data. It preserves response order, Full
  Présentiel, Monday-anchored Hybrid recurrence and Casablanca business dates.
- **PERF-004.** Meeting request and calendar readers batch room and requester
  data and use the existing strict overlap comparisons. Pending rows remain
  nonblocking, adjacent intervals remain valid, and unrelated approved
  bookings retain redacted details. Full history remains available.
- **PERF-005.** Analytics projections include every field read by the existing
  calculation and division predicates. Low-stock items retain their public
  shape. Inventory reads obtain the current threshold once per list.
- **PERF-006.** The Admin summary calculates full-history unread totals and
  the limited page from one statement snapshot. Other roles still apply
  workflow visibility checks before counting or slicing. Purchase reminders
  still execute before the summary and persist delivery and reminder dates
  together.
- **DB-004.** Query shape and hydration account for the measured gains.
  Index introduction would require selective plans, write overhead and
  deployment locking evidence. This phase leaves the schema unchanged.

Workspace, meeting and procurement mutation paths still take their original
advisory locks before authoritative conflict and stock checks. Authorization
entry points, transaction ownership, isolation, acquisition order and atomic
write boundaries are unchanged.

## Independent API latency

The control and candidate used the same Windows host, AMD Ryzen 5 5600H
with 12 logical processors and 15.9 GiB RAM, Node 24.16.0, PostgreSQL 18.4,
and locked dependencies. The API loop uses a fresh database for each block
and a warm-up request before timing. The order was baseline, candidate,
candidate, baseline, with 15 sequential samples per endpoint and block.
The table pools 30 samples per revision. Percentiles and quartiles use
nearest rank. Timing spans the HTTP request through complete body consumption.
SQL calls count promise-returning PostgreSQL driver calls on the request
path. The meter is identical in both revisions and adds per-call bookkeeping.
Accumulated driver time includes queueing and can exceed elapsed HTTP time.
Process CPU, heap delta and RSS include the server and harness. RSS also
depends on the preceding endpoints.

The large fixture contains 1,000 employees, 5,000 inventory parts, 25,000
requests, 10,000 purchases, 50,000 notifications, 10,000 workspace history
rows and 1,800 meetings. Each endpoint's comparison preserved payload length
and the normalized response across the four blocks.

| Endpoint and revision | n | Min ms | Median ms | p95 ms | Max ms | IQR ms | SQL calls |
|---|---:|---:|---:|---:|---:|---:|---:|
| Manager employees · baseline | 30 | 1,042.48 | 1,144.73 | 1,298.59 | 1,299.88 | 54.96 | 1,256 |
| Manager employees · candidate | 30 | 24.38 | 28.69 | 54.34 | 57.85 | 5.80 | 3 |
| Admin meeting history · baseline | 30 | 4,279.89 | 6,972.77 | 7,508.15 | 7,520.25 | 137.63 | 7,202 |
| Admin meeting history · candidate | 30 | 160.58 | 201.69 | 259.43 | 269.46 | 43.37 | 7 |
| Admin analytics · baseline | 30 | 2,636.53 | 2,819.09 | 3,498.60 | 3,742.42 | 365.53 | 6 |
| Admin analytics · candidate | 30 | 1,332.58 | 1,462.03 | 1,641.09 | 1,932.16 | 144.08 | 6 |
| Admin notification summary · baseline | 30 | 781.96 | 834.93 | 959.71 | 997.80 | 78.43 | 11 |
| Admin notification summary · candidate before tie fix | 30 | 72.73 | 82.50 | 124.55 | 175.63 | 12.07 | 11 |

These distributions reproduce the direction of the original five-sample
results at different absolute latencies. They describe this loopback workload
and measure no production latency.

To reproduce, prepare both revisions and a loopback PostgreSQL cluster
using the [implementation report](PHASE_4_PERFORMANCE_REPORT.md).
Copy the same reviewed scripts into the detached baseline worktree.
Set `PERF_SIZE=large`, `PERF_SAMPLES=15` and
`PERF_ENDPOINTS=manager-employees,admin-meetings,admin-analytics,admin-notifications`
for each of the four alternating blocks. Use a distinct output label for each
invocation of `node tools/performance-benchmark.cjs <label>`.
Use `PERF_WRITE_ONLY=1` without `PERF_ENDPOINTS` for each fresh write wave.
Use `PERF_BROWSER=1` with the small fixture to trace navigation and
`PERF_FRONTEND_DIST` to replay a saved incoming production build.

### API equivalence after corrections

The final build and baseline matched all 33 endpoint and fixture-size pairs
in raw response length and normalized content, including row order, IDs,
financial amounts, inventory quantities, notification counts and scheduling
dates. The comparison gated on JSON digests after replacing only
`createdAt` and `updatedAt` values generated within the fixture setup
interval. Fixed notification creation times and the actual business dates
remained in the comparison. These are three-sample medians for the final
equivalence batches, separate from the 30-sample latency study.

| Endpoint | Small median ms | Medium median ms | Large median ms | Large SQL calls | Large response bytes |
|---|---:|---:|---:|---:|---:|
| Manager workspace employees | 55.25 → 8.81 | 210.95 → 14.76 | 597.30 → 26.03 | 1,256 → 3 | 36,444 |
| Manager workspace assignments | 49.37 → 12.69 | 202.33 → 40.35 | 605.46 → 174.46 | 1,257 → 4 | 679,473 |
| Admin meeting list | 467.88 → 23.54 | 1,341.72 → 52.15 | 3,054.85 → 104.76 | 7,202 → 7 | 1,089,787 |
| Admin room calendar | 75.80 → 16.92 | 49.32 → 12.10 | 48.92 → 11.20 | 112 → 8 | 18,604 |
| Manager room calendar | 141.19 → 14.57 | 83.07 → 11.59 | 81.00 → 11.78 | 202 → 8 | 18,631 |
| Admin analytics | 30.93 → 18.48 | 249.40 → 137.55 | 1,659.97 → 739.16 | 6 → 6 | 3,356,010 |
| Manager analytics | 24.24 → 12.19 | 239.35 → 88.39 | 1,126.08 → 444.36 | 6 → 6 | 1,185,032 |
| Admin notification summary | 12.09 → 9.63 | 90.83 → 13.40 | 471.43 → 44.42 | 11 → 11 | 18,384 |
| Manager notification summary | 21.21 → 16.24 | 306.94 → 102.80 | 2,308.14 → 462.01 | 5 → 5 | 18,369 |
| Viewer notification summary | 2.82 → 3.71 | 2.95 → 3.22 | 5.29 → 5.45 | 2 → 2 | 461 |
| Admin inventory | 35.92 → 9.12 | 182.23 → 37.21 | 892.54 → 139.60 | 5,005 → 3 | 7,756,952 |

The 30-sample candidate-only rerun after the notification tie-order
correction measured 42.27 ms minimum, 45.31 ms median, 58.43 ms p95,
78.65 ms maximum and 4.65 ms IQR. It reproduced the original improvement
with the reviewed ordering. Viewer notification results were within
1 ms of the control medians and retained two SQL calls.

### Scaling and query plans

With `PERF_MEETING_COUNT=12000` the candidate returned all 12,000 history
rows in seven statements. Its median was 682.64 ms over three requests
and the response was 7,281,789 bytes. Query count stays bounded;
transferring complete history still has a payload and rendering cost.

With `PERF_RECIPIENTS=128` and `PERF_EXPLAIN=1`, the fixture distributed
50,000 notices across 128 recipients and added 126 linked accounts. The
candidate Admin summary returned 50 rows in 11 statements and had a
19.15 ms three-sample median. Its page plan used Seq Scan → WindowAgg →
Sort → Limit, with 770 shared buffer hits and 3.98 ms execution.
Workspace employee listing stayed at three statements. Its batched
normalized user lookup matched 127 accounts in 0.67 ms with three shared
buffer hits. This distribution gives a plausible case to evaluate recipient
and read-order indexes, but the measured query already completes quickly
and the review lacks index write-cost evidence. No index is part of Phase 4.

## Bundle and browser review

| JavaScript bytes | Phase 3C | Incoming Phase 4 | Reviewed candidate |
|---|---:|---:|---:|
| Initial raw | 2,183,269 | 288,718 | 288,949 |
| Initial gzip | 701,115 | 91,377 | 91,450 |
| Total emitted raw | 2,559,162 | 2,572,216 | 2,572,893 |
| Total emitted gzip | 805,564 | 827,611 | 827,808 |

Initial bytes sum the scripts and module preloads in the HTML. The browser
resource trace independently identified the corresponding three startup
modules on the incoming candidate and one on the control. The final
candidate reduces initial gzip by 87.0%. Total gzip grows by 2.8%.
The emitted export and feature modules still exist. Additional chunk
boundaries add module glue and reduce the repetition that gzip can exploit
within any one file. Gzip sums per-file output at level 9, and represents
the build rather than a single user's downloaded payload.

### First-visit navigation

The incoming build reproduced the Inventory delay in all four roles.
Warm-cache Inventory took 318–345 ms while the last JavaScript resource
response finished in 3–6 ms. Warm Office Map took 366–430 ms while the
last JavaScript response finished in 2–12 ms. The installed React DOM
renderer has a 300 ms fallback throttle. The gap persisted when transfers
were essentially local cache lookups, and tracks the keyed boundary's
fallback timing. Office Map also needs populated layout and catalog data
before its first workstation can render.

The reviewed navigation keeps the already visible page during the route
transition. Feature and export modules still load on demand. Intent or idle
preloads would transfer feature code earlier and would leave the keyed
fallback behavior in place on a click without advance notice. The retained
change addresses the rendering delay without adding speculative network
requests.

The headless Chrome 158.0.8127.38 experiment used both frontend builds with
the same candidate API, a 1440 × 1100 viewport, and three cold and three
warm navigations per role. Each cold run cleared the HTTP cache. Every
navigation waited for the new document before recording startup. Figures
below are medians from the click to the feature heading or first workstation.

| Role | Inventory cold / warm, ms | Office Map cold / warm, ms |
|---|---:|---:|
| Admin | 355 / 337 → 83 / 83 | 427 / 403 → 102 / 75 |
| Inventory Manager | 338 / 345 → 67 / 68 | 395 / 430 → 78 / 62 |
| Collaborator | 322 / 321 → 60 / 70 | 380 / 383 → 71 / 70 |
| Viewer | 318 / 318 → 66 / 76 | 366 / 365 → 75 / 68 |

Inventory still owes a first visit's module evaluation and render work.
The final build preserves the startup savings and avoids eagerly fetching
Inventory, Office or export code.

The same-day Phase 3C control rendered Inventory in 15–22 ms cold and
16–21 ms warm. Its Office Map took 84–93 ms cold and 79–92 ms warm.
Thus the reviewed Inventory first visit still costs roughly 38–68 ms
more than the eager build, while Office Map is within roughly 20 ms of
baseline on cold runs and faster across the warm runs.

| Role | Meaningful startup cold / warm, ms | LCP cold / warm, ms |
|---|---:|---:|
| Admin | 194 / 115 → 90 / 82 | 168 / 108 → 68 / 64 |
| Inventory Manager | 173 / 129 → 77 / 76 | 156 / 120 → 64 / 60 |
| Collaborator | 164 / 102 → 71 / 85 | 144 / 104 → 56 / 60 |
| Viewer | 180 / 114 → 77 / 85 | 152 / 112 → 64 / 64 |

Median startup blocking time was 0 ms in all these browser samples.

| Role | Phase 3C startup requests | Reviewed startup requests | Decoded startup response bytes, Phases 3C → 4 |
|---|---:|---:|---:|
| Admin | 11 | 10 | 792,378 → 791,751 |
| Inventory Manager | 10 | 9 | 159,459 → 158,832 |
| Collaborator | 5 | 5 | 66,448 → 66,448 |
| Viewer | 6 | 6 | 115,485 → 115,485 |

The final per-page census matches the
[implementation census](PHASE_4_PERFORMANCE_REPORT.md#perf-001-and-perf-002).
The one startup request reduction for management roles is a deferral.
Purchase and Suppliers each issue a fresh supplier read on entry. The
redundant Office layout read was eliminated on navigation within the
mounted workspace tabs, while revision and retry invalidation still
trigger an authoritative refresh.

## Concurrent writes

Five independent waves per size and revision each started from a freshly
migrated and seeded database. The revision order alternated by wave. Each
workflow submitted eight simultaneous operations against distinct parts,
employees or dates. The meeting approvals shared one room. The transaction
meter spans the start of the PostgreSQL `START TRANSACTION` call through the
end of `COMMIT`. The lock meter times the advisory-lock statement in the
driver and includes driver and statement overhead. HTTP timing includes
receiving the response body. There are 40 operation samples per cell.

| Size and workflow | Median ops/s | Range of wave throughput, ops/s | HTTP median / p95 ms | SQL calls per wave |
|---|---:|---|---|---:|
| Small stock requests | 31.25 → 35.45 | 28.25–33.55 → 28.70–36.44 | 163.73 / 216.95 → 156.76 / 225.33 | 80 → 80 |
| Small receipts | 73.92 → 69.82 | 64.89–80.36 → 67.41–75.27 | 69.22 / 112.32 → 69.71 / 113.34 | 112 → 112 |
| Small assignments | 58.30 → 60.03 | 56.71–63.48 → 56.52–65.17 | 80.18 / 136.19 → 83.28 / 132.19 | 97 → 97 |
| Small meeting approvals | 47.04 → 54.41 | 42.74–56.15 → 43.82–56.80 | 92.61 / 168.22 → 90.31 / 154.35 | 144 → 144 |
| Medium stock requests | 31.52 → 31.67 | 24.52–35.34 → 20.37–33.41 | 178.27 / 255.39 → 184.78 / 308.62 | 80 → 80 |
| Medium receipts | 66.75 → 55.31 | 44.03–80.35 → 49.06–61.32 | 80.09 / 146.62 → 91.34 / 144.29 | 112 → 112 |
| Medium assignments | 23.51 → 21.05 | 20.69–27.06 → 15.36–24.93 | 199.74 / 347.35 → 225.53 / 404.94 | 97 → 97 |
| Medium meeting approvals | 51.72 → 48.90 | 45.88–57.52 → 33.35–49.93 | 84.25 / 153.84 → 96.73 / 173.89 | 144 → 144 |

| Size and workflow | Transaction median / p95 ms | Advisory lock median / p95 ms |
|---|---|---|
| Small stock requests | 63.90 / 96.10 → 65.77 / 96.66 | 46.79 / 75.09 → 47.70 / 78.47 |
| Small receipts | 58.57 / 98.45 → 58.88 / 99.02 | 45.35 / 85.45 → 45.84 / 87.11 |
| Small assignments | 69.79 / 123.96 → 70.57 / 120.30 | 49.86 / 105.70 → 49.74 / 102.92 |
| Small meeting approvals | 70.76 / 141.95 → 71.73 / 126.35 | 51.62 / 115.75 → 51.94 / 104.08 |
| Medium stock requests | 75.12 / 110.19 → 77.26 / 109.42 | 58.10 / 90.93 → 59.72 / 87.68 |
| Medium receipts | 70.47 / 127.44 → 75.81 / 124.74 | 48.45 / 105.93 → 55.96 / 106.99 |
| Medium assignments | 188.78 / 329.89 → 212.88 / 387.80 | 151.06 / 295.97 → 174.50 / 330.25 |
| Medium meeting approvals | 69.49 / 136.18 → 78.92 / 150.26 | 50.38 / 112.26 → 59.61 / 122.64 |

The original small meeting and medium stock throughput reductions did not
recur. Small receipts stayed within overlapping ranges and had nearly
identical HTTP, transaction and lock distributions. Medium receipt median
throughput remained lower in this run, while the p95 HTTP, transaction and
lock durations were 146.62 → 144.29, 127.44 → 124.74 and 105.93 → 106.99 ms.
Medium assignment and meeting results also varied with lock duration.
All groups issued the same query counts and the reviewed write paths use
the same transactions, authorization and lock ordering. The overlapping
ranges and small number of independent waves leave the medium median
differences inconclusive. The review accepts that uncertainty and retains
the transaction guarantees.

## Correctness and validation

- All 167 backend tests and 35 frontend tests passed. Both production
  builds, the backend unused-symbol check and `git diff --check` passed.
  Frontend lint remains at 30 errors and seven warnings.
- The PostgreSQL suites cover migration replay and rollback, normalized
  identity ambiguity, role, division and ownership protections, stock
  conservation, receipt atomicity, reminder persistence and rollback,
  recurrence conflicts, private offices, meeting privacy and concurrency.
- Development and built-CSP browser checks covered authentication, account
  switching, intercepted lazy navigation, late notification targets, supplier
  request races, layout revision invalidation, export failure and successful
  PDF and XLSX downloads.
- New isolated development and production Compose projects passed fresh
  startup, health and migration checks. The production backend ran as a
  nonroot user. PostgreSQL and API ports were internal and Nginx bound
  to loopback. Fixtures verified restart persistence, inventory, request
  and return flows, employee and settings changes, and procurement receipt
  with a fresh workbook.
- Office browser acceptance covered zoom, selection, 80 workstations,
  seven enclosed offices, three meeting rooms, assignment and recurrence
  workflows, creation and approval, and desktop and mobile navigation.

Matched baseline and final Office Map captures used the same Casablanca
date, seeded geometry and Chrome version. At 390 × 1000 the PNGs were
byte-identical. At 1440 × 1100, 109 of 1,584,000 pixels differed
(0.0069%), confined to antialiasing along workstation glyph edges. The
desk positions, furniture, room identities, colors and layout matched.

## Remaining limitations

The local browser and database runs establish comparative behavior on one
host. Production latency and transfer costs will vary with hardware,
network, caching and recipient distribution. Full history and low-stock
rows retain their API payload size. Large-history pagination, if needed,
requires separate contract approval. The five medium write waves cannot
settle the question of small throughput differences under sustained load.
Existing frontend lint debt remains at the approved ceiling.

## Git change summary

The final tree has 19 modified tracked files and six additions relative to
Phase 3C. The review kept benchmark results, browser output and fixture
credentials outside Git.

| Area | Files and changes |
|---|---|
| Application shell | `StockDashboardApp.tsx`, `useAppNavigation.ts`, `useProcurementData.ts` and new `PageLoadBoundary.tsx` |
| Feature visibility and reports | `OfficeManagementPage.tsx`, `AnalyticsPage.tsx`, `PurchasesPage.tsx`, `PurchaseReportModal.tsx` and `exportPurchaseList.ts` |
| Backend reads | `workspace.service.ts`, `meeting-rooms.service.ts`, new `meeting-read-context.ts`, `analytics.service.ts`, `parts.service.ts`, `notifications.service.ts` and `notification-workflow-summary.ts` |
| Regression coverage | `division-api.postgres.test.cjs`, `meeting-rooms.postgres.test.cjs`, `workspace.postgres.test.cjs` and `auth-security-check.cjs` |
| Benchmarking and documentation | New `performance-benchmark.cjs`, `performance-browser.cjs`, `PHASE_4_PERFORMANCE_REPORT.md` and this report, plus `PROJECT_ARCHITECTURE.md` |
