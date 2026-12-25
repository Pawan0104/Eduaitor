import React, { useCallback, useState } from "react";
import { toast } from "react-toastify";
import { Download, Printer, Search } from "lucide-react";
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
import FeeNewPrint from "./FeeNewPrint";
import { buildInvoicePrintData } from "../lib/feeNewPrintData";
import { downloadCsv } from "../lib/financeHelpers";
import { formatPaise, actorLabel, findById, idOf, statusTone } from "../lib/feeNewUtils";
import { REPORT_TYPES, columnLabel, reportColumns } from "./FeeNewReportUtils.js";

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
  const [printData, setPrintData] = useState(null);

  const localDate = (date) =>
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

  /** One-click principal reports: daily, weekly, monthly and defaulters. */
  const applyPreset = (preset) => {
    const today = new Date();
    if (preset === "defaulters") {
      setType("defaulters");
      setFrom("");
      setTo("");
      return;
    }
    setType("daily");
    if (preset === "daily") {
      setFrom(localDate(today));
      setTo(localDate(today));
    } else if (preset === "weekly") {
      const start = new Date(today);
      start.setDate(start.getDate() - 6);
      setFrom(localDate(start));
      setTo(localDate(today));
    } else {
      const start = new Date(today.getFullYear(), today.getMonth(), 1);
      setFrom(localDate(start));
      setTo(localDate(today));
    }
  };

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
  const canPrint = ["defaulters", "outstanding", "overdue"].includes(type);

  const printRow = async (row) => {
    try {
      if (type === "defaulters") {
        const targetId = String(row.studentId || row._id || "");
        const body = await feeNewApi.listDues({ studentId: targetId, limit: "all" });
        const rows = (body?.data || []).filter(
          (due) => Number(due.outstandingPaise || 0) > 0,
        );
        setPrintData(
          buildInvoicePrintData({
            student:
              findById(meta.students, targetId) ||
              row.student?.name ||
              "Student",
            dues: rows,
            meta,
            title: "Fee Invoice / Due Statement",
          }),
        );
      } else {
        setPrintData(
          buildInvoicePrintData({
            student: findById(meta.students, row.studentId) || "Student",
            dues: [row],
            meta,
            title: "Fee Invoice",
          }),
        );
      }
    } catch (error) {
      toast.error(error.message);
    }
  };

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
        <div className="text-[11px] font-semibold text-slate-600 mb-1.5">Quick reports</div>
        <div className="flex flex-wrap gap-1.5">
          {[
            ["daily", "Daily"],
            ["weekly", "Weekly"],
            ["monthly", "Monthly"],
            ["defaulters", "Defaulters"],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => applyPreset(key)}
              className="px-3 py-1.5 rounded-full text-[11px] font-semibold cursor-pointer transition bg-indigo-50 text-[#4834b8] border border-indigo-200 hover:bg-indigo-100"
            >
              {label}
            </button>
          ))}
          <span className="self-center text-[10px] text-slate-400">
            Applies the dates and report type automatically; export CSV to share with classes or the accountant.
          </span>
        </div>
      </div>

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
        <FeeNewTable headers={[...columns.map(columnLabel), ...(canPrint ? ["Print"] : [])]}>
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
              {canPrint && (
                <td className="px-3 py-2.5">
                  <FeeNewButton size="sm" title="Print invoice" onClick={() => printRow(row)}>
                    <Printer size={13} />
                  </FeeNewButton>
                </td>
              )}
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
      <FeeNewPrint data={printData} onClose={() => setPrintData(null)} />
    </FeeNewCard>
  );
}
