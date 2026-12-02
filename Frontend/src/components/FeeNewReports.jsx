import React, { useCallback, useState } from "react";
import { toast } from "react-toastify";
import { Download, Search } from "lucide-react";
import { feeNewApi } from "../lib/feeNewApi";
import { useFeeNewPagedList } from "../lib/feeNewHooks";
import {
  feeNewFieldClass,
  FeeNewButton,
  FeeNewCard,
  FeeNewField,
  FeeNewPager,
  FeeNewPill,
  FeeNewState,
  FeeNewTable,
} from "./FeeNewUI";
import { downloadCsv } from "../lib/financeHelpers";
import { formatPaise, actorLabel, idOf, statusTone } from "../lib/feeNewUtils";

const REPORT_TYPES = [
  { key: "daily", label: "Daily Collection" },
  { key: "class", label: "Class-wise" },
  { key: "head", label: "Head-wise" },
  { key: "outstanding", label: "Outstanding" },
  { key: "defaulters", label: "Defaulters" },
  { key: "discount", label: "Discount" },
  { key: "mode", label: "Payment Mode" },
  { key: "refund", label: "Refund / Reversal" },
  { key: "ledger", label: "Student Ledger" },
  { key: "transport_route", label: "Transport · Route-wise" },
  { key: "transport_bus", label: "Transport · Bus-wise" },
  { key: "hostel", label: "Hostel-wise" },
];

const PREFERRED_KEYS = {
  daily: ["date", "receiptNo", "studentName", "mode", "amountPaise", "count"],
  class: ["className", "studentName", "amountPaise", "outstandingPaise", "count"],
  head: ["headName", "headId", "amountPaise", "count", "className"],
  outstanding: ["studentName", "className", "dueDate", "netPaise", "concessionPaise", "outstandingPaise", "status"],
  defaulters: ["studentName", "admissionNumber", "className", "outstandingPaise", "dueDate", "status"],
  discount: ["kind", "studentName", "headName", "discountPaise", "amountPaise", "reason", "status"],
  mode: ["mode", "count", "amountPaise", "date"],
  refund: ["date", "paymentId", "type", "amountPaise", "reason", "approvedBy"],
  ledger: ["date", "description", "kind", "amountPaise", "creditPaise", "signedPaise", "referenceId"],
  transport_route: ["route", "studentCount", "dueCount", "billedPaise", "collectedPaise", "outstandingPaise"],
  transport_bus: ["bus", "studentCount", "dueCount", "billedPaise", "collectedPaise", "outstandingPaise"],
  hostel: ["hostel", "studentCount", "dueCount", "billedPaise", "collectedPaise", "outstandingPaise"],
};

const SKIP_KEYS = new Set(["_id", "id", "__v", "studentId", "classId", "headId"]);

export function reportColumns(rows, type) {
  const available = new Set(rows.flatMap((row) => Object.keys(row || {})));
  const preferred = (PREFERRED_KEYS[type] || []).filter((key) => available.has(key));
  const extras = [...available].filter(
    (key) => !preferred.includes(key) && !SKIP_KEYS.has(key),
  );
  return [...preferred, ...extras].slice(0, 14);
}

export const columnLabel = (key) =>
  String(key)
    .replace(/Paise/gi, "")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/^./, (char) => char.toUpperCase());

function cellValue(row, key) {
  const value = row?.[key];
  if (value === null || value === undefined || value === "") return "—";
  if (/Paise$/i.test(key)) return formatPaise(value);
  if (value && typeof value === "object") {
    if (String(key).endsWith("By")) return actorLabel(value);
    return value.name || value.label || idOf(value);
  }
  if (String(key).toLowerCase() === "status") return String(value);
  if (String(key).toLowerCase().includes("date") && typeof value === "string") {
    return value.slice(0, 10);
  }
  return String(value);
}

