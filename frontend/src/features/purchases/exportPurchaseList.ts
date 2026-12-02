import { getTodayDate } from "../../shared/utils/formatDate"
import { addPdfHeaderLogo, loadLogoDataUrl } from "../../shared/utils/downloadReports"
import type { Purchase } from "./purchasesTypes"

export async function exportPurchaseListPdf(filteredPurchases: Purchase[]) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")])
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" })
  try {
    const logo = await loadLogoDataUrl()
    addPdfHeaderLogo(doc, logo, { top: 8 })
  } catch {
    // The export remains usable if the logo cannot be loaded.
  }
  doc.setTextColor(78, 45, 140)
  doc.setFontSize(18)
  doc.text("Scalian Inventory System - Purchase List", 14, 30)
  doc.setTextColor(36, 32, 56)
  autoTable(doc, {
    startY: 36,
    head: [[
      "ID",
      "Item",
      "Category",
      "Reference",
      "Qty",
      "Criticality",
      "Division",
      "Supplier",
      "Total",
      "Arrival",
      "Status",
    ]],
    body: filteredPurchases.map((purchase) => [
      purchase.id,
      purchase.itemName,
      purchase.category,
      purchase.reference || "-",
      purchase.quantity,
      purchase.priority,
      purchase.division,
      purchase.supplierName || "-",
      purchase.totalPrice,
      purchase.expectedArrivalDate || "-",
      purchase.status,
    ]),
    theme: "grid",
    styles: { fontSize: 8, cellPadding: 2 },
    headStyles: { fillColor: [78, 45, 140], textColor: [255, 255, 255] },
  })
  doc.save(`purchase-list-${getTodayDate()}.pdf`)
}

export async function exportPurchaseListXlsx(filteredPurchases: Purchase[], getCreatedBy: (purchase: Purchase) => string) {
  const XLSX = await import("xlsx-js-style")
  const exportRows = filteredPurchases.map((purchase) => ({
      ID: purchase.id,
      Item: purchase.itemName,
      Category: purchase.category,
      Manufacturer: purchase.manufacturer,
      Reference: purchase.reference,
      Quantity: purchase.quantity,
      Criticality: purchase.priority,
      Division: purchase.division,
      Supplier: purchase.supplierName,
      "Supplier contact": purchase.supplierContact,
      "Unit price": purchase.unitPrice,
      "Total price": purchase.totalPrice,
      "Expected arrival": purchase.expectedArrivalDate,
      "Received date": purchase.receivedDate,
      Status: purchase.status,
      Reason: purchase.reason,
      "Admin comment": purchase.adminComment,
      "Created by": getCreatedBy(purchase),
      "Created at": purchase.createdAt,
      "Updated at": purchase.updatedAt,
    }))
  const worksheet = XLSX.utils.aoa_to_sheet([
    ["Scalian Inventory System - Purchase List"],
    ["Generated date", new Date().toLocaleString()],
  ])
  XLSX.utils.sheet_add_json(worksheet, exportRows, { origin: "A3" })
  worksheet["!merges"] = [XLSX.utils.decode_range("A1:S1")]
  worksheet.A1.s = {
    font: { bold: true, sz: 16, color: { rgb: "FFFFFF" } },
    fill: { fgColor: { rgb: "4E2D8C" } },
    alignment: { horizontal: "center", vertical: "center" },
  }
  worksheet["!rows"] = [{ hpt: 28 }, { hpt: 20 }]
  const sheetRange = XLSX.utils.decode_range(worksheet["!ref"] || "A1:A1")
  for (let column = sheetRange.s.c; column <= sheetRange.e.c; column += 1) {
    const headerCell = worksheet[XLSX.utils.encode_cell({ r: 2, c: column })]
    if (headerCell) {
      headerCell.s = {
        font: { bold: true, color: { rgb: "FFFFFF" } },
        fill: { fgColor: { rgb: "4E2D8C" } },
        alignment: { horizontal: "center", vertical: "center" },
      }
    }
  }
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, worksheet, "Purchases")
  XLSX.writeFile(workbook, `purchase-list-${getTodayDate()}.xlsx`)
}
