import { useRef, useState } from "react";
import { FaDownload, FaFileImport, FaTimes, FaCopy, FaCheck } from "react-icons/fa";
import { toast } from "react-toastify";
import * as XLSX from "xlsx";
import api from "../config/axios";
import LoadingSpinner from "./LoadingSpinner";

const TEACHER_FIELDS = [
  { key: "fullName", aliases: ["full name", "fullname", "name"] },
  { key: "email", aliases: ["email"] },
  { key: "phone", aliases: ["phone", "mobile", "mobile number"] },
  { key: "gender", aliases: ["gender"] },
  { key: "dob", aliases: ["dob"] },
  { key: "qualification", aliases: ["qualification"] },
  { key: "designation", aliases: ["designation"] },
  { key: "username", aliases: ["username"] },
];
const STAFF_FIELDS = [
  { key: "fullName", aliases: ["full name", "fullname", "name"] },
  { key: "email", aliases: ["email"] },
  { key: "phone", aliases: ["phone", "mobile", "mobile number"] },
  { key: "gender", aliases: ["gender"] },
  { key: "staffRole", aliases: ["staff role", "staffrole", "role"] },
  { key: "username", aliases: ["username"] },
];
const STUDENT_FIELDS = [
  { key: "firstName", aliases: ["first name", "firstname"] },
  { key: "lastName", aliases: ["last name", "lastname"] },
  { key: "gender", aliases: ["gender"] },
  { key: "dob", aliases: ["dob"] },
  { key: "fatherName", aliases: ["father name", "fathername"] },
  { key: "fatherMobile", aliases: ["father mobile", "fathermobile", "mobile"] },
  { key: "motherName", aliases: ["mother name", "mothername"] },
  { key: "address", aliases: ["address"] },
  { key: "academicYear", aliases: ["session", "academic year", "academicyear"] },
  { key: "parentEmail", aliases: ["parent email", "parentemail"] },
];
const SUBJECT_FIELDS = [
  { key: "name", aliases: ["subject name", "subject", "name"] },
  { key: "code", aliases: ["code", "subject code"] },
];
const CLASS_FIELDS = [
  { key: "name", aliases: ["class name", "class", "name"] },
  { key: "section", aliases: ["section", "sections", "section name", "section names"] },
  {
    key: "strength",
    aliases: ["strength", "capacity", "class strength", "section strength", "seats"],
  },
];
const BUS_FIELDS = [
  { key: "busId", aliases: ["bus id", "busid", "vehicle id"] },
  { key: "regNo", aliases: ["registration no", "registration number", "reg no", "regno"] },
  { key: "vehicleType", aliases: ["vehicle type", "vehicletype", "type"] },
  { key: "model", aliases: ["model"] },
  { key: "capacity", aliases: ["capacity", "seats"] },
  { key: "fuelType", aliases: ["fuel type", "fueltype", "fuel"] },
  { key: "ownershipType", aliases: ["ownership type", "ownership", "ownershiptype"] },
];

const TABS = [
  { key: "all", label: "All (Workbook)", sheet: null },
  { key: "teachers", label: "Teachers", sheet: "Teachers", fields: TEACHER_FIELDS, payload: "teachers" },
  { key: "staff", label: "Staff", sheet: "Staff", fields: STAFF_FIELDS, payload: "staffList" },
  { key: "students", label: "Students", sheet: "Students", fields: STUDENT_FIELDS, payload: "students" },
  {
    key: "parents",
    label: "Parents",
    sheet: "Students",
    fields: STUDENT_FIELDS,
    payload: "students",
    note: "Parents are created with the student record. Upload a Students sheet with Father Name, Father Mobile and Parent Email to create parent logins.",
  },
  { key: "subjects", label: "Subjects", sheet: "Subjects", fields: SUBJECT_FIELDS, payload: "subjects" },
  { key: "classes", label: "Classes", sheet: "Classes", fields: CLASS_FIELDS, payload: "classes" },
  { key: "buses", label: "Buses", sheet: "Buses", fields: BUS_FIELDS, payload: "buses" },
];

