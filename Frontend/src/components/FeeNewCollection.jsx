import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "react-toastify";
import { Ban, ChevronDown, Download, Eye, Plus, RotateCcw, Search, Trash2, X } from "lucide-react";
import { feeNewApi } from "../lib/feeNewApi";
import { useFeeNewList, useFeeNewPagedList } from "../lib/feeNewHooks";
import {
  feeNewFieldClass,
  FeeNewButton,
  FeeNewCard,
  FeeNewConfirm,
  FeeNewField,
  FeeNewModal,
  FeeNewPager,
  FeeNewPill,
  FeeNewState,
  FeeNewTable,
} from "./FeeNewUI";
import {
  findById,
  formatPaise,
  headLabel,
  idOf,
  newIdempotencyKey,
  paiseToRupees,
  rupeesToPaise,
  statusTone,
  studentLabel,
} from "../lib/feeNewUtils";
import { todayISO } from "../lib/financeHelpers";
import {
  feePaymentModeLabel,
  normalizeFeePaymentModes,
  paymentModeRequiresUtr,
} from "../lib/feePaymentModes";

export const COLLECTION_SCREENS = [
  { key: "collect", label: "Fee Payment" },
  { key: "payments", label: "Payment History" },
  { key: "receipts", label: "Receipts" },
  { key: "refunds", label: "Refunds & Reversals" },
];

const dateKey = (value) => (value ? String(value).slice(0, 10) : "");

function formatDateOnly(value) {
  if (!value) return "—";
  // Date-only strings are already calendar dates; formatting them through a
  // Date object can shift the day in timezones behind UTC.
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value)) {
    const [year, month, day] = value.slice(0, 10).split("-");
    return `${day}/${month}/${year}`;
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);
}

/** dd/mm/yyyy comparison key that avoids native Date timezone surprises. */
const dayKey = (value) => {
  const formatted = formatDateOnly(value);
  if (formatted === "—") return "";
  const [day, month, year] = formatted.split("/");
  return `${year}-${month}-${day}`;
};

/**
 * Collection status uses the fee period, not a raw ISO timestamp:
 * before the period starts = upcoming, from the 1st until the last date = due,
 * after the last date = late, and any settled balance = paid.
 */
function collectionDueStatus(due, referenceDate = new Date()) {
  if (String(due?.status || "").toLowerCase() === "paid") return "paid";
  if (outstandingOf(due) <= 0) return "paid";
  const lastDate = dayKey(due?.dueDate || due?.due_on);
  if (!lastDate) return "due";
  const periodStart = `${lastDate.slice(0, 8)}01`;
  const today = dayKey(referenceDate) || dayKey(new Date());
  if (today < periodStart) return "upcoming";
  if (today <= lastDate) return "due";
  return "late";
}

const COLLECTION_STATUS_TONES = {
  paid: "green",
  upcoming: "slate",
  due: "amber",
  late: "red",
};

const APPROVAL_STATUS_LABELS = {
  pending_approval: "Pending approval",
  pending_verification: "Pending verification",
  verified: "Verified",
  applied: "Applied",
  rejected: "Rejected",
};

const APPROVAL_STATUS_TONES = {
  pending_approval: "amber",
  pending_verification: "amber",
  verified: "green",
  applied: "green",
  rejected: "red",
};

const approvalStatusLabel = (status) =>
  APPROVAL_STATUS_LABELS[String(status || "")] || String(status || "—");

const approvalStatusTone = (status) =>
  APPROVAL_STATUS_TONES[String(status || "")] || "slate";

const clampPaise = (value, max) => {
  const safe = Number.isFinite(value) ? value : 0;
  return Math.min(Math.max(safe, 0), Math.max(0, max));
};

/** Proportionally split a rupee discount across the selected dues. */
function splitDiscountPaise(totalPaise, rows) {
  const total = paiseAmount(totalPaise);
  if (total <= 0) return new Map();
  const weighted = rows
    .map((row) => ({ id: row.id, paise: paiseAmount(row.paise) }))
    .filter((row) => row.id && row.paise > 0);
  const weight = weighted.reduce((sum, row) => sum + row.paise, 0);
  if (weight <= 0) return new Map();

  let remaining = total;
  const result = new Map();
  weighted.forEach((row, index) => {
    const share =
      index === weighted.length - 1
        ? remaining
        : Math.floor((total * row.paise) / weight);
    result.set(row.id, share);
    remaining -= share;
  });
  return result;
}

const studentClassName = (student, classes = []) => {
  const raw = student?.classId;
  const classDoc =
    raw && typeof raw === "object"
      ? raw
      : findById(classes, raw);
  return String(classDoc?.name || student?.className || "").trim();
};

const studentSectionName = (student) => {
  const raw = student?.sectionId;
  const sectionDoc = raw && typeof raw === "object" ? raw : null;
  return String(sectionDoc?.name || student?.sectionName || "").trim();
};

const studentMobiles = (student) =>
  [
    student?.mobile,
    student?.phone,
    student?.fatherMobile,
    student?.motherMobile,
    student?.guardianMobile,
    student?.parentCredentials?.username,
  ]
    .map((value) => String(value || "").trim())
    .filter(Boolean);

const studentSearchText = (student, classes = []) =>
  [
    studentLabel(student),
    student?.studentId,
    student?.rollNo,
    studentClassName(student, classes),
    studentSectionName(student),
    ...studentMobiles(student),
  ]
    .map((value) => String(value || "").trim())
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

const studentSearchDigits = (student) =>
  [
    student?.studentId,
    student?.rollNo,
    ...studentMobiles(student),
  ]
    .map((value) => String(value || ""))
    .join("")
    .replace(/\D/g, "");

const studentOptionLabel = (student, classes = []) =>
  [
    studentLabel(student),
    studentClassName(student, classes),
    student?.studentId || student?.rollNo,
  ]
    .filter(Boolean)
    .join(" · ");

/**
 * Searchable student picker used by the fee desk. It replaces the old long
 * select box so students can be found by name, mobile, class, section, roll
 * number or admission number.
 */
