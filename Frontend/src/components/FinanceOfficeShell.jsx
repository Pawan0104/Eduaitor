import React from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { Award, FileCheck2, ReceiptText, ShoppingBag } from "lucide-react";

export const FINANCE_MODULES = [
  {
    key: "certificates",
    label: "Certificates",
    path: "certificates",
    icon: Award,
    testId: "finance-tab-certificates",
  },
  {
    key: "fee_management",
    label: "Fee Management",
    path: "fee-management",
    icon: ReceiptText,
    testId: "finance-tab-fee-management",
  },
  {
    key: "school_commerce",
    label: "School Commerce Suite",
    path: "commerce-suite",
    icon: ShoppingBag,
    testId: "finance-tab-school-commerce",
  },
  {
    key: "documents",
    label: "Student Documents",
    path: "documents",
    icon: FileCheck2,
    testId: "finance-tab-documents",
  },
];

const PERMISSION_CHIPS = ["View", "Create", "Edit", "Delete", "Export"];

function roleName(user) {
  const role =
    user?.role?.name ||
    user?.roleName ||
    user?.role ||
    user?.customRoleName ||
    user?.designation ||
    "school_admin";
  return String(role)
    .split(/[_-]+/)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export default function FinanceOfficeShell({
  active,
  title,
  breadcrumbTitle,
  description,
  eyebrow,
  headerActions,
  children,
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const isStaffArea = location.pathname.startsWith("/staff");
  const area = isStaffArea ? "/staff" : "/school";

  const go = (module) => navigate(`${area}/${module.path}`);

  return (
    <div className="w-full max-w-[1500px] mx-auto px-4 sm:px-6 lg:px-8 py-5 min-w-0 space-y-4">
      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
        <button
          type="button"
          onClick={() => navigate(`${area}/dashboard`)}
          className="hover:text-[#4834b8] cursor-pointer"
        >
          Back to Home
        </button>
        <span>/</span>
        <span>Finance &amp; Admin</span>
        <span>/</span>
        <span className="font-semibold text-slate-700">
          {breadcrumbTitle || title}
        </span>
      </div>

      <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="min-w-0">
          {eyebrow && (
            <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#4834b8] mb-1">
              {eyebrow}
            </div>
          )}
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            {title}
          </h1>
          {description && (
            <p className="text-xs text-slate-500 mt-1 max-w-4xl">{description}</p>
          )}
        </div>
        {headerActions ? (
          <div className="flex flex-wrap items-center gap-2">{headerActions}</div>
        ) : null}
      </section>

      <nav className="inline-flex flex-wrap items-center gap-1 p-1 bg-white border border-slate-200 rounded-xl">
        {FINANCE_MODULES.map((module) => {
          const Icon = module.icon;
          const isActive = active === module.key;
          return (
            <button
              key={module.key}
              type="button"
              data-testid={module.testId}
              onClick={() => go(module)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition ${
                isActive
                  ? "bg-[#4834b8] text-white"
                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
              }`}
            >
              <Icon size={13} />
              {module.label}
            </button>
          );
        })}
      </nav>

      <section className="bg-white border border-slate-200 rounded-xl px-3 py-2.5 flex flex-wrap items-center gap-x-3 gap-y-2 text-[11px] text-slate-500">
        <span className="font-semibold text-slate-700">
          Current Role: {String(roleName(user))}
        </span>
        <span className="text-slate-300">·</span>
        <span>Full Access</span>
        <span className="text-slate-300">·</span>
        <span>Session 2026-27</span>
        <span className="ml-auto flex flex-wrap items-center gap-1">
          {PERMISSION_CHIPS.map((chip) => (
            <span
              key={chip}
              className="px-2 py-0.5 rounded-full bg-indigo-50 text-[#4834b8] font-semibold"
            >
              {chip}
            </span>
          ))}
        </span>
      </section>

      {children}
    </div>
  );
}

export function FinanceStatCard({ label, value, hint, tone = "slate" }) {
  const toneClass =
    tone === "green"
      ? "text-emerald-600"
      : tone === "red"
        ? "text-rose-600"
        : tone === "indigo"
          ? "text-[#4834b8]"
          : "text-slate-900";
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-3.5 min-w-0">
      <div className="text-[10px] font-semibold text-slate-500">{label}</div>
      <div className={`text-lg font-bold mt-1 ${toneClass}`}>{value}</div>
      {hint && <div className="text-[10px] text-slate-400 mt-0.5">{hint}</div>}
    </div>
  );
}

export function FinanceTabs({ tabs, active, onChange }) {
  return (
    <div className="flex flex-wrap items-center gap-1">
      {tabs.map((tab) => (
        <button
          key={tab}
          type="button"
          onClick={() => onChange(tab)}
          className={`px-3 py-1.5 rounded-md font-bold cursor-pointer whitespace-nowrap transition ${
            active === tab
              ? "bg-[#4834b8] text-white"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          {tab}
        </button>
      ))}
    </div>
  );
}

export function FinanceModal({
  open,
  title,
  description,
  onClose,
  children,
  footer,
  width = "max-w-xl",
  testId,
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div
        role="dialog"
        aria-modal="true"
        data-testid={testId}
        className={`w-full ${width} max-h-[90vh] overflow-y-auto bg-white border border-slate-200 rounded-xl shadow-xl`}
      >
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-sm font-bold text-slate-900">{title}</h2>
          {description && (
            <p className="text-[11px] text-slate-500 mt-1">{description}</p>
          )}
        </div>
        <div className="px-5 py-4 space-y-3">{children}</div>
        <div className="px-5 py-3 border-t border-slate-200 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Cancel
          </button>
          {footer}
        </div>
      </div>
    </div>
  );
}

export const financeFieldClass =
  "w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#4834b8]/20 focus:border-[#4834b8]";

export function FinanceField({ label, required, children, hint }) {
  return (
    <label className="block min-w-0">
      <span className="block text-[11px] font-semibold text-slate-600 mb-1">
        {label}
        {required && <span className="text-rose-500">*</span>}
      </span>
      {children}
      {hint && <span className="block text-[10px] text-slate-400 mt-1">{hint}</span>}
    </label>
  );
}

export function FinanceButton({
  children,
  variant = "primary",
  className = "",
  ...props
}) {
  const base =
    "px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap transition disabled:opacity-50";
  const styles =
    variant === "primary"
      ? "bg-[#4834b8] text-white hover:bg-[#3a2a99]"
      : variant === "danger"
        ? "bg-rose-600 text-white hover:bg-rose-700"
        : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50";
  return (
    <button type="button" className={`${base} ${styles} ${className}`} {...props}>
      {children}
    </button>
  );
}

export function FinanceTable({ headers, children, minWidth = "min-w-[760px]" }) {
  return (
    <div className="table-x-scroll">
      <table className={`w-full ${minWidth} text-left text-xs`}>
        <thead className="bg-slate-50 text-[10px] text-slate-500">
          <tr>
            {headers.map((header) => (
              <th key={header} className="px-3 py-2.5 font-semibold">
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">{children}</tbody>
      </table>
    </div>
  );
}