export default function FeeNewReports({ meta }) {
  const [type, setType] = useState("daily");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [classId, setClassId] = useState("");
  const [headId, setHeadId] = useState("");
  const [studentId, setStudentId] = useState("");

  const loader = useCallback(
    ({ page, limit }) =>
      feeNewApi.listReports({
        type,
        from,
        to,
        classId,
        headId,
        studentId,
        page,
        limit,
      }),
    [type, from, to, classId, headId, studentId],
  );
  const report = useFeeNewPagedList(loader);
  const columns = reportColumns(report.rows, type);

  const exportCsv = () => {
    if (report.rows.length === 0) {
      toast.info("No rows to export");
      return;
    }
    downloadCsv(
      `fee-${type}-report.csv`,
      columns.map(columnLabel),
      report.rows.map((row) => columns.map((key) => cellValue(row, key))),
    );
  };

  return (
    <FeeNewCard
      title="Fee Reports"
      description="Daily, class, head, outstanding, defaulters, discount, mode, refund, ledger, transport (route/bus) and hostel reports."
      actions={
        <FeeNewButton onClick={exportCsv} disabled={report.rows.length === 0}>
          <Download size={13} /> Export CSV
        </FeeNewButton>
      }
    >
      <div className="mb-3">
        <div className="text-[11px] font-semibold text-slate-600 mb-1.5">Report type</div>
        <div className="flex flex-wrap gap-1.5">
          {REPORT_TYPES.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setType(item.key)}
              className={`px-3 py-1.5 rounded-full text-[11px] font-semibold cursor-pointer transition ${
                type === item.key
                  ? "bg-[#4834b8] text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mb-3 grid sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <FeeNewField label="From date">
          <input type="date" className={feeNewFieldClass} value={from} onChange={(event) => setFrom(event.target.value)} />
        </FeeNewField>
        <FeeNewField label="To date">
          <input type="date" className={feeNewFieldClass} value={to} onChange={(event) => setTo(event.target.value)} />
        </FeeNewField>
        <FeeNewField label="Class">
          <select className={feeNewFieldClass} value={classId} onChange={(event) => setClassId(event.target.value)}>
            <option value="">All classes</option>
            {meta.classes.map((item) => (
              <option key={idOf(item)} value={idOf(item)}>{item.className || item.name || idOf(item)}</option>
            ))}
          </select>
        </FeeNewField>
        <FeeNewField label="Fee head">
          <select className={feeNewFieldClass} value={headId} onChange={(event) => setHeadId(event.target.value)}>
            <option value="">All heads</option>
            {meta.heads.map((item) => (
              <option key={idOf(item)} value={idOf(item)}>{item.name}</option>
            ))}
          </select>
        </FeeNewField>
        <FeeNewField label="Student">
          <select className={feeNewFieldClass} value={studentId} onChange={(event) => setStudentId(event.target.value)}>
            <option value="">All students</option>
            {meta.students.map((item) => (
              <option key={idOf(item)} value={idOf(item)}>
                {item.fullName || item.name || item.studentName || idOf(item)}
              </option>
            ))}
          </select>
        </FeeNewField>
      </div>

      <div className="mb-3 flex justify-end">
        <FeeNewButton size="sm" onClick={report.reload}>
          <Search size={13} /> Run Report
        </FeeNewButton>
      </div>

      {columns.length > 0 ? (
        <FeeNewTable headers={columns.map(columnLabel)}>
          {report.rows.map((row, index) => (
            <tr key={idOf(row) || index} className="hover:bg-slate-50/60">
              {columns.map((key) => (
                <td key={key} className="px-3 py-2.5">
                  {String(key).toLowerCase() === "status" ? (
                    <FeeNewPill tone={statusTone(cellValue(row, key))}>
                      {cellValue(row, key)}
                    </FeeNewPill>
                  ) : (
                    cellValue(row, key)
                  )}
                </td>
              ))}
            </tr>
          ))}
        </FeeNewTable>
      ) : (
        <div className="text-[11px] text-slate-400 py-4">
          Run the report to see results.
        </div>
      )}
      <FeeNewState loading={report.loading} empty={!report.loading && report.rows.length === 0} emptyText="No report rows for the selected filters." />
      <FeeNewPager
        page={report.page}
        limit={report.limit}
        total={report.total}
        totalPages={report.totalPages}
        onPage={report.goToPage}
        onLimit={report.changeLimit}
      />
    </FeeNewCard>
  );
}

export function FeeNewAudit() {
  const loader = useCallback(({ page, limit }) => feeNewApi.listAudit({ page, limit }), []);
  const audit = useFeeNewPagedList(loader);

  return (
    <FeeNewCard title="Audit Trail" description="Server-paginated log of every change made in the new fee workspace.">
      <FeeNewTable headers={["Timestamp", "Actor", "Action", "Entity", "Details"]}>
        {audit.rows.map((row, index) => (
          <tr key={idOf(row) || index} className="hover:bg-slate-50/60">
            <td className="px-3 py-2.5 text-slate-500">
              {String(row.createdAt || row.timestamp || row.at || "").replace("T", " ").slice(0, 19) || "—"}
            </td>
            <td className="px-3 py-2.5 font-semibold text-slate-800">
              {row.actorName ||
                row.userName ||
                actorLabel(row.actor, "") ||
                idOf(row.actorId) ||
                "System"}
            </td>
            <td className="px-3 py-2.5"><FeeNewPill tone="indigo">{row.action || row.event || "—"}</FeeNewPill></td>
            <td className="px-3 py-2.5">{row.entity || row.entityType || row.module || "—"}</td>
            <td className="px-3 py-2.5 text-slate-500 max-w-[420px] truncate">
              {typeof row.details === "string"
                ? row.details
                : row.details || row.description || row.message
                  ? JSON.stringify(row.details || row.description || row.message)
                  : "—"}
            </td>
          </tr>
        ))}
      </FeeNewTable>
      <FeeNewState loading={audit.loading} empty={!audit.loading && audit.rows.length === 0} emptyText="No audit entries found." />
      <FeeNewPager
        page={audit.page}
        limit={audit.limit}
        total={audit.total}
        totalPages={audit.totalPages}
        onPage={audit.goToPage}
        onLimit={audit.changeLimit}
      />
    </FeeNewCard>
  );
}
