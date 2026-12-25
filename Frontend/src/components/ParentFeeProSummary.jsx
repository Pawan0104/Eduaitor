import { useEffect, useState } from "react";
import api from "../config/axios";

const inr = (paise) =>
  "₹" +
  (Number(paise || 0) / 100).toLocaleString("en-IN", {
    maximumFractionDigits: 0,
  });

const shortDate = (value) => {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
};

/**
 * Read-only Fee Pro summary (dues, late fees, discounts and receipts) for the
 * parent's selected child. Renders nothing when there are no records.
 */
export default function ParentFeeProSummary() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await api.get("/fees/parent/student/fee-pro");
        if (!cancelled) setData(res?.data?.data || res?.data || null);
      } catch {
        if (!cancelled) setData(null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading || !data) return null;
  const summary = data.summary || {};
  const receipts = data.receipts || [];
  const discounts = data.discounts || [];
  const overdue = data.overdue || [];
  const upcoming = data.upcoming || [];
  if (
    !summary.totalPayablePaise &&
    !receipts.length &&
    !discounts.length &&
    !overdue.length &&
    !upcoming.length
  ) {
    return null;
  }

  return (
    <div className="mt-4 bg-[rgb(var(--surface))] rounded-2xl border border-[rgb(var(--border))] shadow-sm p-4">
      <div className="flex items-center justify-between gap-2 mb-3">
        <p className="text-sm font-semibold text-[rgb(var(--text))]">
          Modified Fee Summary
        </p>
        <span className="text-[10px] uppercase font-bold tracking-wider text-[rgb(var(--text-muted))]">
          Read only
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          ["Total", summary.totalPayablePaise],
          ["Paid", summary.totalPaidPaise],
          ["Outstanding", summary.outstandingPaise],
          ["Late fee", summary.lateFeePaise],
        ].map(([label, value]) => (
          <div
            key={label}
            className="rounded-xl border border-[rgb(var(--border))] bg-[rgb(var(--bg))] px-2 py-2.5 text-center"
          >
            <div className="text-[10px] uppercase font-bold tracking-wider text-[rgb(var(--text-muted))]">
              {label}
            </div>
            <div className="text-sm font-bold text-[rgb(var(--text))] mt-0.5">
              {inr(value)}
            </div>
          </div>
        ))}
      </div>

      {Number(summary.discountPaise) > 0 && (
        <p className="mt-2 text-[11px] font-semibold text-emerald-700">
          Discounts granted: {inr(summary.discountPaise)}
        </p>
      )}

      {overdue.length > 0 && (
        <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50/60 p-2.5">
          <p className="text-[11px] font-bold text-rose-700 mb-1">
            Overdue installments ({summary.overdueCount || overdue.length})
          </p>
          {overdue.slice(0, 3).map((due) => (
            <div key={due.id} className="flex items-center justify-between gap-2 text-[11px] text-rose-800">
              <span className="truncate">{due.headName} · {shortDate(due.dueDate)}</span>
              <span className="font-semibold shrink-0">{inr(due.outstandingPaise)}</span>
            </div>
          ))}
        </div>
      )}

      {upcoming.length > 0 && (
        <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50/60 p-2.5">
          <p className="text-[11px] font-bold text-amber-800 mb-1">
            Upcoming installments ({summary.upcomingCount || upcoming.length})
          </p>
          {upcoming.slice(0, 3).map((due) => (
            <div key={due.id} className="flex items-center justify-between gap-2 text-[11px] text-amber-900">
              <span className="truncate">{due.headName} · {shortDate(due.dueDate)}</span>
              <span className="font-semibold shrink-0">{inr(due.outstandingPaise)}</span>
            </div>
          ))}
        </div>
      )}

      {discounts.length > 0 && (
        <div className="mt-3">
          <p className="text-[11px] font-bold text-[rgb(var(--text-muted))] mb-1">
            Discounts
          </p>
          <div className="space-y-1">
            {discounts.slice(0, 4).map((discount) => (
              <div key={discount.id} className="flex items-center justify-between gap-2 text-[11px] text-[rgb(var(--text))]">
                <span className="truncate">
                  {discount.ruleName} · {String(discount.status || "").replace(/_/g, " ")}
                </span>
                <span className="font-semibold shrink-0">{inr(discount.discountPaise)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {receipts.length > 0 && (
        <div className="mt-3">
          <p className="text-[11px] font-bold text-[rgb(var(--text-muted))] mb-1">
            Payment history
          </p>
          <div className="space-y-1">
            {receipts.slice(0, 4).map((receipt) => (
              <div key={receipt.id} className="flex items-center justify-between gap-2 text-[11px] text-[rgb(var(--text))]">
                <span className="truncate">
                  {receipt.receiptNo} · {shortDate(receipt.paymentDate)}
                </span>
                <span className="font-semibold shrink-0">{inr(receipt.amountPaise)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <p className="mt-3 text-[10px] text-[rgb(var(--text-muted))]">
        Online payment for these installments is not enabled yet. Contact the school fee desk.
      </p>
    </div>
  );
}