const HEADERS = {
  Teachers: ["Full Name", "Email", "Phone", "Gender", "DOB", "Qualification", "Designation", "Username"],
  Staff: ["Full Name", "Email", "Phone", "Gender", "Staff Role", "Username"],
  Students: ["First Name", "Last Name", "Gender", "DOB", "Father Name", "Father Mobile", "Mother Name", "Address", "Session", "Parent Email"],
  Subjects: ["Subject Name", "Code"],
  Classes: ["Class Name", "Section", "Strength"],
  Buses: ["Bus ID", "Registration No", "Vehicle Type", "Model", "Capacity", "Fuel Type", "Ownership Type"],
};

const SAMPLE_ROWS = {
  Teachers: [["Ravi Kumar", "ravi@school.com", "9876543210", "Male", "1990-05-12", "M.Sc", "Senior Teacher", "ravi.kumar"]],
  Staff: [["Sunil Verma", "sunil@school.com", "9876512345", "Male", "librarian", "sunil.verma"]],
  Students: [["Aarav", "Sharma", "Male", "2012-04-10", "Rajesh Sharma", "9876500001", "Priya Sharma", "Indore", "2025-2026", "parent@gmail.com"]],
  Subjects: [["Mathematics", "MATH01"]],
  Classes: [["Class 1", "A, B", 40]],
  Buses: [["BUS001", "MP09 AB 1234", "Bus", "Tata Starbus", 40, "Diesel", "Owned"]],
};

const buildSheet = (name, headers, rows) => {
  const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  ws["!cols"] = headers.map((h) => ({ wch: Math.max(String(h).length + 2, 16) }));
  return ws;
};

const buildWorkbook = (tabKey) => {
  const wb = XLSX.utils.book_new();
  const add = (name) => {
    XLSX.utils.book_append_sheet(
      wb,
      buildSheet(name, HEADERS[name], SAMPLE_ROWS[name]),
      name,
    );
  };
  if (tabKey === "all") {
    const info = [
      ["Bulk Upload Guide"],
      [""],
      ["Use the sheet for the data you want to import. Keep the header row exactly as shown."],
      ["You can upload this whole workbook, or upload a single-entity file from its tab."],
      ["Teachers/Staff/Students: a random password is generated and emailed when an email is provided."],
      ["Teachers can log in using Email, Username, or Mobile Number + password."],
      ["Students: Parent login = Father Mobile. Add Parent Email to email parent credentials."],
      ["Classes: Section and Strength are optional. Use commas for multiple sections (e.g. A, B). Strength sets each section's capacity (default 40)."],
      ["Buses: Registration No is required. Bus ID is auto-created if blank."],
      ["Rows with missing required fields are skipped and reported."],
    ];
    const ws = XLSX.utils.aoa_to_sheet(info);
    ws["!cols"] = [{ wch: 100 }];
    XLSX.utils.book_append_sheet(wb, ws, "Instructions");
    ["Teachers", "Staff", "Students", "Subjects", "Classes", "Buses"].forEach(add);
  } else if (tabKey === "parents") {
    add("Students");
  } else {
    const tab = TABS.find((t) => t.key === tabKey);
    if (tab?.sheet) add(tab.sheet);
  }
  return wb;
};

const asStr = (v) =>
  v === undefined || v === null ? "" : typeof v === "string" ? v.trim() : String(v);

const parseSheet = (sheetName, fields, wb) => {
  const ws = wb.Sheets[sheetName];
  if (!ws) return [];
  const rows = XLSX.utils.sheet_to_json(ws, {
    header: 1,
    defval: "",
    raw: false,
  });
  if (!rows.length) return [];

  const headerRow = rows[0];
  const idx = {};
  headerRow.forEach((h, i) => {
    const norm = asStr(h).toLowerCase().replace(/\s+/g, " ");
    const f = fields.find((x) => x.aliases.includes(norm));
    if (f && idx[f.key] === undefined) idx[f.key] = i;
  });

  return rows
    .slice(1)
    .filter((r) => Array.isArray(r) && r.some((c) => asStr(c) !== ""))
    .map((r) => {
      const o = {};
      Object.keys(idx).forEach((k) => {
        o[k] = asStr(r[idx[k]]);
      });
      return o;
    });
};

