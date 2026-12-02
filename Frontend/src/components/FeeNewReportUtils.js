/** Pure helpers for Fee Management (New) reports. */

export const REPORT_TYPES = [
  { key: "daily", label: "Daily Collection" },
  { key: "class", label: "Class-wise" },
  { key: "head", label: "Head-wise" },
  { key: "outstanding", label: "Outstanding" },
  { key: "defaulters", label: "Defaulters" },
  { key: "discount", label: "Discount" },
  { key: "mode", label: "Payment Mode" },
  { key: "refund", label: "Refund / Reversal" },
  { key: "ledger", label: "Student Ledger" },
  { key: "transport_route", label: "Transport · Route-wise" },
  { key: "transport_bus", label: "Transport · Bus-wise" },
  { key: "hostel", label: "Hostel-wise" },
];

const PREFERRED_KEYS = {
  daily: ["date", "receiptNo", "studentName", "mode", "amountPaise", "count"],
  class: ["className", "studentName", "amountPaise", "outstandingPaise", "count"],
  head: ["headName", "headId", "amountPaise", "count", "className"],
  outstanding: ["studentName", "className", "dueDate", "netPaise", "concessionPaise", "outstandingPaise", "status"],
  defaulters: ["studentName", "admissionNumber", "className", "outstandingPaise", "dueDate", "status"],
  discount: ["kind", "studentName", "headName", "discountPaise", "amountPaise", "reason", "status"],
  mode: ["mode", "count", "amountPaise", "date"],
  refund: ["date", "paymentId", "type", "amountPaise", "reason", "approvedBy"],
  ledger: ["date", "description", "kind", "amountPaise", "creditPaise", "signedPaise", "referenceId"],
  transport_route: ["route", "studentCount", "dueCount", "billedPaise", "collectedPaise", "outstandingPaise"],
  transport_bus: ["bus", "studentCount", "dueCount", "billedPaise", "collectedPaise", "outstandingPaise"],
  hostel: ["hostel", "studentCount", "dueCount", "billedPaise", "collectedPaise", "outstandingPaise"],
};

const SKIP_KEYS = new Set(["_id", "id", "__v", "studentId", "classId", "headId"]);

export function reportColumns(rows, type) {
  const available = new Set(rows.flatMap((row) => Object.keys(row || {})));
  const preferred = (PREFERRED_KEYS[type] || []).filter((key) => available.has(key));
  const extras = [...available].filter(
    (key) => !preferred.includes(key) && !SKIP_KEYS.has(key),
  );
  return [...preferred, ...extras].slice(0, 14);
}

export const columnLabel = (key) =>
  String(key)
    .replace(/Paise/gi, "")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/^./, (char) => char.toUpperCase());
