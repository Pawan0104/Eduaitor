import React, { lazy, useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import { toast } from "react-toastify";
import { BedDouble, Bus, Pencil, Plus, RefreshCw, Search, Trash2, Users } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useAcademicSession } from "../context/AcademicSessionContext";
import { readStoredSession } from "../lib/academicSession";
import { financeHttp } from "../lib/financeApi";
import { feeNewApi, feeNewList } from "../lib/feeNewApi";
import { formatPaise, headLabel, idOf, studentLabel } from "../lib/feeNewUtils";
import {
  classLabel,
  deriveFeeStatus,
  feeLateFeeInfo,
  formatDateDisplay,
  studentMobile,
  studentName,
  todayISO,
} from "../lib/financeHelpers";
import { SUBMODULE_BY_ID } from "../constants/submodules";
import {
  feeNewFieldClass,
  FeeNewButton,
  FeeNewCard,
  FeeNewConfirm,
  FeeNewField,
  FeeNewModal,
  FeeNewPill,
  FeeNewShell,
  FeeNewState,
  FeeNewTable,
} from "../components/FeeNewUI";
const FeeNewOverview = lazy(() => import("../components/FeeNewOverview"));
const FeeNewConfiguration = lazy(() => import("../components/FeeNewConfiguration"));
import {
  COLLECTION_SCREENS,
  CONFIG_SCREENS,
  STUDENT_FEE_SCREENS,
} from "../components/FeeNewConstants";
const FeeNewStudentFees = lazy(() => import("../components/FeeNewStudentFees"));
const FeeNewStudentGroups = lazy(() => import("../components/FeeNewStudentGroups"));
const FeeNewCollection = lazy(() => import("../components/FeeNewCollection"));
const FeeNewReports = lazy(() => import("../components/FeeNewReports"));
const FeeNewAudit = lazy(() => import("../components/FeeNewAudit"));

const TABS = [
  { key: "overview", label: "Overview" },
  { key: "configuration", label: "Configuration" },
  { key: "student-fees", label: "Student Fees" },
  { key: "student-groups", label: "Student Groups" },
  { key: "collection", label: "Collection" },
  { key: "reports", label: "Reports" },
  { key: "audit", label: "Audit Trail" },
];

const SUB_TABS = {
  configuration: CONFIG_SCREENS,
  "student-fees": STUDENT_FEE_SCREENS,
  collection: COLLECTION_SCREENS,
};

const EMPTY_META = {
  categories: [],
  groups: [],
  studentGroups: [],
  studentGroupTypes: [],
  studentGroupSettings: {},
  heads: [],
  structures: [],
  plans: [],
  discountRules: [],
  students: [],
  classes: [],
  paymentModes: [],
  school: {},
};

const APPLIES_TO_OPTIONS = ["All", "New", "Old"];

const EMPTY_HEAD_FORM = {
  name: "",
  categoryId: "",
  appliesTo: "All",
  collectionType: "Recurring",
  isRefundable: false,
  active: true,
};

const COLLECTION_STATUS_TONES = {
  paid: "green",
  upcoming: "slate",
  due: "amber",
  late: "red",
};

const SERVICE_REPORT_SECTIONS = [
  {
    key: "transport_route",
    label: "Transport · Route-wise",
    columns: ["route", "studentCount", "dueCount", "billedPaise", "collectedPaise", "outstandingPaise"],
  },
  {
    key: "transport_bus",
    label: "Transport · Bus-wise",
    columns: ["bus", "studentCount", "dueCount", "billedPaise", "collectedPaise", "outstandingPaise"],
  },
  {
    key: "hostel",
    label: "Hostel-wise",
    columns: ["hostel", "studentCount", "dueCount", "billedPaise", "collectedPaise", "outstandingPaise"],
  },
];

function normaliseMeta(body) {
  const data = body?.data ?? body ?? {};
  const pick = (key) => feeNewList(data[key] ?? body?.[key], []);
  return {
    categories: pick("categories"),
    groups: pick("groups"),
    studentGroups: pick("studentGroups"),
    studentGroupTypes: pick("studentGroupTypes"),
    studentGroupSettings:
      data.studentGroupSettings ?? body?.studentGroupSettings ?? {},
    heads: pick("heads"),
    structures: pick("structures"),
    plans: pick("plans"),
    discountRules: pick("discountRules"),
    students: pick("students"),
    classes: pick("classes"),
    employees: pick("employees"),
    paymentModes: pick("paymentModes"),
    school: data.school ?? body?.school ?? {},
  };
}

const asArray = (value) => (Array.isArray(value) ? value : []);
const numberOrZero = (value) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

function studentClassFrom(student, classes = []) {
  const raw = student?.classId;
  const classDoc =
    raw && typeof raw === "object"
      ? raw
      : classes.find((item) => idOf(item) === idOf(raw));
  return classLabel(classDoc) || classLabel(student) || "—";
}

const approvalText = (status) => {
  const value = String(status || "").toLowerCase();
  if (["verified", "approved", "applied"].includes(value)) return "Approved";
  if (value) return "Pending";
  return "Not required";
};

const approvalTone = (status) => {
  const value = String(status || "").toLowerCase();
  if (["verified", "approved", "applied"].includes(value)) return "green";
  return value ? "amber" : "slate";
};

