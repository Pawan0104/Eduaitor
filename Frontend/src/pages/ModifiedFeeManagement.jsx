import { Children, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "react-toastify";
import api from "../config/axios";
import FeeNewPrint from "../components/FeeNewPrint";
import { exportReportExcel, exportReportPdf } from "../lib/feeReportExport";

/**
 * Independent Fee Management workspace ("Fee Pro").
 * Uses only /api/fee-pro endpoints backed by the FeePro models; it does not
 * import or call the existing fee management modules.
 */

const TABS = [
  { key: "dashboard", label: "Dashboard" },
  { key: "heads", label: "Fee Heads" },
  { key: "structures", label: "Fee Structures" },
  { key: "assign", label: "Assign Fees" },
  { key: "collect", label: "Collect Fee" },
  { key: "payment-history", label: "Payment History" },
  { key: "dues-list", label: "Dues" },
  { key: "defaulters", label: "Defaulters" },
  { key: "late-fee", label: "Late Fee" },
  { key: "discounts", label: "Discount Master" },
  { key: "transport-master", label: "Transport Master" },
  { key: "transport-assign", label: "Assign Transport" },
  { key: "additional-fee", label: "Additional Fee" },
  { key: "ledger", label: "Student Ledger" },
  { key: "reports", label: "Reports" },
];

/** One accent per tab; cards inside a tab inherit it through --tab-accent. */
const TAB_COLORS = [
  "#4f46e5", "#7c3aed", "#0284c7", "#059669", "#d97706", "#e11d48",
  "#0d9488", "#c026d3", "#2563eb", "#ea580c", "#0891b2", "#db2777",
];

const FREQUENCIES = [
  ["monthly", "Monthly (12)"],
  ["quarterly", "Quarterly (4)"],
  ["half_yearly", "Half-yearly (2)"],
  ["yearly", "Yearly (1)"],
  ["one_time", "One time"],
];

const REPORT_TYPES = [
  ["daily", "Daily Collection"],
  ["monthly", "Monthly Collection"],
  ["datewise", "Date-wise Collection"],
  ["class", "Class-wise Collection"],
  ["ledger", "Student-wise Ledger"],
  ["outstanding", "Outstanding Dues"],
  ["overdue", "Overdue Fees"],
  ["head", "Fee Head Collection"],
  ["mode", "Payment Mode"],
  ["concession", "Concessions"],
  ["refund", "Refunds"],
  ["advance", "Advance Payments"],
  ["discount", "Discount Report"],
  ["cashier", "Cashier Daily Closing"],
];

const MODES = ["Cash", "UPI", "Bank Transfer", "Cheque", "Online"];

const idOf = (value) => {
  if (value === null || value === undefined) return "";
  if (typeof value !== "object") return String(value);
  return String(value._id || value.id || "");
};
const inr = (paise) =>
  `₹${(Number(paise || 0) / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const toPaise = (value) => Math.round(Number(value || 0) * 100);
const studentName = (student) =>
  `${student?.firstName || ""} ${student?.lastName || ""}`.trim() ||
  student?.studentId ||
  "Student";
const shortDate = (value) => {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
};

async function request(method, path, { data, params } = {}) {
  try {
    const res = await api.request({ method, url: `/fee-pro${path}`, data, params });
    return res.data?.data ?? res.data;
  } catch (error) {
    const message =
      error?.response?.data?.message || error?.message || "Request failed";
    throw new Error(message);
  }
}

/* ── Small UI primitives ─────────────────────────────────────────── */
function Card({ title, description, actions, children }) {
  return (
    <div
      className="rounded-2xl border border-[rgb(var(--border))] border-t-4 bg-[rgb(var(--surface))] p-4 shadow-sm"
      style={{ borderTopColor: "var(--tab-accent, #6366f1)" }}
    >
      {(title || actions) && (
        <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
          <div>
            {title && <h2 className="text-sm font-bold text-[rgb(var(--text))]">{title}</h2>}
            {description && (
              <p className="mt-0.5 text-[11px] text-[rgb(var(--text-muted))]">{description}</p>
            )}
          </div>
          {actions}
        </div>
      )}
      {children}
    </div>
  );
}
const fieldClass =
  "w-full rounded-lg border border-[rgb(var(--border))] bg-[rgb(var(--surface))] px-3 py-2 text-xs text-[rgb(var(--text))] focus:border-[rgb(var(--primary))] focus:outline-none";
function Field({ label, children, className = "" }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1 block text-[11px] font-semibold text-[rgb(var(--text-muted))]">
        {label}
      </span>
      {children}
    </label>
  );
}
function Button({ children, variant = "primary", className = "", ...props }) {
  const styles =
    variant === "primary"
      ? "bg-[rgb(var(--primary))] text-[rgb(var(--on-primary,255_255_255))] hover:opacity-90"
      : variant === "danger"
        ? "border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
        : "border border-[rgb(var(--border))] bg-[rgb(var(--surface))] text-[rgb(var(--text))] hover:bg-[rgb(var(--bg))]";
  return (
    <button
      type="button"
      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-2 text-[11px] font-bold transition disabled:cursor-not-allowed disabled:opacity-50 ${styles} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}
/**
 * Collapsed multi-select: a button that opens a checkbox list, so long
 * class/section/student lists do not take over the form.
 */
/**
 * Collapsed multi-select: a button that opens a checkbox list, so long
 * class/section/student lists do not take over the form. The panel renders in
 * a portal with fixed positioning so no parent can clip or hide it.
 */
function MultiCheckDropdown({
  label,
  options = [],
  value = [],
  onChange,
  emptyText = "No options",
  maxHeight = "max-h-60",
  single = false,
}) {
  const [open, setOpen] = useState(false);
  const [panelStyle, setPanelStyle] = useState(null);
  const boxRef = useRef(null);
  const panelRef = useRef(null);

  const toggleOpen = () => {
    if (open) {
      setOpen(false);
      return;
    }
    const rect = boxRef.current?.getBoundingClientRect();
    if (rect) {
      setPanelStyle({
        top: rect.bottom + 4,
        left: rect.left,
        width: Math.max(rect.width, 220),
      });
    }
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event) => {
      if (boxRef.current?.contains(event.target)) return;
      if (panelRef.current?.contains(event.target)) return;
      setOpen(false);
    };
    const onKeyDown = (event) => {
      if (event.key === "Escape") setOpen(false);
    };
    const closeOnMove = () => setOpen(false);
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("scroll", closeOnMove, true);
    window.addEventListener("resize", closeOnMove);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("scroll", closeOnMove, true);
      window.removeEventListener("resize", closeOnMove);
    };
  }, [open]);

  const toggle = (id) => {
    if (single) {
      onChange(value.includes(id) ? [] : [id]);
      setOpen(false);
      return;
    }
    onChange(value.includes(id) ? value.filter((item) => item !== id) : [...value, id]);
  };

  const panel =
    open && panelStyle ? (
      <div
        ref={panelRef}
        style={{
          position: "fixed",
          top: panelStyle.top,
          left: panelStyle.left,
          width: panelStyle.width,
          zIndex: 9999,
        }}
        className={`overflow-y-auto rounded-lg border border-[rgb(var(--border))] bg-[rgb(var(--surface))] p-1.5 shadow-2xl ${maxHeight}`}
      >
        {options.length === 0 ? (
          <p className="px-2 py-3 text-[11px] text-[rgb(var(--text-muted))]">{emptyText}</p>
        ) : (
          options.map((option) => (
            <label
              key={option.value}
              className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-[11px] text-[rgb(var(--text))] hover:bg-[rgb(var(--bg))]"
            >
              <input
                type={single ? "radio" : "checkbox"}
                className="h-3.5 w-3.5 accent-indigo-500"
                checked={value.includes(option.value)}
                onChange={() => toggle(option.value)}
              />
              <span className="truncate">{option.label}</span>
            </label>
          ))
        )}
        {options.length > 0 && !single && (
          <div className="mt-1 flex items-center justify-between border-t border-[rgb(var(--border))] px-1 pt-1.5 text-[10px] font-semibold text-[#4834b8]">
            <button type="button" onClick={() => onChange(options.map((option) => option.value))}>
              Select all
            </button>
            <button type="button" onClick={() => onChange([])}>
              Clear
            </button>
          </div>
        )}
        {single && value.length > 0 && (
          <div className="mt-1 border-t border-[rgb(var(--border))] px-1 pt-1.5 text-[10px] font-semibold text-[#4834b8]">
            <button type="button" onClick={() => { onChange([]); setOpen(false); }}>
              Clear selection
            </button>
          </div>
        )}
      </div>
    ) : null;

  return (
    <div className="relative" ref={boxRef}>
      <button
        type="button"
        onClick={toggleOpen}
        className={`${fieldClass} flex items-center justify-between gap-2 text-left`}
      >
        <span className="truncate">
          {label}
          {value.length ? ` (${value.length} selected)` : ""}
        </span>
        <span className="shrink-0 text-[10px] text-[rgb(var(--text-muted))]">▾</span>
      </button>
      {panel ? createPortal(panel, document.body) : null}
    </div>
  );
}

function Table({ headers, children, empty, sort, onSort }) {
  // Conditional rows render as false/null, so count only real elements.
  const rows = Children.toArray(children);
  const columns = headers.map((header) =>
    typeof header === "string" ? { label: header } : header,
  );
  return (
    <div className="overflow-x-auto rounded-xl border border-[rgb(var(--border))]">
      <table className="w-full text-left text-[11px]">
        <thead className="bg-indigo-50/70 text-indigo-700">
          <tr>
            {columns.map((column) => {
              const sortable = Boolean(column.key && onSort);
              return (
                <th
                  key={column.label}
                  onClick={sortable ? () => onSort(column.key) : undefined}
                  className={`whitespace-nowrap px-3 py-2 font-semibold ${
                    sortable ? "cursor-pointer select-none hover:text-[rgb(var(--text))]" : ""
                  }`}
                >
                  {column.label}
                  {sort && column.key && sort.key === column.key
                    ? sort.dir === "asc"
                      ? " ↑"
                      : " ↓"
                    : ""}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody className="divide-y divide-[rgb(var(--border))] text-[rgb(var(--text))]">
          {rows}
        </tbody>
      </table>
      {rows.length === 0 && empty && (
        <p className="px-3 py-6 text-center text-[11px] text-[rgb(var(--text-muted))]">
          {empty}
        </p>
      )}
    </div>
  );
}

/** One-line, horizontally scrollable filter strip (never wraps the layout). */
function FilterBar({ children }) {
  return (
    <div className="mb-2 flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-1 [&>*]:shrink-0">
      {children}
    </div>
  );
}

/* ── Dashboard ─────────────────────────────────────────────────── */
function DashboardTab({ meta }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState(null);
  const [detailStudent, setDetailStudent] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);

  useEffect(() => {
    request("get", "/dashboard")
      .then(setData)
      .catch((error) => toast.error(error.message))
      .finally(() => setLoading(false));
  }, []);

  const openDetail = async (key, label) => {
    setDetailLoading(true);
    setDetail({ title: label, columns: [], rows: [] });
    try {
      const now = new Date();
      const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

      if (["expected", "outstanding", "pending", "upcoming", "overdue"].includes(key)) {
        const rows = await request("get", "/installments");
        let filtered = rows.filter((row) => row.status !== "cancelled");
        if (["outstanding", "pending"].includes(key)) {
          filtered = filtered.filter((row) => Number(row.outstandingPaise) > 0);
        }
        if (key === "upcoming") {
          filtered = filtered.filter((row) => Number(row.outstandingPaise) > 0 && new Date(row.dueDate) >= now);
        }
        if (key === "overdue") {
          filtered = filtered.filter((row) => Number(row.outstandingPaise) > 0 && new Date(row.dueDate) < now);
        }
        const map = new Map();
        for (const row of filtered) {
          const key = String(row.studentId);
          const current = map.get(key) || {
            studentId: key,
            student: studentText(meta, row.studentId),
            className:
              meta.classes?.find((item) => idOf(item) === idOf(row.classId))?.name || "",
            dues: 0,
            amountPaise: 0,
            paidPaise: 0,
            outstandingPaise: 0,
            heads: new Set(),
            oldestDue: null,
            rows: [],
          };
          current.dues += 1;
          current.rows.push(row);
          current.amountPaise += Number(row.amountPaise || 0);
          current.paidPaise += Number(row.paidPaise || 0);
          current.outstandingPaise += Number(row.outstandingPaise || 0);
          if (row.headName) current.heads.add(row.headName);
          if (
            row.dueDate &&
            (!current.oldestDue ||
              new Date(row.dueDate) < new Date(current.oldestDue))
          ) {
            current.oldestDue = row.dueDate;
          }
          map.set(key, current);
        }
        setDetail({
          title: label,
          columns: [
            ["student", "Student"],
            ["className", "Class"],
            ["dues", "Dues"],
            ["amountPaise", "Amount"],
            ["paidPaise", "Paid"],
            ["outstandingPaise", "Outstanding"],
            ["heads", "Fee heads"],
            ["oldestDue", "Oldest due"],
            ["__details", "Details"],
          ],
          rows: [...map.values()]
            .map((row) => ({ ...row, heads: [...row.heads].join(", ") }))
            .sort((a, b) => b.outstandingPaise - a.outstandingPaise),
        });
      } else {
        const rows = await request("get", "/transactions");
        let filtered = rows;
        if (key === "today") {
          filtered = rows.filter((row) => new Date(row.paymentDate) >= todayStart);
        }
        if (key === "monthly") {
          filtered = rows.filter((row) => new Date(row.paymentDate) >= monthStart);
        }
        setDetail({
          title: label,
          columns: [
            ["receiptNo", "Receipt"],
            ["paymentDate", "Date"],
            ["student", "Student"],
            ["mode", "Mode"],
            ["amountPaise", "Amount"],
            ["status", "Status"],
          ],
          rows: filtered.map((row) => ({
            ...row,
            student: studentText(meta, row.studentId),
          })),
        });
      }
    } catch (error) {
      toast.error(error.message);
      setDetail(null);
    } finally {
      setDetailLoading(false);
    }
  };

  if (loading) return <p className="text-xs text-[rgb(var(--text-muted))]">Loading dashboard…</p>;
  if (!data) return <p className="text-xs text-[rgb(var(--text-muted))]">No fee data for this session.</p>;
  const cards = [
    ["expected", "Total expected", data.totalExpectedPaise],
    ["collected", "Total collected", data.totalCollectedPaise],
    ["outstanding", "Total outstanding", data.totalOutstandingPaise],
    ["today", "Today's collection", data.todayCollectionPaise],
    ["monthly", "Monthly collection", data.monthlyCollectionPaise],
  ];
  const countCards = [
    ["pending", "Students with pending fees", data.studentsWithPendingFees],
    ["upcoming", "Upcoming installments", data.upcomingInstallments],
    ["overdue", "Overdue installments", data.overdueInstallments],
  ];
  const cardTone = {
    expected: "border-indigo-200 bg-indigo-50 text-indigo-700 hover:border-indigo-400",
    collected: "border-emerald-200 bg-emerald-50 text-emerald-700 hover:border-emerald-400",
    outstanding: "border-rose-200 bg-rose-50 text-rose-700 hover:border-rose-400",
    today: "border-sky-200 bg-sky-50 text-sky-700 hover:border-sky-400",
    monthly: "border-violet-200 bg-violet-50 text-violet-700 hover:border-violet-400",
    pending: "border-amber-200 bg-amber-50 text-amber-700 hover:border-amber-400",
    upcoming: "border-sky-200 bg-sky-50 text-sky-700 hover:border-sky-400",
    overdue: "border-rose-200 bg-rose-50 text-rose-700 hover:border-rose-400",
  };
  return (
    <div className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
        {cards.map(([key, label, value]) => (
          <button
            key={key}
            type="button"
            onClick={() => openDetail(key, label)}
            className={`cursor-pointer rounded-xl border p-3 text-left transition hover:shadow-sm ${cardTone[key] || "border-[rgb(var(--border))] bg-[rgb(var(--bg))]"}`}
          >
            <div className="text-[10px] font-bold uppercase tracking-wider opacity-80">
              {label}
            </div>
            <div className="mt-1 text-sm font-bold">{inr(value)}</div>
          </button>
        ))}
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        {countCards.map(([key, label, value]) => (
          <button
            key={key}
            type="button"
            onClick={() => openDetail(key, label)}
            className={`cursor-pointer rounded-xl border p-3 text-left transition hover:shadow-sm ${cardTone[key] || "border-[rgb(var(--border))] bg-[rgb(var(--surface))]"}`}
          >
            <div className="text-[10px] font-bold uppercase tracking-wider opacity-80">{label}</div>
            <div className="mt-1 text-lg font-bold">{value}</div>
          </button>
        ))}
      </div>
      <Card title="Recent fee transactions">
        <Table
          headers={["Receipt", "Date", "Mode", "Amount"]}
          empty={!data.recentTransactions?.length ? "No collections yet." : ""}
        >
          {(data.recentTransactions || []).map((row) => (
            <tr key={row._id}>
              <td className="px-3 py-2 font-mono">{row.receiptNo}</td>
              <td className="px-3 py-2">{shortDate(row.paymentDate)}</td>
              <td className="px-3 py-2">{row.mode}</td>
              <td className="px-3 py-2 font-semibold">{inr(row.amountPaise)}</td>
            </tr>
          ))}
        </Table>
      </Card>

      {detail && (
        <div
          className="fixed inset-0 z-[9000] flex items-start justify-center overflow-y-auto bg-black/50 p-4"
          onClick={() => setDetail(null)}
        >
          <div
            className="mt-8 w-full max-w-5xl rounded-2xl bg-[rgb(var(--surface))] p-4 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2 border-b border-[rgb(var(--border))] pb-2">
              <h3 className="text-sm font-bold text-[rgb(var(--text))]">{detail.title}</h3>
              <button type="button" onClick={() => setDetail(null)} className="cursor-pointer rounded-lg border border-[rgb(var(--border))] px-2 py-1 text-[11px] font-bold text-[rgb(var(--text-muted))] hover:bg-[rgb(var(--bg))]">
                ✕
              </button>
            </div>
            <div className="mt-3 max-h-[65vh] overflow-y-auto">
              {detailLoading ? (
                <p className="py-6 text-center text-[11px] text-[rgb(var(--text-muted))]">Loading…</p>
              ) : (
                <Table headers={detail.columns.map(([, label]) => label)} empty="No records for this card.">
                  {detail.rows.map((row, index) => (
                    <tr key={String(row._id || row.installmentId || index)}>
                      {detail.columns.map(([key]) => (
                        <td key={key} className="px-3 py-2">
                          {key === "__details" ? (
                            row.rows?.length ? (
                              <Button variant="ghost" onClick={() => setDetailStudent(row)}>
                                View full details
                              </Button>
                            ) : (
                              "—"
                            )
                          ) : /paise$/i.test(key) ? (
                            inr(row[key])
                          ) : key === "dueDate" || key === "paymentDate" || key === "oldestDue" ? (
                            shortDate(row[key])
                          ) : (
                            String(row[key] ?? "—")
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </Table>
              )}
            </div>
          </div>
        </div>
      )}

      {detailStudent && (
        <div
          className="fixed inset-0 z-[9100] flex items-start justify-center overflow-y-auto bg-black/60 p-4"
          onClick={() => setDetailStudent(null)}
        >
          <div
            className="mt-10 w-full max-w-4xl rounded-2xl bg-[rgb(var(--surface))] p-4 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2 border-b border-[rgb(var(--border))] pb-2">
              <div>
                <h3 className="text-sm font-bold text-[rgb(var(--text))]">
                  Full due details · {detailStudent.student}
                </h3>
                <p className="text-[11px] text-[rgb(var(--text-muted))]">
                  {detailStudent.rows.length} due(s) · Outstanding{" "}
                  <strong className="text-[rgb(var(--text))]">{inr(detailStudent.outstandingPaise)}</strong>
                </p>
              </div>
              <button type="button" onClick={() => setDetailStudent(null)} className="cursor-pointer rounded-lg border border-[rgb(var(--border))] px-2 py-1 text-[11px] font-bold text-[rgb(var(--text-muted))] hover:bg-[rgb(var(--bg))]">
                ✕
              </button>
            </div>
            <div className="mt-3 max-h-[65vh] overflow-y-auto">
              <Table headers={["Head", "Installment", "Due date", "Amount", "Concession", "Paid", "Outstanding", "Status"]}>
                {detailStudent.rows.map((row) => (
                  <tr key={idOf(row)}>
                    <td className="px-3 py-2 font-semibold">{row.headName || "Fee"}</td>
                    <td className="px-3 py-2">{row.label || "—"}</td>
                    <td className="px-3 py-2">{shortDate(row.dueDate)}</td>
                    <td className="px-3 py-2">{inr(row.amountPaise)}</td>
                    <td className="px-3 py-2">{inr(row.concessionPaise)}</td>
                    <td className="px-3 py-2">{inr(row.paidPaise)}</td>
                    <td className="px-3 py-2 font-semibold">{inr(row.outstandingPaise)}</td>
                    <td className="px-3 py-2 capitalize">{row.status}</td>
                  </tr>
                ))}
              </Table>
            </div>
            <div className="mt-3 flex justify-end">
              <Button variant="ghost" onClick={() => setDetailStudent(null)}>Close</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ── Fee heads ─────────────────────────────────────────────────── */
function HeadsTab() {
  const [rows, setRows] = useState([]);
  const [form, setForm] = useState({ name: "", collectionType: "Recurring", compulsory: true });
  const [busy, setBusy] = useState(false);
  const [editingHead, setEditingHead] = useState(null);
  const [viewingHead, setViewingHead] = useState(null);
  const load = useCallback(async () => {
    try {
      setRows(await request("get", "/heads"));
    } catch (error) {
      toast.error(error.message);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      await request("post", "/heads", { data: form });
      toast.success("Fee head created");
      setForm({ name: "", collectionType: "Recurring", compulsory: true });
      await load();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  };
  const toggle = async (row) => {
    try {
      await request("put", `/heads/${idOf(row)}`, { data: { active: !row.active } });
      await load();
    } catch (error) {
      toast.error(error.message);
    }
  };
  const remove = async (row) => {
    if (!window.confirm(`Delete fee head "${row.name}"?`)) return;
    try {
      await request("delete", `/heads/${idOf(row)}`);
      toast.success("Fee head deleted");
      await load();
    } catch (error) {
      toast.error(error.message);
    }
  };

  const saveEditHead = async () => {
    if (!editingHead) return;
    try {
      await request("put", `/heads/${editingHead.id}`, {
        data: {
          name: editingHead.name,
          collectionType: editingHead.collectionType,
          compulsory: editingHead.compulsory,
          active: editingHead.active,
        },
      });
      toast.success("Fee head updated");
      setEditingHead(null);
      await load();
    } catch (error) {
      toast.error(error.message);
    }
  };

  return (
    <div className="space-y-3">
      <Card title="Create fee head" description="Heads belong to this school only.">
        <form onSubmit={submit} className="grid gap-2 sm:grid-cols-3">
          <Field label="Name">
            <input className={fieldClass} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Tuition Fee" required />
          </Field>
          <Field label="Type">
            <select className={fieldClass} value={form.collectionType} onChange={(e) => setForm({ ...form, collectionType: e.target.value })}>
              <option value="Recurring">Recurring</option>
              <option value="One Time">One Time</option>
            </select>
          </Field>
          <div className="flex items-end">
            <Button type="submit" disabled={busy} className="w-full justify-center">
              {busy ? "Saving…" : "Add head"}
            </Button>
          </div>
        </form>
      </Card>
      <Card title={`Fee heads (${rows.length})`}>
        <Table headers={["Name", "Service", "Type", "Status", "Actions"]} empty={!rows.length ? "No fee heads yet." : ""}>
          {rows.map((row) => (
            <tr key={row._id}>
              <td className="px-3 py-2 font-semibold">{row.name}</td>
              <td className="px-3 py-2 capitalize">{row.serviceType}</td>
              <td className="px-3 py-2">{row.collectionType}</td>
              <td className="px-3 py-2">
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${row.active ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>
                  {row.active ? "Active" : "Inactive"}
                </span>
              </td>
              <td className="px-3 py-2">
                <div className="flex gap-1">
                  <Button variant="ghost" onClick={() => setViewingHead(row)}>View</Button>
                  <Button variant="ghost" onClick={() => setEditingHead({ id: idOf(row), name: row.name, collectionType: row.collectionType || "Recurring", compulsory: row.compulsory !== false, active: row.active !== false })}>Edit</Button>
                  <Button variant="ghost" onClick={() => toggle(row)}>{row.active ? "Deactivate" : "Activate"}</Button>
                  <Button variant="danger" onClick={() => remove(row)}>Delete</Button>
                </div>
              </td>
            </tr>
          ))}
        </Table>
      </Card>

      {viewingHead && (
        <div className="fixed inset-0 z-[9000] flex items-start justify-center overflow-y-auto bg-black/50 p-4" onClick={() => setViewingHead(null)}>
          <div className="mt-8 w-full max-w-lg rounded-2xl bg-[rgb(var(--surface))] p-4 shadow-2xl" onClick={(event) => event.stopPropagation()}>
            <div className="flex items-start justify-between gap-2 border-b border-[rgb(var(--border))] pb-2">
              <h3 className="text-sm font-bold text-[rgb(var(--text))]">{viewingHead.name}</h3>
              <button type="button" onClick={() => setViewingHead(null)} className="cursor-pointer rounded-lg border border-[rgb(var(--border))] px-2 py-1 text-[11px] font-bold text-[rgb(var(--text-muted))] hover:bg-[rgb(var(--bg))]">✕</button>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 text-[11px] text-[rgb(var(--text))]">
              <div><span className="font-semibold">Code:</span> {viewingHead.code || "—"}</div>
              <div><span className="font-semibold">Category:</span> {viewingHead.category || "—"}</div>
              <div><span className="font-semibold">Service:</span> {viewingHead.serviceType || "none"}</div>
              <div><span className="font-semibold">Type:</span> {viewingHead.collectionType || "Recurring"}</div>
              <div><span className="font-semibold">Compulsory:</span> {viewingHead.compulsory === false ? "No" : "Yes"}</div>
              <div><span className="font-semibold">Status:</span> {viewingHead.active === false ? "Inactive" : "Active"}</div>
              <div><span className="font-semibold">Created:</span> {shortDate(viewingHead.createdAt)}</div>
              <div><span className="font-semibold">Updated:</span> {shortDate(viewingHead.updatedAt)}</div>
            </div>
            <div className="mt-3 flex justify-end gap-2">
              <Button onClick={() => { setEditingHead({ id: idOf(viewingHead), name: viewingHead.name, collectionType: viewingHead.collectionType || "Recurring", compulsory: viewingHead.compulsory !== false, active: viewingHead.active !== false }); setViewingHead(null); }}>Edit</Button>
              <Button variant="ghost" onClick={() => setViewingHead(null)}>Close</Button>
            </div>
          </div>
        </div>
      )}

      {editingHead && (
        <div className="fixed inset-0 z-[9000] flex items-start justify-center overflow-y-auto bg-black/50 p-4" onClick={() => setEditingHead(null)}>
          <div className="mt-8 w-full max-w-lg rounded-2xl bg-[rgb(var(--surface))] p-4 shadow-2xl" onClick={(event) => event.stopPropagation()}>
            <div className="flex items-start justify-between gap-2 border-b border-[rgb(var(--border))] pb-2">
              <h3 className="text-sm font-bold text-[rgb(var(--text))]">Edit fee head</h3>
              <button type="button" onClick={() => setEditingHead(null)} className="cursor-pointer rounded-lg border border-[rgb(var(--border))] px-2 py-1 text-[11px] font-bold text-[rgb(var(--text-muted))] hover:bg-[rgb(var(--bg))]">✕</button>
            </div>
            <div className="mt-3 space-y-2">
              <Field label="Name">
                <input className={fieldClass} value={editingHead.name} onChange={(event) => setEditingHead({ ...editingHead, name: event.target.value })} />
              </Field>
              <Field label="Type">
                <select className={fieldClass} value={editingHead.collectionType} onChange={(event) => setEditingHead({ ...editingHead, collectionType: event.target.value })}>
                  <option value="Recurring">Recurring</option>
                  <option value="One Time">One Time</option>
                </select>
              </Field>
              <label className="flex items-center gap-2 text-[11px] text-[rgb(var(--text))]">
                <input type="checkbox" checked={editingHead.compulsory} onChange={(event) => setEditingHead({ ...editingHead, compulsory: event.target.checked })} />
                Compulsory head
              </label>
              <label className="flex items-center gap-2 text-[11px] text-[rgb(var(--text))]">
                <input type="checkbox" checked={editingHead.active} onChange={(event) => setEditingHead({ ...editingHead, active: event.target.checked })} />
                Active
              </label>
            </div>
            <div className="mt-3 flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setEditingHead(null)}>Cancel</Button>
              <Button onClick={saveEditHead}>Save changes</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ── Structures ────────────────────────────────────────────────── */
const emptyLine = () => ({ headId: "", amountRupees: "", frequency: "yearly", lateFeeType: "none", lateFeeValue: "", lateFeeRepeatFrequency: "none" });

function StructuresTab({ meta }) {
  const [rows, setRows] = useState([]);
  const [busy, setBusy] = useState(false);
  const [studentQuery, setStudentQuery] = useState("");
  const [viewStructure, setViewStructure] = useState(null);
  const [editStructure, setEditStructure] = useState(null);
  const [form, setForm] = useState({
    name: "",
    targetType: "class",
    classIds: [],
    sectionIds: [],
    studentIds: [],
    lines: [emptyLine()],
  });
  const heads = meta.heads || [];
  const classes = meta.classes || [];
  const sections = meta.sections || [];
  const students = meta.students || [];

  const load = useCallback(async () => {
    try {
      setRows(await request("get", "/structures"));
    } catch (error) {
      toast.error(error.message);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const totalPaise = form.lines.reduce((sum, line) => sum + toPaise(line.amountRupees), 0);
  const selectedClassSet = new Set(form.classIds);
  const classSections = sections.filter((section) => {
    if (!form.classIds.length) return true;
    const ids = Array.isArray(section.classIds)
      ? section.classIds.map(String)
      : section.classId
        ? [String(section.classId)]
        : [];
    return ids.some((id) => selectedClassSet.has(id));
  });
  const filteredStudents = useMemo(() => {
    const term = studentQuery.trim().toLowerCase();
    const classSet = new Set(form.classIds);
    const list = students.filter((row) => {
      if (classSet.size && !classSet.has(idOf(row.classId))) return false;
      if (!term) return true;
      return [studentName(row), row.studentId, row.fatherMobile, row.classId?.name]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(term));
    });
    return list.slice(0, 300);
  }, [students, studentQuery, form.classIds]);
  const updateLine = (index, patch) =>
    setForm((current) => ({
      ...current,
      lines: current.lines.map((line, i) => (i === index ? { ...line, ...patch } : line)),
    }));

  const submit = async (event) => {
    event.preventDefault();
    const lines = form.lines
      .filter((line) => line.headId && toPaise(line.amountRupees) > 0)
      .map((line) => ({
        headId: line.headId,
        amountPaise: toPaise(line.amountRupees),
        frequency: line.frequency,
        lateFeeType: line.lateFeeType || "none",
        lateFeeValue: line.lateFeeType && line.lateFeeType !== "none" ? Number(line.lateFeeValue) || 0 : 0,
        lateFeeRepeatFrequency: line.lateFeeRepeatFrequency || "none",
      }));
    if (!lines.length) {
      toast.error("Add at least one fee head with an amount");
      return;
    }

    // One structure covers every selected class; no per-class duplicates.
    if (form.targetType === "class") {
      if (!form.classIds.length) {
        toast.error("Select at least one class");
        return;
      }
      setBusy(true);
      try {
        await request("post", "/structures", {
          data: {
            name: form.name,
            targetType: "class",
            classIds: form.classIds,
            lines,
          },
        });
        toast.success("Fee structure created as draft");
        setForm({ name: "", targetType: "class", classIds: [], sectionIds: [], studentIds: [], lines: [emptyLine()] });
        await load();
      } catch (error) {
        toast.error(error.message);
      } finally {
        setBusy(false);
      }
      return;
    }

    let targets = [];
    if (form.targetType === "section") {
      targets = form.sectionIds.map((id) => {
        const section = sections.find((row) => idOf(row) === id);
        const classId = idOf(section?.classId);
        const className = classes.find((row) => idOf(row) === classId)?.name || "";
        return { sectionId: id, classId, label: `${className} – ${section?.name || ""}` };
      });
    } else {
      targets = form.studentIds.map((id) => {
        const student = students.find((row) => idOf(row) === id);
        return {
          studentId: id,
          label: `${studentName(student)} (${student?.studentId || "—"})`,
        };
      });
    }
    if (!targets.length) {
      toast.error(
        form.targetType === "section"
          ? "Select at least one section"
          : "Select at least one student",
      );
      return;
    }

    setBusy(true);
    try {
      for (const target of targets) {
        await request("post", "/structures", {
          data: {
            name:
              targets.length > 1
                ? `${form.name} – ${target.label}`.slice(0, 160)
                : form.name,
            targetType: form.targetType,
            classId: target.classId || undefined,
            sectionId: target.sectionId || undefined,
            studentId: target.studentId || undefined,
            lines,
          },
        });
      }
      toast.success(`${targets.length} fee structure(s) created as draft`);
      setForm({ name: "", targetType: "class", classIds: [], sectionIds: [], studentIds: [], lines: [emptyLine()] });
      setStudentQuery("");
      await load();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  };

  const action = async (row, kind) => {
    if (kind === "delete") {
      if (!window.confirm(`Delete fee structure "${row.name}"? This cannot be undone.`)) return;
      try {
        await request("delete", `/structures/${idOf(row)}`);
        toast.success("Fee structure deleted");
        await load();
      } catch (error) {
        toast.error(error.message);
      }
      return;
    }
    try {
      await request("post", `/structures/${idOf(row)}/${kind}`);
      toast.success(
        kind === "publish"
          ? "Structure published"
          : kind === "archive"
            ? "Structure archived"
            : "Structure reactivated as draft",
      );
      await load();
    } catch (error) {
      toast.error(error.message);
    }
  };

  const openEdit = async (row) => {
    let target = row;
    if (row.status === "Published") {
      toast.error("Published fee structures are frozen. Archive it first to edit.");
      return;
    }
    if (row.status === "Archived") {
      if (!window.confirm("Reactivate this archived structure as a draft to edit it?")) return;
      try {
        target = await request("post", `/structures/${idOf(row)}/reactivate`);
        await load();
      } catch (error) {
        toast.error(error.message);
        return;
      }
    }
    setEditStructure({
      id: idOf(target),
      name: target.name,
      lines: (target.lines || []).map((line) => ({
        headId: idOf(line.headId),
        amountRupees: String(Number(line.amountPaise || 0) / 100),
        frequency: line.frequency || "yearly",
        lateFeeType: line.lateFeeType || "none",
        lateFeeValue: line.lateFeeValue ? String(line.lateFeeValue) : "",
        lateFeeRepeatFrequency: line.lateFeeRepeatFrequency || "none",
      })),
    });
  };

  const updateEditLine = (index, patch) =>
    setEditStructure((current) =>
      current
        ? {
            ...current,
            lines: current.lines.map((line, i) =>
              i === index ? { ...line, ...patch } : line,
            ),
          }
        : current,
    );

  const saveEdit = async () => {
    if (!editStructure) return;
    const lines = editStructure.lines
      .filter((line) => line.headId && toPaise(line.amountRupees) > 0)
      .map((line) => ({
        headId: line.headId,
        amountPaise: toPaise(line.amountRupees),
        frequency: line.frequency,
        lateFeeType: line.lateFeeType || "none",
        lateFeeValue: line.lateFeeType && line.lateFeeType !== "none" ? Number(line.lateFeeValue) || 0 : 0,
        lateFeeRepeatFrequency: line.lateFeeRepeatFrequency || "none",
      }));
    if (!lines.length) {
      toast.error("Add at least one fee head with an amount");
      return;
    }
    try {
      await request("put", `/structures/${editStructure.id}`, {
        data: { name: editStructure.name, lines },
      });
      toast.success("Fee structure updated");
      setEditStructure(null);
      await load();
    } catch (error) {
      toast.error(error.message);
    }
  };

  return (
    <div className="space-y-3">
      <Card title="Create fee structure" description={`Academic session ${meta.academicYear || ""} · total ${inr(totalPaise)}`}>
        <form onSubmit={submit} className="space-y-3">
          <div className="grid gap-2 sm:grid-cols-2">
            <Field label="Structure name">
              <input className={fieldClass} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Class 5 – 2026-27" required />
            </Field>
            <Field label="Target">
              <select
                className={fieldClass}
                value={form.targetType}
                onChange={(e) =>
                  setForm({
                    ...form,
                    targetType: e.target.value,
                    classIds: [],
                    sectionIds: [],
                    studentIds: [],
                  })
                }
              >
                <option value="class">Class</option>
                <option value="section">Section</option>
                <option value="student">Student</option>
              </select>
            </Field>
          </div>

          {form.targetType === "class" && (
            <Field label="Classes">
              <MultiCheckDropdown
                label="Select classes"
                options={classes.map((item) => ({ value: idOf(item), label: item.name }))}
                value={form.classIds}
                onChange={(classIds) => setForm({ ...form, classIds })}
                emptyText="No classes"
              />
            </Field>
          )}

          {form.targetType === "section" && (
            <div className="grid gap-2 sm:grid-cols-2">
              <Field label="Filter classes (optional)">
                <MultiCheckDropdown
                  label="Select classes"
                  options={classes.map((item) => ({ value: idOf(item), label: item.name }))}
                  value={form.classIds}
                  onChange={(classIds) =>
                    setForm({
                      ...form,
                      classIds,
                      sectionIds: form.sectionIds.filter((id) => {
                        const section = sections.find((row) => idOf(row) === id);
                        if (!classIds.length) return true;
                        const ids = Array.isArray(section?.classIds)
                          ? section.classIds.map(String)
                          : section?.classId
                            ? [String(section.classId)]
                            : [];
                        return ids.some((sid) => classIds.includes(sid));
                      }),
                    })
                  }
                  emptyText="No classes"
                />
              </Field>
              <Field label="Sections">
                <MultiCheckDropdown
                  label="Select sections"
                  options={classSections.map((item) => ({
                    value: idOf(item),
                    label: `${item.name}${
                      item.classNames?.length > 1
                        ? ` · shared by ${item.classNames.length} classes`
                        : item.classNames?.length === 1
                          ? ` · ${item.classNames[0]}`
                          : ""
                    }`,
                  }))}
                  value={form.sectionIds}
                  onChange={(sectionIds) => setForm({ ...form, sectionIds })}
                  emptyText="No sections for the selected classes"
                />
              </Field>
            </div>
          )}

          {form.targetType === "student" && (
            <div className="space-y-2">
              <Field label="Filter classes (optional)">
                <MultiCheckDropdown
                  label="Select classes"
                  options={classes.map((item) => ({ value: idOf(item), label: item.name }))}
                  value={form.classIds}
                  onChange={(classIds) => setForm({ ...form, classIds })}
                  emptyText="No classes"
                />
              </Field>
              <div className="grid gap-2 sm:grid-cols-2">
                <Field label="Search students">
                  <input className={fieldClass} value={studentQuery} onChange={(e) => setStudentQuery(e.target.value)} placeholder="Name, admission no, mobile…" />
                </Field>
                <Field label="Students">
                  <MultiCheckDropdown
                    label="Select students"
                    options={filteredStudents.map((item) => ({
                      value: idOf(item),
                      label: `${studentName(item)} (${item.studentId || "—"}) · ${item.classId?.name || "—"}`,
                    }))}
                    value={form.studentIds}
                    onChange={(studentIds) => setForm({ ...form, studentIds })}
                    emptyText="No students match"
                  />
                </Field>
              </div>
            </div>
          )}

          <div className="space-y-2">
            {form.lines.map((line, index) => (
              <div key={index} className="grid gap-2 sm:grid-cols-[2fr_1fr_1fr_auto]">
                <Field label="Fee head">
                  <select className={fieldClass} value={line.headId} onChange={(e) => updateLine(index, { headId: e.target.value })}>
                    <option value="">Select head</option>
                    {heads.map((head) => (
                      <option key={idOf(head)} value={idOf(head)}>{head.name}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Amount (₹)">
                  <input className={fieldClass} inputMode="decimal" value={line.amountRupees} onChange={(e) => updateLine(index, { amountRupees: e.target.value })} placeholder="12000" />
                </Field>
                <Field label="Late fee">
                  <select className={fieldClass} value={line.lateFeeType || "none"} onChange={(e) => updateLine(index, { lateFeeType: e.target.value })}>
                    <option value="none">None</option>
                    <option value="fixed">Fixed</option>
                    <option value="percent">Percent</option>
                    <option value="per_day">Per day</option>
                  </select>
                </Field>
                {line.lateFeeType && line.lateFeeType !== "none" && (
                  <Field label="Late fee value">
                    <input className={fieldClass} inputMode="decimal" value={line.lateFeeValue} onChange={(e) => updateLine(index, { lateFeeValue: e.target.value })} placeholder={line.lateFeeType === "percent" ? "5" : "100"} />
                  </Field>
                )}
                {line.lateFeeType && line.lateFeeType !== "none" && (
                  <Field label="Occurrence">
                    <select className={fieldClass} value={line.lateFeeRepeatFrequency || "none"} onChange={(e) => updateLine(index, { lateFeeRepeatFrequency: e.target.value })}>
                      <option value="none">Once</option>
                      <option value="daily">Daily</option>
                      <option value="weekly">Weekly</option>
                      <option value="monthly">Monthly</option>
                    </select>
                  </Field>
                )}
                <Field label="Frequency">
                  <select className={fieldClass} value={line.frequency} onChange={(e) => updateLine(index, { frequency: e.target.value })}>
                    {FREQUENCIES.map(([value, label]) => (
                      <option key={value} value={value}>{label}</option>
                    ))}
                  </select>
                </Field>
                <div className="flex items-end">
                  <Button
                    variant="danger"
                    disabled={form.lines.length === 1}
                    onClick={() => setForm((current) => ({ ...current, lines: current.lines.filter((_, i) => i !== index) }))}
                  >
                    Remove
                  </Button>
                </div>
              </div>
            ))}
            <Button variant="ghost" onClick={() => setForm((current) => ({ ...current, lines: [...current.lines, emptyLine()] }))}>
              + Add fee head line
            </Button>
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-[rgb(var(--border))] pt-2">
            <span className="text-xs font-bold text-[rgb(var(--text))]">Total annual fee: {inr(totalPaise)}</span>
            <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save draft structure"}</Button>
          </div>
        </form>
      </Card>

      <Card title={`Fee structures (${rows.length})`} description="Published structures are frozen; publish archives the previous version for the same target.">
        <Table headers={["Name", "Target", "Session", "Total", "Version", "Status", "Actions"]} empty={!rows.length ? "No structures yet." : ""}>
          {rows.map((row) => (
            <tr key={row._id}>
              <td className="px-3 py-2 font-semibold">{row.name}</td>
              <td className="px-3 py-2 capitalize">{row.targetType}</td>
              <td className="px-3 py-2">{row.academicYear}</td>
              <td className="px-3 py-2">{inr(row.totalPaise)}</td>
              <td className="px-3 py-2">{row.version || "—"}</td>
              <td className="px-3 py-2">
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${row.status === "Published" ? "bg-emerald-50 text-emerald-700" : row.status === "Archived" ? "bg-slate-100 text-slate-500" : "bg-amber-50 text-amber-700"}`}>
                  {row.status}
                </span>
              </td>
              <td className="px-3 py-2">
                <div className="flex gap-1">
                  <Button variant="ghost" onClick={() => setViewStructure(row)}>View</Button>
                  <Button variant="ghost" onClick={() => openEdit(row)}>Edit</Button>
                  {row.status === "Draft" && <Button onClick={() => action(row, "publish")}>Publish</Button>}
                  {row.status === "Published" && <Button variant="danger" onClick={() => action(row, "archive")}>Archive</Button>}
                  {row.status === "Archived" && <Button onClick={() => action(row, "reactivate")}>Reactivate</Button>}
                  {row.status !== "Published" && <Button variant="danger" onClick={() => action(row, "delete")}>Delete</Button>}
                </div>
              </td>
            </tr>
          ))}
        </Table>
      </Card>

      {viewStructure && (
        <div
          className="fixed inset-0 z-[9000] flex items-start justify-center overflow-y-auto bg-black/50 p-4"
          onClick={() => setViewStructure(null)}
        >
          <div
            className="mt-8 w-full max-w-3xl rounded-2xl bg-[rgb(var(--surface))] p-4 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2 border-b border-[rgb(var(--border))] pb-2">
              <div>
                <h3 className="text-sm font-bold text-[rgb(var(--text))]">{viewStructure.name}</h3>
                <p className="text-[11px] text-[rgb(var(--text-muted))] capitalize">
                  {viewStructure.targetType} · {viewStructure.academicYear} · v{viewStructure.version || 0} ·{" "}
                  <span className="font-semibold">{viewStructure.status}</span>
                </p>
              </div>
              <button type="button" onClick={() => setViewStructure(null)} className="cursor-pointer rounded-lg border border-[rgb(var(--border))] px-2 py-1 text-[11px] font-bold text-[rgb(var(--text-muted))] hover:bg-[rgb(var(--bg))]">
                ✕
              </button>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 text-[11px] text-[rgb(var(--text))]">
              <div><span className="font-semibold">Total:</span> {inr(viewStructure.totalPaise)}</div>
              <div><span className="font-semibold">Classes:</span> {viewStructure.classIds?.length || (viewStructure.classId ? 1 : 0)}</div>
            </div>
            <div className="mt-3">
              <Table headers={["Fee head", "Amount", "Frequency", "Due day", "Late fee"]}>
                {(viewStructure.lines || []).map((line, index) => (
                  <tr key={index}>
                    <td className="px-3 py-2 font-semibold">{line.headName}</td>
                    <td className="px-3 py-2">{inr(line.amountPaise)}</td>
                    <td className="px-3 py-2">{line.frequency}</td>
                    <td className="px-3 py-2">{line.dueDay || "—"}</td>
                    <td className="px-3 py-2">
                      {!line.lateFeeType || line.lateFeeType === "none"
                        ? "—"
                        : `${line.lateFeeType} ${line.lateFeeValue || ""}`}
                    </td>
                  </tr>
                ))}
              </Table>
            </div>
            <div className="mt-3 flex justify-end gap-2">
              {viewStructure.status === "Draft" && (
                <Button onClick={() => { openEdit(viewStructure); setViewStructure(null); }}>
                  Edit
                </Button>
              )}
              <Button variant="ghost" onClick={() => setViewStructure(null)}>Close</Button>
            </div>
          </div>
        </div>
      )}

      {editStructure && (
        <div
          className="fixed inset-0 z-[9000] flex items-start justify-center overflow-y-auto bg-black/50 p-4"
          onClick={() => setEditStructure(null)}
        >
          <div
            className="mt-8 w-full max-w-3xl rounded-2xl bg-[rgb(var(--surface))] p-4 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2 border-b border-[rgb(var(--border))] pb-2">
              <h3 className="text-sm font-bold text-[rgb(var(--text))]">Edit fee structure</h3>
              <button type="button" onClick={() => setEditStructure(null)} className="cursor-pointer rounded-lg border border-[rgb(var(--border))] px-2 py-1 text-[11px] font-bold text-[rgb(var(--text-muted))] hover:bg-[rgb(var(--bg))]">
                ✕
              </button>
            </div>
            <div className="mt-3 space-y-2">
              <Field label="Structure name">
                <input className={fieldClass} value={editStructure.name} onChange={(event) => setEditStructure({ ...editStructure, name: event.target.value })} />
              </Field>
              {editStructure.lines.map((line, index) => (
                <div key={index} className="grid gap-2 sm:grid-cols-[2fr_1fr_1fr_auto]">
                  <select className={fieldClass} value={line.headId} onChange={(event) => updateEditLine(index, { headId: event.target.value })}>
                    <option value="">Select head</option>
                    {heads.map((head) => (
                      <option key={idOf(head)} value={idOf(head)}>{head.name}</option>
                    ))}
                  </select>
                  <input className={fieldClass} inputMode="decimal" placeholder="Amount ₹" value={line.amountRupees} onChange={(event) => updateEditLine(index, { amountRupees: event.target.value })} />
                  <select className={fieldClass} value={line.frequency} onChange={(event) => updateEditLine(index, { frequency: event.target.value })}>
                    {FREQUENCIES.map(([value, label]) => (
                      <option key={value} value={value}>{label}</option>
                    ))}
                  </select>
                  <Button variant="danger" disabled={editStructure.lines.length === 1} onClick={() => setEditStructure((current) => ({ ...current, lines: current.lines.filter((_, i) => i !== index) }))}>
                    Remove
                  </Button>
                </div>
              ))}
              <Button variant="ghost" onClick={() => setEditStructure((current) => ({ ...current, lines: [...current.lines, emptyLine()] }))}>
                + Add fee head line
              </Button>
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[rgb(var(--border))] pt-2">
              <span className="text-xs font-bold text-[rgb(var(--text))]">
                Total:{" "}
                {inr(editStructure.lines.reduce((sum, line) => sum + toPaise(line.amountRupees), 0))}
              </span>
              <div className="flex gap-2">
                <Button variant="ghost" onClick={() => setEditStructure(null)}>Cancel</Button>
                <Button onClick={saveEdit}>Save changes</Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ── Assign ───────────────────────────────────────────────────── */
function AssignTab({ meta }) {
  const [structures, setStructures] = useState([]);
  const [allStructures, setAllStructures] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [structureId, setStructureId] = useState("");
  const [discountRules, setDiscountRules] = useState([]);
  const [discountRuleIds, setDiscountRuleIds] = useState([]);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);

  const reloadAssignments = useCallback(async () => {
    const rows = await request("get", "/assignments");
    setAssignments(rows);
    return rows;
  }, []);

  useEffect(() => {
    Promise.all([
      request("get", "/structures"),
      request("get", "/assignments"),
      request("get", "/discount-rules"),
    ])
      .then(([rows, assigned, rules]) => {
        setAllStructures(rows);
        setStructures(rows.filter((row) => row.status === "Published"));
        setAssignments(assigned);
        setDiscountRules(
          rules.filter(
            (rule) =>
              rule.active &&
              ["admission", "both"].includes(rule.applicationLocation),
          ),
        );
        const first = rows.find((row) => row.status === "Published");
        if (first) setStructureId(idOf(first));
      })
      .catch((error) => toast.error(error.message));
  }, []);
  const selected = structures.find((row) => idOf(row) === structureId);
  const structureName = (id) =>
    allStructures.find((row) => idOf(row) === idOf(id))?.name || "Fee structure";
  const assign = async () => {
    if (!structureId) return toast.error("Select a structure");
    if (!window.confirm(`Assign "${selected?.name}" to all matching students?`)) return;
    setBusy(true);
    try {
      const body = await request("post", "/assignments/assign", {
        data: { structureId, discountRuleIds },
      });
      setResult(body);
      toast.success(`${body.assigned} student(s) assigned`);
      await reloadAssignments();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  };

  const assignedStudentIds = useMemo(
    () =>
      new Set(
        assignments
          .filter((row) => row.status === "active")
          .map((row) => String(row.studentId)),
      ),
    [assignments],
  );
  const unassignedStudents = useMemo(
    () =>
      (meta.students || []).filter(
        (student) => !assignedStudentIds.has(String(student._id)),
      ),
    [meta.students, assignedStudentIds],
  );
  const assignOne = async (student) => {
    if (!structureId) return toast.error("Select a structure");
    try {
      const body = await request("post", "/assignments/assign", {
        data: { structureId, studentIds: [idOf(student)] },
      });
      toast.success(
        body.assigned
          ? `${studentName(student)} assigned`
          : body.results?.[0]?.status || "Already assigned",
      );
      await reloadAssignments();
    } catch (error) {
      toast.error(error.message);
    }
  };
  return (
    <div className="space-y-3">
      <Card title="Assign fees to students" description="Assigns the published structure to every matching active student and generates installments.">
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Published structure" className="min-w-[260px] flex-1">
            <MultiCheckDropdown
              single
              label={selected ? selected.name : "Select structure"}
              options={structures.map((row) => ({
                value: idOf(row),
                label: `${row.name} · ${inr(row.totalPaise)} · ${row.targetType}`,
              }))}
              value={structureId ? [structureId] : []}
              onChange={(ids) => setStructureId(ids[0] || "")}
              emptyText="No published fee structures"
            />
          </Field>
          <Button onClick={assign} disabled={busy}>{busy ? "Assigning…" : "Assign fees"}</Button>
        </div>
        <div className="mt-2">
          <MultiCheckDropdown
            label="Apply admission discounts (optional)"
            options={discountRules.map((rule) => ({
              value: idOf(rule),
              label: `${rule.name} (${rule.code})`,
            }))}
            value={discountRuleIds}
            onChange={setDiscountRuleIds}
            emptyText="No admission discount rules"
          />
        </div>
        {selected && (
          <p className="mt-2 text-[11px] text-[rgb(var(--text-muted))]">
            Target: {selected.targetType} · {selected.lines?.length || 0} fee head(s) · {inr(selected.totalPaise)}
          </p>
        )}
      </Card>

      <Card
        title={`Students not yet assigned (${unassignedStudents.length})`}
        description="Linked from the student directory; assign the selected structure directly."
      >
        <Table
          headers={["Student", "Admission", "Class", "Action"]}
          empty="Every student has a fee assignment."
        >
          {unassignedStudents.slice(0, 100).map((student) => (
            <tr key={idOf(student)}>
              <td className="px-3 py-2 font-semibold">{studentName(student)}</td>
              <td className="px-3 py-2">{student.studentId || "—"}</td>
              <td className="px-3 py-2">{student.classId?.name || "—"}</td>
              <td className="px-3 py-2">
                <Button variant="ghost" onClick={() => assignOne(student)}>
                  Assign
                </Button>
              </td>
            </tr>
          ))}
        </Table>
      </Card>

      <Card
        title={`Already assigned fees (${assignments.length})`}
        description="Existing student fee assignments for this academic session."
      >
        <Table
          headers={["Student", "Structure", "Payable", "Status", "Assigned"]}
          empty="No fees assigned yet."
        >
          {assignments.map((row) => (
            <tr key={idOf(row)}>
              <td className="px-3 py-2 font-semibold">{studentText(meta, row.studentId)}</td>
              <td className="px-3 py-2">{structureName(row.structureId)}</td>
              <td className="px-3 py-2">{inr(row.payablePaise ?? row.totalPaise)}</td>
              <td className="px-3 py-2 capitalize">{row.status}</td>
              <td className="px-3 py-2">{shortDate(row.createdAt)}</td>
            </tr>
          ))}
        </Table>
      </Card>

      {result && (
        <Card title="Assignment result" description={`${result.assigned} assigned of ${result.total}`}>
          <Table headers={["Student", "Status", "Assignment", "Discount"]}>
            {(result.results || []).map((row) => (
              <tr key={String(row.studentId)}>
                <td className="px-3 py-2 font-semibold">
                  {row.name || "Student"}
                  {row.admissionNumber ? (
                    <span className="ml-1 font-mono text-[10px] text-[rgb(var(--text-muted))]">
                      ({row.admissionNumber})
                    </span>
                  ) : null}
                </td>
                <td className="px-3 py-2 capitalize">{String(row.status || "").replace(/_/g, " ")}</td>
                <td className="px-3 py-2 font-mono text-[10px]" title={row.assignmentId ? String(row.assignmentId) : ""}>
                  {row.assignmentId ? `#${String(row.assignmentId).slice(-8)}` : "—"}
                </td>
                <td className="px-3 py-2">
                  {row.discount
                    ? row.discount.error
                      ? row.discount.error
                      : `${inr(row.discount.appliedPaise)}${row.discount.pendingCount ? ` · ${row.discount.pendingCount} pending` : ""}`
                    : "—"}
                </td>
              </tr>
            ))}
          </Table>
        </Card>
      )}
    </div>
  );
}

/* ── Collect ──────────────────────────────────────────────────── */
function CollectTab({ meta }) {
  const [search, setSearch] = useState("");
  const [studentId, setStudentId] = useState("");
  const [summary, setSummary] = useState(null);
  const [selected, setSelected] = useState([]);
  const [payment, setPayment] = useState({ amountRupees: "", mode: "Cash", referenceNo: "", remarks: "" });
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState(null);
  const [discountRules, setDiscountRules] = useState([]);
  const [discountRuleIds, setDiscountRuleIds] = useState([]);
  const [discountQuote, setDiscountQuote] = useState(null);

  useEffect(() => {
    request("get", "/discount-rules")
      .then((rows) =>
        setDiscountRules(
          rows.filter(
            (rule) =>
              rule.active &&
              ["payment", "both"].includes(rule.applicationLocation),
          ),
        ),
      )
      .catch(() => {});
  }, []);

  const students = meta.students || [];
  const matches = useMemo(() => {
    const term = search.trim().toLowerCase();
    const list = term
      ? students.filter((student) =>
          [
            studentName(student),
            student.studentId,
            student.fatherMobile,
            student.classId?.name,
          ]
            .filter(Boolean)
            .some((value) => String(value).toLowerCase().includes(term)),
        )
      : [];
    return list.slice(0, 20);
  }, [students, search]);

  useEffect(() => {
    if (!studentId) {
      setSummary(null);
      setSelected([]);
      return;
    }
    request("get", `/students/${studentId}/summary`)
      .then((data) => {
        setSummary(data);
        setSelected(
          (data.installments || [])
            .filter((row) => Number(row.outstandingPaise) > 0)
            .map((row) => String(row._id)),
        );
      })
      .catch((error) => toast.error(error.message));
  }, [studentId]);

  const selectedOutstanding = useMemo(() => {
    if (!summary) return 0;
    return (summary.installments || [])
      .filter((row) => selected.includes(String(row._id)))
      .reduce((sum, row) => sum + Number(row.outstandingPaise || 0), 0);
  }, [summary, selected]);

  const toggle = (id) => {
    setDiscountQuote(null);
    setSelected((current) =>
      current.includes(id) ? current.filter((x) => x !== id) : [...current, id],
    );
  };

  const calculateDiscount = async () => {
    if (!studentId) return toast.error("Select a student");
    if (!selected.length) return toast.error("Select installments first");
    if (!discountRuleIds.length) return toast.error("Select discount rules");
    try {
      const quote = await request("post", "/discounts/quote", {
        data: {
          studentId,
          applicationType: "payment",
          ruleIds: discountRuleIds,
          installmentIds: selected,
        },
      });
      setDiscountQuote(quote);
      toast.success(`Discount ${inr(quote.totalDiscountPaise)} calculated`);
    } catch (error) {
      toast.error(error.message);
    }
  };

  const collect = async () => {
    const amountPaise = toPaise(payment.amountRupees);
    if (!studentId) return toast.error("Select a student");
    if (amountPaise <= 0) return toast.error("Enter a payment amount");
    if (selected.length === 0) return toast.error("Select at least one installment");
    setBusy(true);
    try {
      const body = await request("post", "/collections", {
        data: {
          studentId,
          amountPaise,
          mode: payment.mode,
          referenceNo: payment.referenceNo,
          remarks: payment.remarks,
          installmentIds: selected,
          discountRuleIds,
          idempotencyKey:
            globalThis.crypto?.randomUUID?.() || `fp-${Date.now()}-${Math.random()}`,
        },
      });
      setReceipt(body);
      toast.success(`Receipt ${body.transaction.receiptNo} created`);
      setPayment({ amountRupees: "", mode: "Cash", referenceNo: "", remarks: "" });
      const fresh = await request("get", `/students/${studentId}/summary`);
      setSummary(fresh);
      setSelected(
        (fresh.installments || [])
          .filter((row) => Number(row.outstandingPaise) > 0)
          .map((row) => String(row._id)),
      );
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  };

  const student = students.find((row) => idOf(row) === studentId);

  return (
    <div className="space-y-3">
      <Card title="Find student" description="Search by name, admission number, student ID or parent mobile.">
        <input className={fieldClass} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Type a name, admission no, ID or mobile…" />
        {search.trim() && (
          <div className="mt-2 max-h-56 space-y-1 overflow-y-auto">
            {matches.length === 0 && <p className="text-[11px] text-[rgb(var(--text-muted))]">No student found.</p>}
            {matches.map((row) => (
              <button
                key={idOf(row)}
                type="button"
                onClick={() => { setStudentId(idOf(row)); setSearch(""); }}
                className="flex w-full items-center justify-between gap-2 rounded-lg border border-[rgb(var(--border))] px-3 py-2 text-left text-[11px] hover:bg-[rgb(var(--bg))]"
              >
                <span className="font-semibold text-[rgb(var(--text))]">{studentName(row)}</span>
                <span className="text-[rgb(var(--text-muted))]">{row.studentId || "—"} · {row.classId?.name || "—"}</span>
              </button>
            ))}
          </div>
        )}
        {student && (
          <div className="mt-2 grid gap-1.5 rounded-xl border border-[rgb(var(--border))] bg-[rgb(var(--bg))] p-2.5 text-[11px] text-[rgb(var(--text))] sm:grid-cols-3">
            <div><span className="font-semibold">Student:</span> {studentName(student)}</div>
            <div><span className="font-semibold">Admission No:</span> {student.studentId || "—"}</div>
            <div><span className="font-semibold">Roll No:</span> {student.rollNo || "—"}</div>
            <div><span className="font-semibold">Class:</span> {student.classId?.name || "—"}{student.sectionId?.name ? ` · ${student.sectionId.name}` : ""}</div>
            <div><span className="font-semibold">Father:</span> {student.fatherName || "—"}</div>
            <div><span className="font-semibold">Mother:</span> {student.motherName || "—"}</div>
            <div><span className="font-semibold">Father mobile:</span> {student.fatherMobile || "—"}</div>
            <div><span className="font-semibold">Mother mobile:</span> {student.motherMobile || "—"}</div>
            <div><span className="font-semibold">Guardian mobile:</span> {student.guardianMobile || "—"}</div>
            <div><span className="font-semibold">Type:</span> {student.studentType || "—"}</div>
            <div><span className="font-semibold">Hostel:</span> {student.hostelOpted ? "Yes" : "No"}</div>
            <div><span className="font-semibold">Transport:</span> {student.transportOpted ? "Yes" : "No"}</div>
          </div>
        )}
      </Card>

      {summary && (
        <>
          <Card title="Fee summary" description={`Academic session ${summary.academicYear}`}>
            <div className="grid gap-2 sm:grid-cols-4">
              {[
                ["Total payable", summary.totalPayablePaise],
                ["Total paid", summary.totalPaidPaise],
                ["Outstanding", summary.outstandingPaise],
                ["Advance", summary.advancePaise],
              ].map(([label, value]) => (
                <div key={label} className="rounded-xl border border-[rgb(var(--border))] bg-[rgb(var(--bg))] p-2.5">
                  <div className="text-[10px] font-bold uppercase text-[rgb(var(--text-muted))]">{label}</div>
                  <div className="text-sm font-bold text-[rgb(var(--text))]">{inr(value)}</div>
                </div>
              ))}
            </div>
          </Card>

          <Card title="Pending installments" description="Oldest first; select what this payment covers.">
            <Table headers={["", "Head", "Installment", "Due date", "Amount", "Outstanding", "Status"]} empty={!summary.installments?.length ? "No installments." : ""}>
              {(summary.installments || []).map((row) => {
                const id = String(row._id);
                const disabled = Number(row.outstandingPaise) <= 0;
                return (
                  <tr key={id} className={disabled ? "opacity-50" : ""}>
                    <td className="px-3 py-2">
                      <input type="checkbox" className="h-4 w-4 accent-indigo-500" checked={selected.includes(id)} disabled={disabled} onChange={() => toggle(id)} />
                    </td>
                    <td className="px-3 py-2 font-semibold">{row.headName}</td>
                    <td className="px-3 py-2">{row.label}</td>
                    <td className="px-3 py-2">{shortDate(row.dueDate)}</td>
                    <td className="px-3 py-2">{inr(row.amountPaise)}</td>
                    <td className="px-3 py-2 font-semibold">{inr(row.outstandingPaise)}</td>
                    <td className="px-3 py-2 capitalize">{row.status}</td>
                  </tr>
                );
              })}
            </Table>
          </Card>

          <Card title="Record payment" description={`Selected outstanding: ${inr(selectedOutstanding)}. Any excess is kept as advance.`}>
            <div className="grid gap-2 sm:grid-cols-4">
              <Field label="Amount (₹)">
                <input className={fieldClass} inputMode="decimal" value={payment.amountRupees} onChange={(e) => setPayment({ ...payment, amountRupees: e.target.value })} placeholder={String(selectedOutstanding / 100 || "")} />
              </Field>
              <Field label="Mode">
                <select className={fieldClass} value={payment.mode} onChange={(e) => setPayment({ ...payment, mode: e.target.value })}>
                  {MODES.map((mode) => (
                    <option key={mode} value={mode}>{mode}</option>
                  ))}
                </select>
              </Field>
              <Field label="Reference / UTR / Cheque">
                <input className={fieldClass} value={payment.referenceNo} onChange={(e) => setPayment({ ...payment, referenceNo: e.target.value })} placeholder="Required for non-cash" />
              </Field>
              <Field label="Remarks">
                <input className={fieldClass} value={payment.remarks} onChange={(e) => setPayment({ ...payment, remarks: e.target.value })} placeholder="Optional" />
              </Field>
            </div>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <MultiCheckDropdown
                label="Discount rules (optional)"
                options={discountRules.map((rule) => ({
                  value: idOf(rule),
                  label: `${rule.name} (${rule.code})`,
                }))}
                value={discountRuleIds}
                onChange={(ids) => {
                  setDiscountRuleIds(ids);
                  setDiscountQuote(null);
                }}
                emptyText="No payment discount rules"
              />
              <div className="flex flex-wrap items-end gap-2">
                <Button variant="ghost" onClick={calculateDiscount}>Calculate discount</Button>
                {discountQuote && (
                  <Button variant="ghost" onClick={() => setPayment({ ...payment, amountRupees: String(discountQuote.totalFinalPaise / 100) })}>
                    Use final {inr(discountQuote.totalFinalPaise)}
                  </Button>
                )}
              </div>
            </div>
            {discountQuote && (
              <p className="mt-1 text-[11px] text-[rgb(var(--text-muted))]">
                Discount <strong className="text-[rgb(var(--text))]">{inr(discountQuote.totalDiscountPaise)}</strong> · Final payable{" "}
                <strong className="text-[rgb(var(--text))]">{inr(discountQuote.totalFinalPaise)}</strong>
              </p>
            )}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <Button variant="ghost" onClick={() => setPayment((p) => ({ ...p, amountRupees: String(selectedOutstanding / 100) }))}>
                Use selected outstanding
              </Button>
              <Button onClick={collect} disabled={busy}>{busy ? "Saving…" : "Collect payment"}</Button>
            </div>
            {receipt && (
              <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-[11px] text-emerald-900">
                <div className="font-bold">Receipt {receipt.transaction?.receiptNo}</div>
                <div>Amount: {inr(receipt.transaction?.amountPaise)} · Allocated: {inr(receipt.allocatedPaise)} · Advance: {inr(receipt.advancePaise)}</div>
                <button type="button" className="mt-1 font-semibold underline" onClick={() => window.print()}>Print receipt</button>
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
}

/* ── Payment history / dues / defaulters ─────────────────────── */
const studentById = (meta, id) =>
  (meta.students || []).find((student) => idOf(student) === idOf(id));
const studentText = (meta, id) => {
  const student = studentById(meta, id);
  return student ? studentName(student) : String(id || "Student");
};

const proReceiptData = (receipt, meta) => {
  const tx = receipt?.transaction || {};
  const student = receipt?.student || {};
  return {
    kind: "receipt",
    title:
      String(tx.status || "").toLowerCase() === "cancelled"
        ? "Cancelled Fee Receipt"
        : "Fee Receipt",
    school: meta.school || {},
    documentNo: tx.receiptNo || "",
    date: tx.paymentDate,
    session: tx.academicYear || meta.academicYear || "",
    student: {
      name:
        `${student.firstName || ""} ${student.lastName || ""}`.trim() ||
        String(tx.studentId || ""),
      admissionNumber: student.studentId || "",
      className: student.classId?.name || "",
      sectionName: student.sectionId?.name || "",
    },
    lines: (() => {
      const allocations = receipt?.allocations || [];
      const latePaid = allocations.reduce(
        (sum, allocation) => sum + Number(allocation.lateFeePaise || 0),
        0,
      );
      const rows = allocations.map((allocation) => {
        const amount = Number(allocation.amountPaise || 0);
        const late = Number(allocation.lateFeePaise || 0);
        return {
          label: allocation.installmentId?.headName || "Fee",
          detail: allocation.installmentId?.label || "",
          amountPaise: Math.max(0, amount - late),
          paidPaise: Math.max(0, amount - late),
        };
      });
      if (latePaid > 0) {
        rows.push({
          label: "Late Fee / Fine",
          detail: "Late payment charge",
          amountPaise: latePaid,
          paidPaise: latePaid,
        });
      }
      return rows;
    })(),
    totals: {
      totalPaise: Number(tx.amountPaise || 0),
      discountPaise: Number(tx.discountPaise || 0),
      paidPaise: Number(tx.amountPaise || 0),
    },
    discountLines: (receipt?.discountApplications || []).map((application) => ({
      name: application.ruleId?.name || application.headName || "Discount",
      amountPaise: Number(application.discountPaise || 0),
    })),
    payment: {
      mode: tx.mode || "",
      reference: tx.referenceNo || tx.utr || "",
      remarks: [tx.remarks, tx.discountNote ? `Discounts: ${tx.discountNote}` : ""]
        .filter(Boolean)
        .join(" · "),
      collectedBy: tx.collectedBy?.name || "",
    },
  };
};

const proInvoiceData = (student, rows, meta, title) => {
  const doc = student && typeof student === "object" ? student : null;
  const lines = (rows || []).map((row) => ({
    label: row.headName || "Fee",
    detail: [row.label, row.dueDate ? shortDate(row.dueDate) : ""]
      .filter(Boolean)
      .join(" · "),
    amountPaise:
      Number(row.amountPaise || 0) - Number(row.concessionPaise || 0),
    paidPaise: Number(row.paidPaise || 0),
    outstandingPaise: Number(row.outstandingPaise || 0),
  }));
  return {
    kind: "invoice",
    title,
    school: meta.school || {},
    documentNo: "",
    date: new Date(),
    session: meta.academicYear || "",
    student: {
      name: doc ? studentName(doc) : String(student || "Student"),
      admissionNumber: doc?.studentId || "",
      className: doc?.classId?.name || "",
      sectionName: doc?.sectionId?.name || "",
    },
    lines,
    totals: {
      totalPaise: lines.reduce((sum, line) => sum + line.amountPaise, 0),
      discountPaise: 0,
      paidPaise: lines.reduce((sum, line) => sum + line.paidPaise, 0),
      outstandingPaise: lines.reduce(
        (sum, line) => sum + line.outstandingPaise,
        0,
      ),
    },
    payment: null,
  };
};

const inPeriod = (value, period, from, to) => {
  if (period === "all") return true;
  if (!value) return false;
  const now = new Date();
  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const dayEnd = new Date(dayStart.getTime() + 86400000 - 1);
  const weekStart = new Date(dayStart);
  weekStart.setDate(dayStart.getDate() - ((dayStart.getDay() + 6) % 7));
  const weekEnd = new Date(weekStart.getTime() + 7 * 86400000 - 1);
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
  const time = new Date(value).getTime();
  if (period === "today") return time >= dayStart.getTime() && time <= dayEnd.getTime();
  if (period === "week") return time >= weekStart.getTime() && time <= weekEnd.getTime();
  if (period === "month") return time >= monthStart.getTime() && time <= monthEnd.getTime();
  if (period === "custom") {
    if (from && time < new Date(from).getTime()) return false;
    if (to && time > new Date(to).setHours(23, 59, 59, 999)) return false;
    return true;
  }
  return true;
};

const PERIOD_OPTIONS = [
  ["all", "All dates"],
  ["today", "Today"],
  ["week", "This week"],
  ["month", "This month"],
  ["custom", "Custom range"],
];

function PaymentHistoryTab({ meta }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [printData, setPrintData] = useState(null);
  const [sortKey, setSortKey] = useState("paymentDate");
  const [sortDir, setSortDir] = useState("desc");
  const [period, setPeriod] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  useEffect(() => {
    request("get", "/transactions")
      .then(setRows)
      .catch((error) => toast.error(error.message))
      .finally(() => setLoading(false));
  }, []);

  const visible = useMemo(() => {
    const list = rows.filter((row) => inPeriod(row.paymentDate, period, from, to));
    const direction = sortDir === "asc" ? 1 : -1;
    return [...list].sort((a, b) => {
      if (sortKey === "student") {
        return studentText(meta, a.studentId).localeCompare(studentText(meta, b.studentId)) * direction;
      }
      if (sortKey === "amountPaise") {
        return (Number(a.amountPaise || 0) - Number(b.amountPaise || 0)) * direction;
      }
      if (sortKey === "paymentDate") {
        return (new Date(a.paymentDate) - new Date(b.paymentDate)) * direction;
      }
      return String(a[sortKey] || "").localeCompare(String(b[sortKey] || "")) * direction;
    });
  }, [rows, period, from, to, sortKey, sortDir, meta]);

  const print = async (row) => {
    try {
      setPrintData(proReceiptData(await request("get", `/receipts/${idOf(row)}`), meta));
    } catch (error) {
      toast.error(error.message);
    }
  };
  return (
    <div className="space-y-3">
      <Card
        title="Payment history"
        description="Every settled receipt; reprint any receipt."
      >
        <FilterBar>
          <select className={`${fieldClass} w-auto`} value={period} onChange={(event) => setPeriod(event.target.value)}>
            {PERIOD_OPTIONS.map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
          {period === "custom" && (
            <>
              <input type="date" className={`${fieldClass} w-auto`} value={from} onChange={(event) => setFrom(event.target.value)} />
              <input type="date" className={`${fieldClass} w-auto`} value={to} onChange={(event) => setTo(event.target.value)} />
            </>
          )}
        </FilterBar>
        <Table
          headers={[
            { label: "Receipt", key: "receiptNo" },
            { label: "Date", key: "paymentDate" },
            { label: "Student", key: "student" },
            { label: "Mode", key: "mode" },
            { label: "Amount", key: "amountPaise" },
            { label: "Status", key: "status" },
            "Print",
          ]}
          sort={{ key: sortKey, dir: sortDir }}
          onSort={(key) => {
            if (sortKey === key) setSortDir((current) => (current === "asc" ? "desc" : "asc"));
            else { setSortKey(key); setSortDir("asc"); }
          }}
          empty={loading ? "Loading…" : "No payments match these filters."}
        >
          {visible.map((row) => (
            <tr key={idOf(row)}>
              <td className="px-3 py-2 font-mono">{row.receiptNo}</td>
              <td className="px-3 py-2">{shortDate(row.paymentDate)}</td>
              <td className="px-3 py-2">{studentText(meta, row.studentId)}</td>
              <td className="px-3 py-2">{row.mode}</td>
              <td className="px-3 py-2 font-semibold">{inr(row.amountPaise)}</td>
              <td className="px-3 py-2 capitalize">{row.status}</td>
              <td className="px-3 py-2"><Button variant="ghost" onClick={() => print(row)}>Print</Button></td>
            </tr>
          ))}
        </Table>
      </Card>
      <FeeNewPrint data={printData} onClose={() => setPrintData(null)} />
    </div>
  );
}

const DUE_PERIODS = [
  ["all", "All due dates"],
  ["today", "Due today"],
  ["week", "Due this week"],
  ["month", "Due this month"],
  ["next30", "Due in next 30 days"],
  ["overdue", "Overdue"],
  ["custom", "Custom range"],
];

function DuesListTab({ meta }) {
  const [rows, setRows] = useState([]);
  const [status, setStatus] = useState("");
  const [period, setPeriod] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [classId, setClassId] = useState("");
  const [loading, setLoading] = useState(true);
  const [printData, setPrintData] = useState(null);
  const [sortKey, setSortKey] = useState("dueDate");
  const [sortDir, setSortDir] = useState("asc");

  useEffect(() => {
    request("get", "/installments", { params: status ? { status } : {} })
      .then(setRows)
      .catch((error) => toast.error(error.message))
      .finally(() => setLoading(false));
  }, [status]);

  const filtered = useMemo(() => {
    const now = new Date();
    const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000 - 1);
    const weekStart = new Date(dayStart);
    weekStart.setDate(dayStart.getDate() - ((dayStart.getDay() + 6) % 7));
    const weekEnd = new Date(weekStart.getTime() + 7 * 24 * 60 * 60 * 1000 - 1);
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
    const next30 = new Date(dayStart.getTime() + 30 * 24 * 60 * 60 * 1000);
    const filteredRows = rows.filter((row) => {
      if (classId && idOf(row.classId) !== classId) return false;
      if (!row.dueDate) return period === "all";
      const time = new Date(row.dueDate).getTime();
      if (period === "today") return time >= dayStart.getTime() && time <= dayEnd.getTime();
      if (period === "week") return time >= weekStart.getTime() && time <= weekEnd.getTime();
      if (period === "month") return time >= monthStart.getTime() && time <= monthEnd.getTime();
      if (period === "next30") return time >= dayStart.getTime() && time <= next30.getTime();
      if (period === "overdue") return time < dayStart.getTime();
      if (period === "custom") {
        if (from && time < new Date(from).getTime()) return false;
        if (to && time > new Date(to).setHours(23, 59, 59, 999)) return false;
        return true;
      }
      return true;
    });
    const direction = sortDir === "asc" ? 1 : -1;
    return [...filteredRows].sort((a, b) => {
      if (sortKey === "student") {
        return studentText(meta, a.studentId).localeCompare(studentText(meta, b.studentId)) * direction;
      }
      if (["amountPaise", "paidPaise", "outstandingPaise"].includes(sortKey)) {
        return (Number(a[sortKey] || 0) - Number(b[sortKey] || 0)) * direction;
      }
      if (sortKey === "dueDate") {
        return (new Date(a.dueDate) - new Date(b.dueDate)) * direction;
      }
      return String(a[sortKey] || "").localeCompare(String(b[sortKey] || "")) * direction;
    });
  }, [rows, period, from, to, classId, sortKey, sortDir, meta]);

  const totalOutstanding = filtered.reduce(
    (sum, row) => sum + Number(row.outstandingPaise || 0),
    0,
  );

  return (
    <div className="space-y-3">
      <Card
        title="Dues"
        description="Installment dues with outstanding balances."
      >
        <FilterBar>
          <select className={`${fieldClass} w-auto`} value={status} onChange={(event) => { setLoading(true); setStatus(event.target.value); }}>
            <option value="">All statuses</option>
            <option value="pending">Pending</option>
            <option value="upcoming">Upcoming</option>
            <option value="partial">Partial</option>
            <option value="overdue">Overdue</option>
            <option value="paid">Paid</option>
            <option value="cancelled">Cancelled</option>
          </select>
          <select className={`${fieldClass} w-auto`} value={period} onChange={(event) => setPeriod(event.target.value)}>
            {DUE_PERIODS.map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
          {period === "custom" && (
            <>
              <input type="date" className={`${fieldClass} w-auto`} value={from} onChange={(event) => setFrom(event.target.value)} />
              <input type="date" className={`${fieldClass} w-auto`} value={to} onChange={(event) => setTo(event.target.value)} />
            </>
          )}
          <select className={`${fieldClass} w-auto`} value={classId} onChange={(event) => setClassId(event.target.value)}>
            <option value="">All classes</option>
            {(meta.classes || []).map((item) => (
              <option key={idOf(item)} value={idOf(item)}>{item.name}</option>
            ))}
          </select>
          <Button variant="ghost" onClick={() => { setStatus(""); setPeriod("all"); setFrom(""); setTo(""); setClassId(""); setSortKey("dueDate"); setSortDir("asc"); }}>
            Clear
          </Button>
        </FilterBar>
        <p className="mb-2 text-[11px] text-[rgb(var(--text-muted))]">
          {filtered.length} due(s) · Outstanding{" "}
          <strong className="text-[rgb(var(--text))]">{inr(totalOutstanding)}</strong>
        </p>
        <Table
          headers={[
            { label: "Student", key: "student" },
            { label: "Head / Label", key: "headName" },
            { label: "Due date", key: "dueDate" },
            { label: "Amount", key: "amountPaise" },
            { label: "Paid", key: "paidPaise" },
            { label: "Outstanding", key: "outstandingPaise" },
            { label: "Status", key: "status" },
            "Invoice",
          ]}
          sort={{ key: sortKey, dir: sortDir }}
          onSort={(key) => {
            if (sortKey === key) setSortDir((current) => (current === "asc" ? "desc" : "asc"));
            else { setSortKey(key); setSortDir("asc"); }
          }}
          empty={loading ? "Loading…" : "No dues match these filters."}
        >
          {filtered.map((row) => (
            <tr key={idOf(row)}>
              <td className="px-3 py-2 font-semibold">{studentText(meta, row.studentId)}</td>
              <td className="px-3 py-2">{row.headName} · {row.label}</td>
              <td className="px-3 py-2">{shortDate(row.dueDate)}</td>
              <td className="px-3 py-2">{inr(row.amountPaise)}</td>
              <td className="px-3 py-2">{inr(row.paidPaise)}</td>
              <td className="px-3 py-2 font-semibold">{inr(row.outstandingPaise)}</td>
              <td className="px-3 py-2 capitalize">{row.status}</td>
              <td className="px-3 py-2">
                <Button variant="ghost" onClick={() => setPrintData(proInvoiceData(studentById(meta, row.studentId) || row.studentId, [row], meta, "Fee Invoice"))}>
                  Print
                </Button>
              </td>
            </tr>
          ))}
        </Table>
      </Card>
      <FeeNewPrint data={printData} onClose={() => setPrintData(null)} />
    </div>
  );
}

function DefaultersTab({ meta }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [printData, setPrintData] = useState(null);
  const [detailGroup, setDetailGroup] = useState(null);
  const [sortKey, setSortKey] = useState("outstanding");
  const [sortDir, setSortDir] = useState("desc");
  useEffect(() => {
    request("get", "/installments")
      .then((all) => setRows(all.filter((row) => Number(row.outstandingPaise) > 0)))
      .catch((error) => toast.error(error.message))
      .finally(() => setLoading(false));
  }, []);
  const grouped = useMemo(() => {
    const map = new Map();
    for (const row of rows) {
      const key = String(row.studentId);
      const current = map.get(key) || {
        studentId: key,
        rows: [],
        totalPaise: 0,
      };
      current.rows.push(row);
      current.totalPaise += Number(row.outstandingPaise || 0);
      map.set(key, current);
    }
    const list = [...map.values()];
    const direction = sortDir === "asc" ? 1 : -1;
    if (sortKey === "name") {
      list.sort((a, b) => studentText(meta, a.studentId).localeCompare(studentText(meta, b.studentId)) * direction);
    } else if (sortKey === "dues") {
      list.sort((a, b) => (a.rows.length - b.rows.length) * direction);
    } else {
      list.sort((a, b) => (a.totalPaise - b.totalPaise) * direction);
    }
    return list;
  }, [rows, sortKey, sortDir, meta]);
  return (
    <div className="space-y-3">
      <Card
        title={`Defaulters (${grouped.length})`}
        description="Students with outstanding installment balances. Click a row for full due details."
      >
        <Table
          headers={[
            { label: "Student", key: "name" },
            { label: "Pending dues", key: "dues" },
            { label: "Outstanding", key: "outstanding" },
            "Invoice",
          ]}
          sort={{ key: sortKey, dir: sortDir }}
          onSort={(key) => {
            if (sortKey === key) setSortDir((current) => (current === "asc" ? "desc" : "asc"));
            else { setSortKey(key); setSortDir(key === "name" ? "asc" : "desc"); }
          }}
          empty={loading ? "Loading…" : "No defaulters."}
        >
          {grouped.map((group) => (
            <tr
              key={group.studentId}
              onClick={() => setDetailGroup(group)}
              className="cursor-pointer hover:bg-[rgb(var(--bg))]"
            >
              <td className="px-3 py-2 font-semibold">{studentText(meta, group.studentId)}</td>
              <td className="px-3 py-2">{group.rows.length}</td>
              <td className="px-3 py-2 font-semibold">{inr(group.totalPaise)}</td>
              <td className="px-3 py-2" onClick={(event) => event.stopPropagation()}>
                <Button variant="ghost" onClick={() => setPrintData(proInvoiceData(studentById(meta, group.studentId) || group.studentId, group.rows, meta, "Fee Invoice / Due Statement"))}>
                  Print
                </Button>
              </td>
            </tr>
          ))}
        </Table>
      </Card>

      {detailGroup && (
        <div
          className="fixed inset-0 z-[9000] flex items-start justify-center overflow-y-auto bg-black/50 p-4"
          onClick={() => setDetailGroup(null)}
        >
          <div
            className="mt-8 w-full max-w-4xl rounded-2xl bg-[rgb(var(--surface))] p-4 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2 border-b border-[rgb(var(--border))] pb-2">
              <div>
                <h3 className="text-sm font-bold text-[rgb(var(--text))]">Due payment details</h3>
                <p className="text-[11px] text-[rgb(var(--text-muted))]">
                  {studentText(meta, detailGroup.studentId)} · {detailGroup.rows.length} due(s) · Outstanding{" "}
                  <strong className="text-[rgb(var(--text))]">{inr(detailGroup.totalPaise)}</strong>
                </p>
              </div>
              <button type="button" onClick={() => setDetailGroup(null)} className="cursor-pointer rounded-lg border border-[rgb(var(--border))] px-2 py-1 text-[11px] font-bold text-[rgb(var(--text-muted))] hover:bg-[rgb(var(--bg))]">
                ✕
              </button>
            </div>
            <div className="mt-3 max-h-[65vh] overflow-y-auto">
              <Table headers={["Head", "Label", "Due date", "Amount", "Concession", "Paid", "Outstanding", "Status"]}>
                {detailGroup.rows.map((row) => (
                  <tr key={idOf(row)}>
                    <td className="px-3 py-2 font-semibold">{row.headName || "Fee"}</td>
                    <td className="px-3 py-2">{row.label || "—"}</td>
                    <td className="px-3 py-2">{shortDate(row.dueDate)}</td>
                    <td className="px-3 py-2">{inr(row.amountPaise)}</td>
                    <td className="px-3 py-2">{inr(row.concessionPaise)}</td>
                    <td className="px-3 py-2">{inr(row.paidPaise)}</td>
                    <td className="px-3 py-2 font-semibold">{inr(row.outstandingPaise)}</td>
                    <td className="px-3 py-2 capitalize">{row.status}</td>
                  </tr>
                ))}
              </Table>
            </div>
            <div className="mt-3 flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setDetailGroup(null)}>Close</Button>
              <Button onClick={() => setPrintData(proInvoiceData(studentById(meta, detailGroup.studentId) || detailGroup.studentId, detailGroup.rows, meta, "Fee Invoice / Due Statement"))}>
                Print invoice
              </Button>
            </div>
          </div>
        </div>
      )}

      <FeeNewPrint data={printData} onClose={() => setPrintData(null)} />
    </div>
  );
}

/* ── Ledger ───────────────────────────────────────────────────── */
function LedgerTab({ meta }) {
  const [studentId, setStudentId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const load = useCallback(async () => {
    if (!studentId) return;
    setLoading(true);
    try {
      setRows(await request("get", "/ledger", { params: { studentId, from: from || undefined, to: to || undefined } }));
    } catch (error) {
      toast.error(error.message);
    } finally {
      setLoading(false);
    }
  }, [studentId, from, to]);
  useEffect(() => {
    load();
  }, [load]);
  return (
    <div className="space-y-3">
      <Card title="Student fee ledger" description="Charges, concessions, payments, refunds and adjustments in date order.">
        <div className="grid gap-2 sm:grid-cols-4">
          <Field label="Student">
            <select className={fieldClass} value={studentId} onChange={(e) => setStudentId(e.target.value)}>
              <option value="">Select student</option>
              {(meta.students || []).slice(0, 500).map((row) => (
                <option key={idOf(row)} value={idOf(row)}>{studentName(row)} ({row.studentId || "—"})</option>
              ))}
            </select>
          </Field>
          <Field label="From"><input type="date" className={fieldClass} value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label="To"><input type="date" className={fieldClass} value={to} onChange={(e) => setTo(e.target.value)} /></Field>
          <div className="flex items-end"><Button className="w-full justify-center" onClick={load} disabled={loading || !studentId}>{loading ? "Loading…" : "Load ledger"}</Button></div>
        </div>
      </Card>
      <Card title="Ledger entries">
        <Table headers={["Date", "Type", "Note", "Debit", "Credit", "Balance"]} empty={!rows.length ? "No ledger entries for this selection." : ""}>
          {rows.map((row, index) => (
            <tr key={String(row._id) || index}>
              <td className="px-3 py-2">{shortDate(row.entryDate)}</td>
              <td className="px-3 py-2 capitalize">{row.kind}</td>
              <td className="px-3 py-2">{row.note || "—"}</td>
              <td className="px-3 py-2">{row.debitPaise ? inr(row.debitPaise) : "—"}</td>
              <td className="px-3 py-2">{row.creditPaise ? inr(row.creditPaise) : "—"}</td>
              <td className="px-3 py-2 font-semibold">{inr(row.runningBalancePaise)}</td>
            </tr>
          ))}
        </Table>
      </Card>
    </div>
  );
}

/* ── Transport Master ─────────────────────────────────────────── */
function TransportMasterTab() {
  const [routes, setRoutes] = useState([]);
  const [routeForm, setRouteForm] = useState({ name: "", code: "", description: "" });
  const [stopForms, setStopForms] = useState({});
  const [feeEdits, setFeeEdits] = useState({});
  const [history, setHistory] = useState(null);
  const [editingRoute, setEditingRoute] = useState(null);
  const [editingStop, setEditingStop] = useState(null);
  const [busForms, setBusForms] = useState({});
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setRoutes(await request("get", "/transport/routes"));
    } catch (error) {
      toast.error(error.message);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const createRoute = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      await request("post", "/transport/routes", { data: routeForm });
      toast.success("Transport route created");
      setRouteForm({ name: "", code: "", description: "" });
      await load();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  };
  const updateRoute = async (route, patch) => {
    try {
      await request("put", `/transport/routes/${idOf(route)}`, { data: patch });
      await load();
    } catch (error) {
      toast.error(error.message);
    }
  };
  const stopForm = (routeId) =>
    stopForms[routeId] || { name: "", feeRupees: "", pickupTime: "", dropTime: "" };
  const setStopField = (routeId, patch) =>
    setStopForms((current) => ({
      ...current,
      [routeId]: { ...stopForm(routeId), ...patch },
    }));
  const createStop = async (route) => {
    const routeId = idOf(route);
    const form = stopForm(routeId);
    if (!form.name.trim() || !form.feeRupees) {
      toast.error("Enter a stop name and monthly fee");
      return;
    }
    try {
      await request("post", "/transport/stops", {
        data: {
          routeId,
          name: form.name,
          monthlyFeePaise: toPaise(form.feeRupees),
          pickupTime: form.pickupTime,
          dropTime: form.dropTime,
        },
      });
      toast.success("Stop added");
      setStopForms((current) => ({
        ...current,
        [routeId]: { name: "", feeRupees: "", pickupTime: "", dropTime: "" },
      }));
      await load();
    } catch (error) {
      toast.error(error.message);
    }
  };
  const updateStop = async (stop, patch) => {
    try {
      await request("put", `/transport/stops/${idOf(stop)}`, { data: patch });
      toast.success("Stop updated");
      await load();
    } catch (error) {
      toast.error(error.message);
    }
  };
  const showHistory = async (stop) => {
    try {
      setHistory({ stop, rows: await request("get", `/transport/stops/${idOf(stop)}/rates`) });
    } catch (error) {
      toast.error(error.message);
    }
  };

  const saveRouteEdit = async () => {
    if (!editingRoute) return;
    try {
      await request("put", `/transport/routes/${editingRoute.id}`, {
        data: {
          name: editingRoute.name,
          code: editingRoute.code,
          description: editingRoute.description,
        },
      });
      toast.success("Route updated");
      setEditingRoute(null);
      await load();
    } catch (error) {
      toast.error(error.message);
    }
  };

  const saveStopEdit = async () => {
    if (!editingStop) return;
    try {
      await request("put", `/transport/stops/${editingStop.stopId}`, {
        data: {
          name: editingStop.name,
          monthlyFeePaise: toPaise(editingStop.feeRupees),
          pickupTime: editingStop.pickupTime,
          dropTime: editingStop.dropTime,
        },
      });
      toast.success("Stop updated");
      setEditingStop(null);
      await load();
    } catch (error) {
      toast.error(error.message);
    }
  };

  const busForm = (routeId) =>
    busForms[routeId] || { busNumber: "", capacity: "", driverName: "", driverMobile: "" };
  const setBusField = (routeId, patch) =>
    setBusForms((current) => ({ ...current, [routeId]: { ...busForm(routeId), ...patch } }));
  const createBus = async (route) => {
    const routeId = idOf(route);
    const form = busForm(routeId);
    if (!form.busNumber.trim()) {
      toast.error("Enter a bus number");
      return;
    }
    try {
      await request("post", "/transport/buses", {
        data: {
          routeId,
          busNumber: form.busNumber,
          capacity: Number(form.capacity) || 0,
          driverName: form.driverName,
          driverMobile: form.driverMobile,
        },
      });
      toast.success("Bus added");
      setBusForms((current) => ({
        ...current,
        [routeId]: { busNumber: "", capacity: "", driverName: "", driverMobile: "" },
      }));
      await load();
    } catch (error) {
      toast.error(error.message);
    }
  };
  const updateBus = async (bus, patch) => {
    try {
      await request("put", `/transport/buses/${idOf(bus)}`, { data: patch });
      toast.success("Bus updated");
      await load();
    } catch (error) {
      toast.error(error.message);
    }
  };

  const importRoutes = async () => {
    try {
      const result = await request("post", "/transport/import");
      toast.success(
        `${result.routesCreated} route(s), ${result.stopsCreated} stop(s), ${result.busesCreated} bus(es) imported`,
      );
      await load();
    } catch (error) {
      toast.error(error.message);
    }
  };

  return (
    <div className="space-y-3">
      <Card title="Add transport route" description="Routes and stops are the single source of transport rates.">
        <form onSubmit={createRoute} className="grid gap-2 sm:grid-cols-4">
          <Field label="Route name">
            <input className={fieldClass} value={routeForm.name} onChange={(e) => setRouteForm({ ...routeForm, name: e.target.value })} placeholder="City Route" required />
          </Field>
          <Field label="Route code">
            <input className={fieldClass} value={routeForm.code} onChange={(e) => setRouteForm({ ...routeForm, code: e.target.value })} placeholder="CITY" required />
          </Field>
          <Field label="Description">
            <input className={fieldClass} value={routeForm.description} onChange={(e) => setRouteForm({ ...routeForm, description: e.target.value })} placeholder="Optional" />
          </Field>
          <div className="flex items-end">
            <Button type="submit" className="w-full justify-center" disabled={busy}>{busy ? "Saving…" : "Add route"}</Button>
          </div>
        </form>
      </Card>

      <Card
        title={`Routes & stops (${routes.length})`}
        description="Changing a stop fee appends rate history; existing assignments keep their frozen rate."
        actions={<Button onClick={importRoutes}>Import from Transport module</Button>}
      >
        <div className="space-y-3">
          {routes.length === 0 && (
            <p className="text-[11px] text-[rgb(var(--text-muted))]">No transport routes yet.</p>
          )}
          {routes.map((route) => {
            const routeId = idOf(route);
            const form = stopForm(routeId);
            return (
              <div key={routeId} className="rounded-xl border border-[rgb(var(--border))] p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-xs font-bold text-[rgb(var(--text))]">{route.name}</span>
                    <span className="ml-2 font-mono text-[10px] text-[rgb(var(--text-muted))]">{route.code}</span>
                    {route.description && (
                      <span className="ml-2 text-[10px] text-[rgb(var(--text-muted))]">{route.description}</span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    <Button
                      variant="ghost"
                      onClick={() =>
                        setEditingRoute({
                          id: routeId,
                          name: route.name,
                          code: route.code,
                          description: route.description || "",
                        })
                      }
                    >
                      Edit route
                    </Button>
                    <Button variant="ghost" onClick={() => updateRoute(route, { active: !route.active })}>
                      {route.active ? "Deactivate route" : "Activate route"}
                    </Button>
                  </div>
                </div>

                {editingRoute?.id === routeId && (
                  <div className="grid gap-2 rounded-lg border border-amber-200 bg-amber-50/50 p-2 sm:grid-cols-4">
                    <input className={fieldClass} placeholder="Route name" value={editingRoute.name} onChange={(e) => setEditingRoute({ ...editingRoute, name: e.target.value })} />
                    <input className={fieldClass} placeholder="Route code" value={editingRoute.code} onChange={(e) => setEditingRoute({ ...editingRoute, code: e.target.value })} />
                    <input className={fieldClass} placeholder="Description" value={editingRoute.description} onChange={(e) => setEditingRoute({ ...editingRoute, description: e.target.value })} />
                    <div className="flex gap-1">
                      <Button onClick={saveRouteEdit}>Save route</Button>
                      <Button variant="ghost" onClick={() => setEditingRoute(null)}>Cancel</Button>
                    </div>
                  </div>
                )}

                <Table headers={["Stop", "Monthly fee", "Pickup", "Drop", "Status", "Actions"]} empty={!route.stops?.length ? "No stops on this route." : ""}>
                  {(route.stops || []).map((stop) => {
                    const stopId = idOf(stop);
                    const editValue = feeEdits[stopId] ?? String(Number(stop.monthlyFeePaise || 0) / 100);
                    return (
                      <tr key={stopId}>
                        <td className="px-3 py-2 font-semibold">{stop.name}</td>
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-1">
                            <span>₹</span>
                            <input
                              className="w-20 rounded border border-[rgb(var(--border))] px-1.5 py-1 text-[11px]"
                              inputMode="decimal"
                              value={editValue}
                              onChange={(e) => setFeeEdits((current) => ({ ...current, [stopId]: e.target.value }))}
                            />
                            <Button
                              variant="ghost"
                              onClick={() => {
                                updateStop(stop, { monthlyFeePaise: toPaise(editValue) });
                                setFeeEdits((current) => ({ ...current, [stopId]: undefined }));
                              }}
                            >
                              Save
                            </Button>
                          </div>
                        </td>
                        <td className="px-3 py-2">{stop.pickupTime || "—"}</td>
                        <td className="px-3 py-2">{stop.dropTime || "—"}</td>
                        <td className="px-3 py-2">{stop.active ? "Active" : "Inactive"}</td>
                        <td className="px-3 py-2">
                          <div className="flex gap-1">
                            <Button
                              variant="ghost"
                              onClick={() =>
                                setEditingStop({
                                  routeId,
                                  stopId,
                                  name: stop.name,
                                  feeRupees: String(Number(stop.monthlyFeePaise || 0) / 100),
                                  pickupTime: stop.pickupTime || "",
                                  dropTime: stop.dropTime || "",
                                })
                              }
                            >
                              Edit
                            </Button>
                            <Button variant="ghost" onClick={() => showHistory(stop)}>History</Button>
                            <Button variant="ghost" onClick={() => updateStop(stop, { active: !stop.active })}>
                              {stop.active ? "Deactivate" : "Activate"}
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </Table>

                <div className="grid gap-2 sm:grid-cols-5">
                  <input className={fieldClass} placeholder="New stop name" value={form.name} onChange={(e) => setStopField(routeId, { name: e.target.value })} />
                  <input className={fieldClass} placeholder="Monthly fee ₹" inputMode="decimal" value={form.feeRupees} onChange={(e) => setStopField(routeId, { feeRupees: e.target.value })} />
                  <input className={fieldClass} placeholder="Pickup time" value={form.pickupTime} onChange={(e) => setStopField(routeId, { pickupTime: e.target.value })} />
                  <input className={fieldClass} placeholder="Drop time" value={form.dropTime} onChange={(e) => setStopField(routeId, { dropTime: e.target.value })} />
                  <Button onClick={() => createStop(route)}>Add stop</Button>
                </div>

                {editingStop?.routeId === routeId && (
                  <div className="grid gap-2 rounded-lg border border-amber-200 bg-amber-50/50 p-2 sm:grid-cols-5">
                    <input className={fieldClass} placeholder="Stop name" value={editingStop.name} onChange={(e) => setEditingStop({ ...editingStop, name: e.target.value })} />
                    <input className={fieldClass} placeholder="Monthly fee ₹" inputMode="decimal" value={editingStop.feeRupees} onChange={(e) => setEditingStop({ ...editingStop, feeRupees: e.target.value })} />
                    <input className={fieldClass} placeholder="Pickup time" value={editingStop.pickupTime} onChange={(e) => setEditingStop({ ...editingStop, pickupTime: e.target.value })} />
                    <input className={fieldClass} placeholder="Drop time" value={editingStop.dropTime} onChange={(e) => setEditingStop({ ...editingStop, dropTime: e.target.value })} />
                    <div className="flex gap-1">
                      <Button onClick={saveStopEdit}>Save stop</Button>
                      <Button variant="ghost" onClick={() => setEditingStop(null)}>Cancel</Button>
                    </div>
                  </div>
                )}

                <div className="space-y-2 rounded-lg border border-[rgb(var(--border))] p-2">
                  <div className="text-[11px] font-bold text-[rgb(var(--text))]">
                    Buses ({route.buses?.length || 0})
                  </div>
                  <Table headers={["Bus", "Capacity", "Driver", "Mobile", "Status", "Actions"]} empty={!route.buses?.length ? "No buses on this route." : ""}>
                    {(route.buses || []).map((bus) => (
                      <tr key={idOf(bus)}>
                        <td className="px-3 py-2 font-semibold">{bus.busNumber}</td>
                        <td className="px-3 py-2">{bus.capacity || "—"}</td>
                        <td className="px-3 py-2">{bus.driverName || "—"}</td>
                        <td className="px-3 py-2">{bus.driverMobile || "—"}</td>
                        <td className="px-3 py-2">{bus.active ? "Active" : "Inactive"}</td>
                        <td className="px-3 py-2">
                          <Button variant="ghost" onClick={() => updateBus(bus, { active: !bus.active })}>
                            {bus.active ? "Deactivate" : "Activate"}
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </Table>
                  <div className="grid gap-2 sm:grid-cols-5">
                    <input className={fieldClass} placeholder="Bus number" value={busForm(routeId).busNumber} onChange={(e) => setBusField(routeId, { busNumber: e.target.value })} />
                    <input className={fieldClass} placeholder="Capacity" inputMode="numeric" value={busForm(routeId).capacity} onChange={(e) => setBusField(routeId, { capacity: e.target.value })} />
                    <input className={fieldClass} placeholder="Driver name" value={busForm(routeId).driverName} onChange={(e) => setBusField(routeId, { driverName: e.target.value })} />
                    <input className={fieldClass} placeholder="Driver mobile" value={busForm(routeId).driverMobile} onChange={(e) => setBusField(routeId, { driverMobile: e.target.value })} />
                    <Button onClick={() => createBus(route)}>Add bus</Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      {history && (
        <Card
          title={`Rate history · ${history.stop.name}`}
          actions={<Button variant="ghost" onClick={() => setHistory(null)}>Close</Button>}
        >
          <Table headers={["Effective from", "Monthly fee", "Reason", "Changed by"]} empty="No rate history.">
            {history.rows.map((row, index) => (
              <tr key={String(row._id) || index}>
                <td className="px-3 py-2">{shortDate(row.effectiveFrom)}</td>
                <td className="px-3 py-2 font-semibold">{inr(row.monthlyFeePaise)}</td>
                <td className="px-3 py-2">{row.reason || "—"}</td>
                <td className="px-3 py-2">{row.changedBy?.name || "—"}</td>
              </tr>
            ))}
          </Table>
        </Card>
      )}
    </div>
  );
}

/* ── Assign Transport ─────────────────────────────────────────── */
function TransportAssignTab({ meta }) {
  const [search, setSearch] = useState("");
  const [studentId, setStudentId] = useState("");
  const [studentData, setStudentData] = useState(null);
  const [routes, setRoutes] = useState([]);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    routeId: "",
    stopId: "",
    effectiveFrom: new Date().toISOString().slice(0, 10),
    endDate: new Date().toISOString().slice(0, 10),
    transportType: "both",
    reason: "",
  });

  const students = meta.students || [];
  const matches = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return [];
    return students
      .filter((row) =>
        [studentName(row), row.studentId, row.fatherMobile, row.classId?.name]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(term)),
      )
      .slice(0, 20);
  }, [students, search]);

  const loadStudent = useCallback(async () => {
    if (!studentId) {
      setStudentData(null);
      return;
    }
    try {
      setStudentData(await request("get", `/transport/students/${studentId}`));
    } catch (error) {
      toast.error(error.message);
    }
  }, [studentId]);

  useEffect(() => {
    loadStudent();
  }, [loadStudent]);

  useEffect(() => {
    request("get", "/transport/routes", { params: { active: true } })
      .then((rows) => {
        setRoutes(rows);
        if (rows[0]) setForm((current) => ({ ...current, routeId: idOf(rows[0]) }));
      })
      .catch((error) => toast.error(error.message));
  }, []);

  const route = routes.find((row) => idOf(row) === form.routeId);
  const activeStops = (route?.stops || []).filter((stop) => stop.active);
  const stop = activeStops.find((row) => idOf(row) === form.stopId);
  const student = students.find((row) => idOf(row) === studentId);
  const active = studentData?.active;

  const submit = async (kind) => {
    if (!studentId) return toast.error("Select a student");
    if (!form.routeId || !form.stopId) return toast.error("Select a route and stop");
    setBusy(true);
    try {
      await request("post", kind === "change" ? "/transport/change" : "/transport/assign", {
        data: {
          studentId,
          routeId: form.routeId,
          stopId: form.stopId,
          effectiveFrom: form.effectiveFrom,
          transportType: form.transportType,
          reason: form.reason,
        },
      });
      toast.success(kind === "change" ? "Transport changed" : "Transport assigned");
      await loadStudent();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  };

  const discontinue = async () => {
    if (!active) return;
    setBusy(true);
    try {
      await request("post", "/transport/discontinue", {
        data: { studentId, effectiveTo: form.endDate, reason: form.reason },
      });
      toast.success("Transport discontinued");
      await loadStudent();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <Card title="Find student" description="Search by name, admission number, student ID or parent mobile.">
        <input className={fieldClass} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Type a name, admission no, ID or mobile…" />
        {search.trim() && (
          <div className="mt-2 max-h-56 space-y-1 overflow-y-auto">
            {matches.length === 0 && (
              <p className="text-[11px] text-[rgb(var(--text-muted))]">No student found.</p>
            )}
            {matches.map((row) => (
              <button
                key={idOf(row)}
                type="button"
                onClick={() => {
                  setStudentId(idOf(row));
                  setSearch("");
                }}
                className="flex w-full items-center justify-between gap-2 rounded-lg border border-[rgb(var(--border))] px-3 py-2 text-left text-[11px] hover:bg-[rgb(var(--bg))]"
              >
                <span className="font-semibold text-[rgb(var(--text))]">{studentName(row)}</span>
                <span className="text-[rgb(var(--text-muted))]">{row.studentId || "—"} · {row.classId?.name || "—"}</span>
              </button>
            ))}
          </div>
        )}
        {student && (
          <p className="mt-2 text-[11px] text-[rgb(var(--text))]">
            Selected: <strong>{studentName(student)}</strong> · {student.studentId || "—"}
          </p>
        )}
      </Card>

      {studentData && (
        <Card
          title="Current transport"
          description={
            active
              ? `${active.routeName} · ${active.stopName} · ${inr(active.monthlyFeePaise)}/month from ${shortDate(active.effectiveFrom)}`
              : "No active transport assignment."
          }
        >
          <Table headers={["Route", "Stop", "Monthly fee", "From", "To", "Status", "Generated"]} empty="No transport history.">
            {(studentData.history || []).map((row) => (
              <tr key={String(row._id)}>
                <td className="px-3 py-2">{row.routeName}</td>
                <td className="px-3 py-2">{row.stopName}</td>
                <td className="px-3 py-2">{inr(row.monthlyFeePaise)}</td>
                <td className="px-3 py-2">{shortDate(row.effectiveFrom)}</td>
                <td className="px-3 py-2">{row.effectiveTo ? shortDate(row.effectiveTo) : "—"}</td>
                <td className="px-3 py-2 capitalize">{row.status}</td>
                <td className="px-3 py-2">{inr(row.generatedPaise)}</td>
              </tr>
            ))}
          </Table>
        </Card>
      )}

      {studentId && (
        <Card
          title={active ? "Change transport" : "Assign transport"}
          description="The stop's monthly fee is charged through the normal Fee Pro installments and collection."
        >
          <div className="grid gap-2 sm:grid-cols-3">
            <Field label="Route">
              <select
                className={fieldClass}
                value={form.routeId}
                onChange={(e) => setForm({ ...form, routeId: e.target.value, stopId: "" })}
              >
                <option value="">Select route</option>
                {routes.map((row) => (
                  <option key={idOf(row)} value={idOf(row)}>{row.name}</option>
                ))}
              </select>
            </Field>
            <Field label="Stop">
              <select
                className={fieldClass}
                value={form.stopId}
                onChange={(e) => setForm({ ...form, stopId: e.target.value })}
              >
                <option value="">Select stop</option>
                {activeStops.map((row) => (
                  <option key={idOf(row)} value={idOf(row)}>
                    {row.name} · {inr(row.monthlyFeePaise)}/month
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Monthly fee">
              <input className={fieldClass} readOnly value={stop ? inr(stop.monthlyFeePaise) : "Select a stop"} />
            </Field>
            <Field label="Effective from">
              <input type="date" className={fieldClass} value={form.effectiveFrom} onChange={(e) => setForm({ ...form, effectiveFrom: e.target.value })} />
            </Field>
            <Field label="Transport type">
              <select className={fieldClass} value={form.transportType} onChange={(e) => setForm({ ...form, transportType: e.target.value })}>
                <option value="both">Both pickup and drop</option>
                <option value="pickup">Pickup only</option>
                <option value="drop">Drop only</option>
              </select>
            </Field>
            <Field label="Reason / remark">
              <input className={fieldClass} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="Optional" />
            </Field>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {active ? (
              <>
                <Button onClick={() => submit("change")} disabled={busy}>{busy ? "Saving…" : "Change transport"}</Button>
                <input type="date" className={`${fieldClass} w-auto`} value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
                <Button variant="danger" onClick={discontinue} disabled={busy}>Discontinue transport</Button>
              </>
            ) : (
              <Button onClick={() => submit("assign")} disabled={busy}>{busy ? "Saving…" : "Assign transport"}</Button>
            )}
          </div>
          <p className="mt-2 text-[10px] text-[rgb(var(--text-muted))]">
            Paid installments are never changed. Unpaid future transport installments are cancelled on change or discontinuation.
          </p>
        </Card>
      )}
    </div>
  );
}

/* ── Late fee ────────────────────────────────────────────────── */
function LateFeeTab({ meta }) {
  const [form, setForm] = useState({
    enabled: false,
    effectiveFrom: "",
    graceDays: "0",
    method: "FIXED_ONCE",
    fixedRupees: "",
    perDayRupees: "",
    percentage: "",
    maxRupees: "",
    minRupees: "",
    repeatFrequency: "none",
    partialEligible: true,
    transportEligible: false,
    hostelEligible: false,
    otherEligible: true,
    headIds: [],
  });
  const [assessments, setAssessments] = useState([]);
  const [busy, setBusy] = useState(false);
  const [waiveTarget, setWaiveTarget] = useState(null);
  const [waiveAmount, setWaiveAmount] = useState("");
  const [waiveReason, setWaiveReason] = useState("");

  const loadAssessments = useCallback(async () => {
    try {
      setAssessments(await request("get", "/late-fee/assessments"));
    } catch (error) {
      toast.error(error.message);
    }
  }, []);

  useEffect(() => {
    request("get", "/late-fee-policy")
      .then((policy) =>
        setForm({
          enabled: Boolean(policy.enabled),
          effectiveFrom: policy.effectiveFrom
            ? String(policy.effectiveFrom).slice(0, 10)
            : "",
          graceDays: String(policy.graceDays ?? 0),
          method: policy.method || "FIXED_ONCE",
          fixedRupees: policy.fixedPaise ? String(policy.fixedPaise / 100) : "",
          perDayRupees: policy.perDayPaise ? String(policy.perDayPaise / 100) : "",
          percentage: policy.percentageBasisPoints
            ? String(policy.percentageBasisPoints / 100)
            : "",
          maxRupees: policy.maxPaise ? String(policy.maxPaise / 100) : "",
          minRupees: policy.minPaise ? String(policy.minPaise / 100) : "",
          repeatFrequency: policy.repeatFrequency || "none",
          partialEligible: policy.partialEligible !== false,
          transportEligible: Boolean(policy.transportEligible),
          hostelEligible: Boolean(policy.hostelEligible),
          otherEligible: policy.otherEligible !== false,
          headIds: (policy.headIds || []).map(String),
        }),
      )
      .catch((error) => toast.error(error.message));
    loadAssessments();
  }, [loadAssessments]);

  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));

  const save = async () => {
    setBusy(true);
    try {
      await request("put", "/late-fee-policy", {
        data: {
          enabled: form.enabled,
          effectiveFrom: form.effectiveFrom || undefined,
          graceDays: Number(form.graceDays) || 0,
          method: form.method,
          fixedPaise: toPaise(form.fixedRupees),
          perDayPaise: toPaise(form.perDayRupees),
          percentageBasisPoints: Math.round(Number(form.percentage || 0) * 100),
          maxPaise: toPaise(form.maxRupees),
          minPaise: toPaise(form.minRupees),
          repeatFrequency: form.repeatFrequency,
          partialEligible: form.partialEligible,
          transportEligible: form.transportEligible,
          hostelEligible: form.hostelEligible,
          otherEligible: form.otherEligible,
          headIds: form.headIds,
        },
      });
      toast.success("Late fee policy saved");
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  };

  const assess = async () => {
    setBusy(true);
    try {
      const result = await request("post", "/late-fee/assess");
      toast.success(`${result.assessed} installment(s) assessed`);
      await loadAssessments();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  };

  const waive = async () => {
    if (!waiveTarget) return;
    try {
      await request("post", `/late-fee/assessments/${idOf(waiveTarget)}/waive`, {
        data: { amountPaise: toPaise(waiveAmount), reason: waiveReason },
      });
      toast.success("Late fee waived");
      setWaiveTarget(null);
      setWaiveAmount("");
      setWaiveReason("");
      await loadAssessments();
    } catch (error) {
      toast.error(error.message);
    }
  };

  const amountField = (label, key, placeholder) => (
    <Field label={label}>
      <input
        className={fieldClass}
        inputMode="decimal"
        value={form[key]}
        placeholder={placeholder}
        onChange={(event) => set(key, event.target.value)}
      />
    </Field>
  );

  return (
    <div className="space-y-3">
      <Card
        title="Late Fee Policy"
        description="One policy per school and academic session. Applied after the due date and grace period."
        actions={<Button onClick={save} disabled={busy}>{busy ? "Saving…" : "Save policy"}</Button>}
      >
        <label className="mb-3 flex cursor-pointer items-center gap-2 text-[11px] font-semibold text-[rgb(var(--text))]">
          <input type="checkbox" className="h-3.5 w-3.5 accent-indigo-500" checked={form.enabled} onChange={(event) => set("enabled", event.target.checked)} />
          Enable late fee
        </label>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Effective from">
            <input type="date" className={fieldClass} value={form.effectiveFrom} onChange={(event) => set("effectiveFrom", event.target.value)} />
          </Field>
          <Field label="Grace period (days)">
            <input className={fieldClass} inputMode="numeric" value={form.graceDays} onChange={(event) => set("graceDays", event.target.value)} />
          </Field>
          <Field label="Calculation method">
            <select className={fieldClass} value={form.method} onChange={(event) => set("method", event.target.value)}>
              <option value="FIXED_ONCE">Fixed once</option>
              <option value="PER_DAY">Per day</option>
              <option value="PERCENTAGE">Percentage</option>
            </select>
          </Field>
          <Field label="Repeat frequency">
            <select className={fieldClass} value={form.repeatFrequency} onChange={(event) => set("repeatFrequency", event.target.value)}>
              <option value="none">None (assess once)</option>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
            </select>
          </Field>
          {form.method === "FIXED_ONCE" && amountField("Fixed late fee (₹)", "fixedRupees", "e.g. 100")}
          {form.method === "PER_DAY" && amountField("Per-day late fee (₹)", "perDayRupees", "e.g. 10")}
          {form.method === "PERCENTAGE" && amountField("Percentage rate (%)", "percentage", "e.g. 2")}
          {amountField("Maximum late fee (₹, 0 = no limit)", "maxRupees", "e.g. 500")}
          {amountField("Minimum late fee (₹)", "minRupees", "e.g. 0")}
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ["partialEligible", "Partial payments eligible"],
            ["transportEligible", "Transport fee eligible"],
            ["hostelEligible", "Hostel fee eligible"],
            ["otherEligible", "Other fee heads eligible"],
          ].map(([key, label]) => (
            <label key={key} className="flex cursor-pointer items-center gap-2 text-[11px] text-[rgb(var(--text))]">
              <input type="checkbox" className="h-3.5 w-3.5 accent-indigo-500" checked={Boolean(form[key])} onChange={(event) => set(key, event.target.checked)} />
              {label}
            </label>
          ))}
        </div>
      </Card>

      <Card title="Applicable fee heads" description="Leave empty to apply to every eligible head.">
        <MultiCheckDropdown
          label="Select fee heads"
          options={(meta.heads || []).map((head) => ({ value: idOf(head), label: head.name }))}
          value={form.headIds}
          onChange={(headIds) => set("headIds", headIds)}
          emptyText="No fee heads"
        />
      </Card>

      <Card
        title={`Late fee assessments (${assessments.length})`}
        description="Assessed late fees are added to the installment payable amount. Only the school admin can waive them."
        actions={<Button onClick={assess} disabled={busy}>{busy ? "Working…" : "Assess late fees now"}</Button>}
      >
        <Table headers={["Student", "Head / Installment", "Due date", "Assessed", "Waived", "Collected", "Status", "Action"]} empty="No late fee assessments yet.">
          {assessments.map((row) => {
            const remaining = Math.max(0, Number(row.amountPaise || 0) - Number(row.waivedPaise || 0) - Number(row.collectedPaise || 0));
            return (
              <tr key={idOf(row)}>
                <td className="px-3 py-2 font-semibold">{studentText(meta, row.studentId)}</td>
                <td className="px-3 py-2">{row.installment?.headName || "Fee"} · {row.installment?.label || ""}</td>
                <td className="px-3 py-2">{shortDate(row.installment?.dueDate)}</td>
                <td className="px-3 py-2">{inr(row.amountPaise)}</td>
                <td className="px-3 py-2">{inr(row.waivedPaise)}</td>
                <td className="px-3 py-2">{inr(row.collectedPaise)}</td>
                <td className="px-3 py-2 capitalize">{String(row.status || "").replace(/_/g, " ")}</td>
                <td className="px-3 py-2">
                  <Button
                    variant="ghost"
                    disabled={remaining <= 0}
                    onClick={() => {
                      setWaiveTarget(row);
                      setWaiveAmount(String(remaining / 100));
                      setWaiveReason("");
                    }}
                  >
                    Waive
                  </Button>
                </td>
              </tr>
            );
          })}
        </Table>
      </Card>

      {waiveTarget && (
        <div className="fixed inset-0 z-[9000] flex items-start justify-center overflow-y-auto bg-black/50 p-4" onClick={() => setWaiveTarget(null)}>
          <div className="mt-10 w-full max-w-md rounded-2xl bg-[rgb(var(--surface))] p-4 shadow-2xl" onClick={(event) => event.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-[rgb(var(--border))] pb-2">
              <h3 className="text-sm font-bold text-[rgb(var(--text))]">Waive late fee</h3>
              <button type="button" onClick={() => setWaiveTarget(null)} className="cursor-pointer rounded-lg border border-[rgb(var(--border))] px-2 py-1 text-[11px] font-bold text-[rgb(var(--text-muted))]">✕</button>
            </div>
            <p className="mt-2 text-[11px] text-[rgb(var(--text-muted))]">
              {studentText(meta, waiveTarget.studentId)} · assessed {inr(waiveTarget.amountPaise)}
            </p>
            <div className="mt-2 space-y-2">
              <Field label="Waiver amount (₹)">
                <input className={fieldClass} inputMode="decimal" value={waiveAmount} onChange={(event) => setWaiveAmount(event.target.value)} />
              </Field>
              <Field label="Reason">
                <textarea rows={2} className={fieldClass} value={waiveReason} onChange={(event) => setWaiveReason(event.target.value)} />
              </Field>
            </div>
            <div className="mt-3 flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setWaiveTarget(null)}>Cancel</Button>
              <Button onClick={waive}>Confirm waiver</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ── Discount Master ────────────────────────────────────────── */
const EMPTY_DISCOUNT = {
  name: "",
  code: "",
  discountType: "percentage",
  value: "",
  applicationLocation: "both",
  frequency: "one_time",
  validFrom: "",
  validUntil: "",
  maxDiscountRupees: "",
  minFeeRupees: "",
  stackable: false,
  priority: "0",
  requiresApproval: false,
  transportEligible: false,
  hostelEligible: false,
  additionalEligible: false,
  headIds: [],
  active: true,
};

function DiscountMasterTab({ meta }) {
  const [rules, setRules] = useState([]);
  const [applications, setApplications] = useState([]);
  const [form, setForm] = useState(EMPTY_DISCOUNT);
  const [limits, setLimits] = useState({ maxRupees: "", maxPercent: "" });
  const [editingId, setEditingId] = useState("");
  const [quote, setQuote] = useState(null);
  const [quoteForm, setQuoteForm] = useState({
    studentId: "",
    applicationType: "payment",
    ruleIds: [],
  });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [ruleRows, appRows] = await Promise.all([
        request("get", "/discount-rules"),
        request("get", "/discount-applications"),
      ]);
      setRules(ruleRows);
      setApplications(appRows);
    } catch (error) {
      toast.error(error.message);
    }
  }, []);
  useEffect(() => {
    load();
    request("get", "/discount-settings")
      .then((settings) =>
        setLimits({
          maxRupees: settings.maxCombinedDiscountPaise
            ? String(settings.maxCombinedDiscountPaise / 100)
            : "",
          maxPercent: settings.maxCombinedDiscountBasisPoints
            ? String(settings.maxCombinedDiscountBasisPoints / 100)
            : "",
        }),
      )
      .catch(() => {});
  }, [load]);

  const saveLimits = async () => {
    try {
      await request("put", "/discount-settings", {
        data: {
          maxCombinedDiscountPaise: toPaise(limits.maxRupees),
          maxCombinedDiscountBasisPoints: Math.round(Number(limits.maxPercent || 0) * 100),
        },
      });
      toast.success("Discount limits saved");
    } catch (error) {
      toast.error(error.message);
    }
  };

  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const reset = () => {
    setForm(EMPTY_DISCOUNT);
    setEditingId("");
  };
  const startEdit = (row) => {
    setEditingId(idOf(row));
    setForm({
      name: row.name || "",
      code: row.code || "",
      discountType: row.discountType || "percentage",
      value:
        row.discountType === "fixed"
          ? String(Number(row.fixedPaise || 0) / 100)
          : String(Number(row.percentageBasisPoints || 0) / 100),
      applicationLocation: row.applicationLocation || "both",
      frequency: row.frequency || "one_time",
      validFrom: row.validFrom ? String(row.validFrom).slice(0, 10) : "",
      validUntil: row.validUntil ? String(row.validUntil).slice(0, 10) : "",
      maxDiscountRupees: row.maxDiscountPaise ? String(row.maxDiscountPaise / 100) : "",
      minFeeRupees: row.minFeePaise ? String(row.minFeePaise / 100) : "",
      stackable: Boolean(row.stackable),
      priority: String(row.priority || 0),
      requiresApproval: Boolean(row.requiresApproval),
      transportEligible: Boolean(row.transportEligible),
      hostelEligible: Boolean(row.hostelEligible),
      additionalEligible: Boolean(row.additionalEligible),
      headIds: (row.headIds || []).map(String),
      active: row.active !== false,
    });
  };

  const save = async () => {
    setBusy(true);
    try {
      const payload = {
        name: form.name,
        code: form.code,
        discountType: form.discountType,
        percentageBasisPoints:
          form.discountType === "percentage" ? Math.round(Number(form.value || 0) * 100) : 0,
        fixedPaise: form.discountType === "fixed" ? toPaise(form.value) : 0,
        applicationLocation: form.applicationLocation,
        frequency: form.frequency,
        validFrom: form.validFrom || undefined,
        validUntil: form.validUntil || undefined,
        maxDiscountPaise: toPaise(form.maxDiscountRupees),
        minFeePaise: toPaise(form.minFeeRupees),
        stackable: form.stackable,
        priority: Number(form.priority) || 0,
        requiresApproval: form.requiresApproval,
        transportEligible: form.transportEligible,
        hostelEligible: form.hostelEligible,
        additionalEligible: form.additionalEligible,
        headIds: form.headIds,
        active: form.active,
      };
      if (editingId) await request("put", `/discount-rules/${editingId}`, { data: payload });
      else await request("post", "/discount-rules", { data: payload });
      toast.success("Discount rule saved");
      reset();
      await load();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  };

  const toggle = async (row) => {
    try {
      await request("put", `/discount-rules/${idOf(row)}`, { data: { active: !row.active } });
      await load();
    } catch (error) {
      toast.error(error.message);
    }
  };

  const runQuote = async () => {
    try {
      setQuote(
        await request("post", "/discounts/quote", {
          data: {
            studentId: quoteForm.studentId,
            applicationType: quoteForm.applicationType,
            ruleIds: quoteForm.ruleIds,
          },
        }),
      );
    } catch (error) {
      toast.error(error.message);
    }
  };

  const review = async (application, action) => {
    try {
      await request("post", `/discount-applications/${idOf(application)}/review`, { data: { action } });
      toast.success(`Discount ${action}d`);
      await load();
    } catch (error) {
      toast.error(error.message);
    }
  };

  return (
    <div className="space-y-3">
      <Card
        title={editingId ? "Edit discount rule" : "Create discount rule"}
        description="One central Discount Master used by admission and fee payment."
        actions={
          <div className="flex gap-2">
            {editingId && <Button variant="ghost" onClick={reset}>Cancel edit</Button>}
            <Button onClick={save} disabled={busy}>{busy ? "Saving…" : "Save rule"}</Button>
          </div>
        }
      >
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Discount name">
            <input className={fieldClass} value={form.name} onChange={(event) => set("name", event.target.value)} placeholder="Sibling Discount" />
          </Field>
          <Field label="Discount code">
            <input className={fieldClass} value={form.code} onChange={(event) => set("code", event.target.value.toUpperCase())} placeholder="SIBLING10" />
          </Field>
          <Field label="Discount type">
            <select className={fieldClass} value={form.discountType} onChange={(event) => set("discountType", event.target.value)}>
              <option value="percentage">Percentage</option>
              <option value="fixed">Fixed amount</option>
            </select>
          </Field>
          <Field label={form.discountType === "percentage" ? "Value (%)" : "Value (₹)"}>
            <input className={fieldClass} inputMode="decimal" value={form.value} onChange={(event) => set("value", event.target.value)} placeholder={form.discountType === "percentage" ? "10" : "500"} />
          </Field>
          <Field label="Application location">
            <select className={fieldClass} value={form.applicationLocation} onChange={(event) => set("applicationLocation", event.target.value)}>
              <option value="both">Admission and Fee Payment</option>
              <option value="admission">Admission only</option>
              <option value="payment">Fee payment only</option>
            </select>
          </Field>
          <Field label="Frequency">
            <select className={fieldClass} value={form.frequency} onChange={(event) => set("frequency", event.target.value)}>
              <option value="one_time">One time</option>
              <option value="every_installment">Every installment</option>
              <option value="every_session">Every academic session</option>
            </select>
          </Field>
          <Field label="Valid from">
            <input type="date" className={fieldClass} value={form.validFrom} onChange={(event) => set("validFrom", event.target.value)} />
          </Field>
          <Field label="Valid until">
            <input type="date" className={fieldClass} value={form.validUntil} onChange={(event) => set("validUntil", event.target.value)} />
          </Field>
          <Field label="Maximum discount (₹)">
            <input className={fieldClass} inputMode="decimal" value={form.maxDiscountRupees} onChange={(event) => set("maxDiscountRupees", event.target.value)} placeholder="0 = no cap" />
          </Field>
          <Field label="Minimum eligible fee (₹)">
            <input className={fieldClass} inputMode="decimal" value={form.minFeeRupees} onChange={(event) => set("minFeeRupees", event.target.value)} placeholder="0" />
          </Field>
          <Field label="Priority (lower applies first)">
            <input className={fieldClass} inputMode="numeric" value={form.priority} onChange={(event) => set("priority", event.target.value)} />
          </Field>
          <div className="grid content-end gap-1 text-[11px] text-[rgb(var(--text))]">
            {[
              ["stackable", "Can combine with other discounts"],
              ["requiresApproval", "Requires admin approval"],
              ["transportEligible", "Transport fee eligible"],
              ["hostelEligible", "Hostel fee eligible"],
              ["additionalEligible", "Applies to Additional Fees"],
              ["active", "Active"],
            ].map(([key, label]) => (
              <label key={key} className="flex cursor-pointer items-center gap-2">
                <input type="checkbox" className="h-3.5 w-3.5 accent-indigo-500" checked={Boolean(form[key])} onChange={(event) => set(key, event.target.checked)} />
                {label}
              </label>
            ))}
          </div>
        </div>
        <div className="mt-2">
          <Field label="Applicable fee heads (empty = all)">
            <MultiCheckDropdown
              label="Select fee heads"
              options={(meta.heads || []).map((head) => ({ value: idOf(head), label: head.name }))}
              value={form.headIds}
              onChange={(headIds) => set("headIds", headIds)}
              emptyText="No fee heads"
            />
          </Field>
        </div>
      </Card>

      <Card
        title="School discount limits"
        description="Caps all discounts combined per installment (0 = no cap)."
        actions={<Button onClick={saveLimits}>Save limits</Button>}
      >
        <div className="grid gap-2 sm:grid-cols-2">
          <Field label="Maximum combined discount (₹)">
            <input className={fieldClass} inputMode="decimal" value={limits.maxRupees} onChange={(event) => setLimits({ ...limits, maxRupees: event.target.value })} placeholder="0 = no cap" />
          </Field>
          <Field label="Maximum combined discount (%)">
            <input className={fieldClass} inputMode="decimal" value={limits.maxPercent} onChange={(event) => setLimits({ ...limits, maxPercent: event.target.value })} placeholder="0 = no cap" />
          </Field>
        </div>
      </Card>

      <Card title={`Discount rules (${rules.length})`}>
        <Table headers={["Name", "Code", "Type", "Value", "Location", "Frequency", "Stackable", "Approval", "Status", "Actions"]} empty="No discount rules yet.">
          {rules.map((row) => (
            <tr key={idOf(row)}>
              <td className="px-3 py-2 font-semibold">{row.name}</td>
              <td className="px-3 py-2 font-mono">{row.code}</td>
              <td className="px-3 py-2 capitalize">{row.discountType}</td>
              <td className="px-3 py-2">
                {row.discountType === "fixed" ? inr(row.fixedPaise) : `${Number(row.percentageBasisPoints || 0) / 100}%`}
              </td>
              <td className="px-3 py-2 capitalize">{row.applicationLocation}</td>
              <td className="px-3 py-2 capitalize">{String(row.frequency || "").replace(/_/g, " ")}</td>
              <td className="px-3 py-2">{row.stackable ? "Yes" : "No"}</td>
              <td className="px-3 py-2">{row.requiresApproval ? "Yes" : "No"}</td>
              <td className="px-3 py-2">{row.active ? "Active" : "Inactive"}</td>
              <td className="px-3 py-2">
                <div className="flex gap-1">
                  <Button variant="ghost" onClick={() => startEdit(row)}>Edit</Button>
                  <Button variant="ghost" onClick={() => toggle(row)}>{row.active ? "Deactivate" : "Activate"}</Button>
                </div>
              </td>
            </tr>
          ))}
        </Table>
      </Card>

      <Card title="Calculate discount" description="Server-side validation and calculation; the frontend never decides the amount.">
        <div className="grid gap-2 sm:grid-cols-3">
          <Field label="Student">
            <select className={fieldClass} value={quoteForm.studentId} onChange={(event) => setQuoteForm({ ...quoteForm, studentId: event.target.value })}>
              <option value="">Select student</option>
              {(meta.students || []).slice(0, 500).map((student) => (
                <option key={idOf(student)} value={idOf(student)}>{studentName(student)} ({student.studentId || "—"})</option>
              ))}
            </select>
          </Field>
          <Field label="Application">
            <select className={fieldClass} value={quoteForm.applicationType} onChange={(event) => setQuoteForm({ ...quoteForm, applicationType: event.target.value })}>
              <option value="payment">Fee payment</option>
              <option value="admission">Admission</option>
            </select>
          </Field>
          <div className="flex items-end">
            <Button className="w-full justify-center" onClick={runQuote}>Calculate discounts</Button>
          </div>
        </div>
        <div className="mt-2">
          <MultiCheckDropdown
            label="Select discount rules"
            options={rules.filter((row) => row.active).map((row) => ({ value: idOf(row), label: `${row.name} (${row.code})` }))}
            value={quoteForm.ruleIds}
            onChange={(ruleIds) => setQuoteForm({ ...quoteForm, ruleIds })}
            emptyText="No active discount rules"
          />
        </div>
        {quote && (
          <div className="mt-3">
            <p className="mb-2 text-[11px] text-[rgb(var(--text-muted))]">
              Eligible {inr(quote.totalEligiblePaise)} · Discount{" "}
              <strong className="text-[rgb(var(--text))]">{inr(quote.totalDiscountPaise)}</strong> ·
              Final {inr(quote.totalFinalPaise)}
            </p>
            <Table headers={["Student fee head", "Rule", "Base", "Discount", "Final"]} empty="No eligible discount for this student.">
              {quote.lines.map((line, index) => (
                <tr key={index}>
                  <td className="px-3 py-2 font-semibold">{line.headName}</td>
                  <td className="px-3 py-2">{line.ruleName}</td>
                  <td className="px-3 py-2">{inr(line.basePaise)}</td>
                  <td className="px-3 py-2">{inr(line.discountPaise)}</td>
                  <td className="px-3 py-2">{inr(line.finalPaise)}</td>
                </tr>
              ))}
            </Table>
          </div>
        )}
      </Card>

      <Card title={`Discount applications (${applications.length})`} description="Pending applications need school-admin approval before they can be used.">
        <Table headers={["Student", "Rule", "Type", "Head", "Discount", "Status", "Actions"]} empty="No discount applications yet.">
          {applications.map((row) => {
            const rule = rules.find((item) => idOf(item) === idOf(row.ruleId));
            return (
              <tr key={idOf(row)}>
                <td className="px-3 py-2 font-semibold">{studentText(meta, row.studentId)}</td>
                <td className="px-3 py-2">{rule?.name || String(row.ruleId)}</td>
                <td className="px-3 py-2 capitalize">{row.applicationType}</td>
                <td className="px-3 py-2">{row.headName || "—"}</td>
                <td className="px-3 py-2">{inr(row.discountPaise)}</td>
                <td className="px-3 py-2 capitalize">{row.status}</td>
                <td className="px-3 py-2">
                  {row.status === "pending" ? (
                    <div className="flex gap-1">
                      <Button variant="ghost" onClick={() => review(row, "approve")}>Approve</Button>
                      <Button variant="danger" onClick={() => review(row, "reject")}>Reject</Button>
                    </div>
                  ) : (
                    "—"
                  )}
                </td>
              </tr>
            );
          })}
        </Table>
      </Card>
    </div>
  );
}

/* ── Reports ──────────────────────────────────────────────────── */
function ReportsTab({ meta }) {
  const [type, setType] = useState("daily");
  const [filters, setFilters] = useState({ from: "", to: "", classId: "", studentId: "", mode: "" });
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(false);
  const run = async () => {
    setLoading(true);
    try {
      const data = await request("get", "/reports", {
        params: { type, ...Object.fromEntries(Object.entries(filters).filter(([, value]) => value)) },
      });
      setReport(data);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type]);
  const rows = report?.rows || [];
  const columns = rows.length ? Object.keys(rows[0]).filter((key) => key !== "_id" && key !== "__v" && key !== "schoolId") : [];
  const columnLabels = {
    studentId: "Student",
    studentName: "Student",
    paymentDate: "Payment date",
    receiptNo: "Receipt no.",
    mode: "Payment mode",
    amountPaise: "Amount",
    advancePaise: "Advance",
    referenceNo: "Reference",
    headName: "Fee head",
    dueDate: "Due date",
    status: "Status",
    count: "Count",
    month: "Month",
    className: "Class",
    periodKeys: "Periods",
  };
  const columnLabel = (key) =>
    columnLabels[key] ||
    key
      .replace(/([A-Z])/g, " $1")
      .replace(/^./, (character) => character.toUpperCase())
      .trim();
  const cellText = (key, value) =>
    key === "studentId"
      ? studentText(meta, value)
      : /paise$/i.test(key)
        ? inr(value)
        : key.toLowerCase().includes("date")
          ? shortDate(value)
          : String(value ?? "—") || "—";
  const reportTitle = REPORT_TYPES.find(([value]) => value === type)?.[1] || "Report";
  const exportReport = async (format) => {
    if (!rows.length) return toast.error("Nothing to export for this report");
    const payload = {
      title: reportTitle,
      subtitle: `${meta.school?.name || "School"} · Session ${meta.academicYear || "—"} · Generated ${new Date().toLocaleString("en-IN")}`,
      headers: columns.map((key) => columnLabel(key)),
      rows: rows.map((row) => columns.map((key) => cellText(key, row[key]))),
      summary: report?.totalPaise !== undefined ? [["Total", inr(report.totalPaise)]] : [],
      fileName: `${type}-report-${meta.academicYear || "session"}`,
    };
    try {
      if (format === "pdf") await exportReportPdf(payload);
      else exportReportExcel(payload);
    } catch (error) {
      toast.error(`Export failed: ${error.message}`);
    }
  };
  return (
    <div className="space-y-3">
      <Card title="Fee reports" description="All figures come from fee-pro records for the selected academic session.">
        <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
          <Field label="Report">
            <select className={fieldClass} value={type} onChange={(e) => setType(e.target.value)}>
              {REPORT_TYPES.map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </Field>
          <Field label="From"><input type="date" className={fieldClass} value={filters.from} onChange={(e) => setFilters({ ...filters, from: e.target.value })} /></Field>
          <Field label="To"><input type="date" className={fieldClass} value={filters.to} onChange={(e) => setFilters({ ...filters, to: e.target.value })} /></Field>
          <Field label="Class">
            <select className={fieldClass} value={filters.classId} onChange={(e) => setFilters({ ...filters, classId: e.target.value })}>
              <option value="">All classes</option>
              {(meta.classes || []).map((row) => (
                <option key={idOf(row)} value={idOf(row)}>{row.name}</option>
              ))}
            </select>
          </Field>
          <Field label="Student">
            <select className={fieldClass} value={filters.studentId} onChange={(e) => setFilters({ ...filters, studentId: e.target.value })}>
              <option value="">All students</option>
              {(meta.students || []).slice(0, 500).map((row) => (
                <option key={idOf(row)} value={idOf(row)}>{studentName(row)}</option>
              ))}
            </select>
          </Field>
          <div className="flex items-end"><Button className="w-full justify-center" onClick={run} disabled={loading}>{loading ? "Running…" : "Run report"}</Button></div>
        </div>
      </Card>
      <Card
        title={reportTitle}
        description={report ? `${rows.length} row(s)${report.totalPaise !== undefined ? ` · total ${inr(report.totalPaise)}` : ""}` : ""}
        actions={
          <div className="flex gap-1.5">
            <Button variant="secondary" onClick={() => exportReport("excel")} disabled={!rows.length}>Export Excel</Button>
            <Button variant="secondary" onClick={() => exportReport("pdf")} disabled={!rows.length}>Export PDF</Button>
          </div>
        }
      >
        <Table headers={columns.map((key) => columnLabel(key))} empty={!rows.length ? "No rows for this report." : ""}>
          {rows.map((row, index) => (
            <tr key={index}>
              {columns.map((key) => (
                <td key={key} className="px-3 py-2">
                  {cellText(key, row[key])}
                </td>
              ))}
            </tr>
          ))}
        </Table>
      </Card>
    </div>
  );
}

/* ── Additional Fee (mid-session demands) ───────────────────────── */
const AF_VIEWS = [
  ["create", "Create Additional Fee"],
  ["drafts", "Draft Fees"],
  ["published", "Published Fees"],
  ["cancelled", "Cancelled / Reversed"],
  ["reports", "Reports"],
];
const AF_REPORTS = [
  ["demands", "Additional Fee Demand Report"],
  ["collection", "Fee-wise Collection Report"],
  ["outstanding", "Fee-wise Outstanding Report"],
  ["class", "Class-wise Additional Fee Report"],
  ["student", "Student-wise Additional Fee Statement"],
  ["participation", "Participation / Confirmation Report"],
  ["cancelled", "Cancelled / Reversed Fee Report"],
  ["breakdown", "Discount & Late Fee Breakdown"],
];
const AF_EMPTY = {
  title: "",
  headId: "",
  description: "",
  paymentInstructions: "",
  internalNotes: "",
  applicabilityType: "compulsory",
  amount: "",
  dueDate: "",
  applicableDate: "",
  lateFeeType: "none",
  lateFeeValue: "",
  lateFeeMaxRupees: "",
  graceDays: "0",
  scope: "students",
  classIds: [],
  sectionIds: [],
  studentIds: [],
  excludedStudentIds: [],
};
const AF_STATE = {
  generated: "Generated",
  will_generate: "Will generate",
  invited: "Invited",
  declined: "Declined",
  not_invited: "Not invited",
};
const humanize = (key) =>
  key
    .replace(/Paise$/, "")
    .replace(/([A-Z])/g, " $1")
    .replace(/^./, (char) => char.toUpperCase());
const formatCell = (key, value) => {
  if (value === null || value === undefined || value === "") return "—";
  if (/Paise$/.test(key)) return inr(value);
  if (/(Date|At)$/.test(key)) return shortDate(value);
  if (key === "collectedPct") return `${value}%`;
  return String(value);
};
const studentOption = (student) => ({
  value: idOf(student),
  label: `${studentName(student)} · ${student.studentId || "—"} · ${student.classId?.name || ""}`,
});

function AdditionalFeeTab({ meta }) {
  const [view, setView] = useState("drafts");
  const [demands, setDemands] = useState([]);
  const [selectedId, setSelectedId] = useState("");
  const [editingId, setEditingId] = useState("");
  const [form, setForm] = useState(AF_EMPTY);
  const [busy, setBusy] = useState(false);
  const heads = meta.heads || [];
  const classes = meta.classes || [];
  const sections = meta.sections || [];
  const students = meta.students || [];

  const load = useCallback(async () => {
    try {
      setDemands(await request("get", "/additional-fees"));
    } catch (error) {
      toast.error(error.message);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const ids = (list) => (list || []).map(String);
  const sectionLabel = (section) =>
    `${section.name}${section.classNames?.length ? ` · ${section.classNames.join(", ")}` : ""}`;

  const startEdit = (row) => {
    setEditingId(idOf(row));
    setSelectedId("");
    setForm({
      title: row.title || "",
      headId: idOf(row.headId),
      description: row.description || "",
      paymentInstructions: row.paymentInstructions || "",
      internalNotes: row.internalNotes || "",
      applicabilityType: row.applicabilityType || "compulsory",
      amount: String(Number(row.amountPaise || 0) / 100),
      dueDate: row.dueDate ? String(row.dueDate).slice(0, 10) : "",
      applicableDate: row.applicableDate ? String(row.applicableDate).slice(0, 10) : "",
      lateFeeType: row.lateFeeType || "none",
      lateFeeValue:
        row.lateFeeType === "percent"
          ? String(row.lateFeeValue || 0)
          : String(Number(row.lateFeeValue || 0) / 100),
      lateFeeMaxRupees: row.lateFeeMaxPaise ? String(row.lateFeeMaxPaise / 100) : "",
      graceDays: String(row.graceDays || 0),
      scope: row.selection?.scope || "students",
      classIds: ids(row.selection?.classIds),
      sectionIds: ids(row.selection?.sectionIds),
      studentIds: ids(row.selection?.studentIds),
      excludedStudentIds: ids(row.selection?.excludedStudentIds),
    });
    setView("create");
  };

  const save = async () => {
    setBusy(true);
    try {
      const data = {
        title: form.title,
        headId: form.headId,
        description: form.description,
        paymentInstructions: form.paymentInstructions,
        internalNotes: form.internalNotes,
        applicabilityType: form.applicabilityType,
        amountPaise: toPaise(form.amount),
        dueDate: form.dueDate || undefined,
        applicableDate: form.applicableDate || undefined,
        lateFeeType: form.lateFeeType,
        lateFeeValue:
          form.lateFeeType === "percent" ? Number(form.lateFeeValue || 0) : toPaise(form.lateFeeValue),
        lateFeeMaxPaise: toPaise(form.lateFeeMaxRupees),
        graceDays: Number(form.graceDays) || 0,
        selection: {
          scope: form.scope,
          classIds: form.classIds,
          sectionIds: form.sectionIds,
          studentIds: form.studentIds,
          excludedStudentIds: form.excludedStudentIds,
        },
      };
      if (editingId) await request("put", `/additional-fees/${editingId}`, { data });
      else await request("post", "/additional-fees", { data });
      toast.success("Saved as draft. Publish it from Draft Fees when ready.");
      setForm(AF_EMPTY);
      setEditingId("");
      setView("drafts");
      await load();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  };

  const formView = (
    <Card
      title={editingId ? "Edit draft additional fee" : "Create additional fee"}
      description="Saved as a draft first. Nothing is charged to students until you publish."
      actions={
        editingId ? (
          <Button
            variant="secondary"
            onClick={() => {
              setEditingId("");
              setForm(AF_EMPTY);
            }}
          >
            Discard edit
          </Button>
        ) : null
      }
    >
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Fee title">
          <input className={fieldClass} value={form.title} onChange={(event) => set("title", event.target.value)} placeholder="e.g. Educational Tour – Ooty" />
        </Field>
        <Field label="Fee head (existing)">
          <MultiCheckDropdown
            single
            label={heads.find((head) => idOf(head) === form.headId)?.name || "Select fee head"}
            options={heads.map((head) => ({ value: idOf(head), label: head.name }))}
            value={form.headId ? [form.headId] : []}
            onChange={(values) => set("headId", values[0] || "")}
            emptyText="Create a fee head first"
          />
        </Field>
        <Field label="Applicability">
          <select
            className={fieldClass}
            value={form.applicabilityType}
            onChange={(event) => {
              const value = event.target.value;
              setForm((current) => ({
                ...current,
                applicabilityType: value,
                scope: value === "conditional" ? "students" : current.scope,
              }));
            }}
          >
            <option value="compulsory">Compulsory – generated on publish</option>
            <option value="optional">Optional – only confirmed participants</option>
            <option value="conditional">Conditional – explicitly selected students</option>
          </select>
        </Field>
        <Field label="Amount (₹)">
          <input type="number" min="0" className={fieldClass} value={form.amount} onChange={(event) => set("amount", event.target.value)} />
        </Field>
        <Field label="Due date">
          <input type="date" className={fieldClass} value={form.dueDate} onChange={(event) => set("dueDate", event.target.value)} />
        </Field>
        <Field label="Applicable date">
          <input type="date" className={fieldClass} value={form.applicableDate} onChange={(event) => set("applicableDate", event.target.value)} />
        </Field>
        <Field label="Academic session">
          <input className={fieldClass} value={meta.academicYear || ""} readOnly />
        </Field>
        <Field label="Student selection">
          <select
            className={fieldClass}
            value={form.scope}
            disabled={form.applicabilityType === "conditional"}
            onChange={(event) => set("scope", event.target.value)}
          >
            <option value="school">Whole school (with exclusions)</option>
            <option value="classes">Selected classes (with exclusions)</option>
            <option value="sections">Selected sections (with exclusions)</option>
            <option value="students">Individual / manually selected students</option>
          </select>
        </Field>
        {["classes", "sections"].includes(form.scope) && (
          <Field label="Classes">
            <MultiCheckDropdown
              label={`${form.classIds.length || "No"} class(es)`}
              options={classes.map((klass) => ({ value: idOf(klass), label: klass.name }))}
              value={form.classIds}
              onChange={(values) => set("classIds", values)}
              emptyText="No classes"
            />
          </Field>
        )}
        {form.scope === "sections" && (
          <Field label="Sections">
            <MultiCheckDropdown
              label={`${form.sectionIds.length || "No"} section(s)`}
              options={sections.map((section) => ({ value: idOf(section), label: sectionLabel(section) }))}
              value={form.sectionIds}
              onChange={(values) => set("sectionIds", values)}
              emptyText="No sections"
            />
          </Field>
        )}
        {form.scope === "students" && (
          <Field label="Students">
            <MultiCheckDropdown
              label={`${form.studentIds.length || "No"} student(s)`}
              options={students.map(studentOption)}
              value={form.studentIds}
              onChange={(values) => set("studentIds", values)}
              emptyText="No students"
            />
          </Field>
        )}
        {form.scope !== "students" && (
          <Field label="Exclude students">
            <MultiCheckDropdown
              label={`${form.excludedStudentIds.length || "No"} excluded`}
              options={students.map(studentOption)}
              value={form.excludedStudentIds}
              onChange={(values) => set("excludedStudentIds", values)}
              emptyText="No students"
            />
          </Field>
        )}
        <Field label="Late fee (only if set)">
          <select className={fieldClass} value={form.lateFeeType} onChange={(event) => set("lateFeeType", event.target.value)}>
            <option value="none">No late fee</option>
            <option value="fixed">Fixed amount</option>
            <option value="per_day">Per day (₹)</option>
            <option value="percent">Percent of amount</option>
          </select>
        </Field>
        {form.lateFeeType !== "none" && (
          <>
            <Field label={form.lateFeeType === "percent" ? "Late fee %" : "Late fee value (₹)"}>
              <input type="number" min="0" className={fieldClass} value={form.lateFeeValue} onChange={(event) => set("lateFeeValue", event.target.value)} />
            </Field>
            <Field label="Late fee cap (₹, optional)">
              <input type="number" min="0" className={fieldClass} value={form.lateFeeMaxRupees} onChange={(event) => set("lateFeeMaxRupees", event.target.value)} />
            </Field>
          </>
        )}
        <Field label="Grace days">
          <input type="number" min="0" className={fieldClass} value={form.graceDays} onChange={(event) => set("graceDays", event.target.value)} />
        </Field>
        <Field label="Description" className="sm:col-span-2">
          <textarea rows={2} className={fieldClass} value={form.description} onChange={(event) => set("description", event.target.value)} />
        </Field>
        <Field label="Payment instructions (optional)" className="sm:col-span-2">
          <textarea rows={2} className={fieldClass} value={form.paymentInstructions} onChange={(event) => set("paymentInstructions", event.target.value)} />
        </Field>
        <Field label="Internal notes (staff only)" className="sm:col-span-2 lg:col-span-1">
          <textarea rows={2} className={fieldClass} value={form.internalNotes} onChange={(event) => set("internalNotes", event.target.value)} />
        </Field>
      </div>
      <div className="mt-3 flex gap-2">
        <Button onClick={save} disabled={busy}>{busy ? "Saving…" : editingId ? "Update draft" : "Save draft"}</Button>
      </div>
    </Card>
  );

  const listView = (status, title, description) => {
    const rows = demands.filter((row) => row.status === status);
    return (
      <Card title={title} description={description}>
        <Table
          headers={["Demand", "Title", "Type", "Amount", "Due", "Students", "Collected", "Outstanding", ""]}
          empty={`No ${status.toLowerCase()} additional fees`}
        >
          {rows.map((row) => (
            <tr key={idOf(row)} className="hover:bg-[rgb(var(--bg))]">
              <td className="px-3 py-2 font-mono">{row.demandNo}</td>
              <td className="px-3 py-2 font-semibold">{row.title}</td>
              <td className="px-3 py-2 capitalize">{row.applicabilityType}</td>
              <td className="px-3 py-2">{inr(row.amountPaise)}</td>
              <td className="px-3 py-2">{shortDate(row.dueDate)}</td>
              <td className="px-3 py-2">{row.totals?.generatedCount || 0}</td>
              <td className="px-3 py-2">{inr(row.totals?.collectedPaise)}</td>
              <td className="px-3 py-2">{inr(row.totals?.outstandingPaise)}</td>
              <td className="px-3 py-2">
                <Button variant="secondary" onClick={() => setSelectedId(idOf(row))}>Open</Button>
              </td>
            </tr>
          ))}
        </Table>
      </Card>
    );
  };

  return (
    <div className="space-y-3">
      <FilterBar>
        {AF_VIEWS.map(([key, label]) => (
          <Button
            key={key}
            variant={view === key ? "primary" : "secondary"}
            onClick={() => {
              setView(key);
              setSelectedId("");
            }}
          >
            {label}
          </Button>
        ))}
      </FilterBar>
      {view === "create" && formView}
      {view === "drafts" && listView("Draft", "Draft fees", "Editable. Publishing freezes the student list and creates demands.")}
      {view === "published" && listView("Published", "Published fees", "Demands are fixed. Corrections need a cancellation and a new fee.")}
      {view === "cancelled" && listView("Cancelled", "Cancelled / reversed fees", "Kept for audit. Cancelled unpaid demands are reversed; collected money appears as refund due.")}
      {view === "reports" && <AdditionalFeeReports meta={meta} />}
      {selectedId && ["drafts", "published", "cancelled"].includes(view) && (
        <AdditionalFeeDetails
          key={selectedId}
          id={selectedId}
          meta={meta}
          onChanged={load}
          onEdit={startEdit}
          onClose={() => setSelectedId("")}
        />
      )}
    </div>
  );
}

function AdditionalFeeDetails({ id, onChanged, onEdit, onClose }) {
  const [data, setData] = useState(null);
  const [picked, setPicked] = useState([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await request("get", `/additional-fees/${id}`));
    } catch (error) {
      toast.error(error.message);
    }
  }, [id]);
  useEffect(() => {
    setPicked([]);
    load();
  }, [load]);

  if (!data) return <Card><p className="text-xs text-[rgb(var(--text-muted))]">Loading fee details…</p></Card>;
  const { demand, totals, preview, assignments, history } = data;
  const isDraft = demand.status === "Draft";
  const isPublished = demand.status === "Published";
  const isOptional = demand.applicabilityType === "optional";

  const run = async (action, message) => {
    setBusy(true);
    try {
      const result = await action();
      toast.success(message(result));
      await load();
      onChanged();
      return result;
    } catch (error) {
      toast.error(error.message);
      return undefined;
    } finally {
      setBusy(false);
    }
  };
  const publish = () => {
    if (!window.confirm(`Publish "${demand.title}"? The student list will be frozen.`)) return;
    run(() => request("post", `/additional-fees/${id}/publish`), (result) => `Published. ${result.generated.assigned} demand(s) generated.`);
  };
  const remove = async () => {
    if (!window.confirm("Delete this draft? This cannot be undone.")) return;
    const result = await run(() => request("delete", `/additional-fees/${id}`), () => "Draft deleted");
    if (result) onClose();
  };
  const cancel = () => {
    const reason = window.prompt("Reason for cancelling this fee (required):");
    if (!reason || !reason.trim()) return;
    run(
      () => request("post", `/additional-fees/${id}/cancel`, { data: { reason: reason.trim() } }),
      (result) =>
        `Cancelled. ${inr(result.reversedPaise)} reversed${result.refundDuePaise ? `; ${inr(result.refundDuePaise)} collected, refund due via Refunds` : ""}.`,
    );
  };
  const participate = async (status) => {
    const result = await run(
      () => request("post", `/additional-fees/${id}/participation`, { data: { studentIds: picked, status } }),
      (res) => `${res.recorded} updated · ${res.generated} demand(s) generated${res.alreadyConfirmed ? ` · ${res.alreadyConfirmed} already confirmed` : ""}`,
    );
    if (result) setPicked([]);
  };

  const candidates = preview.students.filter((row) => row.state !== "generated");
  const togglePick = (studentId) =>
    setPicked((current) =>
      current.includes(studentId) ? current.filter((value) => value !== studentId) : [...current, studentId],
    );

  return (
    <div className="space-y-3">
      <Card
        title={`${demand.demandNo} · ${demand.title}`}
        description={`${demand.status} · ${demand.applicabilityType} · ${demand.headName} · due ${shortDate(demand.dueDate)} · ${inr(demand.amountPaise)} per student`}
        actions={
          <div className="flex flex-wrap gap-1.5">
            {isDraft && (
              <>
                <Button variant="secondary" onClick={() => onEdit(demand)}>Edit draft</Button>
                <Button onClick={publish} disabled={busy}>Publish</Button>
                <Button variant="danger" onClick={remove} disabled={busy}>Delete draft</Button>
              </>
            )}
            {isPublished && (
              <>
                <Button variant="secondary" disabled={busy} onClick={() => run(() => request("post", `/additional-fees/${id}/generate`), (res) => `${res.assigned} demand(s) generated`)}>
                  Generate missing
                </Button>
                <Button variant="danger" onClick={cancel} disabled={busy}>Cancel & reverse</Button>
              </>
            )}
            <Button variant="secondary" onClick={onClose}>Close</Button>
          </div>
        }
      >
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {[
            ["Assigned", totals.assignedPaise],
            ["Collected", totals.collectedPaise],
            ["Outstanding", totals.outstandingPaise],
            ["Discounted", totals.discountedPaise],
            ["Waived / cancelled", totals.waivedPaise],
            ["Students generated", totals.generatedCount, true],
          ].map(([label, value, plain]) => (
            <div key={label} className="rounded-xl border border-[rgb(var(--border))] bg-[rgb(var(--bg))] px-2 py-2 text-center">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[rgb(var(--text-muted))]">{label}</div>
              <div className="mt-0.5 text-sm font-bold">{plain ? value : inr(value)}</div>
            </div>
          ))}
        </div>
        {demand.description && <p className="mt-2 text-[11px]">{demand.description}</p>}
        {demand.paymentInstructions && <p className="mt-1 text-[11px]"><b>Payment:</b> {demand.paymentInstructions}</p>}
        {demand.internalNotes && <p className="mt-1 text-[11px] text-[rgb(var(--text-muted))]"><b>Internal:</b> {demand.internalNotes}</p>}
        {demand.cancelReason && <p className="mt-1 text-[11px] text-rose-700"><b>Cancelled:</b> {demand.cancelReason}</p>}
      </Card>

      <Card
        title="Students"
        description={`Eligible ${preview.eligibleCount} · demands to generate ${preview.demandsToGenerate} · expected ${inr(preview.totalExpectedPaise)}${isOptional ? ` · participants ${preview.participation.confirmed}, invited ${preview.participation.invited}, declined ${preview.participation.declined}` : ""}`}
        actions={
          isOptional && isPublished && picked.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              <Button variant="secondary" disabled={busy} onClick={() => participate("invited")}>Invite ({picked.length})</Button>
              <Button disabled={busy} onClick={() => participate("confirmed")}>Confirm ({picked.length})</Button>
              <Button variant="danger" disabled={busy} onClick={() => participate("declined")}>Decline</Button>
            </div>
          ) : null
        }
      >
        <Table headers={["", "Student", "Admission no.", "Class", "Section", "Status"]} empty="No eligible students">
          {preview.students.map((row) => {
            const selectable = isOptional && isPublished && row.state !== "generated";
            return (
              <tr key={row.studentId} className="hover:bg-[rgb(var(--bg))]">
                <td className="px-3 py-2">
                  {selectable && (
                    <input type="checkbox" className="h-3.5 w-3.5 accent-indigo-500" checked={picked.includes(row.studentId)} onChange={() => togglePick(row.studentId)} />
                  )}
                </td>
                <td className="px-3 py-2 font-semibold">{row.name}</td>
                <td className="px-3 py-2">{row.admissionNumber || "—"}</td>
                <td className="px-3 py-2">{row.className || "—"}</td>
                <td className="px-3 py-2">{row.sectionName || "—"}</td>
                <td className="px-3 py-2">{AF_STATE[row.state] || row.state}</td>
              </tr>
            );
          })}
        </Table>
        {preview.excluded.length > 0 && (
          <p className="mt-2 text-[11px] text-[rgb(var(--text-muted))]">
            Excluded: {preview.excluded.map((row) => row.name).join(", ")}
          </p>
        )}
        {preview.sessionMismatch.length > 0 && (
          <p className="mt-1 text-[11px] text-amber-700">
            Skipped (different academic session): {preview.sessionMismatch.map((row) => `${row.name} (${row.studentAcademicYear})`).join(", ")}
          </p>
        )}
        {isOptional && isPublished && candidates.length === 0 && (
          <p className="mt-2 text-[11px] text-[rgb(var(--text-muted))]">Every eligible student already has this demand.</p>
        )}
      </Card>

      <Card title="Assignment history" description="One demand per student. Amounts are the snapshot taken at generation.">
        <Table headers={["Student", "Status", "Amount", "Paid", "Discount", "Outstanding", "Created"]} empty="No demands generated yet">
          {assignments.map((row) => (
            <tr key={idOf(row)} className="hover:bg-[rgb(var(--bg))]">
              <td className="px-3 py-2 font-semibold">{row.name} <span className="font-normal text-[rgb(var(--text-muted))]">{row.admissionNumber}</span></td>
              <td className="px-3 py-2 capitalize">{row.assignmentStatus === "cancelled" ? "Cancelled" : row.installmentStatus}</td>
              <td className="px-3 py-2">{inr(row.amountPaise)}</td>
              <td className="px-3 py-2">{inr(row.paidPaise)}</td>
              <td className="px-3 py-2">{inr(row.discountPaise)}</td>
              <td className="px-3 py-2">{inr(row.outstandingPaise)}</td>
              <td className="px-3 py-2">{shortDate(row.createdAt)}</td>
            </tr>
          ))}
        </Table>
      </Card>

      <Card title="Audit trail">
        <div className="space-y-1">
          {history.length === 0 && <p className="text-[11px] text-[rgb(var(--text-muted))]">No history yet.</p>}
          {history.map((entry) => (
            <div key={idOf(entry)} className="flex flex-wrap justify-between gap-2 text-[11px]">
              <span>{entry.summary}</span>
              <span className="text-[rgb(var(--text-muted))]">{shortDate(entry.createdAt)} · {entry.actor?.name || entry.actor?.role || "system"}</span>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

function AdditionalFeeReports({ meta }) {
  const [type, setType] = useState("demands");
  const [studentId, setStudentId] = useState("");
  const [result, setResult] = useState(null);

  useEffect(() => {
    if (type === "student" && !studentId) return;
    request("get", "/additional-fees/report", {
      params: type === "student" ? { type, studentId } : { type },
    })
      .then(setResult)
      .catch((error) => toast.error(error.message));
  }, [type, studentId]);

  const rows = result?.rows || [];
  const columns = rows.length ? Object.keys(rows[0]).filter((key) => key !== "id") : [];
  const totals = result?.totals || {};
  const totalCards = [
    ["Total assigned", totals.assignedPaise, false],
    ["Total collected", totals.collectedPaise, false],
    ["Total outstanding", totals.outstandingPaise, false],
    ["Total discounted", totals.discountedPaise, false],
    ["Total waived / cancelled", totals.waivedPaise, false],
    ["Refund due", totals.refundDuePaise, false],
    ["Participating students", totals.participants, true],
  ];

  const reportLabel = AF_REPORTS.find(([key]) => key === type)?.[1] || "Additional fee report";
  const exportReport = async (format) => {
    if (!rows.length) return toast.error("Nothing to export for this report");
    const payload = {
      title: reportLabel,
      subtitle: `${meta.school?.name || "School"} · Session ${meta.academicYear || "—"} · Generated ${new Date().toLocaleString("en-IN")}`,
      headers: columns.map((key) => humanize(key)),
      rows: rows.map((row) => columns.map((key) => formatCell(key, row[key]))),
      summary: totalCards.map(([label, value, plain]) => [label, plain ? value || 0 : inr(value)]),
      fileName: `additional-fee-${type}-${meta.academicYear || "session"}`,
    };
    try {
      if (format === "pdf") await exportReportPdf(payload);
      else exportReportExcel(payload);
    } catch (error) {
      toast.error(`Export failed: ${error.message}`);
    }
  };
  return (
    <Card
      title="Additional fee reports"
      description="Totals cover the selected session. Late-fee and discount columns are shown per fee."
      actions={
        <div className="flex gap-1.5">
          <Button variant="secondary" onClick={() => exportReport("excel")} disabled={!rows.length}>Export Excel</Button>
          <Button variant="secondary" onClick={() => exportReport("pdf")} disabled={!rows.length}>Export PDF</Button>
        </div>
      }
    >
      <div className="mb-3 flex flex-wrap items-end gap-2">
        <Field label="Report" className="min-w-[260px]">
          <select className={fieldClass} value={type} onChange={(event) => setType(event.target.value)}>
            {AF_REPORTS.map(([key, label]) => (
              <option key={key} value={key}>{label}</option>
            ))}
          </select>
        </Field>
        {type === "student" && (
          <Field label="Student" className="min-w-[260px]">
            <MultiCheckDropdown
              single
              label={studentId ? studentName((meta.students || []).find((row) => idOf(row) === studentId)) : "Select student"}
              options={(meta.students || []).map(studentOption)}
              value={studentId ? [studentId] : []}
              onChange={(values) => setStudentId(values[0] || "")}
              emptyText="No students"
            />
          </Field>
        )}
      </div>
      {result && (
        <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
          {totalCards.map(([label, value, plain]) => (
            <div key={label} className="rounded-xl border border-[rgb(var(--border))] bg-[rgb(var(--bg))] px-2 py-2 text-center">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[rgb(var(--text-muted))]">{label}</div>
              <div className="mt-0.5 text-sm font-bold">{plain ? value || 0 : inr(value)}</div>
            </div>
          ))}
        </div>
      )}
      {type === "student" && !studentId ? (
        <p className="text-xs text-[rgb(var(--text-muted))]">Select a student to view the statement.</p>
      ) : (
        <Table headers={columns.map((key) => humanize(key))} empty="No rows for this report">
          {rows.map((row, index) => (
            <tr key={index} className="hover:bg-[rgb(var(--bg))]">
              {columns.map((key) => (
                <td key={key} className="px-3 py-2">{formatCell(key, row[key])}</td>
              ))}
            </tr>
          ))}
        </Table>
      )}
    </Card>
  );
}

/* ── Page ────────────────────────────────────────────────────── */
export default function ModifiedFeeManagement() {
  const [tab, setTab] = useState(() => {
    const requested = new URLSearchParams(window.location.search).get("tab");
    return TABS.some((item) => item.key === requested)
      ? requested
      : "dashboard";
  });
  const [meta, setMeta] = useState({});
  const [loading, setLoading] = useState(true);
  const [useModifiedAdmission, setUseModifiedAdmission] = useState(null);
  const activeIndex = Math.max(0, TABS.findIndex((item) => item.key === tab));
  const accent = TAB_COLORS[activeIndex % TAB_COLORS.length];

  useEffect(() => {
    request("get", "/admission-setting")
      .then((data) =>
        setUseModifiedAdmission(Boolean(data.useModifiedFeeForAdmission)),
      )
      .catch(() => setUseModifiedAdmission(null));
  }, []);

  const toggleAdmissionSource = async (checked) => {
    try {
      const data = await request("put", "/admission-setting", {
        data: { useModifiedFeeForAdmission: checked },
      });
      setUseModifiedAdmission(Boolean(data.useModifiedFeeForAdmission));
      toast.success(
        checked
          ? "New admissions will use Modified Fee Management"
          : "New admissions will use Fee Management (New)",
      );
    } catch (error) {
      toast.error(error.message);
    }
  };

  useEffect(() => {
    request("get", "/meta")
      .then(setMeta)
      .catch((error) => toast.error(error.message))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="min-h-screen bg-[rgb(var(--bg))] p-4 sm:p-6">
      <div className="mx-auto max-w-6xl space-y-4">
        <div
          className="rounded-2xl p-4 text-white shadow-sm"
          style={{
            background: `linear-gradient(120deg, ${accent} 0%, #7c3aed 55%, #0ea5e9 100%)`,
          }}
        >
          <h1 className="text-lg font-bold">Modified Fee Management</h1>
          <p className="mt-0.5 text-xs text-white/85">
            Independent fee workspace · session {meta.academicYear || "…"} · records are stored separately from the existing fee system.
          </p>
          {useModifiedAdmission !== null && (
            <label className="mt-2 inline-flex cursor-pointer items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold text-white">
              <input
                type="checkbox"
                className="h-3.5 w-3.5"
                checked={useModifiedAdmission}
                onChange={(event) => toggleAdmissionSource(event.target.checked)}
              />
              Use Modified Fee for new admissions
            </label>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5 rounded-xl border border-[rgb(var(--border))] bg-[rgb(var(--surface))] p-1.5">
          {TABS.map((item, index) => {
            const color = TAB_COLORS[index % TAB_COLORS.length];
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                style={
                  active
                    ? { backgroundColor: color, borderColor: color }
                    : { color }
                }
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[11px] font-bold transition ${
                  active
                    ? "text-white shadow-sm"
                    : "border-transparent hover:bg-[rgb(var(--bg))]"
                }`}
              >
                <span
                  className="inline-block h-2 w-2 rounded-full"
                  style={{ backgroundColor: active ? "#ffffff" : color }}
                />
                {item.label}
              </button>
            );
          })}
        </div>

        <div style={{ "--tab-accent": accent }}>
          {loading ? (
            <p className="text-xs text-[rgb(var(--text-muted))]">Loading fee setup…</p>
          ) : (
            <>
              {tab === "dashboard" && <DashboardTab meta={meta} />}
              {tab === "heads" && <HeadsTab />}
              {tab === "structures" && <StructuresTab meta={meta} />}
              {tab === "assign" && <AssignTab meta={meta} />}
              {tab === "collect" && <CollectTab meta={meta} />}
              {tab === "payment-history" && <PaymentHistoryTab meta={meta} />}
              {tab === "dues-list" && <DuesListTab meta={meta} />}
              {tab === "defaulters" && <DefaultersTab meta={meta} />}
            {tab === "late-fee" && <LateFeeTab meta={meta} />}
            {tab === "discounts" && <DiscountMasterTab meta={meta} />}
              {tab === "transport-master" && <TransportMasterTab />}
              {tab === "transport-assign" && <TransportAssignTab meta={meta} />}
              {tab === "additional-fee" && <AdditionalFeeTab meta={meta} />}
              {tab === "ledger" && <LedgerTab meta={meta} />}
              {tab === "reports" && <ReportsTab meta={meta} />}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
