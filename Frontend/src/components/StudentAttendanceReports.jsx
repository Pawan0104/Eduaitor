import { useCallback, useEffect, useMemo, useState } from "react";
import axios from "axios";
import { Download, Printer, Search } from "lucide-react";
import { compareClassNames } from "../utils/sortClasses";
import { ATTENDANCE_TODAY, personName } from "./AttendanceShared";

const API = import.meta.env.VITE_API_URL;
const ALL = "All";

const asArray = (value) => {
  if (Array.isArray(value)) return value;
  if (Array.isArray(value?.students)) return value.students;
  if (Array.isArray(value?.data)) return value.data;
  return [];
};

const idOf = (value) => {
  if (value && typeof value === "object") {
    return String(value._id || value.id || "");
  }
  return String(value || "");
};

const nameOf = (value) => {
  if (value && typeof value === "object") {
    return String(value.name || value.className || "");
  }
  return String(value || "");
};

const classIdOf = (student) =>
  idOf(student?.classId || student?.class || student?.class_id);
const sectionIdOf = (student) =>
  idOf(student?.sectionId || student?.section || student?.section_id);
const rollOf = (student) =>
  String(student?.rollNo || student?.rollNumber || student?.roll || "—");
const admOf = (student) =>
  String(
    student?.admissionNumber ||
      student?.admissionNo ||
      student?.admNo ||
      student?.studentId ||
      "—",
  );

const classLabelOf = (student, classes = []) => {
  const id = classIdOf(student);
  const meta = classes.find((item) => String(item._id) === id);
  return (
    nameOf(meta?.name || meta?.className) ||
    nameOf(student?.className) ||
    nameOf(student?.classId) ||
    "—"
  );
};

const sectionLabelOf = (student, classes = []) => {
  const meta = classes.find(
    (item) => String(item._id) === classIdOf(student),
  );
  const details = meta?.details || [];
  const id = sectionIdOf(student);
  const detail = details.find((item) => {
    const section = item?.sectionId;
    return String(
      section && typeof section === "object" ? section._id : section || item?._id,
    ) === id;
  });
  return (
    nameOf(detail?.sectionName || detail?.sectionId?.name) ||
    nameOf(student?.sectionName) ||
    nameOf(student?.sectionId) ||
    "—"
  );
};

const classSectionOf = (student, classes = []) => {
  const className = classLabelOf(student, classes);
  const sectionName = sectionLabelOf(student, classes);
  if (className === "—" && sectionName === "—") return "—";
  return `${className}-${sectionName}`;
};

const guardianContactOf = (student) =>
  String(
    student?.fatherMobile ||
      student?.guardianMobile ||
      student?.parentMobile ||
      student?.mobile ||
      "—",
  );

const percentOf = (row) => {
  const total = Number(row?.total || 0);
  if (!total) return 0;
  return Math.round((Number(row?.present || 0) / total) * 100);
};

const monthYearFrom = (value) => {
  const source = String(value || ATTENDANCE_TODAY);
  const match = source.match(/^(\d{4})-(\d{2})/);
  if (match) return { month: match[2], year: match[1] };
  const now = new Date();
  return {
    month: String(now.getMonth() + 1).padStart(2, "0"),
    year: String(now.getFullYear()),
  };
};

const downloadCsv = (filename, headers, rows) => {
  const escape = (value) => `"${String(value ?? "").replace(/"/g, '""')}"`;
  const csv = [headers, ...rows]
    .map((row) => row.map(escape).join(","))
    .join("\r\n");
  const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
};

const uniquePairs = (students) => {
  const pairs = new Map();
  students.forEach((student) => {
    const classId = classIdOf(student);
    const sectionId = sectionIdOf(student);
    if (!classId || !sectionId) return;
    pairs.set(`${classId}|${sectionId}`, { classId, sectionId });
  });
  return [...pairs.values()];
};

const fetchClassReports = async (pairs, params) => {
  if (!pairs.length) return [];
  const responses = await Promise.allSettled(
    pairs.map((pair) =>
      axios.get(`${API}/class-attendance/report`, {
        params: { ...pair, ...params },
        withCredentials: true,
      }),
    ),
  );
  return responses.flatMap((response) => {
    if (response.status !== "fulfilled") return [];
    return asArray(response.value?.data?.data);
  });
};