/**
 * Fee Heads are managed here (instead of relying on the generic Configuration
 * screen) so "Applies to" is a real select whose value is kept in the form and
 * persisted with the head. No new endpoints: the existing fee-new head CRUD is
 * reused.
 */
function FeeHeadsScreen({ meta, refreshMeta }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(EMPTY_HEAD_FORM);
  const [editing, setEditing] = useState(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmRow, setConfirmRow] = useState(null);
  const categories = asArray(meta.categories);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const body = await feeNewApi.listHeads();
      setRows(feeNewList(body, []));
    } catch (error) {
      toast.error(error.message);
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const categoryName = (categoryId) =>
    categories.find((item) => idOf(item) === idOf(categoryId))?.name || "—";

  const openForm = (row) => {
    setForm(
      row
        ? {
            name: row.name || "",
            categoryId: idOf(row.categoryId),
            appliesTo: APPLIES_TO_OPTIONS.includes(row.appliesTo)
              ? row.appliesTo
              : "All",
            collectionType: row.collectionType || "Recurring",
            isRefundable: Boolean(row.isRefundable),
            active: row.active !== false,
          }
        : EMPTY_HEAD_FORM,
    );
    setEditing(row || null);
    setOpen(true);
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!form.name.trim() || !form.categoryId) {
      toast.error("Name and fee category are required");
      return;
    }
    setBusy(true);
    try {
      const payload = {
        name: form.name.trim(),
        categoryId: form.categoryId,
        appliesTo: form.appliesTo,
        collectionType: form.collectionType,
        isRefundable: Boolean(form.isRefundable),
        active: Boolean(form.active),
      };
      if (editing) await feeNewApi.updateHead(idOf(editing), payload);
      else await feeNewApi.createHead(payload);
      toast.success(editing ? "Fee head updated" : "Fee head created");
      setOpen(false);
      await Promise.all([load(), refreshMeta?.()]);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await feeNewApi.deleteHead(idOf(confirmRow));
      toast.success("Fee head deleted");
      setConfirmRow(null);
      await Promise.all([load(), refreshMeta?.()]);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <FeeNewCard
      title="Fee Heads"
      description="Each head records who it applies to. The value is saved on the head and shown in the list below."
      actions={
        <FeeNewButton variant="primary" onClick={() => openForm(null)}>
          <Plus size={14} /> Add Head
        </FeeNewButton>
      }
    >
      <FeeNewTable
        headers={[
          "Head",
          "Fee Category",
          "Applies To",
          "Collection Type",
          "Refundable",
          "Active",
          "Actions",
        ]}
      >
        {rows.map((row) => (
          <tr key={idOf(row)} className="hover:bg-slate-50/60">
            <td className="px-3 py-2.5 font-semibold text-slate-800">{row.name}</td>
            <td className="px-3 py-2.5 text-slate-600">
              {row.categoryName || categoryName(row.categoryId)}
            </td>
            <td className="px-3 py-2.5">{row.appliesTo || "All"}</td>
            <td className="px-3 py-2.5">{row.collectionType || "Recurring"}</td>
            <td className="px-3 py-2.5">{row.isRefundable ? "Yes" : "No"}</td>
            <td className="px-3 py-2.5">
              <FeeNewPill tone={row.active === false ? "slate" : "green"}>
                {row.active === false ? "Inactive" : "Active"}
              </FeeNewPill>
            </td>
            <td className="px-3 py-2.5">
              <div className="flex items-center gap-1">
                <FeeNewButton size="sm" title="Edit" onClick={() => openForm(row)}>
                  <Pencil size={13} />
                </FeeNewButton>
                <FeeNewButton
                  size="sm"
                  variant="danger"
                  title="Delete"
                  onClick={() => setConfirmRow(row)}
                >
                  <Trash2 size={13} />
                </FeeNewButton>
              </div>
            </td>
          </tr>
        ))}
      </FeeNewTable>
      <FeeNewState loading={loading} empty={!loading && rows.length === 0} emptyText="No fee heads yet." />

      <FeeNewModal
        open={open}
        title={editing ? "Edit Fee Head" : "New Fee Head"}
        onClose={() => setOpen(false)}
        width="max-w-2xl"
        footer={
          <>
            <FeeNewButton onClick={() => setOpen(false)}>Cancel</FeeNewButton>
            <FeeNewButton
              type="submit"
              variant="primary"
              form="fee-head-applies-to-form"
              disabled={busy}
            >
              {busy ? "Saving…" : "Save"}
            </FeeNewButton>
          </>
        }
      >
        <form
          id="fee-head-applies-to-form"
          onSubmit={submit}
          className="grid sm:grid-cols-2 gap-3"
        >
          <FeeNewField label="Name" required>
            <input
              className={feeNewFieldClass}
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              placeholder="e.g. Tuition Fee"
            />
          </FeeNewField>
          <FeeNewField label="Fee Category" required>
            <select
              className={feeNewFieldClass}
              value={form.categoryId}
              onChange={(event) => setForm({ ...form, categoryId: event.target.value })}
            >
              <option value="">Select category</option>
              {categories.map((item) => (
                <option key={idOf(item)} value={idOf(item)}>
                  {item.name}
                </option>
              ))}
            </select>
          </FeeNewField>
          <FeeNewField label="Applies To">
            <select
              className={feeNewFieldClass}
              value={form.appliesTo}
              onChange={(event) => setForm({ ...form, appliesTo: event.target.value })}
              aria-label="Applies to"
            >
              {APPLIES_TO_OPTIONS.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </FeeNewField>
          <FeeNewField label="Collection Type">
            <select
              className={feeNewFieldClass}
              value={form.collectionType}
              onChange={(event) =>
                setForm({ ...form, collectionType: event.target.value })
              }
            >
              <option value="Recurring">Recurring</option>
              <option value="One Time">One Time</option>
            </select>
          </FeeNewField>
          <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              className="accent-[#4834b8]"
              checked={form.isRefundable}
              onChange={(event) =>
                setForm({ ...form, isRefundable: event.target.checked })
              }
            />
            Is Refundable
          </label>
          <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              className="accent-[#4834b8]"
              checked={form.active}
              onChange={(event) => setForm({ ...form, active: event.target.checked })}
            />
            Active
          </label>
        </form>
      </FeeNewModal>

      <FeeNewConfirm
        open={Boolean(confirmRow)}
        title="Delete fee head?"
        message={`Delete “${confirmRow?.name || ""}”? This cannot be undone.`}
        confirmLabel="Delete"
        busy={busy}
        onClose={() => setConfirmRow(null)}
        onConfirm={remove}
      />
    </FeeNewCard>
  );
}

const AMOUNT_KEYS = [
  "totalAmountPaise",
  "netPaise",
  "grossPaise",
  "totalPaise",
  "amountPaise",
  "installmentAmountPaise",
];
const OUTSTANDING_KEYS = [
  "outstandingPaise",
  "balancePaise",
  "remainingPaise",
  "netAmountPaise",
];

function amountOfRow(row) {
  for (const key of AMOUNT_KEYS) {
    if (row?.[key] !== undefined && row?.[key] !== null) return numberOrZero(row[key]);
  }
  return 0;
}

function outstandingOfRow(row, fallback) {
  for (const key of OUTSTANDING_KEYS) {
    if (row?.[key] !== undefined && row?.[key] !== null) return numberOrZero(row[key]);
  }
  return fallback;
}

/**
 * Read-only dues register for the collection desk. It uses the same student,
 * due, approval and collection lists as the existing payment form and adds the
 * columns required by the reference layout (dates, totals, late fee, approval,
 * payment/receipt dates and the four collection statuses).
 */
function FeeCollectionRegister({ meta }) {
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [studentId, setStudentId] = useState("");
  const [dues, setDues] = useState([]);
  const [approvals, setApprovals] = useState([]);
  const [collections, setCollections] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");

  const students = asArray(meta.students);
  const classes = asArray(meta.classes);
  const heads = asArray(meta.heads);

  const matches = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return [];
    const digits = term.replace(/\D/g, "");
    return students
      .filter((student) => {
        const text = [
          studentName(student),
          studentMobile(student),
          studentClassFrom(student, classes),
          student?.studentId,
          student?.admissionNumber,
          student?.rollNo,
        ]
          .map((value) => String(value || "").trim().toLowerCase())
          .filter(Boolean)
          .join(" ");
        const mobileDigits = studentMobile(student).replace(/\D/g, "");
        return (
          text.includes(term) ||
          (digits.length >= 3 && mobileDigits.includes(digits))
        );
      })
      .slice(0, 12);
  }, [classes, query, students]);

  const selectedStudent = students.find((item) => idOf(item) === studentId) || null;

  useEffect(() => {
    if (!studentId) return undefined;
    let cancelled = false;
    Promise.allSettled([
      feeNewApi.listDues({ studentId, page: 1, limit: 100 }),
      feeNewApi.listDiscountApprovals({ studentId, limit: 100 }),
      feeNewApi.listCollections({ studentId, page: 1, limit: 100 }),
    ]).then(([duesResult, approvalsResult, collectionsResult]) => {
      if (cancelled) return;
      if (duesResult.status === "fulfilled") setDues(feeNewList(duesResult.value, []));
      else {
        setDues([]);
        setLoadError(duesResult.reason?.message || "Dues could not be loaded");
      }
      setApprovals(
        approvalsResult.status === "fulfilled"
          ? feeNewList(approvalsResult.value, [])
          : [],
      );
      setCollections(
        collectionsResult.status === "fulfilled"
          ? feeNewList(collectionsResult.value, [])
          : [],
      );
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [studentId]);

  const lateFeeConfig = useMemo(() => {
    const settings = meta.settings || meta.feeSettings || meta.config || {};
    const dailyLine = asArray(meta.structures)
      .flatMap((structure) => asArray(structure.lines))
      .find(
        (line) =>
          line?.lateFee?.enabled &&
          String(line.lateFee.frequency || "").toLowerCase() === "daily",
      );
    return {
      lateFeePerDay: settings.lateFeePerDay,
      lateFeePerDayPaise:
        settings.lateFeePerDayPaise ?? dailyLine?.lateFee?.amountPaise,
    };
  }, [meta]);

  const collectionByDue = useMemo(() => {
    const map = new Map();
    collections.forEach((collection) => {
      if (collection?.dueId) map.set(idOf(collection.dueId), collection);
      asArray(collection?.allocations).forEach((allocation) => {
        const key = idOf(allocation?.dueId || allocation?.due);
        if (key) map.set(key, collection);
      });
    });
    return map;
  }, [collections]);

  const approvalByDue = useMemo(() => {
    const map = new Map();
    approvals.forEach((approval) => {
      [approval?.dueId, ...asArray(approval?.dueIds)].filter(Boolean).forEach((id) => {
        map.set(idOf(id), approval);
      });
    });
    return map;
  }, [approvals]);

  const chooseStudent = (student) => {
    setStudentId(idOf(student));
    setQuery("");
    setSearchOpen(false);
    setDues([]);
    setCollections([]);
    setApprovals([]);
    setLoadError("");
    setLoading(true);
  };

  const clearStudent = () => {
    setStudentId("");
    setQuery("");
    setSearchOpen(false);
    setDues([]);
    setCollections([]);
    setApprovals([]);
    setLoadError("");
    setLoading(false);
  };

  return (
    <FeeNewCard
      title="Collection Register · Dues & Status"
      description="Search by student name, mobile number or class. Dates use DD MMM YYYY. Paid rows have no selection checkbox in the Fee Payment panel below."
      actions={
        selectedStudent ? (
          <FeeNewButton size="sm" onClick={clearStudent}>
            Change student
          </FeeNewButton>
        ) : null
      }
    >
      <div className="mb-3 rounded-lg border border-slate-200 bg-slate-50/60 p-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-full max-w-md">
            <div className={`${feeNewFieldClass} flex items-center gap-2`}>
              <Search size={14} className="shrink-0 text-slate-400" />
              <input
                type="text"
                className="min-w-0 flex-1 border-0 bg-transparent p-0 text-xs text-slate-800 outline-none placeholder:text-slate-400"
                placeholder="Search student name, mobile number or class…"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setSearchOpen(true);
                }}
                onFocus={() => setSearchOpen(true)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && matches.length) chooseStudent(matches[0]);
                  if (event.key === "Escape") setSearchOpen(false);
                }}
                aria-label="Search students by name, mobile number or class"
                autoComplete="off"
              />
            </div>
            {searchOpen && query.trim() && (
              <div className="absolute left-0 right-0 top-full z-20 mt-1 max-h-64 overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-lg">
                {matches.length === 0 ? (
                  <p className="px-3 py-2 text-[11px] text-slate-400">
                    No student matches “{query}”.
                  </p>
                ) : (
                  matches.map((student) => (
                    <button
                      key={idOf(student)}
                      type="button"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => chooseStudent(student)}
                      className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs text-slate-700 hover:bg-indigo-50"
                    >
                      <span className="min-w-0">
                        <span className="block font-semibold">{studentName(student)}</span>
                        <span className="block truncate text-[10px] text-slate-500">
                          {[
                            studentClassFrom(student, classes),
                            studentMobile(student),
                            student?.studentId,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
          {selectedStudent && (
            <span className="text-[11px] text-slate-600">
              <span className="font-semibold text-slate-800">
                {studentName(selectedStudent)}
              </span>{" "}
              · {studentClassFrom(selectedStudent, classes)} ·{" "}
              {studentMobile(selectedStudent) || "—"}
            </span>
          )}
        </div>
      </div>

      {loadError && (
        <p className="mb-2 text-[11px] font-semibold text-rose-600">{loadError}</p>
      )}

      <FeeNewTable
        minWidth="min-w-[1180px]"
        ariaLabel="Fee collection dues register"
        headers={[
          "Sr. No.",
          "Student",
          "Class",
          "Fee Head",
          "Due Date",
          "Total Amount",
          "Outstanding",
          "Late Fee",
          "Approval",
          "Payment Date",
          "Receipt Date",
          "Status",
        ]}
      >
        {dues.map((due, index) => {
          const key = idOf(due) || `due-${index}`;
          const amountPaise = amountOfRow(due);
          const outstandingPaise = outstandingOfRow(due, amountPaise);
          const status = deriveFeeStatus(
            { ...due, outstandingPaise },
            todayISO(),
          );
          const collection = collectionByDue.get(key);
          const approval = approvalByDue.get(key);
          const customDiscount =
            due?.discount?.isCustom ||
            String(due?.discountType || "").toLowerCase() === "custom" ||
            String(due?.discount?.label || "")
              .toLowerCase()
              .includes("custom");
          const approvalStatus = approval
            ? approval.status
            : customDiscount
              ? "pending"
              : "";
          const paymentDate =
            due?.paymentDate || due?.paidAt || collection?.paymentDate || collection?.date;
          const receiptDate =
            due?.receiptDate ||
            due?.receipt?.createdAt ||
            collection?.receiptDate ||
            collection?.createdAt;
          const late = feeLateFeeInfo(
            { ...due, lateFeePaise: numberOrZero(due?.lateFeePaise) },
            lateFeeConfig,
            todayISO(),
          );
          const student = students.find(
            (item) => idOf(item) === idOf(due?.studentId),
          ) || selectedStudent;

          return (
            <tr key={key} className="hover:bg-slate-50/60">
              <td className="px-3 py-2.5 text-slate-500">{index + 1}</td>
              <td className="px-3 py-2.5 font-semibold text-slate-800">
                {student ? studentName(student) : studentLabel(due?.studentId)}
              </td>
              <td className="px-3 py-2.5 text-slate-600">
                {student ? studentClassFrom(student, classes) : "—"}
              </td>
              <td className="px-3 py-2.5">
                {headLabel(heads, due, due?.label || due?.name || "Fee due")}
              </td>
              <td className="px-3 py-2.5 whitespace-nowrap">
                {formatDateDisplay(due?.dueDate || due?.due_on)}
              </td>
              <td className="px-3 py-2.5 text-right font-semibold">
                {formatPaise(amountPaise)}
              </td>
              <td className="px-3 py-2.5 text-right font-semibold">
                {formatPaise(outstandingPaise)}
              </td>
              <td className="px-3 py-2.5">
                {late.configured ? (
                  <div>
                    <div className="font-semibold text-slate-800">
                      {formatPaise(late.postedPaise || late.amountPaise)}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      {formatPaise(late.perDayPaise)}/day
                      {late.days ? ` × ${late.days} day(s)` : ""}
                    </div>
                  </div>
                ) : (
                  <span className="text-[10px] font-semibold text-amber-600">
                    Late fee: configure per-day amount
                  </span>
                )}
              </td>
              <td className="px-3 py-2.5">
                <FeeNewPill tone={approvalTone(approvalStatus)}>
                  {approvalText(approvalStatus)}
                </FeeNewPill>
              </td>
              <td className="px-3 py-2.5 whitespace-nowrap">
                {paymentDate ? formatDateDisplay(paymentDate) : "—"}
              </td>
              <td className="px-3 py-2.5 whitespace-nowrap">
                {receiptDate ? (
                  formatDateDisplay(receiptDate)
                ) : paymentDate ? (
                  <div>
                    {formatDateDisplay(paymentDate)}
                    <div className="text-[10px] text-slate-400">from payment date</div>
                  </div>
                ) : (
                  "—"
                )}
              </td>
              <td className="px-3 py-2.5">
                <FeeNewPill tone={COLLECTION_STATUS_TONES[status] || "slate"}>
                  {status}
                </FeeNewPill>
              </td>
            </tr>
          );
        })}
      </FeeNewTable>
      <FeeNewState
        loading={loading}
        empty={!loading && Boolean(studentId) && dues.length === 0}
        emptyText="No dues found for this student."
      />
      <FeeNewState
        loading={false}
        empty={!studentId}
        emptyText="Select a student to view their fee collection dues."
      />
    </FeeNewCard>
  );
}

function serviceReportCell(row, key) {
  const value = row?.[key];
  if (value === undefined || value === null || value === "") return "—";
  if (/Paise$/i.test(key)) return formatPaise(value);
  if (/date/i.test(key)) return formatDateDisplay(value);
  if (typeof value === "object") return value.name || value.label || idOf(value);
  return String(value);
}

/**
 * Route-wise / bus-wise / hostel-wise fee reports use the existing fee report
 * endpoint; when the endpoint has no rows each section names itself clearly.
 */
function TransportHostelFeeReports() {
  const [sectionKey, setSectionKey] = useState(SERVICE_REPORT_SECTIONS[0].key);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const section =
    SERVICE_REPORT_SECTIONS.find((item) => item.key === sectionKey) ||
    SERVICE_REPORT_SECTIONS[0];

  useEffect(() => {
    let cancelled = false;
    feeNewApi
      .listReports({ type: section.key, page: 1, limit: 50 })
      .then((body) => {
        if (!cancelled) setRows(feeNewList(body, []));
      })
      .catch(() => {
        if (!cancelled) setRows([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [section.key]);

  const columns = useMemo(() => {
    const available = section.columns.filter((key) =>
      rows.some((row) => row?.[key] !== undefined),
    );
    const extras = rows.length
      ? Object.keys(rows[0] || {})
          .filter(
            (key) =>
              !available.includes(key) &&
              !["_id", "id", "__v", "studentId", "classId"].includes(key),
          )
          .slice(0, 4)
      : [];
    return [...available, ...extras].slice(0, 10);
  }, [rows, section.columns]);

  return (
    <FeeNewCard
      title="Transport & Hostel Fee Reports"
      description="Route-wise and bus-wise transport collections, plus hostel-wise fee summaries, from the existing fee report data."
    >
      <div className="mb-3 flex flex-wrap gap-1.5">
        {SERVICE_REPORT_SECTIONS.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => {
              if (item.key === sectionKey) return;
              setRows([]);
              setLoading(true);
              setSectionKey(item.key);
            }}
            className={`rounded-full px-3 py-1.5 text-[11px] font-semibold cursor-pointer transition ${
              sectionKey === item.key
                ? "bg-[#4834b8] text-white"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>
      {columns.length > 0 && rows.length > 0 && (
        <FeeNewTable headers={columns} minWidth="min-w-[760px]">
          {rows.map((row, index) => (
            <tr key={idOf(row) || index} className="hover:bg-slate-50/60">
              {columns.map((key) => (
                <td key={key} className="px-3 py-2.5">
                  {serviceReportCell(row, key)}
                </td>
              ))}
            </tr>
          ))}
        </FeeNewTable>
      )}
      <FeeNewState
        loading={loading}
        empty={!loading && rows.length === 0}
        emptyText={`No ${section.label} fee report data available.`}
      />
    </FeeNewCard>
  );
}

/** Exposes the existing fee-new transport/hostel enrollment records. */
function FeeServiceEnrollments({ meta, onStudentGroups }) {
  const [rows, setRows] = useState([]);
  const [filter, setFilter] = useState("all");
  const [loading, setLoading] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [deleteRow, setDeleteRow] = useState(null);
  const emptyForm = {
    studentId: "",
    type: "transport",
    route: "",
    bus: "",
    hostel: "",
    roomType: "",
    messPlan: "",
    pickupPoint: "",
    startDate: todayISO(),
    endDate: "",
    referenceNo: "",
    active: true,
  };
  const [form, setForm] = useState(emptyForm);
  const students = asArray(meta.students);
  const classes = asArray(meta.classes);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await financeHttp.get("/fee-new/enrollments", {
        params: { limit: 100 },
      });
      const data = response?.data?.data ?? response?.data;
      setRows(Array.isArray(data) ? data : []);
    } catch {
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const visibleRows = rows.filter((row) => {
    const type = String(row?.type || "").toLowerCase();
    return filter === "all" || type === filter;
  });

  const setField = (key, value) => setForm((prev) => ({ ...prev, [key]: value }));

  const openCreate = () => {
    setEditing(null);
    setForm({ ...emptyForm, studentId: idOf(students[0]) || "" });
    setFormOpen(true);
  };

  const openEdit = (row) => {
    setEditing(row);
    setForm({
      studentId: idOf(row.studentId),
      type: row.type || "transport",
      route: row.route || "",
      bus: row.bus || "",
      hostel: row.hostel || "",
      roomType: row.roomType || "",
      messPlan: row.messPlan || "",
      pickupPoint: row.pickupPoint || "",
      startDate: row.startDate ? String(row.startDate).slice(0, 10) : "",
      endDate: row.endDate ? String(row.endDate).slice(0, 10) : "",
      referenceNo: row.referenceNo || "",
      active: row.active !== false,
    });
    setFormOpen(true);
  };

  const save = async (event) => {
    event.preventDefault();
    if (!form.studentId) return toast.error("Select a student");
    if (!form.startDate) return toast.error("Start date is required");
    setSaving(true);
    try {
      if (editing) {
        await financeHttp.put(`/fee-new/enrollments/${idOf(editing)}`, form);
      } else {
        await financeHttp.post("/fee-new/enrollments", form);
      }
      toast.success(editing ? "Enrollment updated" : "Enrollment created");
      setFormOpen(false);
      await load();
    } catch (error) {
      toast.error(
        error?.response?.data?.message ||
          error.message ||
          "Failed to save enrollment",
      );
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!deleteRow) return;
    try {
      await financeHttp.delete(`/fee-new/enrollments/${idOf(deleteRow)}`);
      toast.success("Enrollment deleted");
      setDeleteRow(null);
      await load();
    } catch (error) {
      toast.error(
        error?.response?.data?.message || "Failed to delete enrollment",
      );
    }
  };

  return (
    <FeeNewCard
      title="Transport / Hostel Enrollment Fee Management"
      description="Enrollment records used to decide transport and hostel fee heads. These are maintained by the existing fee APIs and Student Groups, not duplicated here."
      actions={
        <>
          <FeeNewButton size="sm" onClick={load}>
            <RefreshCw size={13} /> Refresh
          </FeeNewButton>
          <FeeNewButton size="sm" variant="primary" onClick={openCreate}>
            <Plus size={13} /> New Enrollment
          </FeeNewButton>
          <FeeNewButton size="sm" variant="primary" onClick={onStudentGroups}>
            <Users size={13} /> Student Groups
          </FeeNewButton>
        </>
      }
    >
      <div className="mb-3 flex flex-wrap gap-1.5">
        {[
          { key: "all", label: "All enrollments" },
          { key: "transport", label: "Transport" },
          { key: "hostel", label: "Hostel" },
        ].map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setFilter(item.key)}
            className={`rounded-full px-3 py-1.5 text-[11px] font-semibold cursor-pointer transition ${
              filter === item.key
                ? "bg-[#4834b8] text-white"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>
      <FeeNewTable
        headers={[
          "Service",
          "Student",
          "Class",
          "Route / Bus / Hostel",
          "Start Date",
          "End Date",
          "Status",
          "Reference",
          "Actions",
        ]}
      >
        {visibleRows.map((row, index) => {
          const student = students.find(
            (item) => idOf(item) === idOf(row?.studentId),
          );
          const type = String(row?.type || "").toLowerCase();
          const detail =
            type === "transport"
              ? [row?.route, row?.bus].filter(Boolean).join(" · ")
              : [row?.hostel, row?.roomType].filter(Boolean).join(" · ");
          const active = row?.active !== false;
          return (
            <tr key={idOf(row) || index} className="hover:bg-slate-50/60">
              <td className="px-3 py-2.5 font-semibold capitalize">
                {type || "—"}
              </td>
              <td className="px-3 py-2.5">
                {student ? studentName(student) : studentLabel(row?.studentId)}
              </td>
              <td className="px-3 py-2.5">
                {student ? studentClassFrom(student, classes) : "—"}
              </td>
              <td className="px-3 py-2.5">{detail || "—"}</td>
              <td className="px-3 py-2.5 whitespace-nowrap">
                {formatDateDisplay(row?.startDate)}
              </td>
              <td className="px-3 py-2.5 whitespace-nowrap">
                {formatDateDisplay(row?.endDate)}
              </td>
              <td className="px-3 py-2.5">
                <FeeNewPill tone={active ? "green" : "slate"}>
                  {active ? "Active" : "Inactive"}
                </FeeNewPill>
              </td>
              <td className="px-3 py-2.5 text-slate-500">
                {row?.referenceNo || "—"}
              </td>
              <td className="px-3 py-2.5">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => openEdit(row)}
                    className="p-1.5 rounded border border-slate-200 bg-white text-slate-600 hover:bg-indigo-50 hover:text-[#4834b8] cursor-pointer"
                    title="Edit enrollment"
                  >
                    <Pencil size={12} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteRow(row)}
                    className="p-1.5 rounded border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 cursor-pointer"
                    title="Delete enrollment"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </td>
            </tr>
          );
        })}
      </FeeNewTable>
      <FeeNewState
        loading={loading}
        empty={!loading && visibleRows.length === 0}
        emptyText="No transport / hostel enrollment fee records available."
      />

      <FeeNewModal
        open={formOpen}
        title={editing ? "Edit Enrollment" : "New Enrollment"}
        onClose={() => setFormOpen(false)}
        footer={
          <>
            <FeeNewButton onClick={() => setFormOpen(false)}>Cancel</FeeNewButton>
            <FeeNewButton
              type="submit"
              variant="primary"
              form="fee-enrollment-form"
              disabled={saving}
            >
              {saving ? "Saving…" : editing ? "Update Enrollment" : "Create Enrollment"}
            </FeeNewButton>
          </>
        }
      >
        <form id="fee-enrollment-form" onSubmit={save} className="space-y-3">
          <div className="grid sm:grid-cols-2 gap-3">
            <FeeNewField label="Student *">
              <select
                className={feeNewFieldClass}
                value={form.studentId}
                onChange={(e) => setField("studentId", e.target.value)}
                disabled={Boolean(editing)}
              >
                <option value="">Select student</option>
                {students.map((s) => (
                  <option key={idOf(s)} value={idOf(s)}>
                    {studentLabel(s)}
                  </option>
                ))}
              </select>
            </FeeNewField>
            <FeeNewField label="Service Type *">
              <select
                className={feeNewFieldClass}
                value={form.type}
                onChange={(e) => setField("type", e.target.value)}
              >
                <option value="transport">Transport</option>
                <option value="hostel">Hostel</option>
              </select>
            </FeeNewField>

            {form.type === "transport" ? (
              <>
                <FeeNewField label="Route">
                  <input className={feeNewFieldClass} value={form.route} onChange={(e) => setField("route", e.target.value)} />
                </FeeNewField>
                <FeeNewField label="Bus">
                  <input className={feeNewFieldClass} value={form.bus} onChange={(e) => setField("bus", e.target.value)} />
                </FeeNewField>
                <FeeNewField label="Pickup point">
                  <input className={feeNewFieldClass} value={form.pickupPoint} onChange={(e) => setField("pickupPoint", e.target.value)} />
                </FeeNewField>
              </>
            ) : (
              <>
                <FeeNewField label="Hostel">
                  <input className={feeNewFieldClass} value={form.hostel} onChange={(e) => setField("hostel", e.target.value)} />
                </FeeNewField>
                <FeeNewField label="Room type">
                  <input className={feeNewFieldClass} value={form.roomType} onChange={(e) => setField("roomType", e.target.value)} />
                </FeeNewField>
                <FeeNewField label="Mess plan">
                  <input className={feeNewFieldClass} value={form.messPlan} onChange={(e) => setField("messPlan", e.target.value)} />
                </FeeNewField>
              </>
            )}

            <FeeNewField label="Start date *">
              <input type="date" className={feeNewFieldClass} value={form.startDate} onChange={(e) => setField("startDate", e.target.value)} />
            </FeeNewField>
            <FeeNewField label="End date">
              <input type="date" className={feeNewFieldClass} value={form.endDate} onChange={(e) => setField("endDate", e.target.value)} />
            </FeeNewField>
            <FeeNewField label="Reference no">
              <input className={feeNewFieldClass} value={form.referenceNo} onChange={(e) => setField("referenceNo", e.target.value)} />
            </FeeNewField>
            <FeeNewField label="Status">
              <select
                className={feeNewFieldClass}
                value={form.active ? "active" : "inactive"}
                onChange={(e) => setField("active", e.target.value === "active")}
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </FeeNewField>
          </div>
        </form>
      </FeeNewModal>

      <FeeNewConfirm
        open={Boolean(deleteRow)}
        title="Delete enrollment"
        message={`Delete this ${deleteRow?.type || ""} enrollment? This cannot be undone.`}
        onClose={() => setDeleteRow(null)}
        onConfirm={remove}
        confirmLabel="Delete Enrollment"
      />
    </FeeNewCard>
  );
}

export default function FeeManagementNew() {
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const focus =
    location.pathname.includes("fee-management-new") ||
    location.pathname.includes("/fee-management");
  const { user } = useAuth();
  const sessionContext = useAcademicSession();
  const [meta, setMeta] = useState(EMPTY_META);
  const [metaLoading, setMetaLoading] = useState(true);

  const activeTab = TABS.some((tab) => tab.key === searchParams.get("tab"))
    ? searchParams.get("tab")
    : "overview";
  const subTabs = SUB_TABS[activeTab] || [];
  const activeScreen = subTabs.some((item) => item.key === searchParams.get("screen"))
    ? searchParams.get("screen")
    : subTabs[0]?.key || "";

  const loadMeta = useCallback(async (notify = false) => {
    setMetaLoading(true);
    try {
      const body = await feeNewApi.getMeta();
      setMeta(normaliseMeta(body));
    } catch (error) {
      if (notify) toast.error(error.message);
      setMeta(EMPTY_META);
    } finally {
      setMetaLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMeta();
  }, [loadMeta]);

  // Background refresh: update dropdown data without toggling the full-page
  // loading state, which used to unmount the open screen (and reset unsaved
  // checkbox selections in Student Groups).
  const refreshMeta = useCallback(async () => {
    try {
      const body = await feeNewApi.getMeta();
      setMeta(normaliseMeta(body));
    } catch {
      // Keep the current meta when a silent refresh fails.
    }
  }, []);

  const session =
    sessionContext?.selectedName ||
    sessionContext?.activeName ||
    readStoredSession() ||
    "";

  const permissions = useMemo(() => {
    const explicit = Array.isArray(user?.submodulePermissions)
      ? user.submodulePermissions
      : [];
    return explicit
      .filter((id) => String(id).startsWith("finance."))
      .map((id) => SUBMODULE_BY_ID[id]?.label || id);
  }, [user]);

  const changeTab = (tab, screen = null) => {
    const next = new URLSearchParams(searchParams);
    next.set("tab", tab);
    const screens = SUB_TABS[tab] || [];
    if (screen && screens.some((item) => item.key === screen)) {
      next.set("screen", screen);
    } else if (screens.length) {
      next.set("screen", screens[0].key);
    } else {
      next.delete("screen");
    }
    setSearchParams(next);
  };

  const changeScreen = (screen) => {
    const next = new URLSearchParams(searchParams);
    next.set("tab", activeTab);
    next.set("screen", screen);
    setSearchParams(next);
  };

  const screenLabel = subTabs.find((item) => item.key === activeScreen)?.label;
  const tabLabel = TABS.find((tab) => tab.key === activeTab)?.label || "Overview";
  const title = screenLabel ? `${tabLabel} · ${screenLabel}` : tabLabel;
  const description =
    activeTab === "overview"
      ? "A clean workspace for fee configuration, assignment, dues, collection, reporting and audit."
      : "Changes are saved directly through the fee-new API. All money fields are stored in paise.";

  const renderScreen = () => {
    if (metaLoading) {
      return <FeeNewState loading empty={false} />;
    }
    switch (activeTab) {
      case "configuration":
        if (activeScreen === "heads") {
          return (
            <FeeHeadsScreen meta={meta} refreshMeta={refreshMeta} />
          );
        }
        if (activeScreen === "enrollments") {
          return (
            <FeeServiceEnrollments
              meta={meta}
              onStudentGroups={() => changeTab("student-groups")}
            />
          );
        }
        return (
          <FeeNewConfiguration
            screen={activeScreen}
            meta={meta}
            session={session}
            refreshMeta={refreshMeta}
          />
        );
      case "student-fees":
        return <FeeNewStudentFees screen={activeScreen} meta={meta} session={session} />;
      case "student-groups":
        return (
          <FeeNewStudentGroups
            meta={meta}
            session={session}
            refreshMeta={refreshMeta}
          />
        );
      case "collection":
        return (
          <div className="space-y-3">
            {activeScreen === "collect" && <FeeCollectionRegister meta={meta} />}
            <FeeNewCollection
              screen={activeScreen}
              meta={meta}
              session={session}
              onCollected={refreshMeta}
            />
          </div>
        );
      case "reports":
        return (
          <div className="space-y-3">
            <TransportHostelFeeReports />
            <FeeNewReports meta={meta} />
          </div>
        );
      case "audit":
        return <FeeNewAudit />;
      case "overview":
      default:
        return (
          <FeeNewOverview
            meta={meta}
            session={session}
            onNavigate={(tab, screen) => {
              const next = new URLSearchParams();
              next.set("tab", tab);
              if (screen) next.set("screen", screen);
              setSearchParams(next);
            }}
          />
        );
    }
  };

  return (
    <FeeNewShell
      active={activeTab}
      tabs={TABS}
      onTab={changeTab}
      subTabs={subTabs}
      subActive={activeScreen}
      onSubTab={changeScreen}
      title={title}
      description={description}
      session={session === "all" ? sessionContext?.activeName || "" : session}
      permissions={permissions}
      focus={focus}
      actions={
        <>
          <FeeNewButton size="sm" onClick={() => changeTab("student-groups")}>
            <Users size={13} /> Student Groups
          </FeeNewButton>
          <FeeNewButton size="sm" onClick={() => changeTab("configuration", "enrollments")}>
            <BedDouble size={13} /> Transport / Hostel Fee
          </FeeNewButton>
          <FeeNewButton size="sm" onClick={() => changeTab("configuration", "enrollments")}>
            <Bus size={13} /> Enrollments
          </FeeNewButton>
          <FeeNewButton size="sm" onClick={() => loadMeta(true)}>
            <RefreshCw size={13} /> Refresh master data
          </FeeNewButton>
        </>
      }
    >
      <React.Suspense fallback={<FeeNewState loading empty={false} />}>
        {renderScreen()}
      </React.Suspense>
    </FeeNewShell>
  );
}
