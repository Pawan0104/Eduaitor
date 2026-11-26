import { compareClassNames } from "../utils/sortClasses";

export const studentName = (student) =>
  String(
    student?.fullName ||
      student?.name ||
      [student?.firstName, student?.lastName].filter(Boolean).join(" ") ||
      student?.studentName ||
      "Unknown Student",
  ).trim();

export const studentAdmission = (student) =>
  String(
    student?.studentId ||
      student?.admissionNumber ||
      student?.admNo ||
      student?.admissionNo ||
      "",
  ).trim();

export const studentMobile = (student) =>
  String(
    student?.mobile ||
      student?.fatherMobile ||
      student?.guardianMobile ||
      student?.parentMobile ||
      "",
  ).trim();

export const classLabel = (item) => {
  const source =
    item?.className ||
    item?.class_name ||
    item?.class ||
    item?.classId?.name ||
    item?.classId?.className ||
    item?.classLabel ||
    "";
  return String(source).trim();
};

export const sectionLabel = (item) =>
  String(
    item?.section ||
      item?.sectionName ||
      item?.sectionId?.name ||
      item?.sectionId?.sectionName ||
      "",
  ).trim();

export const classSection = (student) => {
  const cls = classLabel(student);
  const sec = sectionLabel(student);
  return [cls, sec].filter(Boolean).join("-");
};

export function sortByClassName(rows = []) {
  return [...rows].sort((a, b) => compareClassNames(classLabel(a), classLabel(b)));
}

export function todayISO() {
  const now = new Date();
  const offset = now.getTimezoneOffset();
  return new Date(now.getTime() - offset * 60 * 1000).toISOString().slice(0, 10);
}

export function downloadCsv(filename, headers, rows) {
  const escape = (value) => {
    const text = String(value ?? "");
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const csv = [headers, ...rows]
    .map((row) => row.map(escape).join(","))
    .join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function daysBetween(fromISO, toISO) {
  const from = new Date(fromISO);
  const to = new Date(toISO);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return 0;
  return Math.max(0, Math.floor((to - from) / 86400000));
}

export function paymentModeLabel(mode) {
  const value = String(mode || "").toLowerCase();
  if (value.includes("upi")) return "UPI / QR";
  if (value.includes("cheque")) return "Cheque";
  if (value.includes("bank") || value.includes("neft")) return "Bank NEFT";
  if (value.includes("razor") || value.includes("online")) return "Razorpay Online";
  return "Cash";
}

export function backendPaymentMode(mode) {
  const value = String(mode || "").toLowerCase();
  if (value.includes("upi")) return "UPI";
  if (value.includes("cheque")) return "Cheque";
  if (value.includes("razor") || value.includes("online") || value.includes("bank")) {
    return "Online";
  }
  return "Cash";
}
