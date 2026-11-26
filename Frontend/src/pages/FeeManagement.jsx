import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { toast } from "react-toastify";
import {
  CalendarDays,
  Download,
  FileText,
  Receipt,
  Search,
  Trash2,
} from "lucide-react";
import ReferenceFeeDesk from "../components/ReferenceFeeDesk";
import FinanceOfficeShell, {
  FinanceButton,
  FinanceField,
  FinanceModal,
  FinanceStatCard,
  FinanceTable,
  FinanceTabs,
  financeFieldClass,
} from "../components/FinanceOfficeShell";
import {
  apiErrorMessage,
  asArray,
  financeHttp,
  financeResponseData,
  money,
} from "../lib/financeApi";
import { nextFinanceId, useFinanceCollection } from "../lib/financeStore";
import {
  ACADEMIC_SESSION,
  FEE_SLABS_SEED,
  PAYMENT_MODES,
} from "../lib/financeConstants";
import { compareClassNames } from "../utils/sortClasses";
import {
  backendPaymentMode,
  classLabel,
  classSection,
  daysBetween,
  downloadCsv,
  paymentModeLabel,
  sortByClassName,
  studentAdmission,
  studentMobile,
  studentName,
  todayISO,
} from "../lib/financeHelpers";

const TABS = [
  { key: "counter", label: "Fee Collection Counter" },
  { key: "receipts", label: "Receipts & Audit" },
  { key: "defaulters", label: "Defaulters" },
  { key: "cashbook", label: "Day-End Cashbook" },
  { key: "slabs", label: "Class Fee Slabs" },
];

const INSTALLMENT_DUE_MONTHS = [3, 6, 9, 12];

function displayClassName(value) {
  const label = String(value || "").trim();
  if (!label) return "";
  return /^class\b/i.test(label) ? label : `Class ${label}`;
}

function dueDateFor(key, index, session = ACADEMIC_SESSION) {
  const startYear = Number(String(session).slice(0, 4)) || 2026;
  const month = INSTALLMENT_DUE_MONTHS[index % 4] ?? 12;
  const year = startYear + (month === 12 && index > 2 ? 1 : 0);
  return `${year}-${String(month + 1).padStart(2, "0")}-15`;
}

