import { defaultInventoryCategories as categoryNames } from "../settings/settingsDefaults"
import {
  Bar,
  BarChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"
import { Download } from "lucide-react"
import { useState } from "react"
import type { AuthUser } from "../auth/authTypes"
import type { Collaborator } from "../collaborators/collaboratorsTypes"
import type { Part } from "../inventory/inventoryTypes"
import type { Purchase } from "../purchases/purchasesTypes"
import type { MissingItemRequest, PartRequest } from "../requests/requestsTypes"
import type { AnalyticsSummary } from "./analyticsTypes"
import { StatCard } from "../dashboard/DashboardCards"
import { AnalyticsTable, ChartCard } from "./AnalyticsCharts"
import { formatMoney as formatCurrency } from "../../shared/utils/formatMoney"

const chartPalette = ["#4E2D8C", "#63D2B2", "#D0006F", "#A896D8", "#8B879B"]
const categoryColorMap = Object.fromEntries(
  categoryNames.map((category, index) => [
    category,
    chartPalette[index % chartPalette.length],
  ])
) as Record<string, string>

function PartStatusBadge({ status }: { status: string }) {
  const classes =
    status === "Available"
      ? "bg-green-100 text-green-800"
      : status === "Low Stock"
        ? "bg-orange-100 text-orange-800"
        : status === "Not Available"
          ? "bg-red-100 text-red-800"
          : status === "Reserved"
            ? "bg-[var(--magenta-soft)] text-[var(--magenta)]"
            : status === "Borrowed"
              ? "bg-[#EFEAFB] text-[#4E2D8C]"
              : status === "Damaged"
                ? "bg-gray-200 text-gray-800"
                : "bg-gray-100 text-gray-800"

  return (
    <span
      className={`inline-flex rounded-full px-3 py-1 text-sm font-semibold ${classes}`}
    >
      {status}
    </span>
  )
}
export function AnalyticsPage({
  analyticsSummary,
  isLoadingAnalytics,
  analyticsError,
  currentUser,
  parts,
  partRequests,
  missingItemRequests,
  purchases,
  collaborators,
  users,
  lowStockThreshold,
}: {
  analyticsSummary: AnalyticsSummary | null
  isLoadingAnalytics: boolean
  analyticsError: string | null
  currentUser: AuthUser
  parts: Part[]
  partRequests: PartRequest[]
  missingItemRequests: MissingItemRequest[]
  purchases: Purchase[]
  collaborators: Collaborator[]
  users: AuthUser[]
  lowStockThreshold: number
}) {
  const [exportError, setExportError] = useState("")
  const inventoryByCategory =
    analyticsSummary?.inventoryByCategory.map((category) => ({
      name: category.category,
      value: category.count,
    })) || []
  const divisionAnalytics = analyticsSummary?.reservationsByDivision || []
  const groupAnalytics = analyticsSummary?.borrowedPartsByGroup || []
  const currency = analyticsSummary?.currency || "EUR"
  const spendingByCategory = analyticsSummary?.spendingByCategory || []
  const spendingBySupplier = analyticsSummary?.spendingBySupplier || []
  const spendingByDivision = analyticsSummary?.spendingByDivision || []


  if (isLoadingAnalytics) {
    return (
      <>
        <h2 className="text-3xl font-bold mb-8">Analytics</h2>
        <div className="bg-white rounded-lg shadow p-6">Loading analytics...</div>
      </>
    )
  }

  if (analyticsError || !analyticsSummary) {
    return (
      <>
        <h2 className="text-3xl font-bold mb-8">Analytics</h2>
        <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg p-6">
          Failed to load analytics
        </div>
      </>
    )
  }

  return (
    <>
      <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-3xl font-bold">Analytics</h2>
        <button
          onClick={async () => {
            setExportError("")
            try {
              const { downloadAnalyticsPdf } = await import("./downloadAnalyticsPdf")
              await downloadAnalyticsPdf({ analyticsSummary, currentUser, parts, partRequests, missingItemRequests, purchases, collaborators, users, lowStockThreshold, currency })
            } catch {
              setExportError("Failed to download the analytics report. Reload the application and try again.")
            }
          }}
          className="inline-flex items-center justify-center gap-2 rounded bg-yellow-400 px-4 py-2 font-semibold text-black transition hover:bg-yellow-300"
        >
          <Download className="h-4 w-4" />
          Download PDF Report
        </button>
      </div>
      {exportError && (
        <p role="alert" className="mb-6 rounded border border-red-200 bg-red-50 px-4 py-3 text-red-700">{exportError}</p>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6 mb-8">
        <StatCard label="Total Parts" value={String(analyticsSummary.totalParts)} />
        <StatCard
          label="Available Parts"
          value={String(analyticsSummary.availableParts)}
          color="text-green-600"
        />
        <StatCard
          label="Borrowed Parts"
          value={String(analyticsSummary.borrowedParts)}
          color="text-blue-600"
        />
        <StatCard
          label="Reserved Parts"
          value={String(analyticsSummary.reservedParts)}
          color="text-yellow-600"
        />
        <StatCard
          label="Damaged Parts"
          value={String(
            analyticsSummary.damagedParts ??
            parts.reduce((total, part) => total + part.damagedQuantity, 0)
          )}
          color="text-red-700"
        />
        <StatCard
          label="Total Collaborators"
          value={String(analyticsSummary.totalCollaborators)}
        />
        <StatCard
          label="Active Borrowers"
          value={String(analyticsSummary.activeBorrowers)}
          color="text-blue-600"
        />
        <StatCard
          label="Low Stock Parts"
          value={String(analyticsSummary.lowStockParts)}
          color="text-red-600"
        />
      </div>

      <h3 className="mb-4 text-xl font-bold">Financial Analytics</h3>
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-4 mb-8">
        <StatCard
          label="Total Spent"
          value={formatCurrency(analyticsSummary.totalSpent, currency)}
          color="text-green-700"
        />
        <StatCard
          label="Pending Purchase Value"
          value={formatCurrency(
            analyticsSummary.pendingPurchaseValue,
            currency
          )}
          color="text-yellow-700"
        />
        <StatCard
          label="Spent This Month"
          value={formatCurrency(analyticsSummary.spentThisMonth, currency)}
          color="text-blue-700"
        />
        <StatCard
          label="Spent This Year"
          value={formatCurrency(analyticsSummary.spentThisYear, currency)}
          color="text-purple-700"
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 mb-8">
        <ChartCard title="Spending by Category">
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={spendingByCategory}>
              <XAxis dataKey="category" tick={{ fontSize: 11 }} />
              <YAxis />
              <Tooltip formatter={(value) => formatCurrency(Number(value), currency)} />
              <Bar dataKey="total" name="Spent" fill={chartPalette[0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
        <ChartCard title="Spending by Supplier">
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={spendingBySupplier}>
              <XAxis dataKey="supplier" tick={{ fontSize: 11 }} />
              <YAxis />
              <Tooltip formatter={(value) => formatCurrency(Number(value), currency)} />
              <Bar dataKey="total" name="Spent" fill={chartPalette[1]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
        <ChartCard title="Spending by Division">
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={spendingByDivision}>
              <XAxis dataKey="division" tick={{ fontSize: 11 }} />
              <YAxis />
              <Tooltip formatter={(value) => formatCurrency(Number(value), currency)} />
              <Bar dataKey="total" name="Spent" fill={chartPalette[2]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 mb-8">
        <ChartCard
          title="Inventory by Category"
          chartId="analytics-inventory-category-chart"
        >
          <ResponsiveContainer width="100%" height={260}>
            <PieChart>
              <Pie
                data={inventoryByCategory}
                dataKey="value"
                nameKey="name"
                outerRadius={90}
                label
              >
                {inventoryByCategory.map((entry) => (
                  <Cell
                    key={entry.name}
                    fill={
                      categoryColorMap[entry.name] ||
                      categoryColorMap.Other ||
                      chartPalette[4]
                    }
                  />
                ))}
              </Pie>
              <Tooltip />
            </PieChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard
          title="Reservations by Division"
          chartId="analytics-reservations-division-chart"
        >
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={divisionAnalytics}>
              <XAxis dataKey="division" tick={{ fontSize: 12 }} />
              <YAxis allowDecimals={false} />
              <Tooltip />
              <Bar
                dataKey="activeReservations"
                name="Reserved requests"
                fill={chartPalette[2]}
              />
              <Bar
                dataKey="borrowedParts"
                name="Borrowed quantity"
                fill={chartPalette[0]}
              />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard
          title="Borrowed Parts by Group"
          chartId="analytics-borrowed-group-chart"
        >
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={groupAnalytics}>
              <XAxis dataKey="group" tick={{ fontSize: 12 }} />
              <YAxis allowDecimals={false} />
              <Tooltip />
              <Bar
                dataKey="borrowedParts"
                name="Borrowed quantity"
                fill={chartPalette[1]}
              />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <AnalyticsTable title="Top 5 Most Expensive Purchases">
          <table className="w-full min-w-[640px]">
            <thead>
              <tr className="border-b bg-gray-100">
                <th className="text-left py-3 px-2">Purchase</th>
                <th className="text-left py-3 px-2">Category</th>
                <th className="text-left py-3 px-2">Supplier</th>
                <th className="text-left py-3 px-2">Quantity</th>
                <th className="text-left py-3 px-2">Total</th>
              </tr>
            </thead>
            <tbody>
              {analyticsSummary.topExpensivePurchases.map((purchase) => (
                <tr key={purchase.id} className="border-b hover:bg-gray-50">
                  <td className="py-3 px-2 font-medium">
                    #{purchase.id} {purchase.itemName}
                  </td>
                  <td className="py-3 px-2">{purchase.category}</td>
                  <td className="py-3 px-2">{purchase.supplier}</td>
                  <td className="py-3 px-2">{purchase.quantity}</td>
                  <td className="py-3 px-2 font-semibold">
                    {formatCurrency(purchase.total, currency)}
                  </td>
                </tr>
              ))}
              {analyticsSummary.topExpensivePurchases.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-gray-500">
                    No received purchase spending yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </AnalyticsTable>

        <AnalyticsTable title="Low Stock Analysis">
          <table className="w-full min-w-[560px]">
            <thead>
              <tr className="border-b bg-gray-100">
                <th className="text-left py-3 px-2">Part Name</th>
                <th className="text-left py-3 px-2">Category</th>
                <th className="text-left py-3 px-2">Available Quantity</th>
                <th className="text-left py-3 px-2">Status</th>
              </tr>
            </thead>
            <tbody>
              {analyticsSummary.lowStockItems.map((part) => (
                <tr key={part.id} className="border-b hover:bg-gray-50">
                  <td className="py-3 px-2 font-medium">{part.name}</td>
                  <td className="py-3 px-2">{part.category}</td>
                  <td className="py-3 px-2">{part.availableQuantity}</td>
                  <td className="py-3 px-2">
                    <PartStatusBadge status={part.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </AnalyticsTable>

        <AnalyticsTable title="Most Borrowed Parts">
          <table className="w-full min-w-[520px]">
            <thead>
              <tr className="border-b bg-gray-100">
                <th className="text-left py-3 px-2">Rank</th>
                <th className="text-left py-3 px-2">Part Name</th>
                <th className="text-left py-3 px-2">Borrow Count</th>
              </tr>
            </thead>
            <tbody>
              {analyticsSummary.mostBorrowedParts.map((part, index) => (
                <tr key={part.partName} className="border-b hover:bg-gray-50">
                  <td className="py-3 px-2">{index + 1}</td>
                  <td className="py-3 px-2 font-medium">{part.partName}</td>
                  <td className="py-3 px-2">{part.borrowCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </AnalyticsTable>

        <AnalyticsTable title="Most Active Collaborators">
          <table className="w-full min-w-[640px]">
            <thead>
              <tr className="border-b bg-gray-100">
                <th className="text-left py-3 px-2">Rank</th>
                <th className="text-left py-3 px-2">Collaborator</th>
                <th className="text-left py-3 px-2">Total Reservations</th>
                <th className="text-left py-3 px-2">Borrowed Items</th>
              </tr>
            </thead>
            <tbody>
              {analyticsSummary.mostActiveCollaborators.map((collaborator, index) => (
                <tr
                  key={collaborator.collaboratorName}
                  className="border-b hover:bg-gray-50"
                >
                  <td className="py-3 px-2">{index + 1}</td>
                  <td className="py-3 px-2 font-medium">
                    {collaborator.collaboratorName}
                  </td>
                  <td className="py-3 px-2">
                    {collaborator.reservationCount}
                  </td>
                  <td className="py-3 px-2">{collaborator.borrowedCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </AnalyticsTable>

        <AnalyticsTable title="Division Analytics">
          <table className="w-full min-w-[620px]">
            <thead>
              <tr className="border-b bg-gray-100">
                <th className="text-left py-3 px-2">Division</th>
                <th className="text-left py-3 px-2">Collaborators</th>
                <th className="text-left py-3 px-2">Active Reservations</th>
                <th className="text-left py-3 px-2">Borrowed Parts</th>
                <th className="text-left py-3 px-2">Returned</th>
                <th className="text-left py-3 px-2">Damaged</th>
              </tr>
            </thead>
            <tbody>
              {divisionAnalytics.map((division) => (
                <tr key={division.division} className="border-b hover:bg-gray-50">
                  <td className="py-3 px-2 font-medium">{division.division}</td>
                  <td className="py-3 px-2">{division.collaborators}</td>
                  <td className="py-3 px-2">{division.activeReservations}</td>
                  <td className="py-3 px-2">{division.borrowedParts}</td>
                  <td className="py-3 px-2">{division.returnedParts || 0}</td>
                  <td className="py-3 px-2">{division.damagedParts || 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </AnalyticsTable>

        <AnalyticsTable title="Group Analytics">
          <table className="w-full min-w-[620px]">
            <thead>
              <tr className="border-b bg-gray-100">
                <th className="text-left py-3 px-2">Group</th>
                <th className="text-left py-3 px-2">Collaborators</th>
                <th className="text-left py-3 px-2">Active Reservations</th>
                <th className="text-left py-3 px-2">Borrowed Parts</th>
                <th className="text-left py-3 px-2">Returned</th>
                <th className="text-left py-3 px-2">Damaged</th>
              </tr>
            </thead>
            <tbody>
              {groupAnalytics.map((group) => (
                <tr key={group.group} className="border-b hover:bg-gray-50">
                  <td className="py-3 px-2 font-medium">{group.group}</td>
                  <td className="py-3 px-2">{group.collaborators}</td>
                  <td className="py-3 px-2">{group.activeReservations}</td>
                  <td className="py-3 px-2">{group.borrowedParts}</td>
                  <td className="py-3 px-2">{group.returnedParts || 0}</td>
                  <td className="py-3 px-2">{group.damagedParts || 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </AnalyticsTable>
      </div>
    </>
  )
}

