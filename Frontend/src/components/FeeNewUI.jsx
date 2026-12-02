import React from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  ChartNoAxesCombined,
  ChevronLeft,
  ChevronRight,
  GraduationCap,
  LayoutDashboard,
  LoaderCircle,
  ScrollText,
  Settings2,
  Wallet,
  X,
} from "lucide-react";

export const feeNewFieldClass =
  "w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#4834b8]/20 focus:border-[#4834b8] disabled:bg-slate-50 disabled:text-slate-500";

const TAB_ICONS = {
  overview: LayoutDashboard,
  start: LayoutDashboard,
  workspace: Wallet,
  legacy: ScrollText,
  configuration: Settings2,
  "student-fees": GraduationCap,
  collection: Wallet,
  reports: ChartNoAxesCombined,
  audit: ScrollText,
};

export function FeeNewShell({
  active,
  tabs,
  onTab,
  subTabs,
  subActive,
  onSubTab,
  title,
  description,
  session,
  permissions = [],
  actions,
  eyebrow = "Fee Management (New)",
  focus = false,
  children,
}) {
  const navigate = useNavigate();

  if (focus) {
    return (
      <div className="w-full min-h-full bg-[#f4f6f9] text-slate-800">
        <div className="sticky top-0 z-20 flex flex-wrap items-center border-b border-slate-200 bg-white px-3 py-1.5 shadow-sm">
          <nav aria-label="Fee management sections" className="flex w-full flex-wrap items-center gap-1">
            {tabs.map((tab) => {
              const Icon = TAB_ICONS[tab.key] || Wallet;
              const isActive = active === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => onTab(tab.key)}
                  aria-current={isActive ? "page" : undefined}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold cursor-pointer whitespace-nowrap transition ${
                    isActive
                      ? "bg-[#4834b8] text-white"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  <Icon size={12} /> {tab.label}
                </button>
              );
            })}
          </nav>
        </div>

        {subTabs?.length > 0 && (
          <div className="flex flex-wrap items-center gap-1 border-b border-slate-200 bg-white px-3 py-1.5">
            {subTabs.map((sub) => (
              <button
                key={sub.key}
                type="button"
                onClick={() => onSubTab(sub.key)}
                className={`rounded-full px-2.5 py-1 text-[10px] font-semibold cursor-pointer whitespace-nowrap transition ${
                  subActive === sub.key
                    ? "bg-indigo-50 text-[#4834b8] ring-1 ring-indigo-200"
                    : "text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                {sub.label}
              </button>
            ))}
          </div>
        )}

        <div className="px-2 sm:px-3">{children}</div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-[1500px] mx-auto px-4 sm:px-6 lg:px-8 py-5 min-w-0 space-y-4">
      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
        <button
          type="button"
          onClick={() => navigate("/school/menu")}
          className="inline-flex items-center gap-1 hover:text-[#4834b8] cursor-pointer"
        >
          <ArrowLeft size={12} /> Back to Home
        </button>
        <span>/</span>
        <span>Finance &amp; Office</span>
        <span>/</span>
        <span className="font-semibold text-slate-700">{title}</span>
      </div>

      <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#4834b8] mb-1">
            {eyebrow}
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            {title}
          </h1>
          {description && (
            <p className="text-xs text-slate-500 mt-1 max-w-4xl">{description}</p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {session && (
            <span className="px-2.5 py-1 rounded-full bg-indigo-50 text-[#4834b8] text-[11px] font-semibold">
              Session {session}
            </span>
          )}
          {actions}
        </div>
      </section>

      {permissions.length > 0 && (
        <section className="flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500">
          <span className="font-semibold text-slate-600">Access:</span>
          {permissions.map((permission) => (
            <span
              key={permission}
              className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-semibold"
            >
              {permission}
            </span>
          ))}
        </section>
      )}

      <nav aria-label="Fee management sections" className="bg-white border border-slate-200 rounded-xl px-2 py-2 flex flex-wrap items-center gap-1">
        {tabs.map((tab) => {
          const Icon = TAB_ICONS[tab.key] || Wallet;
          const isActive = active === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => onTab(tab.key)}
              aria-current={isActive ? "page" : undefined}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold cursor-pointer whitespace-nowrap transition ${
                isActive
                  ? "bg-[#4834b8] text-white"
                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
              }`}
            >
              <Icon size={14} /> {tab.label}
            </button>
          );
        })}
      </nav>

      {subTabs?.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 pb-2">
          {subTabs.map((sub) => (
            <button
              key={sub.key}
              type="button"
              onClick={() => onSubTab(sub.key)}
              className={`px-3 py-1.5 rounded-full text-[11px] font-semibold cursor-pointer whitespace-nowrap transition ${
                subActive === sub.key
                  ? "bg-indigo-50 text-[#4834b8] ring-1 ring-indigo-200"
                  : "text-slate-500 hover:text-slate-900 hover:bg-slate-50"
              }`}
            >
              {sub.label}
            </button>
          ))}
        </div>
      )}

      {children}
    </div>
  );
}