const emptyPayload = () => ({
  teachers: [],
  staffList: [],
  students: [],
  subjects: [],
  classes: [],
  buses: [],
});

export default function SchoolDataImport({ school, onClose, onDone }) {
  const [activeTab, setActiveTab] = useState("all");
  const [step, setStep] = useState("idle"); // idle | ready | importing | done
  const [filePickerKey, setFilePickerKey] = useState(0);
  const [payload, setPayload] = useState(emptyPayload);
  const [result, setResult] = useState(null);
  const [copied, setCopied] = useState(false);
  const fileRef = useRef(null);

  const tab = TABS.find((t) => t.key === activeTab) || TABS[0];

  const reset = () => {
    setStep("idle");
    setPayload(emptyPayload());
    setResult(null);
    setFilePickerKey((k) => k + 1);
  };

  const switchTab = (key) => {
    setActiveTab(key);
    reset();
  };

  const handleSample = () => {
    const wb = buildWorkbook(activeTab);
    const name = activeTab === "all" ? "all" : activeTab;
    XLSX.writeFile(
      wb,
      `import-${name}-${(school?.school_name || "school")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")}.xlsx`,
    );
    toast.success("Sample Excel downloaded");
  };

  const handleFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: "array" });
      const next = emptyPayload();

      if (activeTab === "all") {
        next.teachers = parseSheet("Teachers", TEACHER_FIELDS, wb);
        next.staffList = parseSheet("Staff", STAFF_FIELDS, wb);
        next.students = parseSheet("Students", STUDENT_FIELDS, wb);
        next.subjects = parseSheet("Subjects", SUBJECT_FIELDS, wb);
        next.classes = parseSheet("Classes", CLASS_FIELDS, wb);
        next.buses = parseSheet("Buses", BUS_FIELDS, wb);
      } else {
        const rows = parseSheet(tab.sheet, tab.fields, wb);
        next[tab.payload] = rows;
      }

      const total = Object.values(next).reduce((n, arr) => n + arr.length, 0);
      if (!total) {
        toast.error("No data found. Download the sample and keep the header row the same.");
        setFilePickerKey((k) => k + 1);
        return;
      }
      setPayload(next);
      setResult(null);
      setStep("ready");
    } catch {
      toast.error("Could not read this file. Please upload a valid .xlsx file.");
      setFilePickerKey((k) => k + 1);
    }
  };

  const handleImport = async () => {
    setStep("importing");
    try {
      const res = await api.post(`/schools/${school._id}/import`, payload);
      setResult(res.data);
      setStep("done");
      toast.success(res.data.message || "Import completed");
    } catch (err) {
      toast.error(err.response?.data?.message || "Import failed");
      setStep("ready");
    }
  };

  const handleCopy = async () => {
    const lines = (result?.credentials || []).map(
      (c) => `${c.type} | ${c.name} | ${c.username} | ${c.password}`,
    );
    const text = lines.join("\n");
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Could not copy");
    }
  };

  const counts = {
    Teachers: payload.teachers.length,
    Staff: payload.staffList.length,
    Students: payload.students.length,
    Subjects: payload.subjects.length,
    Classes: payload.classes.length,
    Buses: payload.buses.length,
  };
  const totalRows = Object.values(counts).reduce((a, b) => a + b, 0);
  const totalCreated = result
    ? (result.summary.teachers?.created || 0) +
      (result.summary.staff?.created || 0) +
      (result.summary.students?.created || 0) +
      (result.summary.subjects?.created || 0) +
      (result.summary.classes?.created || 0) +
      (result.summary.buses?.created || 0)
    : 0;
  const failed = result
    ? (result.summary.teachers?.failed?.length || 0) +
      (result.summary.staff?.failed?.length || 0) +
      (result.summary.students?.failed?.length || 0) +
      (result.summary.subjects?.failed?.length || 0) +
      (result.summary.classes?.failed?.length || 0) +
      (result.summary.buses?.failed?.length || 0)
    : 0;

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[90] p-4 overflow-y-auto">
      <div className="bg-[rgb(var(--surface))] text-[rgb(var(--text))] rounded-2xl shadow-xl w-full max-w-3xl max-h-[92vh] flex flex-col">
        <div className="px-6 py-4 border-b border-[rgb(var(--border))] flex items-start justify-between shrink-0">
          <div>
            <h2 className="text-lg font-semibold">
              Bulk Upload - {school?.school_name || "School"}
            </h2>
            <p className="text-xs text-gray-400 mt-0.5">
              Import data by category. Each upload creates users with a random
              password and emails credentials.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 transition"
            title="Close"
          >
            <FaTimes />
          </button>
        </div>

        <div className="px-6 pt-4 border-b border-[rgb(var(--border))] shrink-0 overflow-x-auto">
          <div className="flex gap-1 min-w-max">
            {TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => switchTab(t.key)}
                className={`px-3 py-2 text-sm font-medium rounded-t-lg border-b-2 transition whitespace-nowrap ${
                  activeTab === t.key
                    ? "border-[rgb(var(--primary))] text-[rgb(var(--primary))] bg-[rgb(var(--primary-soft))]"
                    : "border-transparent text-gray-500 hover:text-gray-700"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-y-auto flex-1 px-6 py-5">
          {step === "idle" && (
            <div className="space-y-5">
              <div className="rounded-xl border border-dashed border-gray-300 p-6 text-center">
                <FaFileImport className="mx-auto text-3xl text-gray-300 mb-2" />
                <p className="text-sm font-medium text-gray-600 mb-1">
                  {tab.label} upload
                </p>
                <p className="text-sm text-gray-400">
                  {tab.note ||
                    (activeTab === "all"
                      ? "Download the workbook, fill the sheets you need (Teachers, Staff, Students, Subjects, Classes, Buses), then upload it."
                      : `Download the ${tab.label} sample, fill it in, then upload. Only the ${tab.sheet} sheet is read.`)}
                </p>
              </div>

              <div className="flex flex-col sm:flex-row gap-3">
                <button
                  type="button"
                  onClick={handleSample}
                  className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-[rgb(var(--primary))] text-[rgb(var(--primary))] text-sm font-medium hover:opacity-90 transition"
                >
                  <FaDownload />{" "}
                  Download {activeTab === "all" ? "Workbook" : tab.label} Sample
                </button>
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[rgb(var(--primary))] text-white text-sm font-medium shadow-sm hover:opacity-90 transition"
                >
                  <FaFileImport /> Upload Excel &amp; Import
                </button>
              </div>

              <div className="text-xs text-gray-400 space-y-1">
                <p>
                  • A random password is generated for every new teacher, staff
                  and student/parent user.
                </p>
                <p>
                  • Credentials are emailed automatically when an email address
                  is present.
                </p>
                <p>
                  • Teachers can log in with their <b>Email</b>, <b>Username</b>,
                  or <b>Mobile Number</b>.
                </p>
                <p>
                  • Parent login uses the student&apos;s <b>Father Mobile</b>{" "}
                  (add Parent Email to send credentials).
                </p>
              </div>
            </div>
          )}

          {step === "ready" && (
            <div className="space-y-4">
              <div className="bg-green-50 border border-green-200 rounded-lg p-4">
                <p className="text-sm font-medium text-green-700 mb-2">
                  File parsed - ready to import
                </p>
                <div className="flex flex-wrap gap-3 text-sm">
                  {Object.entries(counts)
                    .filter(([, v]) => v > 0 || activeTab === "all")
                    .map(([k, v]) => (
                      <span
                        key={k}
                        className="bg-white rounded-md px-2.5 py-1 border border-green-200 text-green-700"
                      >
                        {k}: <b>{v}</b>
                      </span>
                    ))}
                  <span className="bg-white rounded-md px-2.5 py-1 border border-green-200 text-green-700">
                    Total: <b>{totalRows}</b>
                  </span>
                </div>
              </div>
              <div className="flex flex-col sm:flex-row gap-3">
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="flex-1 px-4 py-2.5 rounded-lg border border-gray-300 text-sm hover:bg-gray-50 transition"
                >
                  Choose Another File
                </button>
                <button
                  type="button"
                  onClick={handleImport}
                  className="flex-1 px-4 py-2.5 rounded-lg bg-[rgb(var(--primary))] text-white text-sm font-medium shadow-sm hover:opacity-90 transition"
                >
                  Start Import
                </button>
              </div>
            </div>
          )}

          {step === "importing" && (
            <div className="flex flex-col items-center justify-center py-10 gap-3">
              <LoadingSpinner size="md" label="" inline />
              <p className="text-sm text-gray-400">
                Importing data and sending credential emails…
              </p>
            </div>
          )}

          {step === "done" && result && (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-3 text-sm">
                <span className="rounded-md px-2.5 py-1 border border-green-200 bg-green-50 text-green-700">
                  Created: <b>{totalCreated}</b>
                </span>
                <span className="rounded-md px-2.5 py-1 border border-yellow-200 bg-yellow-50 text-yellow-700">
                  Failed: <b>{failed}</b>
                </span>
              </div>

              {(result.credentials || []).length > 0 && (
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <p className="text-sm font-semibold">
                      Generated Login Credentials
                    </p>
                    <button
                      type="button"
                      onClick={handleCopy}
                      disabled={copied}
                      className="text-xs flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-300 hover:bg-gray-50 transition"
                    >
                      {copied ? (
                        <FaCheck className="text-green-500" />
                      ) : (
                        <FaCopy />
                      )}
                      {copied ? "Copied" : "Copy All"}
                    </button>
                  </div>
                  <div className="overflow-y-auto max-h-64 rounded-xl border border-[rgb(var(--border))]">
                    <table className="w-full text-xs">
                      <thead className="bg-[rgb(var(--surface))] border-b border-[rgb(var(--border))] sticky top-0">
                        <tr>
                          <th className="p-2.5 text-left">Type</th>
                          <th className="p-2.5 text-left">Name</th>
                          <th className="p-2.5 text-left">Username / Login</th>
                          <th className="p-2.5 text-left">Password</th>
                        </tr>
                      </thead>
                      <tbody>
                        {result.credentials.map((c, i) => (
                          <tr
                            key={`${c.type}-${c.username}-${i}`}
                            className="border-t border-[rgb(var(--border))]"
                          >
                            <td className="p-2.5">
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-indigo-100 text-indigo-600">
                                {c.type}
                              </span>
                            </td>
                            <td className="p-2.5">{c.name}</td>
                            <td className="p-2.5 font-mono">{c.username}</td>
                            <td className="p-2.5 font-mono">{c.password}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p className="mt-2 text-[11px] text-gray-400">
                    Passwords were also emailed to users whose email address was
                    provided.
                  </p>
                </div>
              )}

              {failed > 0 && (
                <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-3 max-h-40 overflow-y-auto text-xs text-yellow-700">
                  {[
                    ...(result.summary.teachers?.failed || []).map((f) => ({
                      k: "Teacher",
                      ...f,
                    })),
                    ...(result.summary.staff?.failed || []).map((f) => ({
                      k: "Staff",
                      ...f,
                    })),
                    ...(result.summary.students?.failed || []).map((f) => ({
                      k: "Student",
                      ...f,
                    })),
                    ...(result.summary.subjects?.failed || []).map((f) => ({
                      k: "Subject",
                      ...f,
                    })),
                    ...(result.summary.classes?.failed || []).map((f) => ({
                      k: "Class",
                      ...f,
                    })),
                    ...(result.summary.buses?.failed || []).map((f) => ({
                      k: "Bus",
                      ...f,
                    })),
                  ].map((f, i) => (
                    <p key={i} className="py-0.5">
                      <b>
                        {f.k} (row {f.row}):
                      </b>{" "}
                      {f.reason}
                    </p>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex justify-between items-center px-6 py-4 border-t border-[rgb(var(--border))] shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 border border-gray-300 rounded-lg text-sm transition hover:bg-gray-50"
          >
            Close
          </button>
          {step === "done" && (
            <button
              type="button"
              onClick={onDone}
              className="px-5 py-2 bg-[rgb(var(--primary))] text-white rounded-lg text-sm font-medium shadow-sm hover:opacity-90 transition"
            >
              Done
            </button>
          )}
        </div>

        <input
          ref={fileRef}
          key={filePickerKey}
          type="file"
          accept=".xlsx,.xls"
          onChange={handleFile}
          className="hidden"
        />
      </div>
    </div>
  );
}
