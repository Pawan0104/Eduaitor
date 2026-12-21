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

const MONTH_LABELS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

/** Calendar-date helpers that never shift a date by the browser timezone. */
function isoDay(value) {
  if (!value) return "";
  const match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) return `${match[1]}-${match[2]}-${match[3]}`;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return [
    date.getUTCFullYear(),
    String(date.getUTCMonth() + 1).padStart(2, "0"),
    String(date.getUTCDate()).padStart(2, "0"),
  ].join("-");
}

/** Readable collection date, e.g. 05 Apr 2027. */
export function formatDateDisplay(value, fallback = "—") {
  const day = isoDay(value);
  if (!day) return fallback;
  const [year, month, date] = day.split("-");
  const label = MONTH_LABELS[Number(month) - 1];
  return label ? `${date} ${label} ${year}` : fallback;
}

/**
 * Fee collection row status — always one of: paid, upcoming, due, late.
 * Paid wins over dates; otherwise before the due date is upcoming, the window
 * from the due date through the last date is due, and anything past the last
 * date is late. An absent last date falls back to the due date.
 */
export function deriveFeeStatus(due = {}, referenceDate = todayISO()) {
  const rawStatus = String(due?.status || "").trim().toLowerCase();
  const outstandingKeys = [
    "outstandingPaise",
    "balancePaise",
    "remainingPaise",
    "netAmountPaise",
    "amountPaise",
  ];
  const hasOutstanding = outstandingKeys.some(
    (key) => due?.[key] !== undefined && due?.[key] !== null,
  );
  const outstanding = Number(
    due?.outstandingPaise ??
      due?.balancePaise ??
      due?.remainingPaise ??
      due?.netAmountPaise ??
      due?.amountPaise ??
      0,
  );
  const isPaid =
    rawStatus === "paid" ||
    due?.paid === true ||
    due?.isPaid === true ||
    due?.settled === true ||
    (hasOutstanding && Number.isFinite(outstanding) && outstanding <= 0);
  if (isPaid) return "paid";

  const dueDate = isoDay(due?.dueDate || due?.due_on);
  if (!dueDate) return "due";
  const requestedLastDate = isoDay(
    due?.lastDate || due?.lastPaymentDate || due?.endDate,
  );
  const windowEnd = requestedLastDate && requestedLastDate >= dueDate
    ? requestedLastDate
    : dueDate;
  const today = isoDay(referenceDate) || todayISO();
  // Due starts from the 1st of the due month (collection desk rule), not on
  // the due date itself: upcoming → due → late.
  const periodStart = `${dueDate.slice(0, 8)}01`;
  if (today < periodStart) return "upcoming";
  if (today <= windowEnd) return "due";
  return "late";
}

function numericAmount(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(String(value).replace(/[^\d.-]/g, ""));
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Display-only late fee derivation from an existing per-day configuration.
 * Never posts or changes an amount — callers use this only to explain a late
 * fee in the UI. `configured: false` means no per-day value was supplied.
 */
export function feeLateFeeInfo(due = {}, config = {}, referenceDate = todayISO()) {
  const postedPaise = Number(
    due?.lateFeePaise ?? due?.late_fee_paise ?? 0,
  );
  const paiseCandidates = [
    config?.lateFeePerDayPaise,
    config?.lateFee?.perDayPaise,
    config?.lateFee?.amountPaise,
    due?.lateFeePerDayPaise,
  ];
  const rupeeCandidates = [
    config?.lateFeePerDay,
    config?.lateFeePerDayRupees,
    due?.lateFeePerDay,
  ];
  const perDayPaise =
    paiseCandidates.map(numericAmount).find((value) => value !== null) ??
    (() => {
      const rupees = rupeeCandidates.map(numericAmount).find((value) => value !== null);
      return rupees === null || rupees === undefined ? null : Math.round(rupees * 100);
    })();

  const status = deriveFeeStatus(due, referenceDate);
  const windowEnd =
    isoDay(due?.lastDate || due?.lastPaymentDate || due?.endDate) ||
    isoDay(due?.dueDate || due?.due_on);
  const today = isoDay(referenceDate) || todayISO();
  const days = status === "late" && windowEnd && today > windowEnd
    ? daysBetween(windowEnd, today)
    : 0;
  return {
    configured: perDayPaise !== null && perDayPaise !== undefined && perDayPaise > 0,
    perDayPaise: perDayPaise || 0,
    days,
    amountPaise: perDayPaise > 0 ? Math.round(perDayPaise * days) : 0,
    postedPaise: Number.isFinite(postedPaise) ? postedPaise : 0,
    status,
  };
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
  if (value.includes("cheque") || value.includes("demand draft")) return "Cheque";
  if (value === "cash" || !value) return "Cash";
  return "Online";
}
