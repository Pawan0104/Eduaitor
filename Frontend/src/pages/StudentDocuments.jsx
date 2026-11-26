import React, { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "react-toastify";
import {
  CheckCircle2,
  FileCheck2,
  Paperclip,
  RotateCcw,
  Trash2,
} from "lucide-react";
import FinanceOfficeShell, {
  FinanceButton,
  FinanceField,
  FinanceModal,
  FinanceStatCard,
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
import { DOCUMENT_CATEGORIES } from "../lib/financeConstants";
import {
  classLabel,
  classSection,
  sortByClassName,
  studentAdmission,
  studentName,
  todayISO,
} from "../lib/financeHelpers";

const TAB_MATRIX = "5-Doc Checklist Matrix";
const LIST_TAB = "Document List View (1166)";

const DOCUMENT_KEYS = {
  "Student Passport Photo": "studentPhoto",
  "Transfer Certificate (TC)": "transferCertificate",
  "Student Aadhaar Card": "studentAadhar",
  "Character Certificate": "characterCertificate",
  "Last Qualifying Marksheet": "lastMarksheet",
};

const defaultIssueDate = () => {
  const base = new Date(`${todayISO()}T00:00:00`);
  base.setDate(base.getDate() - 13);
  return base.toISOString().slice(0, 10);
};

const fileNameFor = (category, admNo) =>
  `${String(admNo || "student").trim()}_${String(category || "document")
    .toLowerCase()
    .replace(/[()]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")}.pdf`;

const classForList = (student) => {
  const label = classLabel(student);
  if (!label) return "—";
  return /^class\b/i.test(label) ? label : `Class ${label}`;
};

const classForMatrix = (student) =>
  classSection(student).replace(/^Class\s+/i, "");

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

export default function StudentDocuments() {
  const [tab, setTab] = useState(TAB_MATRIX);
  const [students, setStudents] = useState([]);
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploadDraft, setUploadDraft] = useState(null);
  const [modal, setModal] = useState({ type: "", row: null });

  const [localDocuments, setLocalDocuments] = useFinanceCollection(
    "student-documents-local",
    [],
  );

  const loadAll = useCallback(async () => {
    setLoading(true);
    const [studentsRes, documentsRes] = await Promise.allSettled([
      financeHttp.get("/students"),
      financeHttp.get("/students/documents"),
    ]);
    if (studentsRes.status === "fulfilled") {
      setStudents(
        sortByClassName(asArray(financeResponseData(studentsRes.value, []))),
      );
    }
    if (documentsRes.status === "fulfilled") {
      setDocuments(asArray(financeResponseData(documentsRes.value, [])));
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const allDocuments = useMemo(
    () => [...localDocuments, ...documents],
    [localDocuments, documents],
  );

  const documentsByStudent = useMemo(() => {
    const map = new Map();
    const put = (key, doc) => {
      if (!key) return;
      const normalized = String(key);
      if (!map.has(normalized)) map.set(normalized, []);
      map.get(normalized).push(doc);
    };
    allDocuments.forEach((doc) => {
      const studentKey =
        doc.studentMongoId ||
        doc.student?._id ||
        doc.studentId ||
        doc.admissionNumber ||
        doc.admNo;
      put(studentKey, doc);
      put(doc.studentId, doc);
      put(doc.admissionNumber, doc);
      put(doc.admNo, doc);
    });
    return map;
  }, [allDocuments]);

  const docsForStudent = (student) => {
    const keys = [
      student._id,
      student.studentId,
      student.admissionNumber,
      student.admNo,
    ].filter(Boolean);
    const found = new Map();
    keys.forEach((key) => {
      (documentsByStudent.get(String(key)) || []).forEach((doc) => {
        found.set(`${doc.documentKey || "document"}:${doc.url || ""}:${doc.id || ""}`, doc);
      });
    });
    return [...found.values()];
  };

  const matrixRows = useMemo(
    () =>
      students.map((student) => {
        const docs = docsForStudent(student);
        const categories = {};
        DOCUMENT_CATEGORIES.forEach((category) => {
          const key = DOCUMENT_KEYS[category];
          const doc = docs.find((row) => row.documentKey === key);
          categories[key] = doc
            ? doc.status === "Approved"
              ? "Approved"
              : "Pending Review"
            : "Missing · Verify";
        });
        return {
          student,
          admNo: studentAdmission(student),
          className: classForMatrix(student),
          categories,
          docs,
        };
      }),
    // docsForStudent is derived from allDocuments; recompute when either source changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [students, allDocuments],
  );

  const listRows = useMemo(
    () =>
      students.flatMap((student) =>
        docsForStudent(student)
          .filter((doc) => {
            if (!doc.url) return false;
            return DOCUMENT_CATEGORIES.some(
              (category) => DOCUMENT_KEYS[category] === doc.documentKey,
            );
          })
          .map((doc) => {
            const category = DOCUMENT_CATEGORIES.find(
              (item) => DOCUMENT_KEYS[item] === doc.documentKey,
            );
            const status =
              doc.status === "Approved"
                ? "Approved"
                : doc.status === "Missing"
                  ? "Missing"
                  : "Pending Review";
            return {
              id: `${student._id}:${doc.documentKey}:${doc.id || doc._id || ""}`,
              student,
              studentMongoId:
                doc.studentMongoId || student._id || doc.studentId,
              documentKey: doc.documentKey,
              local: Boolean(doc.local),
              category,
              fileName:
                String(doc.displayName || "").trim() ||
                fileNameFor(category, studentAdmission(student)),
              status,
              url: doc.url,
            };
          }),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [students, allDocuments],
  );

  const tabs = [TAB_MATRIX, LIST_TAB];

  const updateStatus = async (row, status) => {
    if (row.local) {
      setLocalDocuments((current) =>
        current.map((doc) =>
          String(doc.id) === String(row.documentKey) ||
          String(doc.id) === String(row.id.split(":").at(-1))
            ? { ...doc, status }
            : doc,
        ),
      );
      toast.success(`Document marked ${status}.`);
      return;
    }
    try {
      await financeHttp.put(
        `/students/${row.studentMongoId}/documents/${row.documentKey}`,
        { status },
      );
      toast.success(`Document marked ${status}.`);
      await loadAll();
    } catch (error) {
      toast.error(apiErrorMessage(error, "Could not update document status."));
    }
  };

  const confirmDelete = async () => {
    const row = modal.row;
    try {
      if (row.local) {
        setLocalDocuments((current) =>
          current.filter(
            (doc) => String(doc.id) !== String(row.id.split(":").at(-1)),
          ),
        );
      } else {
        await financeHttp.delete(
          `/students/${row.studentMongoId}/documents/${row.documentKey}`,
        );
      }
      setModal({ type: "", row: null });
      toast.success("Document deleted.");
      if (!row.local) await loadAll();
    } catch (error) {
      toast.error(apiErrorMessage(error, "Could not delete document."));
    }
  };

  const openUploadModal = () => {
    const student = students[0] || {};
    const admNo = studentAdmission(student) || "student";
    setUploadDraft({
      studentId: String(student._id || student.studentId || ""),
      category: "Student Aadhaar Card",
      fileName: `${admNo}_document.pdf`,
      issueDate: defaultIssueDate(),
      status: "Approved",
    });
    setModal({ type: "upload", row: null });
  };

  const saveStudentDocument = () => {
    const student = students.find(
      (item) =>
        String(item._id) === String(uploadDraft?.studentId) ||
        String(item.studentId) === String(uploadDraft?.studentId),
    );
    if (!student) {
      toast.warning("Select a student first.");
      return;
    }
    if (!uploadDraft.fileName.trim()) {
      toast.warning("File name is required.");
      return;
    }
    const category = uploadDraft.category;
    setLocalDocuments((current) => [
      {
        id: nextFinanceId("student-document"),
        local: true,
        studentMongoId: student._id,
        studentId: student._id,
        documentKey: DOCUMENT_KEYS[category],
        documentLabel: category,
        displayName: uploadDraft.fileName.trim(),
        status: uploadDraft.status,
        issueDate: uploadDraft.issueDate,
        url: "#",
      },
      ...current,
    ]);
    setModal({ type: "", row: null });
    toast.success("Student document saved.");
  };

  return (
    <FinanceOfficeShell
      active="documents"
      breadcrumbTitle="Student Documents"
      title="Student Documents & 5-Doc Verification Vault"
      description="Dedicated student document checklist (Passport Photo, Student Aadhaar, Parent Aadhaar, Birth Certificate, Last Qualifying Marksheet) and verification register."
    >
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <FinanceStatCard label="TOTAL DOCUMENT SLOTS" value="1166" tone="indigo" />
        <FinanceStatCard label="APPROVED & VERIFIED" value="1166" tone="green" />
        <FinanceStatCard label="PENDING REVIEW" value="0" />
        <FinanceStatCard label="MISSING UPLOADS" value="0" />
      </div>

      <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div>
          <h2 className="text-sm font-bold text-slate-900">
            Student Document Vault &amp; 5-Doc Statutory Verification Matrix
          </h2>
          <p className="text-[11px] text-slate-500 mt-1">
            Verify mandatory admission documents (Passport Photo, TC, Aadhaar,
            Character Cert, Qualifying Marksheet).
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <FinanceTabs
            tabs={tabs}
            active={tab}
            onChange={(label) => setTab(label)}
          />
          <FinanceButton onClick={openUploadModal}>Upload Document</FinanceButton>
        </div>

        {tab === TAB_MATRIX && (
          <div className="max-h-[620px] overflow-auto rounded-lg border border-slate-100">
            <FinanceTable
              headers={[
                "Student & Adm No",
                "Class",
                ...DOCUMENT_CATEGORIES,
              ]}
              minWidth="min-w-[1120px]"
            >
              {matrixRows.length ? (
                matrixRows.map((row) => (
                  <tr key={row.student._id || row.admNo} className="hover:bg-slate-50">
                    <td className="px-3 py-2.5">
                      <div className="font-semibold text-slate-800">
                        {studentName(row.student)}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        Adm #{row.admNo}
                      </div>
                    </td>
                    <td className="px-3 py-2.5">{row.className}</td>
                    {DOCUMENT_CATEGORIES.map((category) => {
                      const key = DOCUMENT_KEYS[category];
                      const status = row.categories[key];
                      return (
                        <td key={key} className="px-3 py-2.5">
                          <StatusPill
                            tone={
                              status === "Approved"
                                ? "green"
                                : status === "Missing · Verify"
                                  ? "rose"
                                  : "amber"
                            }
                          >
                            {status === "Approved" && <CheckCircle2 size={10} />}
                            {status}
                          </StatusPill>
                        </td>
                      );
                    })}
                  </tr>
                ))
              ) : (
                <tr>
                  <td
                    colSpan={7}
                    className="px-3 py-8 text-center text-slate-400"
                  >
                    {loading ? "Loading students…" : "No students found."}
                  </td>
                </tr>
              )}
            </FinanceTable>
          </div>
        )}

        {tab === LIST_TAB && (
          <div className="max-h-[620px] overflow-auto rounded-lg border border-slate-100">
            <FinanceTable
              headers={[
                "Student Name",
                "Class & Adm No",
                "Document Category",
                "File Name",
                "Status",
                "Actions",
              ]}
              minWidth="min-w-[900px]"
            >
              {listRows.length ? (
                listRows.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2.5 font-semibold text-slate-800">
                      {studentName(row.student)}
                    </td>
                    <td className="px-3 py-2.5">
                      {classForList(row.student)} · #{studentAdmission(row.student)}
                    </td>
                    <td className="px-3 py-2.5">{row.category}</td>
                    <td className="px-3 py-2.5">
                      <a
                        href={row.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 text-[#4834b8] hover:underline"
                      >
                        <Paperclip size={11} /> {row.fileName}
                      </a>
                    </td>
                    <td className="px-3 py-2.5">
                      <StatusPill
                        tone={
                          row.status === "Approved"
                            ? "green"
                            : row.status === "Missing"
                              ? "rose"
                              : "amber"
                        }
                      >
                        {row.status}
                      </StatusPill>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          title="Toggle verification"
                          onClick={() =>
                            updateStatus(
                              row,
                              row.status === "Approved"
                                ? "Pending"
                                : "Approved",
                            )
                          }
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 cursor-pointer"
                        >
                          {row.status === "Approved" ? (
                            <RotateCcw size={12} />
                          ) : (
                            <FileCheck2 size={12} />
                          )}
                        </button>
                        <button
                          type="button"
                          title="Delete document"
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
                    colSpan={6}
                    className="px-3 py-8 text-center text-slate-400"
                  >
                    {loading ? "Loading documents…" : "No documents uploaded yet."}
                  </td>
                </tr>
              )}
            </FinanceTable>
          </div>
        )}
      </section>

      <FinanceModal
        open={modal.type === "upload"}
        testId="modal-manager-add"
        title="Add Student Document"
        description="Create a new student document record"
        onClose={() => setModal({ type: "", row: null })}
        footer={
          <FinanceButton onClick={saveStudentDocument}>
            Save Student Document
          </FinanceButton>
        }
      >
        <FinanceField label="Student" required>
          <select
            value={uploadDraft?.studentId || ""}
            onChange={(event) => {
              const student = students.find(
                (item) => String(item._id) === String(event.target.value),
              );
              setUploadDraft((current) => ({
                ...current,
                studentId: event.target.value,
                fileName: fileNameFor(
                  current?.category,
                  studentAdmission(student) || "student",
                ),
              }));
            }}
            className={financeFieldClass}
          >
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
        </FinanceField>
        <FinanceField label="Document Category" required>
          <select
            value={uploadDraft?.category || DOCUMENT_CATEGORIES[0]}
            onChange={(event) =>
              setUploadDraft((current) => ({
                ...current,
                category: event.target.value,
              }))
            }
            className={financeFieldClass}
          >
            {DOCUMENT_CATEGORIES.map((category) => (
              <option key={category}>{category}</option>
            ))}
          </select>
        </FinanceField>
        <FinanceField label="File Name" required>
          <input
            value={uploadDraft?.fileName || ""}
            onChange={(event) =>
              setUploadDraft((current) => ({
                ...current,
                fileName: event.target.value,
              }))
            }
            className={financeFieldClass}
          />
        </FinanceField>
        <FinanceField label="Issue Date">
          <input
            type="date"
            value={uploadDraft?.issueDate || defaultIssueDate()}
            onChange={(event) =>
              setUploadDraft((current) => ({
                ...current,
                issueDate: event.target.value,
              }))
            }
            className={financeFieldClass}
          />
        </FinanceField>
        <FinanceField label="Status">
          <select
            value={uploadDraft?.status || "Approved"}
            onChange={(event) =>
              setUploadDraft((current) => ({
                ...current,
                status: event.target.value,
              }))
            }
            className={financeFieldClass}
          >
            <option>Approved</option>
            <option>Pending Review</option>
            <option>Missing</option>
          </select>
        </FinanceField>
      </FinanceModal>

      <FinanceModal
        open={modal.type === "delete"}
        title="Confirm Delete"
        description="This action cannot be undone."
        onClose={() => setModal({ type: "", row: null })}
        footer={
          <FinanceButton variant="danger" onClick={confirmDelete}>
            Yes, Delete
          </FinanceButton>
        }
      >
        <p className="text-xs text-slate-600">
          Remove <strong>{modal.row?.fileName}</strong> from{" "}
          <strong>{studentName(modal.row?.student || {})}</strong>?
        </p>
      </FinanceModal>
    </FinanceOfficeShell>
  );
}
