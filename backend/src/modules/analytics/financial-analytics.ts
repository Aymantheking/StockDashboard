import { type Purchase, PurchaseStatus } from "../purchases/purchase.entity"

export function getFinancialAnalytics(purchases: Purchase[], now?: Date) {
  const receivedPurchases = purchases.filter(
    (purchase) => purchase.status === PurchaseStatus.Received
  )
  const pendingPurchases = purchases.filter((purchase) =>
    [
      PurchaseStatus.Pending,
      PurchaseStatus.Approved,
      PurchaseStatus.Ordered,
      PurchaseStatus.InTransit,
    ].includes(purchase.status)
  )
  const reportingDate = now ?? new Date()
  const receivedThisMonth = receivedPurchases.filter((purchase) => {
    const receivedAt = getPurchaseReceivedDate(purchase)
    return (
      receivedAt.getFullYear() === reportingDate.getFullYear() &&
      receivedAt.getMonth() === reportingDate.getMonth()
    )
  })
  const receivedThisYear = receivedPurchases.filter(
    (purchase) =>
      getPurchaseReceivedDate(purchase).getFullYear() ===
      reportingDate.getFullYear()
  )
  const unitPrices = receivedPurchases
    .map((purchase) => Number(purchase.unitPrice) || 0)
    .filter((unitPrice) => unitPrice > 0)

  return {
    currency: "EUR",
    totalSpent: sumPurchaseValues(receivedPurchases),
    pendingPurchaseValue: sumPurchaseValues(pendingPurchases),
    spentThisMonth: sumPurchaseValues(receivedThisMonth),
    spentThisYear: sumPurchaseValues(receivedThisYear),
    averageUnitPrice:
      unitPrices.length > 0
        ? unitPrices.reduce((total, price) => total + price, 0) /
          unitPrices.length
        : 0,
    topExpensivePurchases: receivedPurchases
      .map((purchase) => ({
        id: purchase.id,
        itemName: purchase.itemName,
        category: purchase.category,
        supplier: purchase.supplierName || "Unspecified",
        division: purchase.division,
        quantity: purchase.quantity,
        total: getPurchaseValue(purchase),
      }))
      .sort((left, right) => right.total - left.total)
      .slice(0, 5),
    spendingByCategory: groupPurchaseSpending(
      receivedPurchases,
      (purchase) => purchase.category || "Uncategorized",
      "category"
    ),
    spendingBySupplier: groupPurchaseSpending(
      receivedPurchases,
      (purchase) => purchase.supplierName || "Unspecified",
      "supplier"
    ),
    spendingByDivision: groupPurchaseSpending(
      receivedPurchases,
      (purchase) => purchase.division || "Unspecified",
      "division"
    ),
  }
}

function getPurchaseValue(purchase: Purchase) {
  const totalPrice = Number(purchase.totalPrice) || 0
  return totalPrice > 0
    ? totalPrice
    : (Number(purchase.quantity) || 0) * (Number(purchase.unitPrice) || 0)
}

function sumPurchaseValues(purchases: Purchase[]) {
  return purchases.reduce(
    (total, purchase) => total + getPurchaseValue(purchase),
    0
  )
}

function getPurchaseReceivedDate(purchase: Purchase) {
  return new Date(purchase.receivedDate || purchase.updatedAt || purchase.createdAt)
}

function groupPurchaseSpending(
  purchases: Purchase[],
  getKey: (purchase: Purchase) => string,
  labelKey: "category" | "supplier" | "division"
) {
  const totals = purchases.reduce<Record<string, number>>(
    (spending, purchase) => {
      const key = getKey(purchase)
      spending[key] = (spending[key] || 0) + getPurchaseValue(purchase)
      return spending
    },
    {}
  )

  return Object.entries(totals)
    .map(([label, total]) => ({ [labelKey]: label, total }))
    .sort((left, right) => right.total - left.total)
}
