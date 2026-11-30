import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "react-toastify";
import { Ban, ChevronDown, Eye, Plus, RotateCcw, Search, Trash2, X } from "lucide-react";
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
  effectiveDueStatus,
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
  { key: "collect", label: "Collect Fee" },
  { key: "payments", label: "Payment History" },
  { key: "receipts", label: "Receipts" },
  { key: "refunds", label: "Refunds & Reversals" },
];

const dateKey = (value) => (value ? String(value).slice(0, 10) : "");

const clampPaise = (value, max) => {
  const safe = Number.isFinite(value) ? value : 0;
  return Math.min(Math.max(safe, 0), Math.max(0, max));
};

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
  const [paymentMode, setPaymentMode] = useState("Cash");
  const [paymentDate, setPaymentDate] = useState(todayISO());
  const [referenceNo, setReferenceNo] = useState("");
  const [utrs, setUtrs] = useState([""]);
  const [remarks, setRemarks] = useState("");
  const [busy, setBusy] = useState(false);

  const paymentModes = useMemo(
    () => normalizeFeePaymentModes(meta.paymentModes),
    [meta.paymentModes],
  );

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

  useEffect(() => {
    setSelection({});
    setDiscountId("");
    setCustomDiscount("");
    dues.goToPage(1);
  }, [studentId, dues.goToPage]);

  const amountForDue = useCallback(
    (due) => {
      const entry = selection[idOf(due)];
      if (!entry?.checked) return 0;
      const entered = entry.amount === "" ? 0 : rupeesToPaise(entry.amount);
      return clampPaise(entered, outstandingOf(due));
    },
    [selection],
  );

  const toggleDue = (due) => {
    const key = idOf(due);
    setSelection((current) => {
      const next = { ...current };
      if (next[key]?.checked) delete next[key];
      else {
        next[key] = {
          checked: true,
          amount: paiseToRupees(outstandingOf(due)),
        };
      }
      return next;
    });
  };

  const setDueAmount = (due, raw) => {
    const key = idOf(due);
    const numeric = Number(raw);
    const maxRupees = Number(paiseToRupees(outstandingOf(due)));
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
    () => dues.rows.filter((due) => selection[idOf(due)]?.checked),
    [dues.rows, selection],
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
          }
        : null;
      await feeNewApi.createCollection({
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
      setSelection({});
      setDiscountId("");
      setCustomDiscount("");
      setReferenceNo("");
      setUtrs([""]);
      setRemarks("");
      await Promise.all([dues.reload(), onCollected?.()]);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <FeeNewCard title="Collect Fee" description="Select dues — gross total, discount and payable amount are calculated automatically.">
        <div className="flex flex-wrap items-end gap-3 mb-4">
          <FeeNewField
            label="Student"
            required
            hint="Type a name, mobile number, class, section, roll number or admission number."
          >
            <StudentSearchSelect
              students={meta.students}
              classes={meta.classes}
              value={studentId}
              onChange={setStudentId}
              placeholder="Search student by name / mobile / class…"
            />
          </FeeNewField>
          <FeeNewButton size="sm" onClick={dues.reload} disabled={!hasStudent}><Search size={13} /> Refresh dues</FeeNewButton>
        </div>

        <form id="fee-new-collection-form" onSubmit={submit} className="space-y-4">
          <div className="border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-3 py-2 bg-slate-50 text-[11px] font-bold text-slate-700">
              Outstanding dues {hasStudent ? `· ${dues.rows.length} loaded` : "· no student selected"}
            </div>
            {hasStudent ? (
              <>
                <FeeNewTable headers={["Select", "Head / Label", "Due date", "Outstanding", "Status", "Selected amount (editable)"]}>
                  {dues.rows.map((due) => {
                    const effective = effectiveDueStatus(due);
                    const isSelected = Boolean(selection[idOf(due)]?.checked);
                    return (
                      <tr key={idOf(due)} className={isSelected ? "bg-indigo-50/40" : "hover:bg-slate-50/60"}>
                        <td className="px-3 py-2.5">
                          <input type="checkbox" className="accent-[#4834b8] cursor-pointer" checked={isSelected} onChange={() => toggleDue(due)} />
                        </td>
                        <td className="px-3 py-2.5">
                          {headLabel(meta.heads, due, due.label || due.name || "Fee due")}
                        </td>
                        <td className="px-3 py-2.5">{due.dueDate || "—"}</td>
                        <td className="px-3 py-2.5 font-semibold">{formatPaise(outstandingOf(due))}</td>
                        <td className="px-3 py-2.5"><FeeNewPill tone={statusTone(effective)}>{effective}</FeeNewPill></td>
                        <td className="px-3 py-2.5">
                          {isSelected ? (
                            <div className="flex flex-col gap-1">
                              <input
                                type="number"
                                min="0"
                                max={paiseToRupees(outstandingOf(due))}
                                step="0.01"
                                className={`${feeNewFieldClass} w-28`}
                                value={selection[idOf(due)]?.amount ?? ""}
                                onChange={(event) => setDueAmount(due, event.target.value)}
                                aria-label={`Payable amount for ${headLabel(meta.heads, due, due.label || due.name || "fee due")}`}
                              />
                              <span className="text-[10px] text-slate-400">
                                Max {formatPaise(outstandingOf(due))}
                              </span>
                            </div>
                          ) : (
                            "—"
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </FeeNewTable>
                <FeeNewState loading={dues.loading} empty={!dues.loading && dues.rows.length === 0} emptyText="No dues found for this student." />
                <FeeNewPager page={dues.page} limit={dues.limit} total={dues.total} totalPages={dues.totalPages} onPage={dues.goToPage} onLimit={dues.changeLimit} />
              </>
            ) : (
              <FeeNewState empty emptyText="Select a student to see their dues." />
            )}
          </div>

          <div className="grid sm:grid-cols-3 gap-3">
            <FeeNewField label="Payment mode">
              <select className={feeNewFieldClass} value={paymentMode} onChange={(event) => setPaymentMode(event.target.value)}>
                {paymentModes.map((value) => (
                  <option key={value} value={value}>
                    {feePaymentModeLabel(value)}
                  </option>
                ))}
              </select>
            </FeeNewField>
            <FeeNewField label="Payment date" required>
              <input type="date" className={feeNewFieldClass} value={paymentDate} onChange={(event) => setPaymentDate(event.target.value)} />
            </FeeNewField>
            <FeeNewField
              label="Discount"
              hint={availableDiscounts.length ? "Applicable rules for this selection" : "No configured rule matches this selection"}
            >
              <select
                className={feeNewFieldClass}
                value={discountId}
                onChange={(event) => setDiscountId(event.target.value)}
                disabled={grossPaise <= 0}
              >
                <option value="">No discount</option>
                {availableDiscounts.map(({ rule, amountPaise }) => (
                  <option key={idOf(rule)} value={idOf(rule)}>
                    {rule.name} · {formatPaise(amountPaise)}
                  </option>
                ))}
                <option value="custom">Custom discount</option>
              </select>
            </FeeNewField>
            {isCustomDiscount && (
              <FeeNewField
                label="Custom discount (₹)"
                required
                hint={`Maximum ${formatPaise(grossPaise)} — higher amounts are capped automatically`}
              >
                <input
                  type="number"
                  min="0"
                  max={maxCustomDiscountRupees}
                  step="0.01"
                  className={feeNewFieldClass}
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
                  placeholder="Enter discount amount"
                />
              </FeeNewField>
            )}
            <FeeNewField label="Reference no." hint={["Cheque", "Bank Transfer"].includes(paymentMode) ? "Required for this mode" : "Optional"}>
              <input className={feeNewFieldClass} value={referenceNo} onChange={(event) => setReferenceNo(event.target.value)} />
            </FeeNewField>
            {paymentModeRequiresUtr(paymentMode) ? (
              <div className="sm:col-span-2 rounded-lg border border-indigo-200 bg-indigo-50/40 p-3">
                <FeeNewField
                  label="UPI UTR"
                  required
                  hint="Enter one UTR per UPI transaction"
                >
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
            <FeeNewField label="Remarks">
              <input className={feeNewFieldClass} value={remarks} onChange={(event) => setRemarks(event.target.value)} />
            </FeeNewField>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-50 border border-slate-200 px-3 py-2.5">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600">
              <span>{selectedDues.length} due(s) selected</span>
              <span>Gross <span className="font-bold text-slate-900">{formatPaise(grossPaise)}</span></span>
              <span>Discount <span className="font-bold text-rose-600">−{formatPaise(discountPaise)}</span></span>
              <span>To collect <span className="font-bold text-slate-900">{formatPaise(netPaise)}</span></span>
            </div>
            <FeeNewButton type="submit" variant="primary" disabled={busy || netPaise <= 0}>
              {busy ? "Recording…" : "Record Collection"}
            </FeeNewButton>
          </div>
        </form>
      </FeeNewCard>
    </div>
  );
}

const paiseAmount = (value) => {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  return Math.round(amount);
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
      <FeeNewTable headers={["Date", "Receipt", "Student", "Mode", "Amount", "Reference", "Status"]}>
        {payments.rows.map((row, index) => (
          <tr key={idOf(row) || index} className="hover:bg-slate-50/60">
            <td className="px-3 py-2.5">{row.paymentDate || String(row.createdAt || "").slice(0, 10) || "—"}</td>
            <td className="px-3 py-2.5 font-semibold text-slate-800">{row.receiptNo || row.receiptNumber || idOf(row)}</td>
            <td className="px-3 py-2.5">{studentLabel(findById(meta.students, row.studentId) || row.studentId)}</td>
            <td className="px-3 py-2.5">{row.paymentMode || row.mode || "—"}</td>
            <td className="px-3 py-2.5">
              {row.amountPaise !== undefined ? formatPaise(row.amountPaise) : `₹${Number(row.amount || 0).toLocaleString("en-IN")}`}
            </td>
            <td className="px-3 py-2.5 text-slate-500">{row.referenceNo || row.utr || "—"}</td>
            <td className="px-3 py-2.5"><FeeNewPill tone={statusTone(row.status || (row.cancelledAt ? "cancelled" : "paid"))}>{row.status || (row.cancelledAt ? "Cancelled" : "Paid")}</FeeNewPill></td>
          </tr>
        ))}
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

function ReceiptDetail({ detail, students = [], heads = [] }) {
  const allocations = Array.isArray(detail?.allocations) ? detail.allocations : [];
  const refunds = Array.isArray(detail?.refunds) ? detail.refunds : [];
  const student = findById(students, detail?.studentId) || detail?.studentId;
  const grossPaise = detail?.grossPaise ?? detail?.amountPaise ?? 0;
  const discountPaise = detail?.discountPaise ?? 0;
  const netPaise = detail?.amountPaise ?? detail?.allocatedPaise ?? 0;
  const refundedPaise = detail?.refundedPaise ?? 0;
  const cancelled =
    String(detail?.status || "").toLowerCase() === "cancelled" ||
    Boolean(detail?.cancellation?.cancelledAt);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 rounded-lg border border-slate-200 bg-slate-50/60 p-3">
        <ReceiptField label="Receipt no." value={detail?.receiptNo || detail?.receiptNumber} />
        <ReceiptField label="Student" value={studentLabel(student)} />
        <ReceiptField label="Payment date" value={formatReceiptDate(detail?.paymentDate)} />
        <ReceiptField label="Mode" value={detail?.paymentMode || detail?.mode} />
        <ReceiptField label="Session" value={detail?.academicYear} />
        <ReceiptField label="Reference" value={detail?.referenceNo || detail?.utr} />
        <ReceiptField label="Status" value={detail?.status || (cancelled ? "cancelled" : "settled")} />
        <ReceiptField label="Recorded" value={formatReceiptDate(detail?.createdAt)} />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-lg border border-slate-200 p-3">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
            Gross total
          </div>
          <div className="mt-1 text-sm font-bold text-slate-800">
            {formatPaise(grossPaise)}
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

      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-bold text-slate-800">Fee head allocations</h3>
          <span className="text-[10px] text-slate-400">
            {allocations.length} allocation{allocations.length === 1 ? "" : "s"}
          </span>
        </div>
        {allocations.length > 0 ? (
          <FeeNewTable headers={["Fee head", "Due date", "Allocated", "Refunded", "Net"]} minWidth="min-w-[620px]">
            {allocations.map((item, index) => (
              <tr key={idOf(item) || index} className="hover:bg-slate-50/60">
                <td className="px-3 py-2.5">
                  <div className="font-semibold text-slate-800">
                    {headLabel(heads, item, "Fee head")}
                  </div>
                  {item.dueLabel && (
                    <div className="text-[10px] text-slate-400">{item.dueLabel}</div>
                  )}
                </td>
                <td className="px-3 py-2.5">{formatReceiptDate(item.dueDate)}</td>
                <td className="px-3 py-2.5">{formatPaise(item.amountPaise ?? item.amount ?? 0)}</td>
                <td className="px-3 py-2.5">{formatPaise(item.refundedPaise || 0)}</td>
                <td className="px-3 py-2.5 font-semibold">
                  {formatPaise(
                    item.netPaise ??
                      Math.max(
                        0,
                        Number(item.amountPaise ?? item.amount ?? 0) -
                          Number(item.refundedPaise || 0),
                      ),
                  )}
                </td>
              </tr>
            ))}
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
      <FeeNewTable headers={["Receipt no.", "Date", "Student", "Amount", "Mode", "Status", "Actions"]}>
        {receipts.rows.map((row, index) => (
          <tr key={idOf(row) || index} className="hover:bg-slate-50/60">
            <td className="px-3 py-2.5 font-semibold text-slate-800">{row.receiptNo || row.receiptNumber || idOf(row)}</td>
            <td className="px-3 py-2.5">{row.paymentDate || String(row.createdAt || "").slice(0, 10) || "—"}</td>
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
