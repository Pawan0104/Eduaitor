import React, { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "react-toastify";
import {
  FileText,
  Printer,
  Settings2,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import FinanceOfficeShell, {
  FinanceButton,
  FinanceField,
  FinanceModal,
  FinanceTable,
  FinanceTabs,
  financeFieldClass,
} from "../components/FinanceOfficeShell";
import {
  apiErrorMessage,
  asArray,
  financeHttp,
  financeResponseData,
} from "../lib/financeApi";
import { nextFinanceId, useFinanceCollection } from "../lib/financeStore";
import {
  ACADEMIC_SESSION,
  CERTIFICATE_TYPES,
  ISSUED_CERTIFICATES_SEED,
} from "../lib/financeConstants";
import {
  classSection,
  sortByClassName,
  studentAdmission,
  studentName,
  todayISO,
} from "../lib/financeHelpers";
import CertificatePreview from "./CertificatePreview";

const TAB_PREVIEW =
  "Live Certificate Preview (TC · Character · Bonafide)";
const TAB_ISSUE = "Issue Certificate";

const BACKEND_CERTIFICATE_TYPE = {
  "Transfer Certificate": "transfer",
  "Character Certificate": "character",
  "Bonafide Certificate": "bonafide",
  "Fee Structure Certificate": "fee_structure",
};

const backendCertificateType = (label) =>
  BACKEND_CERTIFICATE_TYPE[label] || "transfer";

const buildPreviewQuery = ({
  issueDate,
  leavingDate,
  reason,
  conduct,
  remarks,
  certificateNo,
}) => {
  const params = new URLSearchParams({
    issueDate,
    leavingDate,
    reason,
    conduct,
    remarks,
  });
  const no = String(certificateNo || "").trim();
  if (no) params.set("certificateNo", no);
  return params;
};

function StatusPill({ children, tone = "green" }) {
  const toneClass =
    tone === "green"
      ? "bg-emerald-50 text-emerald-700"
      : tone === "amber"
        ? "bg-amber-50 text-amber-700"
        : tone === "rose"
          ? "bg-rose-50 text-rose-700"
          : "bg-slate-100 text-slate-600";
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${toneClass}`}
    >
      {children}
    </span>
  );
}

function GuardRow({ label, value, clear }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-slate-100 py-1.5 last:border-b-0">
      <span className="text-[11px] text-slate-500">{label}</span>
      <span
        className={`text-[11px] font-semibold ${clear ? "text-emerald-600" : "text-rose-600"}`}
      >
        {value}
      </span>
    </div>
  );
}

export default function Certificates() {
  const [tab, setTab] = useState(TAB_PREVIEW);
  const [students, setStudents] = useState([]);
  const [selectedStudentId, setSelectedStudentId] = useState("");
  const [certificateType, setCertificateType] = useState(
    CERTIFICATE_TYPES[0],
  );
  const [issueDate, setIssueDate] = useState(todayISO());
  const [leavingDate, setLeavingDate] = useState(todayISO());
  const [reason, setReason] = useState("Parent's request");
  const [conduct, setConduct] = useState("Good");
  const [remarks, setRemarks] = useState("");
  const [certificateNo, setCertificateNo] = useState("");
  const [certificate, setCertificate] = useState(null);
  const [previewing, setPreviewing] = useState(false);
  const [previewError, setPreviewError] = useState("");
  const [loadingStudents, setLoadingStudents] = useState(true);
  const [feeDue, setFeeDue] = useState(0);
  const [guardLoading, setGuardLoading] = useState(false);
  const [modal, setModal] = useState({ type: "", row: null });

  const [register, setRegister] = useFinanceCollection(
    "certificate-register",
    ISSUED_CERTIFICATES_SEED,
  );
  const [guardOverrides, setGuardOverrides] = useFinanceCollection(
    "certificate-guard-overrides",
    [],
  );

  const loadStudents = useCallback(async () => {
    setLoadingStudents(true);
    const res = await financeHttp.get("/students").catch(() => null);
    if (res) {
      const rows = sortByClassName(asArray(financeResponseData(res, [])));
      setStudents(rows);
      setSelectedStudentId((current) => {
        const stillValid = rows.some(
          (student) =>
            String(student._id) === String(current) ||
            String(student.studentId) === String(current),
        );
        return stillValid ? current : String(rows[0]?._id || "");
      });
    }
    setLoadingStudents(false);
  }, []);

  useEffect(() => {
    loadStudents();
  }, [loadStudents]);

  // Load the server-side issued certificates register (shared across devices)
  useEffect(() => {
    (async () => {
      try {
        const res = await financeHttp.get("/certificates/issued");
        const rows = asArray(res?.data?.data);
        if (!rows.length) return;
        const mapped = rows.map((row) => {
          const st = row.studentId || {};
          return {
            id: row._id,
            certificateNo: row.certificateNo || "",
            type: row.label || row.certificateType || "Certificate",
            studentName:
              `${st.firstName || ""} ${st.lastName || ""}`.trim() || "Student",
            admNo: st.studentId || "—",
            parentName: "—",
            classSec: classSection(st) || "—",
            issueDate: row.issueDate
              ? new Date(row.issueDate).toISOString().slice(0, 10)
              : "",
            conduct: row.conduct || "",
            remarks: row.remarks || "",
            issuedAt: row.createdAt || row.issueDate,
          };
        });
        setRegister((current) => {
          const list = current || [];
          const byId = new Set(mapped.map((r) => String(r.id)));
          const byNo = new Set(
            mapped.map((r) => String(r.certificateNo)).filter(Boolean),
          );
          const localOnly = list.filter(
            (r) =>
              !byId.has(String(r.id)) &&
              !(r.certificateNo && byNo.has(String(r.certificateNo))),
          );
          return [...mapped, ...localOnly];
        });
      } catch {
        /* keep local register if server register is unavailable */
      }
    })();
  }, []);

  const selectedStudent = useMemo(
    () =>
      students.find(
        (student) =>
          String(student._id) === String(selectedStudentId) ||
          String(student.studentId) === String(selectedStudentId),
      ) || null,
    [students, selectedStudentId],
  );

  const selectedStudentMongoId = selectedStudent
    ? String(selectedStudent._id || selectedStudent.studentId || "")
    : "";

  const guardOverride = guardOverrides.find(
    (row) => String(row.studentId) === String(selectedStudentMongoId),
  );
  const libraryBooks = Number(guardOverride?.libraryBooks || 0);
  const hostelClear = guardOverride?.hostelClear !== false;
  const noDuesClear =
    Number(feeDue) <= 0 && libraryBooks <= 0 && hostelClear;

  useEffect(() => {
    if (!selectedStudentMongoId) {
      setFeeDue(0);
      return;
    }
    let active = true;
    setGuardLoading(true);
    financeHttp
      .get(`/fees/student/${selectedStudentMongoId}/heads`)
      .then((res) => {
        if (!active) return;
        const data = res?.data || {};
        setFeeDue(
          Number(
            data.balanceDue ??
              data.balance ??
              data.totalDue ??
              data.pendingDue ??
              0,
          ),
        );
      })
      .catch(() => {
        if (active) setFeeDue(0);
      })
      .finally(() => {
        if (active) setGuardLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedStudentMongoId]);

  // The generate endpoint is stateless. Keep the live preview in sync with the
  // selected student, type and the certificate option fields.
  useEffect(() => {
    if (!selectedStudentMongoId) {
      setCertificate(null);
      setPreviewError("");
      setPreviewing(false);
      return undefined;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setPreviewing(true);
      try {
        const query = buildPreviewQuery({
          issueDate,
          leavingDate,
          reason,
          conduct,
          remarks,
          certificateNo,
        });
        const res = await financeHttp.get(
          `/certificates/generate/${backendCertificateType(certificateType)}/${selectedStudentMongoId}?${query}`,
          { signal: controller.signal },
        );
        const generated = res?.data?.certificate;
        setCertificate(
          generated
            ? {
                ...generated,
                template: {
                  ...(generated.template || {}),
                  title: certificateType,
                },
              }
            : null,
        );
        setPreviewError("");
      } catch (error) {
        if (controller.signal.aborted || error?.code === "ERR_CANCELED") return;
        setCertificate(null);
        setPreviewError(apiErrorMessage(error, "Could not build preview"));
      } finally {
        if (!controller.signal.aborted) setPreviewing(false);
      }
    }, 350);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [
    selectedStudentMongoId,
    certificateType,
    issueDate,
    leavingDate,
    reason,
    conduct,
    remarks,
    certificateNo,
  ]);

  const certificateSheetHtml = () => {
    const element = document.querySelector(".certificate-sheet");
    if (!element) return null;
    const styles = Array.from(
      document.querySelectorAll('style, link[rel="stylesheet"]'),
    )
      .map((node) => node.outerHTML)
      .join("\n");
    return `<!DOCTYPE html><html><head><meta charset="utf-8" /><title>Certificate</title>
      ${styles}
      <style>
        @page { size: A4; margin: 12mm; }
        body { margin: 0; background: #fff !important; }
        .certificate-sheet { box-shadow: none !important; max-width: none !important; margin: 0 auto !important; }
        @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
      </style>
      </head><body>${element.outerHTML}</body></html>`;
  };

  const printPreview = () => {
    const html = certificateSheetHtml();
    if (!html) {
      toast.warning("Select a student to build the certificate preview.");
      return;
    }
    const frame = document.createElement("iframe");
    frame.setAttribute("aria-hidden", "true");
    frame.style.cssText =
      "position:fixed;right:0;bottom:0;width:0;height:0;border:0;opacity:0;pointer-events:none";
    document.body.appendChild(frame);
    const win = frame.contentWindow;
    if (!win?.document) {
      frame.remove();
      toast.error("Could not prepare print view.");
      return;
    }
    win.document.open();
    win.document.write(html);
    win.document.close();
    const cleanup = () => frame.remove();
    win.addEventListener("afterprint", cleanup);
    setTimeout(() => {
      try {
        win.focus();
        win.print();
      } catch {
        toast.error("Print failed.");
        cleanup();
      }
    }, 350);
    setTimeout(cleanup, 120000);
  };

  const nextCertificateNo = () => {
    const max = register.reduce((largest, row) => {
      const value = Number(row.certificateNo);
      return Number.isFinite(value) ? Math.max(largest, value) : largest;
    }, 0);
    return `TV/CERT/2026/${String(max + 1).padStart(3, "0")}`;
  };

  const issueCertificate = () => {
    if (!selectedStudent) {
      toast.warning("Select a student first.");
      return;
    }
    if (certificateType === "Transfer Certificate" && !noDuesClear) {
      toast.error(
        "No-dues guard is not clear. Clear the ledger, library and hostel checks first.",
      );
      return;
    }
    setModal({ type: "issue", row: null });
  };

  const confirmIssue = async () => {
    if (!selectedStudent) {
      toast.warning("Select a student first.");
      return;
    }
    const recordNo = String(certificateNo || "").trim() || nextCertificateNo();
    const recordRemarks = remarks.trim() || `${certificateType} generated`;
    try {
      const res = await financeHttp.post("/certificates/issue", {
        studentId: selectedStudentMongoId,
        certificateType: backendCertificateType(certificateType),
        certificateNo: recordNo,
        issueDate,
        conduct,
        remarks: recordRemarks,
      });
      const issued = res?.data?.data || {};
      const record = {
        id: issued._id || nextFinanceId("certificate"),
        certificateNo: recordNo,
        type: certificateType,
        studentName: studentName(selectedStudent),
        admNo: studentAdmission(selectedStudent),
        parentName:
          selectedStudent.fatherName ||
          selectedStudent.guardianName ||
          selectedStudent.parentName ||
          "—",
        classSec: classSection(selectedStudent) || "—",
        issueDate,
        conduct,
        remarks: recordRemarks,
        issuedAt: new Date().toISOString(),
      };
      setRegister((current) => [record, ...current]);
      setCertificateNo("");
      setModal({ type: "", row: null });
      setTab(`Issued Certificates Register (${register.length + 1})`);
      toast.success(`${certificateType} issued and sent to parent notifications.`);
    } catch (error) {
      toast.error(apiErrorMessage(error, "Failed to issue certificate"));
    }
  };

  const confirmDelete = () => {
    setRegister((current) =>
      current.filter((row) => String(row.id) !== String(modal.row?.id)),
    );
    setModal({ type: "", row: null });
    toast.success("Certificate removed from the register.");
  };

  const confirmGuardOverride = () => {
    const patch = {
      studentId: selectedStudentMongoId,
      libraryBooks: Number(modal.row?.libraryBooks || 0),
      hostelClear: modal.row?.hostelClear !== false,
    };
    setGuardOverrides((current) => [
      ...current.filter(
        (row) => String(row.studentId) !== String(selectedStudentMongoId),
      ),
      patch,
    ]);
    setModal({ type: "", row: null });
    toast.success("No-dues guard checks updated.");
  };

  const tabs = [
    TAB_PREVIEW,
    `Issued Certificates Register (${register.length})`,
    TAB_ISSUE,
  ];

  const studentSelect = (value, onChange, idPrefix) => (
    <select
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className={financeFieldClass}
      id={idPrefix}
    >
      <option value="">Preview Student</option>
      {students.map((student) => (
        <option
          key={student._id || student.studentId}
          value={student._id || student.studentId}
        >
          {studentName(student)} (Adm #{studentAdmission(student)} ·{" "}
          {classSection(student)})
        </option>
      ))}
    </select>
  );

  const typeSelect = (value, onChange, idPrefix) => (
    <select
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className={financeFieldClass}
      id={idPrefix}
    >
      {CERTIFICATE_TYPES.map((type) => (
        <option key={type}>{type}</option>
      ))}
    </select>
  );

  const openGuardConfig = () =>
    setModal({
      type: "guard",
      row: { libraryBooks, hostelClear },
    });

  const guardPanel = (
    <section className="bg-white border border-slate-200 rounded-xl p-4">
      <div
        className="flex flex-wrap items-center gap-2 mb-2 cursor-pointer"
        title="Configure TC no-dues guard checks"
        onClick={openGuardConfig}
      >
        <ShieldCheck size={15} className="text-[#4834b8]" />
        <span className="text-xs font-bold text-slate-900">
          Automated TC No-Dues Clearance Guard ({ACADEMIC_SESSION}) ·{" "}
          {guardLoading
            ? "Checking ledger…"
            : noDuesClear
              ? "All Clear"
              : "Blocked"}
        </span>
      </div>
      <div className="grid sm:grid-cols-3 gap-x-6">
        <GuardRow
          label="Fee Ledger Due"
          value={`₹${Number(feeDue || 0).toLocaleString("en-IN")}`}
          clear={Number(feeDue) <= 0}
        />
        <div onClick={openGuardConfig} title="Configure library check">
          <GuardRow
            label="Unreturned Library Books"
            value={String(libraryBooks)}
            clear={libraryBooks <= 0}
          />
        </div>
        <div onClick={openGuardConfig} title="Configure hostel check">
          <GuardRow
            label="Hostel Allocation"
            value={
              selectedStudent?.isBoarding
                ? `Hosteller / ${hostelClear ? "Clear" : "Blocked"}`
                : `Day Scholar / ${hostelClear ? "Clear" : "Blocked"}`
            }
            clear={hostelClear}
          />
        </div>
      </div>
    </section>
  );

  return (
    <FinanceOfficeShell
      active="certificates"
      title="Certificates"
      description="Bonafide, Character, Transfer Certificate (TC) & Migration issuance."
    >
      <FinanceTabs
        tabs={tabs}
        active={tab}
        onChange={(label) => setTab(label)}
      />

      {tab === TAB_PREVIEW && (
        <>
          <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="grid flex-1 gap-3 sm:grid-cols-2 lg:max-w-xl">
                <FinanceField label="Preview Student">
                  {studentSelect(
                    selectedStudentId,
                    setSelectedStudentId,
                    "preview-student",
                  )}
                </FinanceField>
                <FinanceField label="Certificate Format">
                  {typeSelect(
                    certificateType,
                    setCertificateType,
                    "preview-type",
                  )}
                </FinanceField>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <FinanceButton variant="secondary" onClick={printPreview}>
                  <Printer size={13} /> Print Preview
                </FinanceButton>
                <FinanceButton onClick={() => setTab(TAB_ISSUE)}>
                  <Settings2 size={13} /> Configure &amp; Issue Certificate
                </FinanceButton>
              </div>
            </div>
            {previewing && (
              <div className="text-[11px] text-slate-400">Building preview…</div>
            )}
            {previewError && (
              <div className="rounded-lg bg-rose-50 px-3 py-2 text-[11px] text-rose-700">
                {previewError}
              </div>
            )}
          </section>

          <section className="bg-slate-100 border border-slate-200 rounded-xl p-4 sm:p-6">
            {certificate ? (
              <CertificatePreview certificate={certificate} />
            ) : (
              <div className="flex min-h-[420px] items-center justify-center text-center text-xs text-slate-400">
                {loadingStudents
                  ? "Loading students…"
                  : "Select a student to preview the certificate."}
              </div>
            )}
          </section>

          {guardPanel}
        </>
      )}

      {tab.startsWith("Issued Certificates Register") && (
        <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Issued Certificates Register · Session {ACADEMIC_SESSION}
            </h2>
            <p className="text-[11px] text-slate-500 mt-1">
              Every issued certificate stays in the audit register with its
              number, issue date, conduct and remarks.
            </p>
          </div>
          <FinanceTable
            headers={[
              "Certificate No.",
              "Type",
              "Student & Adm No",
              "Class-Sec",
              "Issue Date",
              "Conduct & Remarks",
              "Actions",
            ]}
            minWidth="min-w-[1040px]"
          >
            {register.length ? (
              register.map((row) => (
                <tr key={row.id} className="hover:bg-slate-50">
                  <td className="px-3 py-2.5 font-semibold">
                    {row.certificateNo}
                  </td>
                  <td className="px-3 py-2.5">{row.type}</td>
                  <td className="px-3 py-2.5">
                    <div className="font-semibold text-slate-800">
                      {row.studentName}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      Adm #{row.admNo} · {row.parentName}
                    </div>
                  </td>
                  <td className="px-3 py-2.5">{row.classSec}</td>
                  <td className="px-3 py-2.5">{row.issueDate}</td>
                  <td className="px-3 py-2.5">
                    {row.conduct} · {row.remarks}
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        title="Print certificate"
                        onClick={() => {
                          setSelectedStudentId(
                            row.studentMongoId ||
                              students.find(
                                (student) =>
                                  studentAdmission(student) === row.admNo,
                              )?._id ||
                              "",
                          );
                          setCertificateType(row.type);
                          setTab(TAB_PREVIEW);
                          toast.info("Certificate loaded in print preview.");
                        }}
                        className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 cursor-pointer"
                      >
                        <FileText size={12} />
                      </button>
                      <button
                        type="button"
                        title="Delete certificate record"
                        onClick={() => setModal({ type: "delete", row })}
                        className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50 cursor-pointer"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td
                  colSpan={7}
                  className="px-3 py-8 text-center text-slate-400"
                >
                  No certificates issued yet.
                </td>
              </tr>
            )}
          </FinanceTable>
        </section>
      )}

      {tab === TAB_ISSUE && (
        <>
          <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <FinanceField label="Certificate Type" required>
                {typeSelect(certificateType, setCertificateType, "issue-type")}
              </FinanceField>
              <FinanceField label="Student" required>
                {studentSelect(
                  selectedStudentId,
                  setSelectedStudentId,
                  "issue-student",
                )}
              </FinanceField>
              <FinanceField label="Certificate No.">
                <input
                  value={certificateNo}
                  onChange={(event) => setCertificateNo(event.target.value)}
                  placeholder={nextCertificateNo()}
                  className={financeFieldClass}
                />
              </FinanceField>
              <FinanceField label="Issue Date" required>
                <input
                  type="date"
                  value={issueDate}
                  onChange={(event) => setIssueDate(event.target.value)}
                  className={financeFieldClass}
                />
              </FinanceField>
              <FinanceField label="Leaving Date">
                <input
                  type="date"
                  value={leavingDate}
                  onChange={(event) => setLeavingDate(event.target.value)}
                  className={financeFieldClass}
                />
              </FinanceField>
              <FinanceField label="Reason">
                <input
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  className={financeFieldClass}
                />
              </FinanceField>
              <FinanceField label="Moral Character & Conduct">
                <select
                  value={conduct}
                  onChange={(event) => setConduct(event.target.value)}
                  className={financeFieldClass}
                >
                  {["Excellent", "Very Good", "Good", "Satisfactory"].map(
                    (option) => (
                      <option key={option}>{option}</option>
                    ),
                  )}
                </select>
              </FinanceField>
              <FinanceField label="Remarks" required>
                <input
                  value={remarks}
                  onChange={(event) => setRemarks(event.target.value)}
                  placeholder="Official issue remark for the register"
                  className={financeFieldClass}
                />
              </FinanceField>
            </div>

            <div className="flex justify-end">
              <FinanceButton
                data-testid="issue-tc-with-guard-btn"
                onClick={issueCertificate}
              >
                <ShieldCheck size={13} /> Verify &amp; Issue Official TC
              </FinanceButton>
            </div>
          </section>

          {guardPanel}
        </>
      )}

      <FinanceModal
        open={modal.type === "issue"}
        title="Verify & Issue Official TC"
        description="The certificate number and audit remarks will be saved permanently."
        onClose={() => setModal({ type: "", row: null })}
        footer={
          <FinanceButton onClick={confirmIssue}>
            Confirm &amp; Issue
          </FinanceButton>
        }
      >
        <div className="space-y-1.5 text-xs text-slate-600">
          <p>
            <strong>Student:</strong> {studentName(selectedStudent || {})} · Adm #
            {studentAdmission(selectedStudent || {})}
          </p>
          <p>
            <strong>Certificate:</strong> {certificateType}
          </p>
          <p>
            <strong>Certificate No.:</strong>{" "}
            {String(certificateNo || "").trim() || nextCertificateNo()}
          </p>
          <p>
            <strong>No-dues guard:</strong> All Clear
          </p>
        </div>
      </FinanceModal>

      <FinanceModal
        open={modal.type === "delete"}
        title="Delete Certificate Record"
        description="This action cannot be undone."
        onClose={() => setModal({ type: "", row: null })}
        footer={
          <FinanceButton variant="danger" onClick={confirmDelete}>
            Yes, Delete
          </FinanceButton>
        }
      >
        <p className="text-xs text-slate-600">
          Remove certificate <strong>{modal.row?.certificateNo}</strong> issued
          to <strong>{modal.row?.studentName}</strong>?
        </p>
      </FinanceModal>

      <FinanceModal
        open={modal.type === "guard"}
        title="Configure TC No-Dues Guard"
        description="Reference desk checks are local; fee dues are read live from the ledger."
        onClose={() => setModal({ type: "", row: null })}
        footer={
          <FinanceButton onClick={confirmGuardOverride}>
            Save Guard Checks
          </FinanceButton>
        }
      >
        <FinanceField label="Unreturned Library Books">
          <input
            type="number"
            min="0"
            value={modal.row?.libraryBooks ?? 0}
            onChange={(event) =>
              setModal((current) => ({
                ...current,
                row: {
                  ...current.row,
                  libraryBooks: Number(event.target.value),
                },
              }))
            }
            className={financeFieldClass}
          />
        </FinanceField>
        <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
          <input
            type="checkbox"
            checked={modal.row?.hostelClear !== false}
            onChange={(event) =>
              setModal((current) => ({
                ...current,
                row: { ...current.row, hostelClear: event.target.checked },
              }))
            }
          />
          Hostel allocation is clear
        </label>
      </FinanceModal>
    </FinanceOfficeShell>
  );
}
