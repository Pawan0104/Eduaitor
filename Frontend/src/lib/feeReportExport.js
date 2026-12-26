import * as XLSX from "xlsx";

/**
 * Excel and PDF export for fee report tables. Callers pass display-ready
 * strings, so the files match what is on screen.
 */

const safeFileName = (value) =>
  String(value || "report")
    .replace(/[^\w-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");

// Helvetica (used by jsPDF) has no rupee glyph, so write it out in PDFs only.
const pdfText = (value) =>
  String(value ?? "")
    .replace(/₹/g, "Rs. ")
    .replace(/−/g, "-");

export function exportReportExcel({ title, subtitle, headers, rows, summary = [], fileName }) {
  const table = [[title], [subtitle], []];
  if (summary.length) {
    summary.forEach(([label, value]) => table.push([label, value]));
    table.push([]);
  }
  table.push(headers);
  rows.forEach((row) => table.push(row));

  const sheet = XLSX.utils.aoa_to_sheet(table);
  sheet["!cols"] = headers.map((header, index) => {
    const widest = rows.reduce(
      (max, row) => Math.max(max, String(row[index] ?? "").length),
      String(header).length,
    );
    return { wch: Math.min(Math.max(widest + 2, 10), 48) };
  });
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Report");
  XLSX.writeFile(book, `${safeFileName(fileName)}.xlsx`);
}

export async function exportReportPdf({ title, subtitle, headers, rows, summary = [], fileName }) {
  const [{ jsPDF }, autoTableModule] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);
  const autoTable = autoTableModule.default || autoTableModule.autoTable;
  const landscape = headers.length > 5;
  const doc = new jsPDF({ orientation: landscape ? "landscape" : "portrait", unit: "pt", format: "a4" });
  const margin = 40;

  doc.setFontSize(14);
  doc.text(pdfText(title), margin, margin);
  doc.setFontSize(9);
  doc.setTextColor(100);
  doc.text(pdfText(subtitle), margin, margin + 14);
  doc.setTextColor(0);

  let startY = margin + 30;
  if (summary.length) {
    doc.setFontSize(9);
    summary.forEach(([label, value]) => {
      doc.text(pdfText(`${label}: ${value}`), margin, startY);
      startY += 12;
    });
    startY += 4;
  }

  autoTable(doc, {
    startY,
    head: [headers.map(pdfText)],
    body: rows.map((row) => row.map(pdfText)),
    margin: { left: margin, right: margin },
    styles: { fontSize: 8, cellPadding: 4, overflow: "linebreak" },
    headStyles: { fillColor: [79, 70, 229], textColor: 255 },
  });
  doc.save(`${safeFileName(fileName)}.pdf`);
}
