import { createPortal } from "react-dom";
import { Printer, X } from "lucide-react";
import { formatPaise } from "../lib/feeNewUtils";

/**
 * Branded, printable fee receipt / invoice.
 * The print stylesheet only prints `.fee-print-area`, so the ERP chrome is
 * never printed. All amounts are paise integers from the API.
 */

function TotalRow({ label, value, bold = false }) {
  return (
    <div
      className={`flex items-center justify-between gap-2 border-b border-slate-200 py-1 ${
        bold ? "font-bold text-slate-900" : "text-slate-600"
      }`}
    >
      <span>{label}</span>
      <span className="font-mono tabular-nums">{value}</span>
    </div>
  );
}

export default function FeeNewPrint({ data, onClose }) {
  if (!data) return null;
  const school = data.school || {};
  const cell = "border border-slate-300 px-2 py-1.5 align-top";

  return createPortal(
    <div className="fixed inset-0 z-[10000] overflow-y-auto bg-black/50 p-4">
      <div className="mx-auto w-full max-w-3xl rounded-xl bg-white shadow-2xl">
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-2.5">
          <span className="text-sm font-bold text-slate-800">{data.title}</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#4834b8] px-3 py-1.5 text-[11px] font-bold text-white hover:opacity-90"
            >
              <Printer size={13} /> Print
            </button>
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-50"
              aria-label="Close"
            >
              <X size={14} />
            </button>
          </div>
        </div>

        <div className="fee-print-area bg-white p-6 text-slate-900">
          <div className="flex items-start justify-between gap-4 border-b border-slate-300 pb-4">
            <div className="flex items-center gap-3">
              {school.logo ? (
                <img
                  src={school.logo}
                  alt="School logo"
                  className="h-14 w-14 object-contain"
                />
              ) : (
                <div className="flex h-14 w-14 items-center justify-center rounded-full bg-slate-100 text-lg font-bold text-slate-500">
                  {(school.name || "S").slice(0, 1)}
                </div>
              )}
              <div>
                <div className="text-lg font-bold leading-tight">
                  {school.name || "School"}
                </div>
                <div className="text-[11px] text-slate-600">
                  {school.address || ""}
                </div>
                <div className="text-[10px] text-slate-500">
                  {[school.phone, school.email].filter(Boolean).join(" · ")}
                </div>
              </div>
            </div>
            <div className="text-right text-[11px]">
              <div className="text-sm font-bold uppercase tracking-wide">
                {data.title}
              </div>
              {data.documentNo && (
                <div className="font-mono font-semibold">{data.documentNo}</div>
              )}
              <div>
                {data.date
                  ? new Date(data.date).toLocaleDateString("en-IN", {
                      day: "2-digit",
                      month: "short",
                      year: "numeric",
                    })
                  : "—"}
              </div>
              {data.session && <div>Session {data.session}</div>}
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-1.5 text-[11px]">
            <div>
              <span className="font-semibold">Student:</span>{" "}
              {data.student?.name || "—"}
            </div>
            <div>
              <span className="font-semibold">Admission No:</span>{" "}
              {data.student?.admissionNumber || "—"}
            </div>
            <div>
              <span className="font-semibold">Class:</span>{" "}
              {data.student?.className || "—"}
              {data.student?.sectionName ? ` · ${data.student.sectionName}` : ""}
            </div>
            {data.payment?.mode && (
              <div>
                <span className="font-semibold">Mode:</span> {data.payment.mode}
              </div>
            )}
          </div>

          <table className="mt-4 w-full border-collapse text-[11px]">
            <thead>
              <tr className="bg-slate-100 text-left">
                <th className={cell}>Fee head</th>
                <th className={cell}>Details</th>
                <th className={`${cell} text-right`}>Amount</th>
                <th className={`${cell} text-right`}>Paid</th>
              </tr>
            </thead>
            <tbody>
              {data.lines.map((line, index) => (
                <tr key={index}>
                  <td className={cell}>{line.label}</td>
                  <td className={cell}>{line.detail || "—"}</td>
                  <td className={`${cell} text-right font-mono tabular-nums`}>
                    {formatPaise(line.amountPaise)}
                  </td>
                  <td className={`${cell} text-right font-mono tabular-nums`}>
                    {formatPaise(line.paidPaise || 0)}
                  </td>
                </tr>
              ))}
              {data.lines.length === 0 && (
                <tr>
                  <td colSpan={4} className={`${cell} text-center text-slate-500`}>
                    No fee lines
                  </td>
                </tr>
              )}
            </tbody>
          </table>

          <div className="ml-auto mt-3 w-full max-w-xs text-[11px]">
            <TotalRow label="Total" value={formatPaise(data.totals?.totalPaise)} />
            {Number(data.totals?.discountPaise || 0) > 0 && (
              <TotalRow
                label="Discount"
                value={formatPaise(data.totals.discountPaise)}
              />
            )}
            <TotalRow label="Paid" value={formatPaise(data.totals?.paidPaise)} />
            {data.totals?.outstandingPaise !== undefined && (
              <TotalRow
                label="Outstanding"
                value={formatPaise(data.totals.outstandingPaise)}
                bold
              />
            )}
          </div>

          {data.discountLines?.length > 0 && (
            <div className="mt-2 text-[11px]">
              <div className="font-semibold text-slate-700">Discounts applied</div>
              {data.discountLines.map((line, index) => (
                <div key={index} className="flex items-center justify-between gap-2 text-slate-600">
                  <span>{line.name}</span>
                  <span className="font-mono tabular-nums">− {formatPaise(line.amountPaise)}</span>
                </div>
              ))}
            </div>
          )}

          {data.payment?.reference && (
            <div className="mt-3 text-[11px]">
              <span className="font-semibold">Transaction reference:</span>{" "}
              {data.payment.reference}
            </div>
          )}
          {data.payment?.remarks && (
            <div className="text-[11px]">
              <span className="font-semibold">Remarks:</span>{" "}
              {data.payment.remarks}
            </div>
          )}
          {data.payment?.collectedBy && (
            <div className="text-[11px]">
              <span className="font-semibold">Collected by:</span>{" "}
              {data.payment.collectedBy}
            </div>
          )}

          <div className="mt-10 flex justify-between gap-6 text-[10px] text-slate-600">
            <div className="w-40 text-center">
              <div className="h-8" />
              <div className="border-t border-slate-400 pt-1">
                Parent / Guardian
              </div>
            </div>
            <div className="w-40 text-center">
              <div className="h-8" />
              <div className="border-t border-slate-400 pt-1">
                Authorized Signature
              </div>
            </div>
          </div>

          <div className="mt-8 flex items-center gap-2 border-t border-slate-300 pt-3 text-[10px] text-slate-500">
            {school.logo && (
              <img src={school.logo} alt="" className="h-6 w-6 object-contain" />
            )}
            <div>
              <div className="font-semibold text-slate-700">
                {school.name || "School"}
              </div>
              <div>{school.address || ""}</div>
            </div>
          </div>
          <div className="mt-1 text-center text-[9px] text-slate-400">
            This is a computer-generated document.
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
