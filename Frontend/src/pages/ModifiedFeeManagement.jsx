import { useLocation, useNavigate } from "react-router-dom";
import FeeManagementNew from "./FeeManagementNew";

/**
 * "Modified Fee Management" workspace.
 *
 * It is an additive accountant-oriented entry point over the existing Fee
 * Management (New) implementation: no fee model, collection or API is
 * duplicated. The workflow strip deep-links into the same screens.
 */
const WORKFLOW = [
  { label: "1. Fee Configuration", tab: "configuration", screen: "structure" },
  { label: "2. Assign Student Fees", tab: "student-fees", screen: "assignments" },
  { label: "3. Collect Fee", tab: "collection", screen: "collect" },
  { label: "4. Receipts", tab: "collection", screen: "receipts" },
  { label: "5. Student Ledger", tab: "student-fees", screen: "ledger" },
  { label: "6. Reports", tab: "reports", screen: null },
];

export default function ModifiedFeeManagement() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const basePath = pathname.startsWith("/staff")
    ? "/staff/modified-fee-management"
    : "/school/modified-fee-management";

  return (
    <div className="min-h-screen bg-[rgb(var(--bg))]">
      <div className="px-4 sm:px-6 lg:px-8 pt-4">
        <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h1 className="text-lg font-bold text-slate-900">
                Modified Fee Management
              </h1>
              <p className="text-xs text-slate-600 mt-0.5">
                Accountant workflow: configure fees, assign to students,
                generate installments, collect, print receipts, check the
                ledger and reports.
              </p>
            </div>
            <span className="rounded-full border border-indigo-200 bg-white px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[#4834b8]">
              Uses existing fee records
            </span>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {WORKFLOW.map((step) => (
              <button
                key={step.label}
                type="button"
                onClick={() =>
                  navigate(
                    `${basePath}?tab=${step.tab}${step.screen ? `&screen=${step.screen}` : ""}`,
                  )
                }
                className="px-3 py-1.5 rounded-full bg-white border border-indigo-200 text-[11px] font-semibold text-[#4834b8] hover:bg-indigo-100 cursor-pointer"
              >
                {step.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* The full, existing fee workspace (same models and APIs). */}
      <FeeManagementNew />
    </div>
  );
}