function StudentSearchSelect({
  students = [],
  classes = [],
  value,
  onChange,
  placeholder = "Type name, mobile, class or roll number…",
  allowAll = false,
}) {
  const wrapperRef = useRef(null);
  const inputRef = useRef(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);

  const selected = useMemo(
    () => findById(students, value),
    [students, value],
  );

  useEffect(() => {
    setQuery(selected ? studentOptionLabel(selected, classes) : "");
  }, [selected, classes]);

  const options = useMemo(() => {
    const term = query.trim().toLowerCase();
    const digits = term.replace(/\D/g, "");
    const matches = !term
      ? students
      : students.filter((student) => {
          const text = studentSearchText(student, classes);
          return (
            text.includes(term) ||
            (digits.length >= 3 && studentSearchDigits(student).includes(digits))
          );
        });
    const rows = matches.slice(0, 80).map((student) => ({
      id: idOf(student),
      student,
    }));
    return allowAll ? [{ id: "", all: true }, ...rows] : rows;
  }, [allowAll, classes, query, students]);

  useEffect(() => {
    setHighlight(0);
  }, [query]);

  useEffect(() => {
    if (!open) return undefined;
    const handleOutside = (event) => {
      if (wrapperRef.current?.contains(event.target)) return;
      setOpen(false);
      setQuery(selected ? studentOptionLabel(selected, classes) : "");
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [classes, open, selected]);

  const choose = (option) => {
    onChange(option.id || "");
    setQuery(option.all ? "" : studentOptionLabel(option.student, classes));
    setOpen(false);
    setHighlight(0);
  };

  const handleKeyDown = (event) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setOpen(true);
      setHighlight((current) => Math.min(current + 1, options.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setHighlight((current) => Math.max(current - 1, 0));
    } else if (event.key === "Enter" && open && options[highlight]) {
      event.preventDefault();
      choose(options[highlight]);
    } else if (event.key === "Escape") {
      setOpen(false);
      setQuery(selected ? studentOptionLabel(selected, classes) : "");
    }
  };

  return (
    <div ref={wrapperRef} className="relative w-auto min-w-[260px]">
      <div className={`${feeNewFieldClass} flex items-center gap-2 pr-2`}>
        <Search size={13} className="shrink-0 text-slate-400" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          placeholder={placeholder}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
          }}
          onFocus={(event) => {
            setOpen(true);
            event.target.select();
          }}
          onKeyDown={handleKeyDown}
          className="min-w-0 flex-1 border-0 bg-transparent p-0 text-xs text-slate-800 outline-none placeholder:text-slate-400"
          autoComplete="off"
        />
        {value && (
          <button
            type="button"
            title="Clear student"
            onClick={() => {
              onChange("");
              setQuery("");
              setOpen(false);
              inputRef.current?.focus();
            }}
            className="rounded p-0.5 text-slate-400 hover:text-rose-600"
          >
            <X size={13} />
          </button>
        )}
        <button
          type="button"
          title="Show students"
          onClick={() => {
            setOpen((current) => !current);
            inputRef.current?.focus();
          }}
          className="rounded p-0.5 text-slate-400 hover:text-slate-700"
        >
          <ChevronDown size={13} />
        </button>
      </div>

      {open && (
        <div className="absolute left-0 top-full z-30 mt-1 max-h-72 w-full min-w-[320px] overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-xl">
          {options.length === 0 ? (
            <p className="px-3 py-3 text-[11px] text-slate-500">
              No student matches “{query}”.
            </p>
          ) : (
            options.map((option, index) => (
              <button
                key={option.all ? "all" : option.id}
                type="button"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(option)}
                className={`flex w-full items-start justify-between gap-3 px-3 py-2 text-left transition ${
                  index === highlight ? "bg-indigo-50" : "hover:bg-slate-50"
                }`}
              >
                <span className="min-w-0">
                  <span className="block text-xs font-semibold text-slate-800">
                    {option.all
                      ? "All students"
                      : studentLabel(option.student)}
                  </span>
                  {!option.all && (
                    <span className="block truncate text-[10px] text-slate-500">
                      {[
                        studentClassName(option.student, classes),
                        studentSectionName(option.student),
                        studentMobiles(option.student)[0],
                        option.student.studentId,
                      ]
                        .filter(Boolean)
                        .join(" · ") || "—"}
                    </span>
                  )}
                </span>
                {!option.all && idOf(option.student) === value && (
                  <span className="mt-0.5 text-[10px] font-bold text-[#4834b8]">
                    Selected
                  </span>
                )}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

/** Reference-style student finder used by the fee collection desk. */
function StudentSearchModal({ open, students = [], classes = [], onClose, onSelect }) {
  const [filters, setFilters] = useState({
    admNo: "",
    studentName: "",
    fatherName: "",
    fatherMobile: "",
    motherName: "",
    motherMobile: "",
  });

  const setFilter = (key, value) =>
    setFilters((current) => ({ ...current, [key]: value }));

  const rows = useMemo(() => {
    const terms = Object.entries(filters)
      .map(([key, value]) => [key, String(value || "").trim().toLowerCase()])
      .filter(([, value]) => value);
    if (!terms.length) return students.slice(0, 100);
    return students
      .filter((student) => {
        const fields = {
          admNo: String(student?.studentId || "").toLowerCase(),
          studentName: studentLabel(student).toLowerCase(),
          fatherName: String(student?.fatherName || "").toLowerCase(),
          fatherMobile: String(student?.fatherMobile || "").toLowerCase(),
          motherName: String(student?.motherName || "").toLowerCase(),
          motherMobile: String(student?.motherMobile || "").toLowerCase(),
        };
        return terms.every(([key, value]) => fields[key]?.includes(value));
      })
      .slice(0, 100);
  }, [filters, students]);

  return (
    <FeeNewModal
      open={open}
      title="Select student by search"
      description="Search by admission number, student, parent name or mobile."
      onClose={onClose}
      width="max-w-5xl"
      footer={<FeeNewButton onClick={onClose}>Close</FeeNewButton>}
    >
      <div className="grid sm:grid-cols-3 gap-3 mb-4">
        <FeeNewField label="Adm No.">
          <input className={feeNewFieldClass} value={filters.admNo} onChange={(e) => setFilter("admNo", e.target.value)} />
        </FeeNewField>
        <FeeNewField label="Student name">
          <input className={feeNewFieldClass} value={filters.studentName} onChange={(e) => setFilter("studentName", e.target.value)} />
        </FeeNewField>
        <FeeNewField label="Father name">
          <input className={feeNewFieldClass} value={filters.fatherName} onChange={(e) => setFilter("fatherName", e.target.value)} />
        </FeeNewField>
        <FeeNewField label="Father mobile">
          <input className={feeNewFieldClass} value={filters.fatherMobile} onChange={(e) => setFilter("fatherMobile", e.target.value)} />
        </FeeNewField>
        <FeeNewField label="Mother name">
          <input className={feeNewFieldClass} value={filters.motherName} onChange={(e) => setFilter("motherName", e.target.value)} />
        </FeeNewField>
        <FeeNewField label="Mother mobile">
          <input className={feeNewFieldClass} value={filters.motherMobile} onChange={(e) => setFilter("motherMobile", e.target.value)} />
        </FeeNewField>
      </div>
      <FeeNewTable
        headers={["Adm.No", "Roll No.", "Class", "Student Name", "Father Name", "Mobile No.", "Mother Name", "Mother Mobile"]}
        minWidth="min-w-[980px]"
      >
        {rows.map((student) => (
          <tr
            key={idOf(student)}
            className="cursor-pointer hover:bg-indigo-50"
            onClick={() => onSelect(idOf(student))}
          >
            <td className="px-3 py-2.5">{student.studentId || "—"}</td>
            <td className="px-3 py-2.5">{student.rollNo || "—"}</td>
            <td className="px-3 py-2.5">{studentClassName(student, classes) || "—"}</td>
            <td className="px-3 py-2.5 font-semibold">{studentLabel(student)}</td>
            <td className="px-3 py-2.5">{student.fatherName || "—"}</td>
            <td className="px-3 py-2.5">{student.fatherMobile || "—"}</td>
            <td className="px-3 py-2.5">{student.motherName || "—"}</td>
            <td className="px-3 py-2.5">{student.motherMobile || "—"}</td>
          </tr>
        ))}
      </FeeNewTable>
      <FeeNewState loading={false} empty={rows.length === 0} emptyText="No student matches these filters." />
    </FeeNewModal>
  );
}

const STUDENT_FILTER_FIELDS = [
  { key: "admNo", label: "Adm No.", placeholder: "Adm No." },
  { key: "studentName", label: "Student name", placeholder: "Student name" },
  { key: "fatherName", label: "Father name", placeholder: "Father name" },
  { key: "fatherMobile", label: "Father mobile", placeholder: "Father mobile" },
  { key: "motherName", label: "Mother name", placeholder: "Mother name" },
  { key: "motherMobile", label: "Mother mobile", placeholder: "Mother mobile" },
];

const EMPTY_STUDENT_FILTERS = {
  quick: "",
  classId: "",
  admNo: "",
  studentName: "",
  fatherName: "",
  fatherMobile: "",
  motherName: "",
  motherMobile: "",
};

/** Left-hand student picker: filters on top, selectable rows underneath. */
function StudentFilterPanel({ students = [], classes = [], value, onSelect, onAdvancedSearch }) {
  const [filters, setFilters] = useState(EMPTY_STUDENT_FILTERS);
  const setFilter = (key, fieldValue) =>
    setFilters((current) => ({ ...current, [key]: fieldValue }));

  const rows = useMemo(() => {
    const quick = filters.quick.trim().toLowerCase();
    const classFilter = filters.classId
      ? String(idOf(filters.classId))
      : "";
    const terms = STUDENT_FILTER_FIELDS.map(({ key }) => [
      key,
      String(filters[key] || "").trim().toLowerCase(),
    ]).filter(([, term]) => term);

    return students
      .filter((student) => {
        if (classFilter && String(idOf(student?.classId)) !== classFilter) return false;

        const fields = {
          admNo: String(student?.studentId || "").toLowerCase(),
          studentName: String(studentLabel(student) || "").toLowerCase(),
          fatherName: String(student?.fatherName || "").toLowerCase(),
          fatherMobile: String(student?.fatherMobile || "").toLowerCase(),
          motherName: String(student?.motherName || "").toLowerCase(),
          motherMobile: String(student?.motherMobile || "").toLowerCase(),
        };
        if (!terms.every(([key, term]) => String(fields[key] || "").includes(term))) {
          return false;
        }

        if (quick) {
          const haystack = [
            studentSearchText(student, classes),
            fields.admNo,
            fields.studentName,
            fields.fatherName,
            fields.fatherMobile,
            fields.motherName,
            fields.motherMobile,
          ]
            .join(" ")
            .toLowerCase();
          return haystack.includes(quick);
        }
        return true;
      })
      .slice(0, 100);
  }, [classes, filters, students]);

  const selected = useMemo(() => findById(students, value), [students, value]);

  return (
    <FeeNewCard
      className="self-start md:sticky md:top-[78px] md:max-h-[calc(100vh-92px)] md:overflow-y-auto"
      title="Select student"
      description="Filter students, then select one from the list below."
      actions={
        <FeeNewButton size="sm" onClick={onAdvancedSearch} title="Select student by search">
          <Search size={13} /> Advanced
        </FeeNewButton>
      }
    >
      <div className="grid grid-cols-2 gap-2 rounded-lg border border-slate-200 bg-slate-50/50 p-2.5">
        <div className="col-span-2">
          <FeeNewField label="Quick search">
            <input
              className={feeNewFieldClass}
              placeholder="Name / mobile / roll / class / section"
              value={filters.quick}
              onChange={(event) => setFilter("quick", event.target.value)}
            />
          </FeeNewField>
        </div>
        <FeeNewField label="Class">
          <select
            className={feeNewFieldClass}
            value={filters.classId}
            onChange={(event) => setFilter("classId", event.target.value)}
          >
            <option value="">All classes</option>
            {classes.map((item) => (
              <option key={idOf(item)} value={idOf(item)}>
                {item?.name || `Class ${idOf(item)}`}
              </option>
            ))}
          </select>
        </FeeNewField>
        {STUDENT_FILTER_FIELDS.map((field) => (
          <FeeNewField key={field.key} label={field.label}>
            <input
              className={feeNewFieldClass}
              placeholder={field.placeholder}
              value={filters[field.key]}
              onChange={(event) => setFilter(field.key, event.target.value)}
            />
          </FeeNewField>
        ))}
        <div className="col-span-2 flex items-center justify-between text-[10px] text-slate-500">
          <span>{rows.length} student(s)</span>
          <button
            type="button"
            className="font-semibold text-[#4834b8] hover:underline cursor-pointer"
            onClick={() => setFilters(EMPTY_STUDENT_FILTERS)}
          >
            Clear filters
          </button>
        </div>
      </div>

      <div className="mt-3 overflow-auto rounded-md border border-slate-200">
        <table className="w-full min-w-[620px] text-left text-[10px]">
          <thead className="sticky top-0 z-10 bg-slate-100 text-slate-500">
            <tr>
              <th className="w-8 border-b border-slate-200 px-2 py-2" />
              <th className="border-b border-slate-200 px-2 py-2 font-semibold">Adm.No</th>
              <th className="border-b border-slate-200 px-2 py-2 font-semibold">Student Name</th>
              <th className="border-b border-slate-200 px-2 py-2 font-semibold">Class</th>
              <th className="border-b border-slate-200 px-2 py-2 font-semibold">Father Name</th>
              <th className="border-b border-slate-200 px-2 py-2 font-semibold">Mobile No.</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((student) => {
              const id = idOf(student);
              const isSelected = id === value;
              return (
                <tr
                  key={id}
                  onClick={() => onSelect(id)}
                  className={`cursor-pointer ${isSelected ? "bg-indigo-50" : "hover:bg-slate-50"}`}
                  title={`${studentLabel(student)} · ${studentClassName(student, classes) || "—"}`}
                >
                  <td className="px-2 py-2 text-center">
                    <input
                      type="checkbox"
                      className="accent-[#4834b8] cursor-pointer"
                      checked={isSelected}
                      onChange={() => onSelect(id)}
                      aria-label={`Select ${studentLabel(student)}`}
                    />
                  </td>
                  <td className="px-2 py-2 whitespace-nowrap">{student.studentId || "—"}</td>
                  <td className="px-2 py-2 font-semibold whitespace-nowrap">{studentLabel(student)}</td>
                  <td className="px-2 py-2 whitespace-nowrap">{studentClassName(student, classes) || "—"}</td>
                  <td className="px-2 py-2 whitespace-nowrap">{student.fatherName || "—"}</td>
                  <td className="px-2 py-2 whitespace-nowrap">{student.fatherMobile || "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <FeeNewState
        loading={false}
        empty={rows.length === 0}
        emptyText="No student matches these filters."
      />
      {selected && (
        <div className="mt-3 rounded-lg border border-indigo-200 bg-indigo-50/40 px-3 py-2 text-[11px] text-slate-700">
          <span className="font-semibold text-[#4834b8]">Selected:</span>{" "}
          {studentLabel(selected)} · {studentClassName(selected, classes) || "—"} ·{" "}
          {selected.studentId || "—"}
        </div>
      )}
    </FeeNewCard>
  );
}

/** Amount of a configured rule that is usable for the currently selected dues. */
function ruleDiscountPaise(
  rule,
  dues,
  student,
  session,
  paymentDate,
  amountOf = outstandingOf,
) {
  if (!rule || rule.active === false) return 0;
  if (rule.academicYear && session && rule.academicYear !== session) return 0;

  const paymentDay = dateKey(paymentDate);
  const from = dateKey(rule.fromDate);
  const to = dateKey(rule.toDate);
  if (from && paymentDay && paymentDay < from) return 0;
  if (to && paymentDay && paymentDay > to) return 0;

  if (
    rule.studentCategory &&
    String(student?.category || "").trim() !== rule.studentCategory
  ) {
    return 0;
  }

  const ruleHeadIds = new Set(
    (Array.isArray(rule.appliesToHeadIds) ? rule.appliesToHeadIds : []).map(idOf),
  );
  const eligible = ruleHeadIds.size
    ? dues.filter((due) => ruleHeadIds.has(idOf(due.headId)))
    : dues;
  if (!eligible.length) return 0;

  const eligiblePaise = eligible.reduce(
    (total, due) => total + amountOf(due),
    0,
  );
  if (eligiblePaise <= 0) return 0;

  const raw =
    rule.type === "flat"
      ? Math.round(Number(rule.valuePaise || 0))
      : Math.round(
          (eligiblePaise * Number(rule.rateBasisPoints || 0)) / 10000,
        );
  if (!Number.isFinite(raw) || raw <= 0) return 0;
  return Math.min(raw, eligiblePaise);
}

function CollectFeeScreen({ meta, session, onCollected }) {
  const [studentId, setStudentId] = useState("");
  const [selection, setSelection] = useState({});
  const [discountId, setDiscountId] = useState("");
  const [customDiscount, setCustomDiscount] = useState("");
  const [paidInput, setPaidInput] = useState("");
  const [paymentMode, setPaymentMode] = useState("Cash");
  const [paymentDate, setPaymentDate] = useState(todayISO());
  const [referenceNo, setReferenceNo] = useState("");
  const [utrs, setUtrs] = useState([""]);
  const [remarks, setRemarks] = useState("");
  const [preservePaymentDetails, setPreservePaymentDetails] = useState(false);
  const [busy, setBusy] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [approvalReason, setApprovalReason] = useState("");
  const [approverId, setApproverId] = useState("");
  const [verifierId, setVerifierId] = useState("");
  const [approval, setApproval] = useState(null);
  const [approvalBusy, setApprovalBusy] = useState(false);
  const [successPayment, setSuccessPayment] = useState(null);
  const [historyDetail, setHistoryDetail] = useState(null);
  const paidInputTouched = useRef(false);

  const paymentModes = useMemo(
    () => normalizeFeePaymentModes(meta.paymentModes),
    [meta.paymentModes],
  );
  const employees = useMemo(
    () => (Array.isArray(meta.employees) ? meta.employees : []),
    [meta.employees],
  );
  const classes = useMemo(
    () => (Array.isArray(meta.classes) ? meta.classes : []),
    [meta.classes],
  );
  const employeeLabel = (employee) =>
    [
      employee?.fullName || employee?.name,
      employee?.staffRoleCustom || employee?.staffRole,
      employee?.staffId,
    ]
      .filter(Boolean)
      .join(" · ");

  useEffect(() => {
    if (!paymentModes.includes(paymentMode)) {
      setPaymentMode(paymentModes[0] || "Cash");
      setUtrs([""]);
      setReferenceNo("");
    }
  }, [paymentModes, paymentMode]);

  const loader = useCallback(
    ({ page, limit }) => feeNewApi.listDues({ studentId, page, limit }),
    [studentId],
  );
  const hasStudent = Boolean(studentId);
  const dues = useFeeNewPagedList(loader, { enabled: hasStudent });
  const historyLoader = useCallback(
    ({ page, limit }) => feeNewApi.listCollections({ studentId, page, limit }),
    [studentId],
  );
  const history = useFeeNewPagedList(historyLoader, { enabled: hasStudent });
  const goToDuesPage = dues.goToPage;
  const goToHistoryPage = history.goToPage;

  useEffect(() => {
    setSelection({});
    setDiscountId("");
    setCustomDiscount("");
    setApproval(null);
    setApprovalReason("");
    paidInputTouched.current = false;
    goToDuesPage(1);
    goToHistoryPage(1);
  }, [goToDuesPage, goToHistoryPage, studentId]);

  const amountForDue = useCallback(
    (due) => {
      if (collectionDueStatus(due, paymentDate) === "paid") return 0;
      const entry = selection[idOf(due)];
      if (!entry?.checked) return 0;
      const entered = entry.amount === "" ? 0 : rupeesToPaise(entry.amount);
      return clampPaise(entered, payableOf(due));
    },
    [paymentDate, selection],
  );

  const toggleDue = (due) => {
    if (collectionDueStatus(due, paymentDate) === "paid") return;
    const key = idOf(due);
    setSelection((current) => {
      const next = { ...current };
      if (next[key]?.checked) delete next[key];
      else {
        next[key] = {
          checked: true,
          amount: paiseToRupees(payableOf(due)),
        };
      }
      return next;
    });
  };

  const setDueAmount = (due, raw) => {
    if (collectionDueStatus(due, paymentDate) === "paid") return;
    const key = idOf(due);
    const numeric = Number(raw);
    const maxRupees = Number(paiseToRupees(payableOf(due)));
    const amount =
      raw === ""
        ? ""
        : Number.isFinite(numeric) && numeric > maxRupees
          ? maxRupees.toFixed(2)
          : raw;
    setSelection((current) => ({
      ...current,
      [key]: {
        checked: true,
        amount,
      },
    }));
  };

  const checkedDues = useMemo(
    () =>
      dues.rows.filter(
        (due) =>
          collectionDueStatus(due, paymentDate) !== "paid" &&
          selection[idOf(due)]?.checked,
      ),
    [dues.rows, paymentDate, selection],
  );
  const selectedDues = useMemo(
    () => checkedDues.filter((due) => amountForDue(due) > 0),
    [checkedDues, amountForDue],
  );

  const grossPaise = selectedDues.reduce(
    (total, due) => total + amountForDue(due),
    0,
  );
  const selectedStudent = findById(meta.students, studentId);
  const availableDiscounts = useMemo(
    () =>
      (Array.isArray(meta.discountRules) ? meta.discountRules : [])
        .map((rule) => ({
          rule,
          amountPaise: ruleDiscountPaise(
            rule,
            selectedDues,
            selectedStudent,
            session,
            paymentDate,
            amountForDue,
          ),
        }))
        .filter((item) => item.amountPaise > 0),
    [
      meta.discountRules,
      selectedDues,
      selectedStudent,
      session,
      paymentDate,
      amountForDue,
    ],
  );

  const matchedRule = availableDiscounts.find(
    (item) => idOf(item.rule) === discountId,
  );
  const isCustomDiscount = discountId === "custom";
  const requestedCustomPaise = rupeesToPaise(customDiscount);
  const discountPaise = Math.max(
    0,
    Math.round(
      isCustomDiscount
        ? Math.min(requestedCustomPaise, grossPaise)
        : matchedRule?.amountPaise || 0,
    ),
  );
  const netPaise = Math.max(0, Math.round(grossPaise - discountPaise));
  const maxCustomDiscountRupees = Number(paiseToRupees(grossPaise).toFixed(2));
  const discountApprovalRequired =
    discountPaise > 0 &&
    (isCustomDiscount || Boolean(matchedRule?.rule?.requiresApproval));
  const discountApprovalVerified = approval?.status === "verified";

  const ruleHeadIds = matchedRule
    ? new Set(
        (Array.isArray(matchedRule.rule?.appliesToHeadIds)
          ? matchedRule.rule.appliesToHeadIds
          : []
        ).map(idOf),
      )
    : null;
  const discountEligibleDues = ruleHeadIds?.size
    ? selectedDues.filter((due) => ruleHeadIds.has(idOf(due.headId)))
    : selectedDues;
  const discountAllocations = useMemo(
    () =>
      splitDiscountPaise(
        discountPaise,
        discountEligibleDues.map((due) => ({
          id: idOf(due),
          paise: amountForDue(due),
        })),
      ),
    [amountForDue, discountEligibleDues, discountPaise],
  );
  const discountForDue = (due) => discountAllocations.get(idOf(due)) || 0;
  const selectedLateFeePaise = selectedDues.reduce(
    (total, due) => total + paiseAmount(due?.lateFeePaise),
    0,
  );

  // Mirror the reference "Paid" field: it tracks the net payable unless the
  // user has explicitly entered an adjustment amount with the "=" button.
  useEffect(() => {
    if (paidInputTouched.current) return;
    setPaidInput(netPaise > 0 ? Number(paiseToRupees(netPaise)).toFixed(2) : "");
  }, [netPaise]);

  // Any change to the discount request invalidates a previously verified approval.
  // This effect must stay below `grossPaise` because that value is part of the
  // request fingerprint and is declared from the selected dues above.
  useEffect(() => {
    setApproval(null);
  }, [
    studentId,
    discountId,
    customDiscount,
    grossPaise,
    approverId,
    verifierId,
    approvalReason,
  ]);

  // Keep the entered amount inside the selected dues total even when the
  // selection changes after a discount was typed.
  useEffect(() => {
    if (!isCustomDiscount || customDiscount === "") return;
    const entered = Number(customDiscount);
    if (Number.isFinite(entered) && entered > maxCustomDiscountRupees) {
      setCustomDiscount(maxCustomDiscountRupees.toFixed(2));
    }
  }, [customDiscount, grossPaise, isCustomDiscount, maxCustomDiscountRupees]);

  const buildAllocation = () =>
    selectedDues
      .map((due) => ({ dueId: idOf(due), amountPaise: amountForDue(due) }))
      .filter((item) => item.amountPaise > 0);

  const approvalPayload = () => ({
    studentId,
    amountPaise: discountPaise,
    ruleId: matchedRule ? idOf(matchedRule.rule) : null,
    label: matchedRule ? matchedRule.rule.name : "Custom discount",
    reason: approvalReason.trim(),
    approverId,
    verifierId,
    idempotencyKey: newIdempotencyKey(),
  });

  const requestApproval = async () => {
    if (!approverId || !verifierId || !approvalReason.trim()) {
      toast.error("Choose an approver, verifier and reason first");
      return;
    }
    if (approverId === verifierId) {
      toast.error("Approver and verifier must be different people");
      return;
    }
    setApprovalBusy(true);
    try {
      const result = await feeNewApi.createDiscountApproval(approvalPayload());
      setApproval(result?.data ?? result);
      toast.success("Discount approval request created");
    } catch (error) {
      toast.error(error.message);
    } finally {
      setApprovalBusy(false);
    }
  };

  const actOnApproval = async (action) => {
    if (!approval) return;
    setApprovalBusy(true);
    try {
      const result = await feeNewApi[action](idOf(approval), {});
      setApproval(result?.data ?? result);
      toast.success(
        action === "approveDiscountApproval"
          ? "Discount approved — verification pending"
          : "Discount verified",
      );
    } catch (error) {
      toast.error(error.message);
    } finally {
      setApprovalBusy(false);
    }
  };

  const refreshApproval = async () => {
    if (!approval) return;
    setApprovalBusy(true);
    try {
      const result = await feeNewApi.getDiscountApproval(idOf(approval));
      setApproval(result?.data ?? result);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setApprovalBusy(false);
    }
  };

  const adjustPaid = () => {
    if (checkedDues.length === 0) {
      toast.error("Select at least one due first");
      return;
    }
    const enteredPaise = rupeesToPaise(paidInput);
    if (!Number.isFinite(enteredPaise) || enteredPaise <= 0) {
      toast.error("Enter the paid amount first");
      return;
    }
    // Re-derive the concession for the reduced gross so the reference Paid
    // field stays equal to Payable - Concession after allocation.
    let targetDiscount = discountPaise;
    if (isCustomDiscount) {
      targetDiscount = requestedCustomPaise;
    } else if (matchedRule?.rule?.type === "flat") {
      targetDiscount = paiseAmount(matchedRule.rule.valuePaise);
    } else if (Number(matchedRule?.rule?.rateBasisPoints) > 0) {
      const rate = Number(matchedRule.rule.rateBasisPoints) / 10000;
      if (rate < 1) {
        targetDiscount = Math.round((enteredPaise * rate) / (1 - rate));
      }
    }
    targetDiscount = Math.min(targetDiscount, grossPaise);
    const targetGross = Math.min(enteredPaise + targetDiscount, grossPaise);
    const allocation = new Map();
    let remaining = targetGross;
    checkedDues.forEach((due) => {
      const share = Math.min(remaining, payableOf(due));
      allocation.set(idOf(due), share);
      remaining -= share;
    });
    if (remaining > 0) {
      toast.error("Paid amount exceeds the outstanding dues");
      return;
    }
    setSelection((current) => {
      const next = { ...current };
      checkedDues.forEach((due) => {
        const key = idOf(due);
        const gross = allocation.get(key) || 0;
        next[key] = {
          checked: true,
          amount: gross > 0 ? Number(paiseToRupees(gross)).toFixed(2) : "",
        };
      });
      return next;
    });
    paidInputTouched.current = true;
    setPaidInput(Number(paiseToRupees(enteredPaise)).toFixed(2));
  };

  const resetForm = () => {
    setSelection({});
    setDiscountId("");
    setCustomDiscount("");
    setApproval(null);
    setApprovalReason("");
    paidInputTouched.current = false;
    setPaidInput("");
    if (!preservePaymentDetails) {
      setReferenceNo("");
      setUtrs([""]);
      setRemarks("");
    }
    history.reload();
  };

  const viewHistoryReceipt = async (row) => {
    try {
      const body = await feeNewApi.getReceipt(idOf(row));
      setHistoryDetail(body?.data ?? body ?? row);
    } catch (error) {
      toast.error(error.message);
    }
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!studentId) {
      toast.error("Select a student first");
      return;
    }
    if (checkedDues.length === 0) {
      toast.error("Select at least one due");
      return;
    }
    if (selectedDues.length !== checkedDues.length) {
      toast.error("Enter a payable amount for every selected due");
      return;
    }
    if (!paymentDate) {
      toast.error("Payment date is required");
      return;
    }
    if (isCustomDiscount && requestedCustomPaise <= 0) {
      toast.error("Enter a custom discount amount");
      return;
    }
    if (isCustomDiscount && requestedCustomPaise > grossPaise) {
      toast.error("Custom discount cannot exceed the selected dues total");
      return;
    }
    if (discountApprovalRequired && !discountApprovalVerified) {
      toast.error("Discount must be approved and verified before collection");
      return;
    }
    if (netPaise <= 0) {
      toast.error("Collection amount must be greater than zero after discount");
      return;
    }
    if (["Cheque", "Bank Transfer"].includes(paymentMode) && !referenceNo.trim()) {
      toast.error("Reference number is required for this payment mode");
      return;
    }
    const needsUtr = paymentModeRequiresUtr(paymentMode);
    const cleanedUtrs = utrs.map((item) => item.trim()).filter(Boolean);
    if (needsUtr && cleanedUtrs.length === 0) {
      toast.error("UTR is required for UPI payments");
      return;
    }
    if (needsUtr && cleanedUtrs.length !== utrs.length) {
      toast.error("Enter a UTR for every UPI transaction");
      return;
    }
    setBusy(true);
    try {
      const allocation = buildAllocation();
      if (allocation.length === 0) throw new Error("Select at least one payable due");
      const discount = discountPaise
        ? {
            amountPaise: discountPaise,
            ruleId: matchedRule ? idOf(matchedRule.rule) : null,
            label: matchedRule ? matchedRule.rule.name : "Custom discount",
            ...(discountApprovalRequired
              ? { approvalId: idOf(approval) }
              : {}),
          }
        : null;
      const result = await feeNewApi.createCollection({
        studentId,
        amountPaise: netPaise,
        mode: paymentMode,
        paymentDate,
        referenceNo: referenceNo.trim() || null,
        utr: needsUtr ? cleanedUtrs[0] : null,
        utrs: needsUtr ? cleanedUtrs : [],
        idempotencyKey: newIdempotencyKey(),
        remarks: remarks.trim() || null,
        allocation,
        ...(discount ? { discount } : {}),
      });
      toast.success(
        `Collection of ${formatPaise(netPaise)} recorded${
          discountPaise ? ` after ${formatPaise(discountPaise)} discount` : ""
        }`,
      );
      setSuccessPayment(result?.data ?? result);
      setSelection({});
      setDiscountId("");
      setCustomDiscount("");
      setApproval(null);
      setApprovalReason("");
      paidInputTouched.current = false;
      setPaidInput("");
      if (!preservePaymentDetails) {
        setReferenceNo("");
        setUtrs([""]);
        setRemarks("");
      }
      await Promise.all([dues.reload(), history.reload(), onCollected?.()]);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  };

  const printReceipt = () => {
    if (typeof window !== "undefined") window.print();
  };

  const saveReceipt = () => {
    const receipt = successPayment || {};
    const lines = [
      `Receipt: ${receipt.receiptNo || ""}`,
      `Student: ${studentLabel(findById(meta.students, receipt.studentId) || receipt.studentId)}`,
      `Payment date: ${formatDateOnly(receipt.paymentDate)}`,
      `Receipt date: ${formatDateOnly(receipt.createdAt)}`,
      `Mode: ${receipt.paymentMode || ""}`,
      `School Receipt No: ${receipt.referenceNo || "—"}`,
      `Payment Note: ${receipt.remarks || "—"}`,
      `Gross: ${formatPaise(receipt.grossPaise || 0)}`,
      `Late fee: ${formatPaise(receipt.lateFeePaise || 0)}`,
      `Discount: ${formatPaise(receipt.discountPaise || 0)}`,
      `Collected: ${formatPaise(receipt.amountPaise || 0)}`,
      `UTR: ${(receipt.utrs || []).join(", ") || receipt.utr || "—"}`,
    ];
    const blob = new Blob([lines.join("\n")], {
      type: "text/plain;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${receipt.receiptNo || "fee-receipt"}.txt`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  if (successPayment) {
    const paidStudent = findById(meta.students, successPayment.studentId);
    return (
      <FeeNewCard
        title="Payment successful"
        description="The collection has been recorded. Print or save the receipt below."
        actions={
          <>
            <FeeNewButton onClick={printReceipt}>
              <Eye size={13} /> Print
            </FeeNewButton>
            <FeeNewButton onClick={saveReceipt}>
              <Download size={13} /> Save receipt
            </FeeNewButton>
            <FeeNewButton
              variant="primary"
              onClick={() => {
                setSuccessPayment(null);
                setStudentId("");
              }}
            >
              Collect another fee
            </FeeNewButton>
          </>
        }
      >
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-5 text-center">
          <div className="text-3xl font-bold text-emerald-700">
            {formatPaise(successPayment.amountPaise || 0)}
          </div>
          <div className="mt-1 text-xs font-semibold text-emerald-700">
            Collected successfully
          </div>
          <div className="mt-1 text-[11px] text-slate-600">
            Receipt {successPayment.receiptNo || "—"} ·{" "}
            {studentLabel(paidStudent || successPayment.studentId)}
          </div>
        </div>
        <div className="mt-4 grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <ReceiptField label="Payment date" value={formatDateOnly(successPayment.paymentDate)} />
          <ReceiptField label="Receipt date" value={formatDateOnly(successPayment.createdAt)} />
          <ReceiptField label="Mode" value={successPayment.paymentMode} />
          <ReceiptField label="School Receipt No" value={successPayment.referenceNo || "—"} />
          <ReceiptField label="Payment Note" value={successPayment.remarks || "—"} />
          <ReceiptField label="Reference / UTR" value={(successPayment.utrs || []).join(", ") || successPayment.referenceNo || successPayment.utr} />
          <ReceiptField label="Gross" value={formatPaise(successPayment.grossPaise || 0)} />
          <ReceiptField label="Late fee" value={formatPaise(successPayment.lateFeePaise || 0)} />
          <ReceiptField label="Discount" value={formatPaise(successPayment.discountPaise || 0)} />
          <ReceiptField label="Net collected" value={formatPaise(successPayment.amountPaise || 0)} />
          {successPayment.discountApproval?.status &&
            successPayment.discountApproval.status !== "not_required" && (
              <>
                <ReceiptField
                  label="Discount approval"
                  value={successPayment.discountApproval.status}
                />
                <ReceiptField
                  label="Approved by"
                  value={approvalActorLabel(successPayment.discountApproval.approver)}
                />
                <ReceiptField
                  label="Verified by"
                  value={approvalActorLabel(successPayment.discountApproval.verifier)}
                />
                <ReceiptField
                  label="Approval reason"
                  value={successPayment.discountApproval.reason}
                />
              </>
            )}
        </div>
      </FeeNewCard>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(300px,360px)_minmax(0,1fr)]">
      <StudentFilterPanel
        students={meta.students}
        classes={classes}
        value={studentId}
        onSelect={setStudentId}
        onAdvancedSearch={() => setSearchOpen(true)}
      />

      <StudentSearchModal
        open={searchOpen}
        students={meta.students}
        classes={classes}
        onClose={() => setSearchOpen(false)}
        onSelect={(id) => {
          setStudentId(id);
          setSearchOpen(false);
        }}
      />

      <FeeNewCard title="Fee Payment" description="Confirm dues and record the payment in the fee desk.">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700">
            <span className="text-base leading-none text-amber-500">₹</span> Fee Payment
          </div>
          <div className="text-[11px] text-slate-500">
            {selectedStudent ? (
              <>
                <span className="font-semibold text-slate-800">{studentLabel(selectedStudent)}</span>
                {" · "}
                {studentClassName(selectedStudent, classes) || "—"}
                {" · "}
                {selectedStudent.studentId || "—"}
              </>
            ) : (
              "Choose a student from the left"
            )}
          </div>
        </div>

        <form id="fee-new-collection-form" onSubmit={submit} className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold text-rose-600">X Discount</span>
            <select
              aria-label="Select Concession"
              className={`${feeNewFieldClass} w-56`}
              value={discountId}
              onChange={(event) => setDiscountId(event.target.value)}
              disabled={grossPaise <= 0}
            >
              <option value="">Select Concession</option>
              {availableDiscounts.map(({ rule, amountPaise }) => (
                <option key={idOf(rule)} value={idOf(rule)}>
                  {rule.name} · {formatPaise(amountPaise)}
                </option>
              ))}
              <option value="custom">Custom discount</option>
            </select>
            <span className="text-sm font-bold text-slate-500">=</span>
            <strong className="text-sm font-bold text-amber-600">{formatPaise(discountPaise)}</strong>
            {isCustomDiscount && (
              <input
                type="number"
                min="0"
                max={maxCustomDiscountRupees}
                step="0.01"
                className={`${feeNewFieldClass} w-36`}
                value={customDiscount}
                onChange={(event) => {
                  const next = event.target.value;
                  if (next === "") {
                    setCustomDiscount("");
                    return;
                  }
                  const entered = Number(next);
                  if (!Number.isFinite(entered)) return;
                  setCustomDiscount(
                    entered > maxCustomDiscountRupees
                      ? maxCustomDiscountRupees.toFixed(2)
                      : next,
                  );
                }}
                placeholder="Custom discount ₹"
                aria-label="Custom discount amount"
              />
            )}
          </div>

          <div className="overflow-hidden rounded-md border border-slate-300">
            <table className="w-full min-w-[980px] border-collapse text-[11px]">
              <thead className="bg-slate-100 text-slate-600">
                <tr>
                  <th className="w-10 border border-slate-300 px-2 py-2" />
                  <th className="border border-slate-300 px-2 py-2 text-left">Title</th>
                  <th className="border border-slate-300 px-2 py-2 text-right">Payable</th>
                  <th className="border border-slate-300 px-2 py-2 text-right">Paid</th>
                  <th className="border border-slate-300 px-2 py-2 text-right">Due</th>
                  <th className="border border-slate-300 px-2 py-2 text-center" />
                  <th className="border border-slate-300 px-2 py-2 text-right">Amount</th>
                </tr>
              </thead>
              <tbody>
                {dues.rows.map((due) => {
                  const status = collectionDueStatus(due, paymentDate);
                  const isPaid = status === "paid";
                  const isSelected = Boolean(selection[idOf(due)]?.checked);
                  const lateFeePaise = paiseAmount(due?.lateFeePaise);
                  const title = headLabel(meta.heads, due, due.label || due.name || "Fee due");
                  return (
                    <tr
                      key={idOf(due)}
                      className={isSelected ? "bg-indigo-50/50" : "hover:bg-slate-50/70"}
                    >
                      <td className="border border-slate-200 px-2 py-2 text-center">
                        {isPaid ? (
                          <span className="text-slate-300" title="Fully paid">—</span>
                        ) : (
                          <input
                            type="checkbox"
                            className="accent-[#4834b8] cursor-pointer"
                            checked={isSelected}
                            onChange={() => toggleDue(due)}
                            aria-label={`Select ${title}`}
                          />
                        )}
                      </td>
                      <td className="border border-slate-200 px-2 py-2">
                        <div className="font-semibold text-slate-800">{title}</div>
                        <div className="text-[10px] text-slate-500">
                          Due date {formatDateOnly(due.dueDate || due.due_on)} · Total amount {formatPaise(totalAmountOf(due))} · Outstanding {formatPaise(outstandingOf(due))} · Late fee {formatPaise(lateFeePaise)}
                        </div>
                      </td>
                      <td className="border border-slate-200 px-2 py-2 text-right font-semibold">
                        {formatPaise(outstandingOf(due))}
                      </td>
                      <td className="border border-slate-200 px-2 py-2 text-right">
                        {formatPaise(paiseAmount(due?.paidPaise) + paiseAmount(due?.lateFeePaidPaise))}
                      </td>
                      <td className="border border-slate-200 px-2 py-2 text-right">
                        {formatPaise(outstandingOf(due))}
                      </td>
                      <td className="border border-slate-200 px-2 py-2 text-center">
                        <FeeNewPill tone={COLLECTION_STATUS_TONES[status]}>{status}</FeeNewPill>
                      </td>
                      <td className="border border-slate-200 px-2 py-2">
                        {isPaid || !isSelected ? (
                          <span className="text-slate-300">—</span>
                        ) : (
                          <div className="flex items-center gap-1">
                            <input
                              type="number"
                              min="0"
                              max={paiseToRupees(payableOf(due))}
                              step="0.01"
                              className={`${feeNewFieldClass} w-20 px-1.5 py-1 text-right`}
                              value={selection[idOf(due)]?.amount ?? ""}
                              onChange={(event) => setDueAmount(due, event.target.value)}
                              aria-label={`Amount for ${title}`}
                            />
                            <input
                              type="number"
                              className={`${feeNewFieldClass} w-20 cursor-default bg-amber-50 px-1.5 py-1 text-right`}
                              value={Number(paiseToRupees(discountForDue(due))).toFixed(2)}
                              readOnly
                              aria-label={`Concession for ${title}`}
                              title="Choose the concession above"
                            />
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="bg-white">
                <tr>
                  <td colSpan={5} className="border border-slate-300 px-2 py-1.5 text-right">Amount</td>
                  <td className="border border-slate-300 px-2 py-1.5 text-center"><strong className="text-base">{formatPaise(grossPaise)}</strong></td>
                  <td className="border border-slate-300" />
                </tr>
                <tr>
                  <td colSpan={5} className="border border-slate-300 px-2 py-1.5 text-right">Concession</td>
                  <td className="border border-slate-300 px-2 py-1.5 text-center"><strong className="text-base">{formatPaise(discountPaise)}</strong></td>
                  <td className="border border-slate-300" />
                </tr>
                <tr>
                  <td colSpan={5} className="border border-slate-300 px-2 py-1.5 text-right">Payable(Amount - Concession)</td>
                  <td className="border border-slate-300 px-2 py-1.5 text-center"><strong className="text-base">{formatPaise(netPaise)}</strong></td>
                  <td className="border border-slate-300" />
                </tr>
                <tr>
                  <td colSpan={4} className="border border-slate-300 px-2 py-1.5 text-left text-indigo-600">
                    Hit "ENTER" or Equal(=) button after entering "Paid" amount / "भुगतान" राशि दर्ज करने के बाद एंटर या समान (=) बटन दबाएं
                  </td>
                  <td className="border border-slate-300 px-2 py-1.5 text-right">Paid</td>
                  <td className="border border-slate-300 px-1.5 py-1.5">
                    <div className="flex items-center gap-1">
                      <input
                        className={`${feeNewFieldClass} w-20 px-1.5 py-1 text-right`}
                        value={paidInput}
                        inputMode="decimal"
                        onChange={(event) => {
                          paidInputTouched.current = true;
                          setPaidInput(event.target.value);
                        }}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") {
                            event.preventDefault();
                            adjustPaid();
                          }
                        }}
                        aria-label="Paid amount"
                      />
                      <button
                        type="button"
                        title="Adjust Fee"
                        onClick={adjustPaid}
                        className="rounded border border-emerald-600 bg-emerald-600 px-2 py-1 text-xs font-bold text-white hover:bg-emerald-700"
                      >
                        =
                      </button>
                    </div>
                  </td>
                  <td className="border border-slate-300" />
                </tr>
                <tr>
                  <td colSpan={2} className="border border-slate-300 px-2 py-1.5 text-center">
                    <button
                      type="button"
                      disabled
                      title="Wallet adjustment is not available for manual collections"
                      className="rounded border border-slate-200 bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-400"
                    >
                      Adjust from Wallet
                    </button>
                  </td>
                  <td colSpan={3} className="border border-slate-300 px-2 py-1.5 text-right">Due (Payable - Paid)</td>
                  <td className="border border-slate-300 px-2 py-1.5 text-center font-bold text-rose-600">
                    {formatPaise(Math.max(0, netPaise - rupeesToPaise(paidInput)))}
                  </td>
                  <td className="border border-slate-300" />
                </tr>
              </tfoot>
            </table>
          </div>

          <FeeNewState loading={dues.loading} empty={!hasStudent || (!dues.loading && dues.rows.length === 0)} emptyText={hasStudent ? "No dues found for this student." : "Select a student to see their dues."} />
          {hasStudent && (
            <FeeNewPager page={dues.page} limit={dues.limit} total={dues.total} totalPages={dues.totalPages} onPage={dues.goToPage} onLimit={dues.changeLimit} />
          )}

          <div className="overflow-hidden rounded-md border border-slate-300">
            <table className="w-full text-[11px]">
              <thead className="bg-slate-100 text-slate-600">
                <tr>
                  <th className="border border-slate-300 px-2 py-1.5" />
                  <th className="border border-slate-300 px-2 py-1.5 text-left">Name</th>
                  <th className="border border-slate-300 px-2 py-1.5 text-right">Amount</th>
                  <th className="border border-slate-300 px-2 py-1.5 text-right">Concession</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="border border-slate-200 px-2 py-1.5" />
                  <td className="border border-slate-200 px-2 py-1.5 font-semibold">Late Fee</td>
                  <td className="border border-slate-200 px-2 py-1.5 text-right">
                    <input className={`${feeNewFieldClass} w-24 px-1.5 py-1 text-right`} value={Number(paiseToRupees(selectedLateFeePaise)).toFixed(2)} readOnly aria-label="Late fee amount" />
                  </td>
                  <td className="border border-slate-200 px-2 py-1.5 text-right">
                    <input className={`${feeNewFieldClass} w-24 bg-slate-50 px-1.5 py-1 text-right`} value="0.00" readOnly aria-label="Late fee concession" />
                  </td>
                </tr>
                <tr>
                  <td className="border border-slate-200 px-2 py-1.5" />
                  <td className="border border-slate-200 px-2 py-1.5 font-semibold">Wallet Amount</td>
                  <td className="border border-slate-200 px-2 py-1.5 text-right">
                    <input className={`${feeNewFieldClass} w-24 bg-slate-50 px-1.5 py-1 text-right`} value="0.00" readOnly aria-label="Wallet amount" />
                  </td>
                  <td className="border border-slate-200 px-2 py-1.5 text-right">
                    <input className={`${feeNewFieldClass} w-24 bg-slate-50 px-1.5 py-1 text-right`} value="0.00" readOnly aria-label="Wallet concession" />
                  </td>
                </tr>
                <tr>
                  <td className="border border-slate-200 px-2 py-1.5" />
                  <td className="border border-slate-200 px-2 py-1.5 font-semibold">Other Fee</td>
                  <td className="border border-slate-200 px-2 py-1.5 text-right">
                    <input className={`${feeNewFieldClass} w-24 bg-slate-50 px-1.5 py-1 text-right`} value="0.00" readOnly aria-label="Other fee amount" />
                  </td>
                  <td className="border border-slate-200 px-2 py-1.5 text-right">
                    <input className={`${feeNewFieldClass} w-24 bg-slate-50 px-1.5 py-1 text-right`} value="0.00" readOnly aria-label="Other fee concession" />
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="grid sm:grid-cols-4 gap-3">
            <FeeNewField label="Payment Mode" required>
              <select className={feeNewFieldClass} value={paymentMode} onChange={(event) => setPaymentMode(event.target.value)}>
                {paymentModes.map((value) => (
                  <option key={value} value={value}>
                    {feePaymentModeLabel(value)}
                  </option>
                ))}
              </select>
            </FeeNewField>
            <FeeNewField label="Payment Date" required>
              <input type="date" className={feeNewFieldClass} value={paymentDate} onChange={(event) => setPaymentDate(event.target.value)} />
            </FeeNewField>
            <FeeNewField
              label="School Receipt No"
              hint={["Cheque", "Bank Transfer"].includes(paymentMode) ? "Required for this mode" : "Optional"}
            >
              <input className={feeNewFieldClass} value={referenceNo} onChange={(event) => setReferenceNo(event.target.value)} placeholder="School Receipt No" />
            </FeeNewField>
            <FeeNewField label="Payment Note">
              <input className={feeNewFieldClass} value={remarks} onChange={(event) => setRemarks(event.target.value)} placeholder="Payment Note" />
            </FeeNewField>
          </div>

          {paymentModeRequiresUtr(paymentMode) ? (
            <div className="rounded-lg border border-indigo-200 bg-indigo-50/40 p-3">
              <FeeNewField label="UPI UTR" required hint="Enter one UTR per UPI transaction">
                <div className="space-y-2">
                  {utrs.map((value, index) => (
                    <div key={index} className="flex items-center gap-2">
                      <input
                        className={feeNewFieldClass}
                        value={value}
                        placeholder={`UTR ${index + 1}`}
                        onChange={(event) =>
                          setUtrs((current) =>
                            current.map((item, itemIndex) =>
                              itemIndex === index ? event.target.value : item,
                            ),
                          )
                        }
                      />
                      {utrs.length > 1 ? (
                        <button
                          type="button"
                          className="rounded-lg border border-slate-200 bg-white p-2 text-slate-500 transition hover:text-rose-600"
                          title="Remove UTR"
                          onClick={() =>
                            setUtrs((current) =>
                              current.filter((_, itemIndex) => itemIndex !== index),
                            )
                          }
                        >
                          <Trash2 size={13} />
                        </button>
                      ) : null}
                    </div>
                  ))}
                </div>
              </FeeNewField>
              <FeeNewButton
                type="button"
                size="sm"
                className="mt-2"
                onClick={() => setUtrs((current) => [...current, ""])}
              >
                <Plus size={13} /> Add another UTR
              </FeeNewButton>
            </div>
          ) : null}

          {discountApprovalRequired && (
            <section className="rounded-lg border border-amber-200 bg-amber-50/40 p-3 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-slate-800">
                    Discount approval required
                  </div>
                  <div className="text-[10px] text-slate-500">
                    Custom and approval-required discounts need an approver and a
                    different verifier before collection.
                  </div>
                </div>
                {approval && (
                  <FeeNewPill tone={approvalStatusTone(approval.status)}>
                    {approvalStatusLabel(approval.status)}
                  </FeeNewPill>
                )}
              </div>

              <div className="grid sm:grid-cols-3 gap-3">
                <FeeNewField label="Approver" required>
                  <select className={feeNewFieldClass} value={approverId} onChange={(event) => setApproverId(event.target.value)}>
                    <option value="">Select approver</option>
                    {employees.map((employee) => (
                      <option key={idOf(employee)} value={idOf(employee)}>
                        {employeeLabel(employee)}
                      </option>
                    ))}
                  </select>
                </FeeNewField>
                <FeeNewField label="Verifier" required>
                  <select className={feeNewFieldClass} value={verifierId} onChange={(event) => setVerifierId(event.target.value)}>
                    <option value="">Select verifier</option>
                    {employees.map((employee) => (
                      <option key={idOf(employee)} value={idOf(employee)}>
                        {employeeLabel(employee)}
                      </option>
                    ))}
                  </select>
                </FeeNewField>
                <FeeNewField label="Reason" required>
                  <input
                    className={feeNewFieldClass}
                    value={approvalReason}
                    onChange={(event) => setApprovalReason(event.target.value)}
                    placeholder="Why is this discount being granted?"
                  />
                </FeeNewField>
              </div>

              <div className="flex flex-wrap gap-2">
                <FeeNewButton type="button" size="sm" onClick={requestApproval} disabled={approvalBusy || !studentId || discountPaise <= 0}>
                  {approvalBusy ? "Working…" : "Request approval"}
                </FeeNewButton>
                {approval?.status === "pending_approval" && (
                  <FeeNewButton type="button" size="sm" variant="primary" onClick={() => actOnApproval("approveDiscountApproval")} disabled={approvalBusy}>
                    Approve
                  </FeeNewButton>
                )}
                {approval?.status === "pending_verification" && (
                  <FeeNewButton type="button" size="sm" variant="primary" onClick={() => actOnApproval("verifyDiscountApproval")} disabled={approvalBusy}>
                    Verify
                  </FeeNewButton>
                )}
                {approval && (
                  <FeeNewButton type="button" size="sm" onClick={refreshApproval} disabled={approvalBusy}>
                    Refresh status
                  </FeeNewButton>
                )}
              </div>

              {approval && (
                <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 rounded-lg border border-slate-200 bg-white p-3">
                  <ReceiptField label="Requested by" value={approvalActorLabel(approval.requestedBy)} />
                  <ReceiptField label="Approved by" value={approvalActorLabel(approval.approvedBy || approval.approverSnapshot)} />
                  <ReceiptField label="Verified by" value={approvalActorLabel(approval.verifiedBy || approval.verifierSnapshot)} />
                  <ReceiptField label="Reason" value={approval.reason || approvalReason} />
                  <ReceiptField label="Approved at" value={formatReceiptDate(approval.approvedAt)} />
                  <ReceiptField label="Verified at" value={formatReceiptDate(approval.verifiedAt)} />
                  <ReceiptField label="Amount" value={formatPaise(approval.amountPaise)} />
                  <ReceiptField label="Approval ID" value={idOf(approval)} />
                </div>
              )}
            </section>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-slate-200 bg-slate-50 px-3 py-2.5">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600">
              <span>{selectedDues.length} due(s) selected</span>
              <span>Amount <span className="font-bold text-slate-900">{formatPaise(grossPaise)}</span></span>
              <span>Concession <span className="font-bold text-rose-600">−{formatPaise(discountPaise)}</span></span>
              <span>Payable <span className="font-bold text-slate-900">{formatPaise(netPaise)}</span></span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600">
                <input
                  type="checkbox"
                  className="accent-[#4834b8]"
                  checked={preservePaymentDetails}
                  onChange={(event) => setPreservePaymentDetails(event.target.checked)}
                />
                Keep same payment detail for the next fee payment
              </label>
              <FeeNewButton type="submit" variant="primary" disabled={busy || netPaise <= 0}>
                {busy ? "Taking Fee…" : "Take Fee"}
              </FeeNewButton>
              <FeeNewButton type="button" onClick={resetForm}>
                <RotateCcw size={13} /> Reset
              </FeeNewButton>
            </div>
          </div>
        </form>

        <div className="mt-5 border-t border-slate-200 pt-4">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold text-slate-800">Payment History</h3>
            <span className="text-[10px] text-slate-400">Receipts recorded for this student</span>
          </div>
          <FeeNewTable
            headers={[
              "Receipt No.",
              "Title",
              "Amount",
              "Con.",
              "Payable",
              "Paid",
              "Due",
              "PaidDate",
              "Mode",
              "School Rc.No.",
              "Payment Note",
              "Action",
            ]}
            minWidth="min-w-[1200px]"
          >
            {history.rows.map((row, index) => {
              const rowAllocations = Array.isArray(row.allocations) ? row.allocations : [];
              const title = rowAllocations.length
                ? rowAllocations.map((item) => headLabel(meta.heads, item, item.label || "Fee")).join(", ")
                : "Fee Payment";
              const rowAmount = row.grossPaise !== undefined
                ? paiseAmount(row.grossPaise)
                : row.amountPaise !== undefined
                  ? paiseAmount(row.amountPaise)
                  : rupeesToPaise(row.amount);
              const concession = paiseAmount(row.discountPaise);
              const payable = Math.max(0, rowAmount - concession);
              const paid = row.amountPaise !== undefined
                ? paiseAmount(row.amountPaise)
                : row.allocatedPaise !== undefined
                  ? paiseAmount(row.allocatedPaise)
                  : rupeesToPaise(row.amount);
              const due = row.dueAfterPaise !== undefined
                ? paiseAmount(row.dueAfterPaise)
                : Math.max(0, payable - paid);
              return (
                <tr key={idOf(row) || index} className="hover:bg-slate-50/60">
                  <td className="px-3 py-2.5 font-semibold text-slate-800">{row.receiptNo || row.receiptNumber || "—"}</td>
                  <td className="px-3 py-2.5">{title}</td>
                  <td className="px-3 py-2.5">{formatPaise(rowAmount)}</td>
                  <td className="px-3 py-2.5">{formatPaise(concession)}</td>
                  <td className="px-3 py-2.5">{formatPaise(payable)}</td>
                  <td className="px-3 py-2.5">{formatPaise(paid)}</td>
                  <td className="px-3 py-2.5">{formatPaise(due)}</td>
                  <td className="px-3 py-2.5">
                    <div>{formatDateOnly(row.paymentDate)}</div>
                    <div className="text-[10px] text-slate-400">Receipt {formatDateOnly(row.createdAt)}</div>
                  </td>
                  <td className="px-3 py-2.5">{row.paymentMode || row.mode || "—"}</td>
                  <td className="px-3 py-2.5">{row.schoolReceiptNo || row.referenceNo || "—"}</td>
                  <td className="px-3 py-2.5">{row.remarks || row.paymentNote || "—"}</td>
                  <td className="px-3 py-2.5">
                    <FeeNewButton size="sm" title="View receipt" onClick={() => viewHistoryReceipt(row)}>
                      <Eye size={13} />
                    </FeeNewButton>
                  </td>
                </tr>
              );
            })}
          </FeeNewTable>
          <FeeNewState loading={history.loading} empty={!history.loading && history.rows.length === 0} emptyText="No payment history for this student." />
          {hasStudent && (
            <FeeNewPager page={history.page} limit={history.limit} total={history.total} totalPages={history.totalPages} onPage={history.goToPage} onLimit={history.changeLimit} />
          )}
        </div>

        <FeeNewModal
          open={Boolean(historyDetail)}
          title={`Receipt ${historyDetail?.receiptNo || historyDetail?.receiptNumber || ""}`}
          onClose={() => setHistoryDetail(null)}
          width="max-w-3xl"
          footer={<FeeNewButton onClick={() => setHistoryDetail(null)}>Close</FeeNewButton>}
        >
          <ReceiptDetail detail={historyDetail} students={meta.students} heads={meta.heads} />
        </FeeNewModal>
      </FeeNewCard>
    </div>
  );
}

const paiseAmount = (value) => {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  return Math.round(amount);
};

const totalAmountOf = (due) =>
  paiseAmount(
    due?.totalPaise ??
      due?.totalAmountPaise ??
      due?.netPaise ??
      due?.amountPaise ??
      due?.outstandingPaise,
  );

const payableOf = (due) => {
  for (const key of ["payablePaise", "totalPayablePaise"]) {
    if (due?.[key] !== undefined && due?.[key] !== null) {
      return paiseAmount(due[key]);
    }
  }
  return outstandingOf(due);
};

const outstandingOf = (due) => {
  for (const key of [
    "outstandingPaise",
    "balancePaise",
    "remainingPaise",
    "dueAmountPaise",
    "netAmountPaise",
    "amountPaise",
  ]) {
    if (due?.[key] !== undefined && due?.[key] !== null) {
      return paiseAmount(due[key]);
    }
  }
  // Legacy dues stored `amount` in rupees, not paise.
  return rupeesToPaise(due?.amount);
};

function PaymentFilters({ students, classes, studentFilter, setStudentFilter, from, setFrom, to, setTo }) {
  return (
    <div className="mb-3 flex flex-wrap items-end gap-3">
      {setStudentFilter && (
        <FeeNewField label="Student">
          <StudentSearchSelect
            students={students}
            classes={classes}
            value={studentFilter}
            onChange={setStudentFilter}
            placeholder="Search name / mobile / class…"
            allowAll
          />
        </FeeNewField>
      )}
      <FeeNewField label="From">
        <input type="date" className={`${feeNewFieldClass} w-auto`} value={from} onChange={(event) => setFrom(event.target.value)} />
      </FeeNewField>
      <FeeNewField label="To">
        <input type="date" className={`${feeNewFieldClass} w-auto`} value={to} onChange={(event) => setTo(event.target.value)} />
      </FeeNewField>
    </div>
  );
}

function PaymentsScreen({ meta }) {
  const [studentId, setStudentId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const loader = useCallback(
    ({ page, limit }) => feeNewApi.listCollections({ page, limit, studentId, from, to }),
    [studentId, from, to],
  );
  const payments = useFeeNewPagedList(loader);

  return (
    <FeeNewCard title="Payment History" description="All collections recorded by the fee desk.">
      <PaymentFilters
        students={meta.students}
        classes={meta.classes}
        studentFilter={studentId}
        setStudentFilter={setStudentId}
        from={from}
        setFrom={setFrom}
        to={to}
        setTo={setTo}
      />
      <FeeNewTable
        headers={[
          "Receipt No.",
          "Title",
          "Student",
          "Amount",
          "Con.",
          "Payable",
          "Paid",
          "Due",
          "Payment date",
          "Receipt date",
          "Mode",
          "School Rc.No.",
          "Payment Note",
          "Status",
        ]}
        minWidth="min-w-[1500px]"
      >
        {payments.rows.map((row, index) => {
          const rowAllocations = Array.isArray(row.allocations) ? row.allocations : [];
          const title = rowAllocations.length
            ? rowAllocations.map((item) => headLabel(meta.heads, item, item.label || "Fee")).join(", ")
            : "Fee Payment";
          const rowAmount = row.grossPaise !== undefined
            ? paiseAmount(row.grossPaise)
            : row.amountPaise !== undefined
              ? paiseAmount(row.amountPaise)
              : rupeesToPaise(row.amount);
          const concession = paiseAmount(row.discountPaise);
          const payable = Math.max(0, rowAmount - concession);
          const paid = row.amountPaise !== undefined
            ? paiseAmount(row.amountPaise)
            : row.allocatedPaise !== undefined
              ? paiseAmount(row.allocatedPaise)
              : rupeesToPaise(row.amount);
          const due = row.dueAfterPaise !== undefined
            ? paiseAmount(row.dueAfterPaise)
            : Math.max(0, payable - paid);
          return (
            <tr key={idOf(row) || index} className="hover:bg-slate-50/60">
              <td className="px-3 py-2.5 font-semibold text-slate-800">{row.receiptNo || row.receiptNumber || idOf(row)}</td>
              <td className="px-3 py-2.5">{title}</td>
              <td className="px-3 py-2.5">{studentLabel(findById(meta.students, row.studentId) || row.studentId)}</td>
              <td className="px-3 py-2.5">{formatPaise(rowAmount)}</td>
              <td className="px-3 py-2.5">{formatPaise(concession)}</td>
              <td className="px-3 py-2.5">{formatPaise(payable)}</td>
              <td className="px-3 py-2.5">{formatPaise(paid)}</td>
              <td className="px-3 py-2.5">{formatPaise(due)}</td>
              <td className="px-3 py-2.5">{formatDateOnly(row.paymentDate)}</td>
              <td className="px-3 py-2.5">{formatDateOnly(row.createdAt)}</td>
              <td className="px-3 py-2.5">{row.paymentMode || row.mode || "—"}</td>
              <td className="px-3 py-2.5 text-slate-500">{row.schoolReceiptNo || row.referenceNo || "—"}</td>
              <td className="px-3 py-2.5">{row.remarks || row.paymentNote || "—"}</td>
              <td className="px-3 py-2.5"><FeeNewPill tone={statusTone(row.status || (row.cancelledAt ? "cancelled" : "paid"))}>{row.status || (row.cancelledAt ? "Cancelled" : "Paid")}</FeeNewPill></td>
            </tr>
          );
        })}
      </FeeNewTable>
      <FeeNewState loading={payments.loading} empty={!payments.loading && payments.rows.length === 0} emptyText="No collections found." />
      <FeeNewPager page={payments.page} limit={payments.limit} total={payments.total} totalPages={payments.totalPages} onPage={payments.goToPage} onLimit={payments.changeLimit} />
    </FeeNewCard>
  );
}

function formatReceiptDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function ReceiptField({ label, value, className = "" }) {
  return (
    <div className={`min-w-0 ${className}`}>
      <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
        {label}
      </div>
      <div className="mt-0.5 text-xs font-semibold text-slate-800 break-words">
        {value || "—"}
      </div>
    </div>
  );
}

function approvalActorLabel(actor) {
  if (!actor) return "—";
  if (typeof actor === "string") return actor;
  return String(
    actor.name ||
      actor.fullName ||
      actor.staffId ||
      actor.email ||
      actor.role ||
      actor.id ||
      "",
  ) || "—";
}

function ReceiptDetail({ detail, students = [], heads = [] }) {
  const allocations = Array.isArray(detail?.allocations) ? detail.allocations : [];
  const refunds = Array.isArray(detail?.refunds) ? detail.refunds : [];
  const student = findById(students, detail?.studentId) || detail?.studentId;
  const grossPaise = detail?.grossPaise ?? detail?.amountPaise ?? 0;
  const discountPaise = detail?.discountPaise ?? 0;
  const netPaise = detail?.amountPaise ?? detail?.allocatedPaise ?? 0;
  const lateFeePaise = detail?.lateFeePaise ?? 0;
  const refundedPaise = detail?.refundedPaise ?? 0;
  const cancelled =
    String(detail?.status || "").toLowerCase() === "cancelled" ||
    Boolean(detail?.cancellation?.cancelledAt);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 rounded-lg border border-slate-200 bg-slate-50/60 p-3">
        <ReceiptField label="Receipt no." value={detail?.receiptNo || detail?.receiptNumber} />
        <ReceiptField label="Student" value={studentLabel(student)} />
        <ReceiptField label="Payment date" value={formatDateOnly(detail?.paymentDate)} />
        <ReceiptField label="Receipt date" value={formatDateOnly(detail?.createdAt)} />
        <ReceiptField label="Mode" value={detail?.paymentMode || detail?.mode} />
        <ReceiptField label="Session" value={detail?.academicYear} />
        <ReceiptField label="Reference" value={detail?.referenceNo || detail?.utr} />
        <ReceiptField label="Status" value={detail?.status || (cancelled ? "cancelled" : "settled")} />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-lg border border-slate-200 p-3">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
            Gross total
          </div>
          <div className="mt-1 text-sm font-bold text-slate-800">
            {formatPaise(grossPaise)}
          </div>
        </div>
        <div className="rounded-lg border border-rose-200 bg-rose-50/40 p-3">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-rose-500">
            Late fee
          </div>
          <div className="mt-1 text-sm font-bold text-rose-700">
            {formatPaise(lateFeePaise)}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 p-3">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
            Discount
          </div>
          <div className="mt-1 text-sm font-bold text-amber-600">
            − {formatPaise(discountPaise)}
          </div>
          {detail?.discountLabel && (
            <div className="mt-0.5 text-[10px] text-slate-400">
              {detail.discountLabel}
            </div>
          )}
        </div>
        <div className="rounded-lg border border-[#4834b8]/20 bg-indigo-50/60 p-3">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-[#4834b8]">
            Net collected
          </div>
          <div className="mt-1 text-lg font-bold text-[#4834b8]">
            {formatPaise(netPaise)}
          </div>
          {Number(refundedPaise) > 0 && (
            <div className="mt-0.5 text-[10px] text-rose-600">
              Refunded {formatPaise(refundedPaise)}
            </div>
          )}
        </div>
      </div>

      {detail?.discountApproval?.status &&
        detail.discountApproval.status !== "not_required" && (
          <section className="rounded-lg border border-amber-200 bg-amber-50/40 p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-slate-800">
                Discount approval trail
              </div>
              <FeeNewPill tone={approvalStatusTone(detail.discountApproval.status)}>
                {approvalStatusLabel(detail.discountApproval.status)}
              </FeeNewPill>
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <ReceiptField
                label="Requested by"
                value={approvalActorLabel(detail.discountApproval.requester)}
              />
              <ReceiptField
                label="Approved by"
                value={approvalActorLabel(detail.discountApproval.approver)}
              />
              <ReceiptField
                label="Verified by"
                value={approvalActorLabel(detail.discountApproval.verifier)}
              />
              <ReceiptField label="Reason" value={detail.discountApproval.reason} />
              <ReceiptField
                label="Approved at"
                value={formatReceiptDate(detail.discountApproval.approvedAt)}
              />
              <ReceiptField
                label="Verified at"
                value={formatReceiptDate(detail.discountApproval.verifiedAt)}
              />
              <ReceiptField
                label="Approval ID"
                value={idOf(detail.discountApproval.approvalId)}
              />
              <ReceiptField
                label="Discount amount"
                value={formatPaise(discountPaise)}
              />
            </div>
          </section>
        )}

      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-bold text-slate-800">Fee head allocations</h3>
          <span className="text-[10px] text-slate-400">
            {allocations.length} allocation{allocations.length === 1 ? "" : "s"}
          </span>
        </div>
        {allocations.length > 0 ? (
          <FeeNewTable
            headers={["Fee head", "Due date", "Base", "Late fee", "Discount", "Allocated", "Refunded (base / late)", "Net"]}
            minWidth="min-w-[1060px]"
          >
            {allocations.map((item, index) => {
              const baseRefund = paiseAmount(item.refundedPaise);
              const lateRefund = paiseAmount(item.lateFeeRefundedPaise);
              return (
                <tr key={idOf(item) || index} className="hover:bg-slate-50/60">
                  <td className="px-3 py-2.5">
                    <div className="font-semibold text-slate-800">
                      {headLabel(heads, item, "Fee head")}
                    </div>
                    {item.dueLabel && (
                      <div className="text-[10px] text-slate-400">{item.dueLabel}</div>
                    )}
                  </td>
                  <td className="px-3 py-2.5">{formatDateOnly(item.dueDate)}</td>
                  <td className="px-3 py-2.5">{formatPaise(paiseAmount(item.basePaise))}</td>
                  <td className="px-3 py-2.5">{formatPaise(paiseAmount(item.lateFeePaise))}</td>
                  <td className="px-3 py-2.5">{formatPaise(paiseAmount(item.discountPaise))}</td>
                  <td className="px-3 py-2.5">{formatPaise(paiseAmount(item.amountPaise ?? item.amount ?? 0))}</td>
                  <td className="px-3 py-2.5 text-rose-600">
                    {formatPaise(baseRefund)} / {formatPaise(lateRefund)}
                  </td>
                  <td className="px-3 py-2.5 font-semibold">
                    {formatPaise(
                      item.netPaise ??
                        Math.max(
                          0,
                          paiseAmount(item.amountPaise ?? item.amount ?? 0) -
                            baseRefund -
                            lateRefund,
                        ),
                    )}
                  </td>
                </tr>
              );
            })}
          </FeeNewTable>
        ) : (
          <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/60 p-3 text-[11px] text-slate-500">
            Detailed allocations are not available for this receipt.
          </div>
        )}
      </section>

      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-bold text-slate-800">Refunds &amp; reversals</h3>
          <span className="text-[10px] text-slate-400">
            {refunds.length} record{refunds.length === 1 ? "" : "s"}
          </span>
        </div>
        {refunds.length > 0 ? (
          <FeeNewTable headers={["Date", "Type", "Amount", "Reason", "Approved by"]} minWidth="min-w-[620px]">
            {refunds.map((item, index) => (
              <tr key={idOf(item) || index} className="hover:bg-slate-50/60">
                <td className="px-3 py-2.5">{formatReceiptDate(item.createdAt)}</td>
                <td className="px-3 py-2.5">
                  <FeeNewPill tone={item.type === "reversal" ? "amber" : "red"}>
                    {item.type}
                  </FeeNewPill>
                </td>
                <td className="px-3 py-2.5 font-semibold">{formatPaise(item.amountPaise)}</td>
                <td className="px-3 py-2.5">{item.reason || "—"}</td>
                <td className="px-3 py-2.5">{item.approvedBy || "—"}</td>
              </tr>
            ))}
          </FeeNewTable>
        ) : (
          <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/60 p-3 text-[11px] text-slate-500">
            No refund or reversal has been recorded against this receipt.
          </div>
        )}
      </section>

      {(detail?.remarks || detail?.cancellation?.reason) && (
        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
              Remarks
            </div>
            <div className="mt-0.5 text-xs text-slate-700">{detail?.remarks || "—"}</div>
          </div>
          {cancelled && (
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                Cancellation reason
              </div>
              <div className="mt-0.5 text-xs text-rose-600">
                {detail?.cancellation?.reason || "—"}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function ReceiptsScreen({ meta }) {
  const [studentId, setStudentId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [detail, setDetail] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const loader = useCallback(
    ({ page, limit }) => feeNewApi.listCollections({ page, limit, studentId, from, to }),
    [studentId, from, to],
  );
  const receipts = useFeeNewPagedList(loader);

  const view = async (row) => {
    try {
      const body = await feeNewApi.getReceipt(idOf(row));
      setDetail(body?.data ?? body ?? row);
    } catch (error) {
      toast.error(error.message);
    }
  };

  const cancel = async () => {
    if (!reason.trim()) {
      toast.error("Cancellation reason is mandatory");
      return;
    }
    setBusy(true);
    try {
      await feeNewApi.cancelReceipt(idOf(cancelTarget), { reason: reason.trim() });
      toast.success("Receipt cancelled");
      setCancelTarget(null);
      setReason("");
      setDetail(null);
      await receipts.reload();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <FeeNewCard title="Receipts" description="Open a receipt to view details or cancel it with a mandatory reason.">
      <PaymentFilters
        students={meta.students}
        classes={meta.classes}
        studentFilter={studentId}
        setStudentFilter={setStudentId}
        from={from}
        setFrom={setFrom}
        to={to}
        setTo={setTo}
      />
      <FeeNewTable
        headers={["Receipt no.", "Payment date", "Receipt date", "Student", "Amount", "Mode", "Status", "Actions"]}
        minWidth="min-w-[1050px]"
      >
        {receipts.rows.map((row, index) => (
          <tr key={idOf(row) || index} className="hover:bg-slate-50/60">
            <td className="px-3 py-2.5 font-semibold text-slate-800">{row.receiptNo || row.receiptNumber || idOf(row)}</td>
            <td className="px-3 py-2.5">{formatDateOnly(row.paymentDate)}</td>
            <td className="px-3 py-2.5">{formatDateOnly(row.createdAt)}</td>
            <td className="px-3 py-2.5">{studentLabel(findById(meta.students, row.studentId) || row.studentId)}</td>
            <td className="px-3 py-2.5">
              {row.amountPaise !== undefined ? formatPaise(row.amountPaise) : `₹${Number(row.amount || 0).toLocaleString("en-IN")}`}
            </td>
            <td className="px-3 py-2.5">{row.paymentMode || row.mode || "—"}</td>
            <td className="px-3 py-2.5"><FeeNewPill tone={statusTone(row.status || (row.cancelledAt ? "cancelled" : "paid"))}>{row.status || (row.cancelledAt ? "Cancelled" : "Paid")}</FeeNewPill></td>
            <td className="px-3 py-2.5">
              <div className="flex items-center gap-1">
                <FeeNewButton size="sm" title="View receipt" onClick={() => view(row)}><Eye size={13} /></FeeNewButton>
                <FeeNewButton size="sm" variant="danger" title="Cancel receipt" disabled={row.cancelledAt || String(row.status).toLowerCase() === "cancelled"} onClick={() => { setCancelTarget(row); setReason(""); }}><Ban size={13} /></FeeNewButton>
              </div>
            </td>
          </tr>
        ))}
      </FeeNewTable>
      <FeeNewState loading={receipts.loading} empty={!receipts.loading && receipts.rows.length === 0} emptyText="No receipts found." />
      <FeeNewPager page={receipts.page} limit={receipts.limit} total={receipts.total} totalPages={receipts.totalPages} onPage={receipts.goToPage} onLimit={receipts.changeLimit} />

      <FeeNewModal
        open={Boolean(detail)}
        title={`Receipt ${detail?.receiptNo || detail?.receiptNumber || ""}`}
        onClose={() => setDetail(null)}
        width="max-w-3xl"
        footer={
          <>
            <FeeNewButton onClick={() => setDetail(null)}>Close</FeeNewButton>
            <FeeNewButton
              variant="danger"
              disabled={
                String(detail?.status || "").toLowerCase() === "cancelled" ||
                Boolean(detail?.cancellation?.cancelledAt)
              }
              onClick={() => { setCancelTarget(detail); setReason(""); }}
            >
              <Ban size={13} /> Cancel Receipt
            </FeeNewButton>
          </>
        }
      >
        <ReceiptDetail detail={detail} students={meta.students} heads={meta.heads} />
      </FeeNewModal>

      <FeeNewConfirm
        open={Boolean(cancelTarget)}
        title="Cancel receipt?"
        message="Cancellation requires a reason. This action is recorded in the audit trail."
        confirmLabel="Cancel Receipt"
        busy={busy}
        onClose={() => setCancelTarget(null)}
        onConfirm={cancel}
      >
        <FeeNewField label="Reason" required>
          <textarea rows={3} className={feeNewFieldClass} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Enter cancellation reason" />
        </FeeNewField>
      </FeeNewConfirm>
    </FeeNewCard>
  );
}

function RefundsScreen({ meta }) {
  const [paymentId, setPaymentId] = useState("");
  const [type, setType] = useState("refund");
  const [allocationAmounts, setAllocationAmounts] = useState({});
  const [reason, setReason] = useState("");
  const [approverId, setApproverId] = useState("");
  const [busy, setBusy] = useState(false);
  const [receiptDetail, setReceiptDetail] = useState(null);

  const payments = useFeeNewList(
    useCallback(() => feeNewApi.listCollections({ limit: 100 }), []),
  );
  const refundLoader = useCallback(
    ({ page, limit }) => feeNewApi.listRefunds({ page, limit }),
    [],
  );
  const refunds = useFeeNewPagedList(refundLoader);
  const employees = Array.isArray(meta.employees) ? meta.employees : [];

  const loadPayment = async (value) => {
    setPaymentId(value);
    setAllocationAmounts({});
    setReceiptDetail(null);
    if (!value) return;
    try {
      const body = await feeNewApi.getReceipt(value);
      setReceiptDetail(body?.data ?? body ?? null);
    } catch (error) {
      toast.error(error.message);
    }
  };

  const allocations = Array.isArray(receiptDetail?.allocations)
    ? receiptDetail.allocations
    : [];

  const submit = async (event) => {
    event.preventDefault();
    if (!paymentId) {
      toast.error("Select a payment to refund or reverse");
      return;
    }
    if (!approverId) {
      toast.error("Select an employee to request approval from");
      return;
    }
    if (!reason.trim()) {
      toast.error("Reason is required");
      return;
    }
    const payloadAllocations = allocations
      .map((item) => ({
        allocationId: idOf(item),
        amount: Number(allocationAmounts[idOf(item)] || 0),
      }))
      .filter((item) => item.allocationId && item.amount > 0);
    if (payloadAllocations.length === 0) {
      toast.error("Enter an amount for at least one allocation");
      return;
    }
    setBusy(true);
    try {
      await feeNewApi.createRefund({
        paymentId,
        type,
        allocations: payloadAllocations,
        reason: reason.trim(),
        approverId,
        idempotencyKey: newIdempotencyKey(),
      });
      toast.success(
        type === "refund"
          ? "Refund approval request sent"
          : "Reversal approval request sent",
      );
      setPaymentId("");
      setReceiptDetail(null);
      setAllocationAmounts({});
      setReason("");
      setApproverId("");
      await refunds.reload();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  };

  const reviewRefund = async (row, action) => {
    setBusy(true);
    try {
      if (action === "approve") {
        await feeNewApi.approveRefund(idOf(row));
        toast.success("Approved — refund processed");
      } else {
        await feeNewApi.rejectRefund(idOf(row), {
          reason: "Rejected by approver",
        });
        toast.success("Approval request rejected");
      }
      if (paymentId) await loadPayment(paymentId);
      await refunds.reload();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <FeeNewCard title="Refunds & Reversals" description="Send a refund or reversal for employee approval; money moves only after approval.">
        <form id="fee-new-refund-form" onSubmit={submit} className="grid sm:grid-cols-3 gap-3">
          <FeeNewField label="Payment" required>
            <select className={feeNewFieldClass} value={paymentId} onChange={(event) => loadPayment(event.target.value)}>
              <option value="">Select payment</option>
              {payments.rows.map((row) => (
                <option key={idOf(row)} value={idOf(row)}>
                  {row.receiptNo || idOf(row)} · {studentLabel(findById(meta.students, row.studentId) || row.studentId)}
                </option>
              ))}
            </select>
          </FeeNewField>
          <FeeNewField label="Type">
            <select className={feeNewFieldClass} value={type} onChange={(event) => setType(event.target.value)}>
              <option value="refund">Refund</option>
              <option value="reversal">Reversal</option>
            </select>
          </FeeNewField>
          <FeeNewField label="Approval requested from" required>
            <select className={feeNewFieldClass} value={approverId} onChange={(event) => setApproverId(event.target.value)}>
              <option value="">Select employee</option>
              {employees.map((employee) => (
                <option key={idOf(employee)} value={idOf(employee)}>
                  {employee.fullName || employee.name || employee.email}
                  {employee.staffRole ? ` · ${employee.staffRole}` : ""}
                </option>
              ))}
            </select>
          </FeeNewField>
          <FeeNewField label="Reason" required className="sm:col-span-3">
            <textarea rows={2} className={feeNewFieldClass} value={reason} onChange={(event) => setReason(event.target.value)} />
          </FeeNewField>
        </form>

        {paymentId && (
          <div className="mt-4 border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-3 py-2 bg-slate-50 text-[11px] font-bold text-slate-700">
              Payment allocations {receiptDetail ? `· ${allocations.length}` : "· loading…"}
            </div>
            {allocations.length > 0 ? (
              <FeeNewTable headers={["Allocation", "Due", "Allocated", "Refund amount (₹)"]} minWidth="min-w-[620px]">
                {allocations.map((item, index) => (
                  <tr key={idOf(item) || index} className="hover:bg-slate-50/60">
                    <td className="px-3 py-2.5">{idOf(item)}</td>
                    <td className="px-3 py-2.5">{item.dueId ? idOf(item.dueId) : "—"}</td>
                    <td className="px-3 py-2.5">
                      {item.amountPaise !== undefined ? formatPaise(item.amountPaise) : `₹${Number(item.amount || 0).toLocaleString("en-IN")}`}
                    </td>
                    <td className="px-3 py-2.5">
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        className={`${feeNewFieldClass} w-32`}
                        value={allocationAmounts[idOf(item)] ?? ""}
                        onChange={(event) => setAllocationAmounts({ ...allocationAmounts, [idOf(item)]: event.target.value })}
                      />
                    </td>
                  </tr>
                ))}
              </FeeNewTable>
            ) : (
              <p className="px-3 py-4 text-[11px] text-slate-400">No allocation details returned for this payment.</p>
            )}
          </div>
        )}

        <div className="mt-4 flex justify-end">
          <FeeNewButton type="submit" variant="primary" disabled={busy} form="fee-new-refund-form">
            <RotateCcw size={13} /> {busy ? "Sending…" : "Send for Approval"}
          </FeeNewButton>
        </div>
      </FeeNewCard>

      <FeeNewCard title="Refund Register" description="Server-paginated refund and reversal history.">
        <FeeNewTable headers={["Date", "Payment", "Type", "Amount", "Reason", "Approver", "Status", "Action"]} minWidth="min-w-[900px]">
          {refunds.rows.map((row, index) => {
            const employee = findById(employees, row.approverId);
            return (
              <tr key={idOf(row) || index} className="hover:bg-slate-50/60">
                <td className="px-3 py-2.5">{String(row.createdAt || row.date || "").slice(0, 10) || "—"}</td>
                <td className="px-3 py-2.5">{idOf(row.paymentId) || "—"}</td>
                <td className="px-3 py-2.5 capitalize">{row.type || "refund"}</td>
                <td className="px-3 py-2.5">
                  {row.amountPaise !== undefined ? formatPaise(row.amountPaise) : `₹${Number(row.amount || 0).toLocaleString("en-IN")}`}
                </td>
                <td className="px-3 py-2.5">{row.reason || "—"}</td>
                <td className="px-3 py-2.5">
                  {row.approverName || employee?.fullName || employee?.name || "—"}
                </td>
                <td className="px-3 py-2.5">
                  <FeeNewPill tone={statusTone(row.status || "pending")}>
                    {row.status || "pending"}
                  </FeeNewPill>
                </td>
                <td className="px-3 py-2.5">
                  {row.status === "pending" ? (
                    <div className="flex flex-wrap gap-1.5">
                      <FeeNewButton size="sm" variant="primary" disabled={busy} onClick={() => reviewRefund(row, "approve")}>
                        Approve
                      </FeeNewButton>
                      <FeeNewButton size="sm" variant="danger" disabled={busy} onClick={() => reviewRefund(row, "reject")}>
                        Reject
                      </FeeNewButton>
                    </div>
                  ) : (
                    row.approvedBy || "—"
                  )}
                </td>
              </tr>
            );
          })}
        </FeeNewTable>
        <FeeNewState loading={refunds.loading} empty={!refunds.loading && refunds.rows.length === 0} emptyText="No refunds or reversals recorded." />
        <FeeNewPager page={refunds.page} limit={refunds.limit} total={refunds.total} totalPages={refunds.totalPages} onPage={refunds.goToPage} onLimit={refunds.changeLimit} />
      </FeeNewCard>
    </div>
  );
}

export default function FeeNewCollection({ screen, meta, session, onCollected }) {
  switch (screen) {
    case "payments":
      return <PaymentsScreen meta={meta} />;
    case "receipts":
      return <ReceiptsScreen meta={meta} />;
    case "refunds":
      return <RefundsScreen meta={meta} />;
    case "collect":
    default:
      return <CollectFeeScreen meta={meta} session={session} onCollected={onCollected} />;
  }
}