function StatusPill({ children, tone = "slate" }) {
  const toneClass =
    tone === "green"
      ? "bg-emerald-50 text-emerald-700"
      : tone === "rose"
        ? "bg-rose-50 text-rose-700"
        : tone === "amber"
          ? "bg-amber-50 text-amber-700"
          : "bg-slate-100 text-slate-600";
  return (
    <span
      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${toneClass}`}
    >
      {children}
    </span>
  );
}

function ClassicFeeManagement() {
  const [, setSearchParams] = useSearchParams();
  const [tab, setTab] = useState(TABS[0].key);
  const [students, setStudents] = useState([]);
  const [classes, setClasses] = useState([]);
  const [receipts, setReceipts] = useState([]);
  const [defaulters, setDefaulters] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selectedStudentId, setSelectedStudentId] = useState("");
  const [feeDetails, setFeeDetails] = useState(null);
  const [selectedPeriods, setSelectedPeriods] = useState([]);
  const [includeFine, setIncludeFine] = useState(false);
  const [paymentMode, setPaymentMode] = useState("Cash");
  const [receiptDate, setReceiptDate] = useState(todayISO());
  const [amount, setAmount] = useState(0);
  const [remarks, setRemarks] = useState("");
  const [classFilter, setClassFilter] = useState("All Classes");
  const [cashbookDate, setCashbookDate] = useState("");
  const [modal, setModal] = useState({ type: "", row: null });
  const [cancellationReason, setCancellationReason] = useState("");

  const [slabs] = useFinanceCollection("fee-slabs", FEE_SLABS_SEED);
  const [receiptAudits, setReceiptAudits] = useFinanceCollection(
    "receipt-audits",
    [],
  );

  const loadStudents = useCallback(async () => {
    const [studentsRes, classesRes] = await Promise.allSettled([
      financeHttp.get("/students"),
      financeHttp.get("/classes/all"),
    ]);
    if (studentsRes.status === "fulfilled") {
      const rows = sortByClassName(
        asArray(financeResponseData(studentsRes.value, [])),
      );
      setStudents(rows);
      setSelectedStudentId((current) => {
        const stillValid = rows.some(
          (student) => String(student._id) === String(current),
        );
        return stillValid ? current : String(rows[0]?._id || "");
      });
    }
    if (classesRes.status === "fulfilled") {
      setClasses(
        sortByClassName(asArray(financeResponseData(classesRes.value, []))),
      );
    }
  }, []);

  const loadReceipts = useCallback(async () => {
    const res = await financeHttp
      .get("/fee-history", { params: { limit: 500 } })
      .catch(() => null);
    if (res) setReceipts(asArray(financeResponseData(res, [])));
  }, []);

  const loadDefaulters = useCallback(async () => {
    const res = await financeHttp
      .get("/fees/defaulters", { params: { limit: 500 } })
      .catch(() => null);
    if (res) {
      const data = res.data;
      setDefaulters(
        asArray(data?.defaulters ?? data?.data ?? data?.students ?? data),
      );
    }
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    await Promise.allSettled([loadStudents(), loadReceipts(), loadDefaulters()]);
    setLoading(false);
  }, [loadStudents, loadReceipts, loadDefaulters]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const loadFeeDetails = useCallback(async (studentId) => {
    if (!studentId) {
      setFeeDetails(null);
      return;
    }
    const res = await financeHttp
      .get(`/fees/student/${studentId}/heads`)
      .catch(() => null);
    const data = res?.data;
    setFeeDetails(data?.success ? data : null);
    const installments = asArray(data?.installments);
    setSelectedPeriods(
      installments
        .filter((row) => row.status !== "paid" && Number(row.dueAmount) > 0)
        .map((row) => row.key),
    );
  }, []);

  useEffect(() => {
    if (selectedStudentId) loadFeeDetails(selectedStudentId);
  }, [selectedStudentId, loadFeeDetails]);

  const filteredStudents = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return students;
    return students.filter((student) =>
      [
        studentName(student),
        studentAdmission(student),
        studentMobile(student),
        classSection(student),
      ]
        .join(" ")
        .toLowerCase()
        .includes(query),
    );
  }, [students, search]);

  const selectedStudent = students.find(
    (student) =>
      String(student._id) === String(selectedStudentId) ||
      String(student.studentId) === String(selectedStudentId),
  );

  const slabForStudent = useMemo(() => {
    const cls = classLabel(selectedStudent || {}).toLowerCase();
    if (!cls) return slabs[0] || FEE_SLABS_SEED[0];
    if (/\b(11|12|xi|xii)\b/.test(cls)) return slabs[2] || FEE_SLABS_SEED[2];
    if (/\b(9|10|ix|x)\b/.test(cls)) return slabs[1] || FEE_SLABS_SEED[1];
    return slabs[0] || FEE_SLABS_SEED[0];
  }, [slabs, selectedStudent]);

  const installmentRows = useMemo(() => {
    const rows = asArray(feeDetails?.installments);
    return rows.map((row, index) => {
      const dueDate = dueDateFor(row.key, index, ACADEMIC_SESSION);
      const balance = Number(row.dueAmount ?? row.amount ?? 0);
      const fineDays = daysBetween(dueDate, receiptDate);
      const fine =
        balance > 0 && fineDays > 0
          ? fineDays * Number(slabForStudent?.lateFinePerDay || 0)
          : 0;
      return { ...row, dueDate, balance, fineDays, fine };
    });
  }, [feeDetails, receiptDate, slabForStudent]);

  const computedAmount = useMemo(() => {
    const selected = installmentRows.filter((row) =>
      selectedPeriods.includes(row.key),
    );
    const dues = selected.reduce((sum, row) => sum + Number(row.balance || 0), 0);
    const fine = includeFine
      ? selected.reduce((sum, row) => sum + Number(row.fine || 0), 0)
      : 0;
    return Math.round(dues + fine);
  }, [installmentRows, selectedPeriods, includeFine]);

  useEffect(() => {
    if (installmentRows.length) setAmount(computedAmount);
  }, [computedAmount, installmentRows.length]);

  const activeReceipts = receipts.filter(
    (receipt) =>
      !receiptAudits.some(
        (audit) =>
          String(audit.receiptNo) === String(receipt.receiptNo) ||
          String(audit.paymentId) === String(receipt._id),
      ),
  );

  const cancelledReceiptNos = new Set(
    receiptAudits.map((audit) => String(audit.receiptNo)),
  );

  const stats = useMemo(() => {
    const billed = students.reduce(
      (sum, student) =>
        sum + Number(student.finalFee || student.totalFee || student.totalFees || 0),
      0,
    );
    const collected = activeReceipts.reduce(
      (sum, receipt) => sum + Number(receipt.amountPaid || 0),
      0,
    );
    const outstanding = Math.max(
      0,
      students.reduce(
        (sum, student) => sum + Number(student.totalDue || 0),
        0,
      ),
    );
    return { billed, collected, outstanding, defaulters: defaulters.length };
  }, [students, activeReceipts, defaulters]);

  const cashbookRows = useMemo(() => {
    const rows = receipts.filter((receipt) => {
      const date = String(receipt.paidDate || "").slice(0, 10);
      return !cashbookDate || date === cashbookDate;
    });
    const totals = {};
    PAYMENT_MODES.forEach((mode) => (totals[mode] = 0));
    rows.forEach((receipt) => {
      const label = paymentModeLabel(receipt.paymentMode);
      totals[label] = (totals[label] || 0) + Number(receipt.amountPaid || 0);
    });
    return {
      rows,
      totals,
      net: rows.reduce((sum, row) => sum + Number(row.amountPaid || 0), 0),
    };
  }, [receipts, cashbookDate]);

  const classOptions = useMemo(() => {
    const fromApi = classes.map((item) => classLabel(item)).filter(Boolean);
    const fromStudents = students.map(classLabel).filter(Boolean);
    return [...new Set([...fromApi, ...fromStudents])].sort((a, b) =>
      compareClassNames(a, b),
    );
  }, [classes, students]);

  const filteredDefaulters = useMemo(() => {
    if (classFilter === "All Classes") return defaulters;
    return defaulters.filter(
      (row) =>
        classLabel(row) === classFilter ||
        classLabel(row.studentId || row) === classFilter,
    );
  }, [defaulters, classFilter]);

  const togglePeriod = (key) =>
    setSelectedPeriods((current) =>
      current.includes(key)
        ? current.filter((item) => item !== key)
        : [...current, key],
    );

  const handleCollect = async () => {
    if (!selectedStudent) {
      toast.warning("Select a student first.");
      return;
    }
    if (!selectedPeriods.length) {
      toast.warning("Pick at least one installment.");
      return;
    }
    if (!(Number(amount) > 0)) {
      toast.warning("Enter a valid collection amount.");
      return;
    }
    const mode = backendPaymentMode(paymentMode);
    const reference = remarks.trim();
    const payload = {
      studentId: selectedStudent._id,
      amountPaid: Number(amount),
      paymentMode: mode,
      paidDate: receiptDate,
      remarks: reference || `Counter collection · ${paymentMode}`,
      periodKeys: selectedPeriods,
      ...(mode === "UPI" ? { utr: reference || `UPI${Date.now()}` } : {}),
      ...(mode === "Online"
        ? { transactionId: reference || `NEFT${Date.now()}` }
        : {}),
    };
    const resultId = toast.loading("Collecting fee and generating receipt...");
    try {
      const res = await financeHttp.post("/fee-collect", payload);
      toast.dismiss(resultId);
      toast.success(
        `Receipt ${res?.data?.data?.receipt?.receiptNo || "generated"} created successfully.`,
      );
      setRemarks("");
      setIncludeFine(false);
      await Promise.allSettled([loadAll(), loadFeeDetails(selectedStudent._id)]);
    } catch (error) {
      toast.dismiss(resultId);
      toast.error(apiErrorMessage(error, "Could not collect fee."));
    }
  };

  const exportDefaulters = () => {
    const rows = filteredDefaulters.map((row, index) => [
      index + 1,
      studentName(row.studentId || row),
      studentAdmission(row.studentId || row),
      classSection(row.studentId || row),
      studentMobile(row.studentId || row),
      row.dueAmount ?? row.totalDue ?? row.pendingDue ?? 0,
    ]);
    downloadCsv(
      `fee-defaulters-${ACADEMIC_SESSION}.csv`,
      ["SNo", "Student", "Adm No", "Class", "Mobile", "Pending Due"],
      rows,
    );
    toast.success("Defaulters CSV exported.");
  };

  const confirmCancelReceipt = () => {
    if (!cancellationReason.trim()) {
      toast.warning("An audit reason is required to cancel a receipt.");
      return;
    }
    setReceiptAudits((current) => [
      ...current,
      {
        id: nextFinanceId("audit"),
        receiptNo: modal.row?.receiptNo,
        paymentId: modal.row?._id,
        reason: cancellationReason.trim(),
        cancelledAt: new Date().toISOString(),
      },
    ]);
    setCancellationReason("");
    setModal({ type: "", row: null });
    toast.success("Receipt marked cancelled with audit reason.");
  };

  const tabs = TABS.map((item) => ({
    ...item,
    label:
      item.key === "receipts"
        ? `Receipts & Audit (${activeReceipts.length})`
        : item.key === "defaulters"
          ? `Defaulters (${defaulters.length})`
          : item.label,
  }));
  const activeTabLabel = tabs.find((item) => item.key === tab)?.label;
  const currentTab = (key) => tab === key;

  return (
    <FinanceOfficeShell
      active="fee_management"
      breadcrumbTitle="Fee Management"
      eyebrow={`Session ${ACADEMIC_SESSION} Installment Fee Ledger · Active Fee Desk`}
      title="Fee Management & Cashbook"
      description="3-click counter collection, quarterly installments with auto Transport/Hostel & late fine, immutable receipt cancellation, and day-end cash reconciliation."
      headerActions={
        <>
          <FinanceButton
            variant="secondary"
            onClick={() =>
              setSearchParams({
                view: "reference",
                group: "masters",
                screen: "installments",
              })
            }
          >
            Reference Workspace
          </FinanceButton>
          <FinanceButton variant="secondary" onClick={exportDefaulters}>
            <Download size={13} /> Export Defaulters CSV
          </FinanceButton>
        </>
      }
    >
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <FinanceStatCard
          label={`Total Session Billed (${ACADEMIC_SESSION})`}
          value={money(stats.billed)}
          tone="indigo"
        />
        <FinanceStatCard
          label={`Total Collected (${activeReceipts.length} receipts)`}
          value={money(stats.collected)}
          tone="green"
        />
        <FinanceStatCard
          label="Outstanding Balance"
          value={money(stats.outstanding)}
          tone="red"
        />
        <FinanceStatCard label="Fee Defaulters" value={stats.defaulters} />
      </div>

      <FinanceTabs
        tabs={tabs.map((item) => item.label)}
        active={activeTabLabel}
        onChange={(label) =>
          setTab(tabs.find((item) => item.label === label)?.key || "counter")
        }
      />

      {currentTab("counter") && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="grid lg:grid-cols-[300px_minmax(0,1fr)] divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
            <div className="p-3.5 min-w-0">
              <div className="relative mb-2.5">
                <Search
                  size={13}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search Adm No, Name, Mobile..."
                  className={`${financeFieldClass} pl-8`}
                />
              </div>
              <div className="max-h-[520px] overflow-y-auto border border-slate-100 rounded-lg">
                {loading ? (
                  <div className="p-4 text-xs text-slate-400">Loading students…</div>
                ) : filteredStudents.length ? (
                  filteredStudents.map((student) => {
                    const id = String(student._id);
                    const isActive = id === String(selectedStudentId);
                    const cleared = Number(student.totalDue || 0) <= 0;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setSelectedStudentId(id)}
                        className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-2 cursor-pointer transition border-b border-slate-50 last:border-b-0 ${
                          isActive ? "bg-indigo-50" : "hover:bg-slate-50"
                        }`}
                      >
                        <span className="min-w-0">
                          <span className="block text-xs font-semibold text-slate-800 truncate">
                            {studentName(student)}
                          </span>
                          <span className="block text-[10px] text-slate-500 truncate">
                            #{studentAdmission(student)} · {classSection(student)} ·{" "}
                            {studentMobile(student)}
                          </span>
                        </span>
                        <StatusPill tone={cleared ? "green" : "amber"}>
                          {cleared ? "Paid" : "Due"}
                        </StatusPill>
                      </button>
                    );
                  })
                ) : (
                  <div className="p-4 text-xs text-slate-400">No students found.</div>
                )}
              </div>
            </div>

            <div className="p-3.5 min-w-0">
              {!selectedStudent ? (
                <div className="h-full min-h-[320px] flex items-center justify-center text-center text-xs text-slate-400">
                  Select a student to open the installment ledger and fee counter.
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-bold text-slate-900">
                        {studentName(selectedStudent)} (Adm #{studentAdmission(selectedStudent)})
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {displayClassName(classSection(selectedStudent))} · Father:{" "}
                        {selectedStudent?.fatherName || "—"} ·{" "}
                        {selectedStudent?.isBoarding ? "Hosteller" : "Day Scholar"}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[10px] text-slate-500">
                        Total Pending Balance
                      </div>
                      <div className="text-lg font-bold text-[#4834b8]">
                        {money(
                          Math.max(
                            0,
                            Number(
                              feeDetails?.balanceDue ??
                                selectedStudent.totalDue ??
                                0,
                            ),
                          ),
                        )}
                      </div>
                    </div>
                  </div>

                  <FinanceTable
                    headers={[
                      "Pick",
                      "Installment & Heads",
                      "Due Date",
                      "Billed",
                      "Paid",
                      "Late Fine",
                      "Balance",
                      "Status",
                    ]}
                  >
                    {installmentRows.length ? (
                      installmentRows.map((row) => {
                        const checked = selectedPeriods.includes(row.key);
                        const heads = asArray(feeDetails?.heads)
                          .map((head) => head.name)
                          .slice(0, 3)
                          .join(", ");
                        return (
                          <tr key={row.key} className="hover:bg-slate-50">
                            <td className="px-3 py-2.5">
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={row.status === "paid"}
                                onChange={() => togglePeriod(row.key)}
                              />
                            </td>
                            <td className="px-3 py-2.5">
                              <div className="font-semibold text-slate-800">
                                {row.label}
                              </div>
                              <div className="text-[10px] text-slate-400 truncate max-w-[260px]">
                                {heads || "Tuition, Exam & Lab, Transport/Hostel"}
                              </div>
                            </td>
                            <td className="px-3 py-2.5 text-slate-600">{row.dueDate}</td>
                            <td className="px-3 py-2.5">{money(row.amount)}</td>
                            <td className="px-3 py-2.5">{money(row.paidAmount)}</td>
                            <td className="px-3 py-2.5 text-rose-600">
                              {money(row.fine)}
                            </td>
                            <td className="px-3 py-2.5 font-semibold">
                              {money(row.balance)}
                            </td>
                            <td className="px-3 py-2.5">
                              <StatusPill
                                tone={
                                  row.status === "paid"
                                    ? "green"
                                    : row.status === "partial"
                                      ? "amber"
                                      : "rose"
                                }
                              >
                                {row.status || "unpaid"}
                              </StatusPill>
                            </td>
                          </tr>
                        );
                      })
                    ) : (
                      <tr>
                        <td colSpan={8} className="px-3 py-8 text-center text-slate-400">
                          No installment ledger available for this student.
                        </td>
                      </tr>
                    )}
                  </FinanceTable>

                  <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-2.5 border-t border-slate-100 pt-3">
                    <FinanceField label="Payment Mode">
                      <select
                        value={paymentMode}
                        onChange={(event) => setPaymentMode(event.target.value)}
                        className={financeFieldClass}
                      >
                        {PAYMENT_MODES.map((mode) => (
                          <option key={mode}>{mode}</option>
                        ))}
                      </select>
                    </FinanceField>
                    <FinanceField label="Receipt Date">
                      <input
                        type="date"
                        value={receiptDate}
                        onChange={(event) => setReceiptDate(event.target.value)}
                        className={financeFieldClass}
                      />
                    </FinanceField>
                    <FinanceField label={`Amount (₹) — Auto ${money(computedAmount)}`}>
                      <input
                        type="number"
                        min="0"
                        value={amount}
                        onChange={(event) => setAmount(event.target.value)}
                        className={financeFieldClass}
                      />
                    </FinanceField>
                    <FinanceField label="Remarks / Ref No">
                      <input
                        value={remarks}
                        onChange={(event) => setRemarks(event.target.value)}
                        placeholder="UPI ref or counter note..."
                        className={financeFieldClass}
                      />
                    </FinanceField>
                    <div className="flex items-end">
                      <label className="flex items-center gap-2 text-[11px] text-slate-600 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={includeFine}
                          onChange={(event) => setIncludeFine(event.target.checked)}
                        />
                        Include Auto Late Fine (
                        {money(
                          installmentRows
                            .filter((row) => selectedPeriods.includes(row.key))
                            .reduce((sum, row) => sum + Number(row.fine || 0), 0),
                        )}
                        )
                      </label>
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <FinanceButton onClick={handleCollect}>
                      <Receipt size={13} /> Collect {money(amount)} &amp; Generate Receipt
                    </FinanceButton>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {currentTab("receipts") && (
        <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Session {ACADEMIC_SESSION} Fee Receipts Register
            </h2>
            <p className="text-[11px] text-slate-500 mt-1">
              Receipts are never hard-deleted. Cancelled receipts retain their sequence
              number with a mandatory audit reason.
            </p>
          </div>
          <FinanceTable
            headers={[
              "Receipt No",
              "Date",
              "Student",
              "Installment",
              "Mode",
              "Amount",
              "Status",
              "Actions",
            ]}
          >
            {activeReceipts.length || cancelledReceiptNos.size ? (
              receipts.map((receipt) => {
                const cancelled = cancelledReceiptNos.has(String(receipt.receiptNo));
                return (
                  <tr key={receipt._id} className="hover:bg-slate-50">
                    <td className="px-3 py-2.5 font-semibold">{receipt.receiptNo}</td>
                    <td className="px-3 py-2.5">
                      {String(receipt.paidDate || "").slice(0, 10)}
                    </td>
                    <td className="px-3 py-2.5">
                      {studentName(receipt.studentId || {})}
                      <div className="text-[10px] text-slate-400">
                        #{studentAdmission(receipt.studentId || {})}
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      {asArray(receipt.periodKeys).join(", ") || "Fee Ledger"}
                    </td>
                    <td className="px-3 py-2.5">
                      {paymentModeLabel(receipt.paymentMode)}
                    </td>
                    <td className="px-3 py-2.5">{money(receipt.amountPaid)}</td>
                    <td className="px-3 py-2.5">
                      <StatusPill tone={cancelled ? "rose" : "green"}>
                        {cancelled ? "Cancelled" : "Active"}
                      </StatusPill>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            window.open(`/school/fees/receipt/${receipt._id}`, "_blank")
                          }
                          className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
                          title="Print receipt"
                        >
                          <FileText size={12} />
                        </button>
                        {!cancelled && (
                          <button
                            type="button"
                            onClick={() => {
                              setCancellationReason("");
                              setModal({ type: "cancel-receipt", row: receipt });
                            }}
                            className="p-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                            title="Cancel receipt"
                          >
                            <Trash2 size={12} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            ) : (
              <tr>
                <td colSpan={8} className="px-3 py-8 text-center text-slate-400">
                  No receipts issued in this session yet.
                </td>
              </tr>
            )}
          </FinanceTable>
        </section>
      )}

      {currentTab("defaulters") && (
        <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Session {ACADEMIC_SESSION} Fee Defaulters ({filteredDefaulters.length})
              </h2>
              <p className="text-[11px] text-slate-500 mt-1">
                Students with outstanding dues and no receipt in the current month.
              </p>
            </div>
            <select
              value={classFilter}
              onChange={(event) => setClassFilter(event.target.value)}
              className={`${financeFieldClass} w-auto min-w-[160px]`}
            >
              <option>All Classes</option>
              {classOptions.map((item) => (
                <option key={item} value={item}>
                  {displayClassName(item)}
                </option>
              ))}
            </select>
          </div>
          <FinanceTable
            headers={["Student", "Class", "Father / Mobile", "Pending Due", "Action"]}
          >
            {filteredDefaulters.length ? (
              filteredDefaulters.map((row, index) => {
                const student = row.studentId || row;
                return (
                  <tr key={student._id || index} className="hover:bg-slate-50">
                    <td className="px-3 py-2.5">
                      <div className="font-semibold">{studentName(student)}</div>
                      <div className="text-[10px] text-slate-400">
                        #{studentAdmission(student)}
                      </div>
                    </td>
                    <td className="px-3 py-2.5">{classSection(student)}</td>
                    <td className="px-3 py-2.5">
                      {student.fatherName || "—"}
                      <div className="text-[10px] text-slate-400">
                        {studentMobile(student)}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 font-semibold text-rose-600">
                      {money(row.dueAmount ?? row.totalDue ?? row.pendingDue ?? 0)}
                    </td>
                    <td className="px-3 py-2.5">
                      <FinanceButton
                        variant="secondary"
                        onClick={() => {
                          setSelectedStudentId(String(student._id));
                          setTab("counter");
                        }}
                      >
                        Collect Fee
                      </FinanceButton>
                    </td>
                  </tr>
                );
              })
            ) : (
              <tr>
                <td colSpan={5} className="px-3 py-8 text-center text-slate-400">
                  No defaulters in the selected class.
                </td>
              </tr>
            )}
          </FinanceTable>
        </section>
      )}

      {currentTab("cashbook") && (
        <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Day-End Cashbook &amp; Mode Reconciliation ({ACADEMIC_SESSION})
              </h2>
              <p className="text-[11px] text-slate-500 mt-1">
                Verify exact Cash, UPI, Bank, and Cheque handover totals for any date
                or the full session.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <CalendarDays size={13} className="text-slate-400" />
              <input
                type="date"
                value={cashbookDate}
                onChange={(event) => setCashbookDate(event.target.value)}
                className={`${financeFieldClass} w-auto`}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
            <FinanceStatCard
              label="Total Net Collected"
              value={money(cashbookRows.net)}
              tone="indigo"
              hint={`${cashbookRows.rows.length} active receipts`}
            />
            {PAYMENT_MODES.map((mode) => (
              <FinanceStatCard
                key={mode}
                label={mode}
                value={money(cashbookRows.totals[mode])}
              />
            ))}
          </div>
        </section>
      )}

      {currentTab("slabs") && (
        <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Class Fee Structures ({ACADEMIC_SESSION})
            </h2>
            <p className="text-[11px] text-slate-500 mt-1">
              Tuition, exam/lab, annual totals and per-day late fine.
            </p>
          </div>
          <FinanceTable
            headers={[
              "Class & Stream",
              "Tuition",
              "Exam & Lab",
              "Annual Total",
              "Late Fine / Day",
            ]}
          >
            {slabs.map((slab) => (
              <tr key={slab.id} className="hover:bg-slate-50">
                <td className="px-3 py-2.5">
                  <div className="font-semibold text-slate-800">
                    {slab.className} ({slab.stream})
                  </div>
                </td>
                <td className="px-3 py-2.5 text-right">{money(slab.tuition)}</td>
                <td className="px-3 py-2.5 text-right">{money(slab.examLab)}</td>
                <td className="px-3 py-2.5 text-right font-semibold">
                  {money(slab.annualTotal)}
                </td>
                <td className="px-3 py-2.5 text-right">
                  {money(slab.lateFinePerDay)}/day
                </td>
              </tr>
            ))}
          </FinanceTable>
        </section>
      )}

      <FinanceModal
        open={modal.type === "cancel-receipt"}
        title="Cancel Receipt"
        description="The receipt number is retained for audit. No record is hard-deleted."
        onClose={() => setModal({ type: "", row: null })}
        footer={
          <FinanceButton variant="danger" onClick={confirmCancelReceipt}>
            Confirm Cancellation
          </FinanceButton>
        }
      >
        <FinanceField label="Mandatory Audit Reason" required>
          <textarea
            rows={3}
            value={cancellationReason}
            onChange={(event) => setCancellationReason(event.target.value)}
            placeholder="Reason for cancelling this receipt..."
            className={financeFieldClass}
          />
        </FinanceField>
      </FinanceModal>
    </FinanceOfficeShell>
  );
}

export default function FeeManagement() {
  const [searchParams] = useSearchParams();
  const isReferenceWorkspace =
    searchParams.get("view") !== "classic" &&
    (searchParams.get("view") === "reference" ||
      Boolean(searchParams.get("group")) ||
      Boolean(searchParams.get("screen")));

  return isReferenceWorkspace ? <ReferenceFeeDesk /> : <ClassicFeeManagement />;
}