const matchesScope = (student, classId, sectionId) => {
  const byClass =
    !classId || classId === ALL || classIdOf(student) === String(classId);
  const bySection =
    !sectionId ||
    sectionId === ALL ||
    sectionIdOf(student) === String(sectionId);
  return byClass && bySection;
};

const matchesSearch = (student, search) => {
  const term = String(search || "").trim().toLowerCase();
  if (!term) return true;
  return [personName(student), rollOf(student), admOf(student)]
    .join(" ")
    .toLowerCase()
    .includes(term);
};

function TableButton({ children, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
    >
      {children}
    </button>
  );
}

function ReportTable({ headers, children, minWidth = "min-w-[760px]" }) {
  return (
    <div className="overflow-x-auto">
      <table className={`w-full ${minWidth} text-left text-xs`}>
        <thead>
          <tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold text-slate-500">
            {headers.map((header) => (
              <th key={header} className="px-3 py-2.5 font-bold">
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

function SearchBox({ value, onChange }) {
  return (
    <label className="relative min-w-[220px] flex-1">
      <Search
        size={14}
        className="pointer-events-none absolute left-2.5 top-2.5 text-slate-400"
      />
      <input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="Search student, roll, adm no..."
        className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs outline-none focus:border-[#4834b8]"
      />
    </label>
  );
}

function useAttendanceData(date, monthValue) {
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [monthlyRows, setMonthlyRows] = useState([]);
  const [dailyRows, setDailyRows] = useState([]);
  const [loadingReports, setLoadingReports] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await axios.get(`${API}/students`, { withCredentials: true });
        if (active) setStudents(asArray(res.data));
      } catch {
        if (active) setStudents([]);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const pairs = useMemo(() => uniquePairs(students), [students]);
  const pairsKey = useMemo(
    () => pairs.map((pair) => `${pair.classId}|${pair.sectionId}`).join(";"),
    [pairs],
  );
  const { month, year } = useMemo(
    () => monthYearFrom(monthValue || date),
    [monthValue, date],
  );

  const refresh = useCallback(
    async (includeDaily = false) => {
      if (!pairs.length) {
        setMonthlyRows([]);
        setDailyRows([]);
        return;
      }
      setLoadingReports(true);
      try {
        const [monthly, daily] = await Promise.all([
          fetchClassReports(pairs, { month, year }),
          includeDaily ? fetchClassReports(pairs, { date }) : Promise.resolve([]),
        ]);
        setMonthlyRows(monthly);
        setDailyRows(daily);
      } finally {
        setLoadingReports(false);
      }
    },
    [pairs, pairsKey, month, year, date],
  );

  useEffect(() => {
    refresh(false);
  }, [refresh]);

  return {
    students,
    loading,
    monthlyRows,
    dailyRows,
    loadingReports,
    refresh,
    month,
    year,
  };
}

export function StudentAttendanceRegister({ classes, classId, sectionId, date }) {
  const [monthValue, setMonthValue] = useState(
    String(date || ATTENDANCE_TODAY).slice(0, 7),
  );
  const [search, setSearch] = useState("");
  const { students, loading, monthlyRows, loadingReports, refresh } =
    useAttendanceData(date, monthValue);

  useEffect(() => {
    refresh(false);
  }, [monthValue]); // eslint-disable-line react-hooks/exhaustive-deps

  const monthlyByStudent = useMemo(() => {
    const map = new Map();
    monthlyRows.forEach((row) => {
      const id = idOf(row?.studentId?._id || row?.studentId || row?._id);
      if (id) map.set(id, row);
    });
    return map;
  }, [monthlyRows]);

  const rows = useMemo(
    () =>
      students
        .filter((student) => matchesScope(student, classId, sectionId))
        .filter((student) => matchesSearch(student, search))
        .map((student) => {
          const record =
            monthlyByStudent.get(String(student._id)) ||
            monthlyByStudent.get(String(student.studentId)) ||
            {};
          const present = Number(record.present || 0);
          const absent = Number(record.absent || 0);
          const leave = Number(record.late || 0);
          const total = Number(record.total || 0);
          return {
            id: String(student._id || student.studentId || admOf(student)),
            student,
            className: classSectionOf(student, classes),
            present,
            absent,
            leave,
            percentage: total ? Math.round((present / total) * 100) : 0,
          };
        })
        .sort(
          (a, b) =>
            compareClassNames(
              classLabelOf(a.student, classes),
              classLabelOf(b.student, classes),
            ) || personName(a.student).localeCompare(personName(b.student)),
        ),
    [students, classId, sectionId, search, monthlyByStudent, classes],
  );

  const exportCsv = () =>
    downloadCsv(
      `student-attendance-register-${monthValue}.csv`,
      ["Student", "Class", "Present (P)", "Absent (A)", "Leave (L)", "Attendance %"],
      rows.map((row) => [
        `${personName(row.student)} Roll #${rollOf(row.student)} · Adm #${admOf(row.student)}`,
        row.className,
        row.present,
        row.absent,
        row.leave,
        `${row.percentage}%`,
      ]),
    );

  return (
    <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
        <div className="flex items-center gap-3">
          <h2 className="text-sm font-bold text-slate-900">
            Monthly Student Attendance Register
          </h2>
          <input
            aria-label="Register month"
            type="month"
            value={monthValue}
            onChange={(event) => setMonthValue(event.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-mono text-xs text-slate-700 outline-none focus:border-[#4834b8]"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <TableButton onClick={exportCsv}>
            <Download size={13} /> Export CSV
          </TableButton>
          <TableButton onClick={() => window.print()}>
            <Printer size={13} /> Print
          </TableButton>
        </div>
      </div>
      <div className="space-y-3 p-4">
        <div className="flex flex-wrap items-end gap-3">
          <SearchBox value={search} onChange={setSearch} />
        </div>
        <div id="student-attendance-register-print">
          <ReportTable
            headers={[
              "Student",
              "Class",
              "Present (P)",
              "Absent (A)",
              "Leave (L)",
              "Attendance %",
            ]}
          >
            {rows.length ? (
              rows.map((row) => (
                <tr key={row.id} className="border-b border-slate-100 last:border-0">
                  <td className="px-3 py-2.5">
                    <div className="font-semibold text-slate-900">
                      {personName(row.student)}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      Roll #{rollOf(row.student)} · Adm #{admOf(row.student)}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-slate-600">{row.className}</td>
                  <td className="px-3 py-2.5 tabular-nums">{row.present}</td>
                  <td className="px-3 py-2.5 tabular-nums">{row.absent}</td>
                  <td className="px-3 py-2.5 tabular-nums">{row.leave}</td>
                  <td className="px-3 py-2.5 font-semibold tabular-nums">
                    {row.percentage}%
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td
                  colSpan={6}
                  className="px-3 py-10 text-center text-xs text-slate-400"
                >
                  {loading || loadingReports
                    ? "Loading attendance register…"
                    : "No students found for the selected filters."}
                </td>
              </tr>
            )}
          </ReportTable>
        </div>
      </div>
    </section>
  );
}

const REPORT_TABS = [
  { id: "summary", label: "Class / Section Summary" },
  { id: "shortage", label: "Below 75% Shortage" },
  { id: "absentee", label: "Daily Absentee List" },
];

export function StudentAttendanceReports({ classes, classId, sectionId, date }) {
  const [reportTab, setReportTab] = useState("summary");
  const [search, setSearch] = useState("");
  const { students, monthlyRows, dailyRows, loading, loadingReports, refresh } =
    useAttendanceData(date, date);

  useEffect(() => {
    refresh(reportTab === "absentee");
  }, [reportTab, date]); // eslint-disable-line react-hooks/exhaustive-deps

  const monthlyByStudent = useMemo(() => {
    const map = new Map();
    monthlyRows.forEach((row) => {
      const id = idOf(row?.studentId?._id || row?.studentId || row?._id);
      if (id) map.set(id, row);
    });
    return map;
  }, [monthlyRows]);

  const scoped = useMemo(
    () =>
      students
        .filter((student) => matchesScope(student, classId, sectionId))
        .filter((student) => matchesSearch(student, search)),
    [students, classId, sectionId, search],
  );

  const summaryRows = useMemo(() => {
    const groups = new Map();
    scoped.forEach((student) => {
      const label = classSectionOf(student, classes);
      if (!groups.has(label)) groups.set(label, []);
      groups.get(label).push(student);
    });
    return [...groups.entries()]
      .map(([label, group]) => {
        let present = 0;
        let absent = 0;
        let leave = 0;
        let withRecords = 0;
        let percentageSum = 0;
        group.forEach((student) => {
          const record =
            monthlyByStudent.get(String(student._id)) ||
            monthlyByStudent.get(String(student.studentId)) ||
            {};
          const total = Number(record.total || 0);
          if (total) {
            withRecords += 1;
            percentageSum += percentOf(record);
          }
          present += Number(record.present || 0);
          absent += Number(record.absent || 0);
          leave += Number(record.late || 0);
        });
        return {
          label,
          strength: group.length,
          present,
          absent,
          leave,
          percentage: withRecords
            ? Math.round(percentageSum / withRecords)
            : 0,
        };
      })
      .sort((a, b) => compareClassNames(a.label, b.label));
  }, [scoped, classes, monthlyByStudent]);

  const shortageRows = useMemo(
    () =>
      scoped
        .map((student) => {
          const record =
            monthlyByStudent.get(String(student._id)) ||
            monthlyByStudent.get(String(student.studentId)) ||
            {};
          const total = Number(record.total || 0);
          const percentage = percentOf(record);
          return {
            student,
            className: classSectionOf(student, classes),
            present: Number(record.present || 0),
            absent: Number(record.absent || 0),
            percentage: total ? percentage : 0,
            shortfall: total ? Math.max(0, 75 - percentage) : 0,
            hasRecords: Boolean(total),
          };
        })
        .filter((row) => row.hasRecords && row.percentage < 75)
        .sort(
          (a, b) =>
            compareClassNames(
              classLabelOf(a.student, classes),
              classLabelOf(b.student, classes),
            ) || personName(a.student).localeCompare(personName(b.student)),
        ),
    [scoped, classes, monthlyByStudent],
  );

  const absenteeRows = useMemo(() => {
    const byId = new Map();
    dailyRows.forEach((row) => {
      const id = idOf(row?.studentId?._id || row?.studentId || row?._id);
      if (id) byId.set(id, row);
    });
    return scoped
      .map((student) => {
        const record =
          byId.get(String(student._id)) || byId.get(String(student.studentId));
        if (!record || record.status === "Present") return null;
        return {
          student,
          className: classSectionOf(student, classes),
          status: record.status === "Late" ? "Leave" : record.status,
          guardian: guardianContactOf(student),
          remarks: record.remarks || "—",
        };
      })
      .filter(Boolean)
      .sort(
        (a, b) =>
          compareClassNames(
            classLabelOf(a.student, classes),
            classLabelOf(b.student, classes),
          ) || personName(a.student).localeCompare(personName(b.student)),
      );
  }, [scoped, classes, dailyRows]);

  const activeTab = REPORT_TABS.find((tab) => tab.id === reportTab);
  const exportCsv = () => {
    if (reportTab === "summary") {
      downloadCsv(
        `student-attendance-summary-${date}.csv`,
        ["Class & Section", "Strength", "Present", "Absent", "Leave", "Attendance %"],
        summaryRows.map((row) => [
          row.label,
          row.strength,
          row.present,
          row.absent,
          row.leave,
          `${row.percentage}%`,
        ]),
      );
      return;
    }
    if (reportTab === "shortage") {
      downloadCsv(
        `student-attendance-shortage-${date}.csv`,
        ["Student", "Class", "Present", "Absent", "Current %", "Shortfall"],
        shortageRows.map((row) => [
          personName(row.student),
          row.className,
          row.present,
          row.absent,
          `${row.percentage}%`,
          `${row.shortfall}%`,
        ]),
      );
      return;
    }
    downloadCsv(
      `student-attendance-absentees-${date}.csv`,
      ["Student", "Class", "Status", "Guardian Contact", "Remarks"],
      absenteeRows.map((row) => [
        personName(row.student),
        row.className,
        row.status,
        row.guardian,
        row.remarks,
      ]),
    );
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
          {REPORT_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setReportTab(tab.id)}
              className={`whitespace-nowrap rounded-md px-3 py-1 text-xs font-semibold ${
                reportTab === tab.id
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {tab.id === "shortage"
                ? `${tab.label} (${shortageRows.length})`
                : tab.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <TableButton onClick={exportCsv}>
            <Download size={13} /> Export Student CSV
          </TableButton>
          <TableButton onClick={() => window.print()}>
            <Printer size={13} /> Print
          </TableButton>
        </div>
      </div>
      <div className="space-y-3 p-4">
        <div className="flex flex-wrap items-end gap-3">
          <SearchBox value={search} onChange={setSearch} />
        </div>
        <div id="student-attendance-reports-print">
          {reportTab === "summary" && (
            <ReportTable
              headers={[
                "Class & Section",
                "Strength",
                "Present",
                "Absent",
                "Leave",
                "Attendance %",
              ]}
            >
              {summaryRows.length ? (
                summaryRows.map((row) => (
                  <tr
                    key={row.label}
                    className="border-b border-slate-100 last:border-0"
                  >
                    <td className="px-3 py-2.5 font-semibold text-slate-900">
                      {row.label}
                    </td>
                    <td className="px-3 py-2.5 tabular-nums">{row.strength}</td>
                    <td className="px-3 py-2.5 tabular-nums">{row.present}</td>
                    <td className="px-3 py-2.5 tabular-nums">{row.absent}</td>
                    <td className="px-3 py-2.5 tabular-nums">{row.leave}</td>
                    <td className="px-3 py-2.5 font-semibold tabular-nums">
                      {row.percentage}%
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td
                    colSpan={6}
                    className="px-3 py-10 text-center text-xs text-slate-400"
                  >
                    {loading || loadingReports
                      ? "Loading attendance summary…"
                      : "No class sections found."}
                  </td>
                </tr>
              )}
            </ReportTable>
          )}

          {reportTab === "shortage" && (
            <ReportTable
              headers={[
                "Student",
                "Class",
                "Present",
                "Absent",
                "Current %",
                "Shortfall",
              ]}
            >
              {shortageRows.length ? (
                shortageRows.map((row) => (
                  <tr
                    key={String(row.student._id || personName(row.student))}
                    className="border-b border-slate-100 last:border-0"
                  >
                    <td className="px-3 py-2.5 font-semibold text-slate-900">
                      {personName(row.student)}
                    </td>
                    <td className="px-3 py-2.5">{row.className}</td>
                    <td className="px-3 py-2.5 tabular-nums">{row.present}</td>
                    <td className="px-3 py-2.5 tabular-nums">{row.absent}</td>
                    <td className="px-3 py-2.5 tabular-nums">
                      {row.percentage}%
                    </td>
                    <td className="px-3 py-2.5 font-semibold text-rose-600 tabular-nums">
                      {row.shortfall}%
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td
                    colSpan={6}
                    className="px-3 py-10 text-center text-xs text-slate-400"
                  >
                    {loading || loadingReports
                      ? "Loading attendance shortage…"
                      : "All students currently meet the 75% attendance threshold."}
                  </td>
                </tr>
              )}
            </ReportTable>
          )}

          {reportTab === "absentee" && (
            <ReportTable
              headers={["Student", "Class", "Status", "Guardian Contact", "Remarks"]}
            >
              {absenteeRows.length ? (
                absenteeRows.map((row) => (
                  <tr
                    key={String(row.student._id || personName(row.student))}
                    className="border-b border-slate-100 last:border-0"
                  >
                    <td className="px-3 py-2.5 font-semibold text-slate-900">
                      {personName(row.student)}
                    </td>
                    <td className="px-3 py-2.5">{row.className}</td>
                    <td className="px-3 py-2.5">
                      <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                        {row.status}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-slate-600">
                      {row.guardian}
                    </td>
                    <td className="px-3 py-2.5 text-slate-500">
                      {row.remarks}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td
                    colSpan={5}
                    className="px-3 py-10 text-center text-xs text-slate-400"
                  >
                    {loading || loadingReports
                      ? "Loading daily absentees…"
                      : "No absentees for the selected date."}
                  </td>
                </tr>
              )}
            </ReportTable>
          )}
        </div>
        <p className="text-[10px] text-slate-400">
          Showing {activeTab?.label} for {date || ATTENDANCE_TODAY}.
        </p>
      </div>
    </section>
  );
}
