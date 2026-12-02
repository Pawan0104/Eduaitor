import { studentName as legacyStudentName } from "./financeHelpers";

export const rupeesToPaise = (value) => Math.round(Number(value || 0) * 100);
export const paiseToRupees = (value) => Number(value || 0) / 100;

const rupeeFormatter = new Intl.NumberFormat("en-IN", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export const formatRupees = (value) => `₹${rupeeFormatter.format(Number(value || 0))}`;
export const formatPaise = (value) => formatRupees(paiseToRupees(value));

export function newIdempotencyKey() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  // Fallback only for non-secure dev contexts where crypto.randomUUID is absent.
  return `fee-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export const idOf = (value) => {
  if (value === null || value === undefined) return "";
  if (typeof value !== "object") return String(value);
  return String(
    value._id || value.id || value.studentId || value.classId || value.value || "",
  );
};

export const nameOf = (value) =>
  String(
    value?.name ||
      value?.label ||
      value?.title ||
      value?.fullName ||
      value?.className ||
      value?.code ||
      value ||
      "",
  ).trim();

export const studentLabel = (student) =>
  legacyStudentName(student) === "Unknown Student"
    ? idOf(student) || "Unknown Student"
    : legacyStudentName(student);

/**
 * Human label for an actor snapshot like { id, role, email, name }.
 * Never returns an object, so it is safe to render inside JSX.
 */
export const actorLabel = (actor, fallback = "—") => {
  if (!actor) return fallback;
  if (typeof actor === "string" || typeof actor === "number") {
    return String(actor);
  }
  const label =
    actor.name ||
    actor.fullName ||
    actor.staffName ||
    actor.email ||
    actor.role ||
    actor.staffRole ||
    actor.id ||
    actor._id ||
    actor.staffId;
  return label ? String(label) : fallback;
};

export const findById = (rows = [], id) => {
  const key = idOf(id);
  if (!key) return null;
  return (
    rows.find((row) => idOf(row) === key) ||
    rows.find((row) => String(row?._id) === key) ||
    null
  );
};

export const labelFor = (rows = [], id, field = "name") => {
  const row = findById(rows, id);
  return row ? String(row?.[field] ?? row?.name ?? row?.label ?? idOf(row)) : idOf(id) || "—";
};

/**
 * Prefer the head name frozen on a structure/due line, then the live master.
 * Never fall back to the raw Mongo id — demo/legacy rows can be viewed before
 * the current school's master list has refreshed.
 */
export const headLabel = (heads = [], rowOrId, fallback = "—") => {
  const row = rowOrId && typeof rowOrId === "object" ? rowOrId : null;
  const headId = row ? row.headId : rowOrId;
  const master = findById(heads, headId);
  const snapshot = String(row?.headName || row?.head || "").trim();
  return (
    snapshot ||
    String(master?.name || master?.label || "").trim() ||
    fallback
  );
};

export const STATUS_TONES = {
  paid: "green",
  success: "green",
  active: "green",
  approved: "green",
  completed: "green",
  processed: "green",
  pending: "amber",
  partial: "amber",
  scheduled: "amber",
  overdue: "red",
  cancelled: "red",
  failed: "red",
  rejected: "red",
  inactive: "slate",
  draft: "slate",
};

export const statusTone = (status) =>
  STATUS_TONES[String(status || "").toLowerCase()] || "slate";

export function effectiveDueStatus(due, today = new Date().toISOString().slice(0, 10)) {
  const raw = String(due?.status || "pending").toLowerCase();
  if (["paid", "cancelled", "refunded", "void"].includes(raw)) return raw;
  const dueDate = String(due?.dueDate || due?.due_on || "").slice(0, 10);
  if (raw.includes("overdue") || (dueDate && dueDate < today)) return "overdue";
  return raw || "pending";
}

export const isValidDateOrder = (start, end) => {
  if (!start || !end) return true;
  return String(start) <= String(end);
};

/** Extract an amount from ent-like rows regardless of the backend's exact key. */
export const amountFrom = (row, keys = ["amountPaise", "totalPaise", "amount"]) => {
  for (const key of keys) {
    if (row?.[key] !== undefined && row?.[key] !== null) return Number(row[key]);
  }
  return 0;
};

export const outstandingPaise = (due) => {
  const keys = [
    "outstandingPaise",
    "balancePaise",
    "remainingPaise",
    "dueAmountPaise",
    "netAmountPaise",
    "amountPaise",
  ];
  for (const key of keys) {
    if (due?.[key] !== undefined && due?.[key] !== null) return Number(due[key]);
  }
  return Number(due?.amount ?? 0);
};
