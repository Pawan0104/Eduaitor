import React, { useCallback, useEffect, useState } from "react";
import { toast } from "react-toastify";
import { Ban, Eye, RotateCcw, Search } from "lucide-react";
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
  idOf,
  newIdempotencyKey,
  paiseToRupees,
  rupeesToPaise,
  statusTone,
  studentLabel,
} from "../lib/feeNewUtils";
import { todayISO } from "../lib/financeHelpers";

export const COLLECTION_SCREENS = [
  { key: "collect", label: "Collect Fee" },
  { key: "payments", label: "Payment History" },
  { key: "receipts", label: "Receipts" },
  { key: "refunds", label: "Refunds & Reversals" },
];

const PAYMENT_MODES = ["Cash", "UPI", "Cheque", "Bank Transfer", "Online"];

function CollectFeeScreen({ meta, onCollected }) {
  const [studentId, setStudentId] = useState("");
  const [mode, setMode] = useState("combined");
  const [selection, setSelection] = useState({});
  const [combinedAmount, setCombinedAmount] = useState("");
  const [paymentMode, setPaymentMode] = useState("Cash");
  const [paymentDate, setPaymentDate] = useState(todayISO());
  const [referenceNo, setReferenceNo] = useState("");
  const [utr, setUtr] = useState("");
  const [remarks, setRemarks] = useState("");
  const [busy, setBusy] = useState(false);

  const loader = useCallback(
    ({ page, limit }) => feeNewApi.listDues({ studentId, page, limit }),
    [studentId],
  );
  const dues = useFeeNewPagedList(loader);

  useEffect(() => {
    setSelection({});
    setCombinedAmount("");
  }, [studentId]);

  const toggleDue = (due) => {
    const key = idOf(due);
    setSelection((current) => {
      const next = { ...current };
      if (next[key]?.checked) delete next[key];
      else next[key] = {
        checked: true,
        amount: String(paiseToRupees(outstandingOf(due))),
      };
      return next;
    });
  };

  const setDueAmount = (due, value) =>
    setSelection((current) => ({
      ...current,
      [idOf(due)]: { ...(current[idOf(due)] || {}), checked: true, amount: value },
    }));

  const selectedDues = dues.rows.filter((due) => selection[idOf(due)]?.checked);

  const headwiseTotal = selectedDues.reduce(
    (sum, due) => sum + Number(selection[idOf(due)]?.amount || 0),
    0,
  );

  const buildAllocation = () => {
    if (mode === "head-wise") {
      return selectedDues
        .map((due) => ({
          dueId: idOf(due),
          amount: Number(selection[idOf(due)]?.amount || 0),
        }))
        .filter((item) => item.amount > 0);
    }
    let remaining = rupeesToPaise(combinedAmount);
    const allocation = [];
    for (const due of selectedDues) {
      const available = outstandingOf(due);
      const take = Math.min(remaining, available);
      if (take > 0) {
        allocation.push({ dueId: idOf(due), amount: paiseToRupees(take) });
        remaining -= take;
      }
      if (remaining <= 0) break;
    }
    if (remaining > 0) throw new Error("Amount exceeds the outstanding balance of selected dues");
    return allocation;
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!studentId) {
      toast.error("Select a student first");
      return;
    }
    if (selectedDues.length === 0) {
      toast.error("Select at least one due");
      return;
    }
    if (!paymentDate) {
      toast.error("Payment date is required");
      return;
    }
    if (["Cheque", "Bank Transfer"].includes(paymentMode) && !referenceNo.trim()) {
      toast.error("Reference number is required for this payment mode");
      return;
    }
    setBusy(true);
    try {
      const allocation = buildAllocation();
      if (allocation.length === 0) throw new Error("Enter an amount to collect");
      const amount = allocation.reduce((sum, item) => sum + Number(item.amount || 0), 0);
      if (amount <= 0) throw new Error("Collection amount must be greater than zero");
      await feeNewApi.createCollection({
        studentId,
        amount,
        mode: paymentMode,
        paymentDate,
        referenceNo: referenceNo.trim() || null,
        utr: paymentMode === "UPI" ? utr.trim() || null : null,
        idempotencyKey: newIdempotencyKey(),
        remarks: remarks.trim() || null,
        allocation,
      });
      toast.success(`Collection of ₹${amount.toLocaleString("en-IN")} recorded`);
      setSelection({});
      setCombinedAmount("");
      setReferenceNo("");
      setUtr("");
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
      <FeeNewCard title="Collect Fee" description="Select dues, choose combined or head-wise collection and record payment.">
        <div className="flex flex-wrap items-end gap-3 mb-4">
          <FeeNewField label="Student" required>
            <select className={`${feeNewFieldClass} w-auto min-w-[240px]`} value={studentId} onChange={(event) => setStudentId(event.target.value)}>
              <option value="">Select student</option>
              {meta.students.map((student) => (
                <option key={idOf(student)} value={idOf(student)}>{studentLabel(student)}</option>
              ))}
            </select>
          </FeeNewField>
          <FeeNewField label="Collection mode">
            <select className={`${feeNewFieldClass} w-auto`} value={mode} onChange={(event) => setMode(event.target.value)}>
              <option value="combined">Combined</option>
              <option value="head-wise">Head-wise / partial</option>
            </select>
          </FeeNewField>
          <FeeNewButton size="sm" onClick={dues.reload}><Search size={13} /> Refresh dues</FeeNewButton>
        </div>

        <form id="fee-new-collection-form" onSubmit={submit} className="space-y-4">
          <div className="border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-3 py-2 bg-slate-50 text-[11px] font-bold text-slate-700">
              Outstanding dues {studentId ? `· ${dues.rows.length} loaded` : "· select a student"}
            </div>
            <FeeNewTable headers={["Select", "Head / Label", "Due date", "Outstanding", "Status", mode === "head-wise" ? "Collect (₹)" : "Allocated"]}>
              {dues.rows.map((due) => {
                const effective = effectiveDueStatus(due);
                const isSelected = Boolean(selection[idOf(due)]?.checked);
                return (
                  <tr key={idOf(due)} className={isSelected ? "bg-indigo-50/40" : "hover:bg-slate-50/60"}>
                    <td className="px-3 py-2.5">
                      <input type="checkbox" className="accent-[#4834b8] cursor-pointer" checked={isSelected} onChange={() => toggleDue(due)} />
                    </td>
                    <td className="px-3 py-2.5">
                      {due.headId ? labelForHead(meta.heads, due.headId) : due.label || due.name || "Fee due"}
                    </td>
                    <td className="px-3 py-2.5">{due.dueDate || "—"}</td>
                    <td className="px-3 py-2.5 font-semibold">{formatPaise(outstandingOf(due))}</td>
                    <td className="px-3 py-2.5"><FeeNewPill tone={statusTone(effective)}>{effective}</FeeNewPill></td>
                    <td className="px-3 py-2.5">
                      {mode === "head-wise" ? (
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          disabled={!isSelected}
                          className={`${feeNewFieldClass} w-32`}
                          value={selection[idOf(due)]?.amount ?? ""}
                          onChange={(event) => setDueAmount(due, event.target.value)}
                        />
                      ) : isSelected ? (
                        formatPaise(outstandingOf(due))
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                );
              })}
            </FeeNewTable>
            <FeeNewState loading={dues.loading} empty={!dues.loading && dues.rows.length === 0} emptyText={studentId ? "No dues found for this student." : "Select a student to see dues."} />
            <FeeNewPager page={dues.page} limit={dues.limit} total={dues.total} totalPages={dues.totalPages} onPage={dues.goToPage} onLimit={dues.changeLimit} />
          </div>

          <div className="grid sm:grid-cols-3 gap-3">
            {mode === "combined" && (
              <FeeNewField label="Total amount (₹)" required>
                <input type="number" min="0" step="0.01" className={feeNewFieldClass} value={combinedAmount} onChange={(event) => setCombinedAmount(event.target.value)} />
              </FeeNewField>
            )}
            <FeeNewField label="Payment mode">
              <select className={feeNewFieldClass} value={paymentMode} onChange={(event) => setPaymentMode(event.target.value)}>
                {PAYMENT_MODES.map((value) => <option key={value}>{value}</option>)}
              </select>
            </FeeNewField>
            <FeeNewField label="Payment date" required>
              <input type="date" className={feeNewFieldClass} value={paymentDate} onChange={(event) => setPaymentDate(event.target.value)} />
            </FeeNewField>
            <FeeNewField label="Reference no." hint={["Cheque", "Bank Transfer"].includes(paymentMode) ? "Required for this mode" : "Optional"}>
              <input className={feeNewFieldClass} value={referenceNo} onChange={(event) => setReferenceNo(event.target.value)} />
            </FeeNewField>
            <FeeNewField label="UPI / UTR" hint="Applicable for UPI payments">
              <input className={feeNewFieldClass} value={utr} onChange={(event) => setUtr(event.target.value)} />
            </FeeNewField>
            <FeeNewField label="Remarks">
              <input className={feeNewFieldClass} value={remarks} onChange={(event) => setRemarks(event.target.value)} />
            </FeeNewField>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-50 border border-slate-200 px-3 py-2.5">
            <div className="text-[11px] text-slate-600">
              {selectedDues.length} due(s) selected ·{" "}
              <span className="font-bold text-slate-900">
                {formatPaise(rupeesToPaise(mode === "combined" ? combinedAmount : headwiseTotal))}
              </span>{" "}
              to collect
            </div>
            <FeeNewButton type="submit" variant="primary" disabled={busy}>
              {busy ? "Recording…" : "Record Collection"}
            </FeeNewButton>
          </div>
        </form>
      </FeeNewCard>
    </div>
  );
}

const outstandingOf = (due) => {
  for (const key of ["outstandingPaise", "balancePaise", "remainingPaise", "dueAmountPaise", "netAmountPaise", "amountPaise"]) {
    if (due?.[key] !== undefined && due?.[key] !== null) return Number(due[key]);
  }
  return Number(due?.amount || 0);
};

const labelForHead = (heads, id) => {
  const head = findById(heads, id);
  return head?.name || id || "Fee head";
};

function PaymentFilters({ studentFilter, setStudentFilter, from, setFrom, to, setTo, children }) {
  return (
    <div className="mb-3 flex flex-wrap items-end gap-3">
      {setStudentFilter && (
        <FeeNewField label="Student">
          <select className={`${feeNewFieldClass} w-auto min-w-[180px]`} value={studentFilter} onChange={(event) => setStudentFilter(event.target.value)}>
            <option value="">All students</option>
            {children}
          </select>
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
      <PaymentFilters studentFilter={studentId} setStudentFilter={setStudentId} from={from} setFrom={setFrom} to={to} setTo={setTo}>
        {meta.students.map((student) => (
          <option key={idOf(student)} value={idOf(student)}>{studentLabel(student)}</option>
        ))}
      </PaymentFilters>
      <FeeNewTable headers={["Date", "Receipt", "Student", "Mode", "Amount", "Reference", "Status"]}>
        {payments.rows.map((row, index) => (
          <tr key={idOf(row) || index} className="hover:bg-slate-50/60">
            <td className="px-3 py-2.5">{row.paymentDate || String(row.createdAt || "").slice(0, 10) || "—"}</td>
            <td className="px-3 py-2.5 font-semibold text-slate-800">{row.receiptNo || row.receiptNumber || idOf(row)}</td>
            <td className="px-3 py-2.5">{studentLabel(findById(meta.students, row.studentId) || row.studentId)}</td>
            <td className="px-3 py-2.5">{row.mode || "—"}</td>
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
      <PaymentFilters studentFilter={studentId} setStudentFilter={setStudentId} from={from} setFrom={setFrom} to={to} setTo={setTo}>
        {meta.students.map((student) => (
          <option key={idOf(student)} value={idOf(student)}>{studentLabel(student)}</option>
        ))}
      </PaymentFilters>
      <FeeNewTable headers={["Receipt no.", "Date", "Student", "Amount", "Mode", "Status", "Actions"]}>
        {receipts.rows.map((row, index) => (
          <tr key={idOf(row) || index} className="hover:bg-slate-50/60">
            <td className="px-3 py-2.5 font-semibold text-slate-800">{row.receiptNo || row.receiptNumber || idOf(row)}</td>
            <td className="px-3 py-2.5">{row.paymentDate || String(row.createdAt || "").slice(0, 10) || "—"}</td>
            <td className="px-3 py-2.5">{studentLabel(findById(meta.students, row.studentId) || row.studentId)}</td>
            <td className="px-3 py-2.5">
              {row.amountPaise !== undefined ? formatPaise(row.amountPaise) : `₹${Number(row.amount || 0).toLocaleString("en-IN")}`}
            </td>
            <td className="px-3 py-2.5">{row.mode || "—"}</td>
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
            <FeeNewButton variant="danger" onClick={() => { setCancelTarget(detail); setReason(""); }}>
              <Ban size={13} /> Cancel Receipt
            </FeeNewButton>
          </>
        }
      >
        <pre className="text-[11px] text-slate-600 whitespace-pre-wrap break-words bg-slate-50 rounded-lg p-3">
          {JSON.stringify(detail, null, 2)}
        </pre>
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
  const [approvedBy, setApprovedBy] = useState("");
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
        approvedBy: approvedBy.trim() || null,
        idempotencyKey: newIdempotencyKey(),
      });
      toast.success(type === "refund" ? "Refund recorded" : "Reversal recorded");
      setPaymentId("");
      setReceiptDetail(null);
      setAllocationAmounts({});
      setReason("");
      setApprovedBy("");
      await refunds.reload();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <FeeNewCard title="Refunds & Reversals" description="Refund a collected payment or reverse a posting, allocation by allocation.">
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
          <FeeNewField label="Approved by">
            <input className={feeNewFieldClass} value={approvedBy} onChange={(event) => setApprovedBy(event.target.value)} />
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
            <RotateCcw size={13} /> {busy ? "Saving…" : "Record Refund / Reversal"}
          </FeeNewButton>
        </div>
      </FeeNewCard>

      <FeeNewCard title="Refund Register" description="Server-paginated refund and reversal history.">
        <FeeNewTable headers={["Date", "Payment", "Type", "Amount", "Reason", "Approved by"]}>
          {refunds.rows.map((row, index) => (
            <tr key={idOf(row) || index} className="hover:bg-slate-50/60">
              <td className="px-3 py-2.5">{String(row.createdAt || row.date || "").slice(0, 10) || "—"}</td>
              <td className="px-3 py-2.5">{idOf(row.paymentId) || "—"}</td>
              <td className="px-3 py-2.5 capitalize">{row.type || "refund"}</td>
              <td className="px-3 py-2.5">
                {row.amountPaise !== undefined ? formatPaise(row.amountPaise) : `₹${Number(row.amount || 0).toLocaleString("en-IN")}`}
              </td>
              <td className="px-3 py-2.5">{row.reason || "—"}</td>
              <td className="px-3 py-2.5">{row.approvedBy || "—"}</td>
            </tr>
          ))}
        </FeeNewTable>
        <FeeNewState loading={refunds.loading} empty={!refunds.loading && refunds.rows.length === 0} emptyText="No refunds or reversals recorded." />
        <FeeNewPager page={refunds.page} limit={refunds.limit} total={refunds.total} totalPages={refunds.totalPages} onPage={refunds.goToPage} onLimit={refunds.changeLimit} />
      </FeeNewCard>
    </div>
  );
}

export default function FeeNewCollection({ screen, meta, onCollected }) {
  switch (screen) {
    case "payments":
      return <PaymentsScreen meta={meta} />;
    case "receipts":
      return <ReceiptsScreen meta={meta} />;
    case "refunds":
      return <RefundsScreen meta={meta} />;
    case "collect":
    default:
      return <CollectFeeScreen meta={meta} onCollected={onCollected} />;
  }
}
