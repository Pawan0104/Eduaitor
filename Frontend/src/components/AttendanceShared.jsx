import { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { scopedStorageKey } from "../utils/schoolStorageScope";

export const ATTENDANCE_TODAY = new Date().toISOString().split("T")[0];

const STORAGE_PREFIX = "eduaitor.attendance.";

const fullKey = (key) => scopedStorageKey(STORAGE_PREFIX, key);

export const loadStored = (key, fallback) => {
  try {
    const raw = window.localStorage.getItem(fullKey(key));
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
};

export const saveStored = (key, value) => {
  try {
    window.localStorage.setItem(fullKey(key), JSON.stringify(value));
  } catch {
    // Storage can be unavailable in private browsing — the UI still works in memory.
  }
};

export const formatDateLabel = (value) => {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

export const formatTimeLabel = (value) => {
  if (!value) return "--";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "--";
  return date.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
  });
};

export const personName = (person) => {
  if (!person) return "—";
  if (typeof person === "string") return person;
  return `${person.firstName || ""} ${person.lastName || ""}`.trim() || person.name || "—";
};

export function AttendancePageHeader({ eyebrow, title, description, children }) {
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <div className="mb-1 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
          <span className="h-1.5 w-1.5 rounded-full bg-[#4834b8]" />
          {eyebrow}
        </div>
        <h1 className="text-xl font-bold text-slate-900">{title}</h1>
        {description && (
          <p className="mt-1 max-w-4xl text-xs leading-relaxed text-slate-500">
            {description}
          </p>
        )}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

export function AttendanceTabs({ tabs, value, onChange }) {
  return (
    <div className="mb-4 flex flex-wrap items-center gap-1.5 border-b border-slate-200 pb-2">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          onClick={() => onChange(tab.id)}
          className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
            value === tab.id
              ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200"
              : "text-slate-500 hover:bg-slate-50 hover:text-slate-900"
          }`}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}

export function AttendanceCard({ title, subtitle, actions, children, className = "" }) {
  return (
    <section
      className={`rounded-xl border border-slate-200 bg-white shadow-sm ${className}`}
    >
      {(title || actions) && (
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-4 py-3">
          <div>
            {title && <h2 className="text-sm font-bold text-slate-900">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-[11px] text-slate-500">{subtitle}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

export function AttendanceStat({ label, value, hint, tone = "slate" }) {
  const tones = {
    slate: "border-slate-200 bg-slate-50 text-slate-900",
    emerald: "border-emerald-200 bg-emerald-50 text-emerald-700",
    red: "border-red-200 bg-red-50 text-red-700",
    amber: "border-amber-200 bg-amber-50 text-amber-700",
    indigo: "border-indigo-200 bg-indigo-50 text-[#4834b8]",
  };
  return (
    <div className={`rounded-lg border px-3 py-2 ${tones[tone] || tones.slate}`}>
      <p className="text-[10px] font-bold uppercase tracking-wide opacity-70">{label}</p>
      <p className="mt-0.5 text-lg font-bold leading-none tabular-nums">{value ?? 0}</p>
      {hint && <p className="mt-1 text-[10px] opacity-70">{hint}</p>}
    </div>
  );
}

export function AttendanceEmpty({ title, description, action }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50/60 px-4 py-10 text-center">
      <p className="text-sm font-semibold text-slate-700">{title}</p>
      {description && <p className="mt-1 max-w-md text-xs text-slate-500">{description}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

export const STATUS_BUTTONS = {
  Present: "bg-emerald-600 text-white border-emerald-600",
  Absent: "bg-red-500 text-white border-red-500",
  Leave: "bg-amber-500 text-white border-amber-500",
  "On Leave": "bg-amber-500 text-white border-amber-500",
  "Half Day": "bg-sky-500 text-white border-sky-500",
  Late: "bg-amber-500 text-white border-amber-500",
};

export function StatusButtons({ value, onChange, options = ["Present", "Absent", "Leave"], disabled = false }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {options.map((option) => {
        const active = value === option;
        return (
          <button
            key={option}
            type="button"
            disabled={disabled}
            onClick={() => onChange(option)}
            className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${
              active
                ? STATUS_BUTTONS[option] || "bg-[#4834b8] text-white border-[#4834b8]"
                : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
            }`}
          >
            {option}
          </button>
        );
      })}
    </div>
  );
}

export function FilterSelect({
  label,
  value,
  onChange,
  children,
  className = "",
  ariaLabel,
}) {
  return (
    <label className={`flex items-center gap-2 ${className}`}>
      {label && <span className="text-[11px] font-semibold text-slate-500">{label}</span>}
      <select
        aria-label={ariaLabel || label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 outline-none focus:border-[#4834b8]"
      >
        {children}
      </select>
    </label>
  );
}

export function FilterDate({ value, onChange, label = "Date", ariaLabel }) {
  return (
    <label className="flex items-center gap-2">
      {label && <span className="text-[11px] font-semibold text-slate-500">{label}</span>}
      <input
        aria-label={ariaLabel || label}
        type="date"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-700 outline-none focus:border-[#4834b8]"
      />
    </label>
  );
}

export function useStoredState(key, initialValue) {
  const { user } = useAuth();
  const schoolKey = String(user?.school_id || user?.schoolId || "");
  const [value, setValue] = useState(() => loadStored(key, initialValue));

  // Never carry one school's locally cached attendance marks into another.
  useEffect(() => {
    setValue(loadStored(key, initialValue));
    // initialValue is intentionally excluded: callers pass a fresh literal on
    // every render, but its contents are only the first-load fallback.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, schoolKey]);

  const update = (next) => {
    setValue(next);
    saveStored(key, next);
  };
  return [value, update];
}