export function FeeNewCard({ title, description, actions, children, className = "" }) {
  return (
    <section className={`bg-white border border-slate-200 rounded-xl min-w-0 ${className}`}>
      {(title || actions) && (
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            {title && <h2 className="text-sm font-bold text-slate-900">{title}</h2>}
            {description && (
              <p className="text-[11px] text-slate-500 mt-0.5">{description}</p>
            )}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

export function FeeNewStat({ label, value, hint, icon: Icon, tone = "indigo" }) {
  const tones = {
    indigo: "text-[#4834b8] bg-indigo-50",
    green: "text-emerald-600 bg-emerald-50",
    red: "text-rose-600 bg-rose-50",
    amber: "text-amber-600 bg-amber-50",
    slate: "text-slate-600 bg-slate-100",
  };
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-3.5 min-w-0">
      <div className="flex items-start justify-between gap-2">
        <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
          {label}
        </div>
        {Icon && (
          <span className={`p-1.5 rounded-lg ${tones[tone] || tones.indigo}`}>
            <Icon size={13} />
          </span>
        )}
      </div>
      <div className="text-lg font-bold text-slate-900 mt-1 truncate">{value}</div>
      {hint && <div className="text-[10px] text-slate-400 mt-0.5">{hint}</div>}
    </div>
  );
}

export function FeeNewButton({
  children,
  variant = "secondary",
  size = "md",
  className = "",
  ...props
}) {
  const base =
    "inline-flex items-center justify-center gap-1.5 rounded-lg font-semibold cursor-pointer whitespace-nowrap transition disabled:opacity-50 disabled:cursor-not-allowed";
  const sizing = size === "sm" ? "px-2.5 py-1.5 text-[11px]" : "px-3.5 py-2 text-xs";
  const styles =
    variant === "primary"
      ? "bg-[#4834b8] text-white hover:bg-[#3a2a99]"
      : variant === "danger"
        ? "bg-rose-600 text-white hover:bg-rose-700"
        : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50";
  return (
    <button type="button" className={`${base} ${sizing} ${styles} ${className}`} {...props}>
      {children}
    </button>
  );
}

export function FeeNewField({ label, required, hint, children, className = "" }) {
  return (
    <label className={`block min-w-0 ${className}`}>
      <span className="block text-[11px] font-semibold text-slate-600 mb-1">
        {label}
        {required && <span className="text-rose-500">*</span>}
      </span>
      {children}
      {hint && <span className="block text-[10px] text-slate-400 mt-1">{hint}</span>}
    </label>
  );
}

export function FeeNewPill({ children, tone = "slate" }) {
  const tones = {
    green: "bg-emerald-50 text-emerald-700",
    amber: "bg-amber-50 text-amber-700",
    red: "bg-rose-50 text-rose-700",
    indigo: "bg-indigo-50 text-[#4834b8]",
    slate: "bg-slate-100 text-slate-600",
  };
  return (
    <span
      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold capitalize ${tones[tone] || tones.slate}`}
    >
      {children}
    </span>
  );
}

export function FeeNewTable({
  headers,
  children,
  minWidth = "min-w-[720px]",
  ariaLabel = "Data table",
}) {
  return (
    <div className="table-x-scroll">
      <table aria-label={ariaLabel} className={`w-full ${minWidth} text-left text-xs`}>
        <thead className="bg-slate-50 text-[10px] text-slate-500">
          <tr>
            {headers.map((header) => (
              <th scope="col" key={header} className="px-3 py-2.5 font-semibold whitespace-nowrap">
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

export function FeeNewModal({
  open,
  title,
  description,
  onClose,
  children,
  footer,
  width = "max-w-2xl",
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`w-full ${width} max-h-[90vh] overflow-y-auto bg-white border border-slate-200 rounded-xl shadow-xl`}
      >
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">{title}</h2>
            {description && <p className="text-[11px] text-slate-500 mt-1">{description}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>
        <div className="px-5 py-4 space-y-3">{children}</div>
        {footer && (
          <div className="px-5 py-3 border-t border-slate-200 flex flex-wrap justify-end gap-2">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

export function FeeNewPager({ page, totalPages, total, limit, onPage, onLimit }) {
  const current = Number(page) || 1;
  const pages = Math.max(1, Number(totalPages) || 1);
  return (
    <div className="px-4 py-2.5 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
      <span>
        Page {current} of {pages}
        {Number.isFinite(Number(total)) ? ` · ${Number(total)} record(s)` : ""}
        {onLimit && (
          <>
            {" · "}
            <select
              aria-label="Records per page"
              value={limit || 20}
              onChange={(event) => onLimit(Number(event.target.value))}
              className="rounded border border-slate-200 px-1.5 py-0.5 text-[11px] cursor-pointer"
            >
              {[10, 20, 50, 100].map((value) => (
                <option key={value} value={value}>
                  {value} / page
                </option>
              ))}
            </select>
          </>
        )}
      </span>
      <div className="flex items-center gap-1.5" aria-label="Pagination">
        <FeeNewButton
          size="sm"
          disabled={current <= 1}
          onClick={() => onPage(current - 1)}
        >
          <ChevronLeft size={13} /> Prev
        </FeeNewButton>
        <FeeNewButton
          size="sm"
          disabled={current >= pages}
          onClick={() => onPage(current + 1)}
        >
          Next <ChevronRight size={13} />
        </FeeNewButton>
      </div>
    </div>
  );
}

export function FeeNewState({ loading, empty, emptyText = "No records found." }) {
  if (loading) {
    return (
      <div
        role="status"
        aria-live="polite"
        aria-busy="true"
        className="py-10 flex items-center justify-center gap-2 text-xs text-slate-500"
      >
        <LoaderCircle size={15} className="animate-spin" aria-hidden="true" /> Loading…
      </div>
    );
  }
  if (empty) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="py-10 flex flex-col items-center justify-center gap-2 text-xs text-slate-400"
      >
        <AlertCircle size={16} aria-hidden="true" /> {emptyText}
      </div>
    );
  }
  return null;
}

export function FeeNewConfirm({
  open,
  title = "Are you sure?",
  message,
  confirmLabel = "Confirm",
  onClose,
  onConfirm,
  busy,
  children,
}) {
  return (
    <FeeNewModal
      open={open}
      title={title}
      onClose={onClose}
      width="max-w-md"
      footer={
        <>
          <FeeNewButton onClick={onClose}>Cancel</FeeNewButton>
          <FeeNewButton
            variant="danger"
            disabled={busy}
            onClick={onConfirm}
          >
            {confirmLabel}
          </FeeNewButton>
        </>
      }
    >
      <p className="text-xs text-slate-600">{message}</p>
      {children}
    </FeeNewModal>
  );
}
