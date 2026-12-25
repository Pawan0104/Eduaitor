import React, { useCallback, useMemo, useState } from "react";
import { toast } from "react-toastify";
import { Ban, CheckCheck, Eye, Pencil, Plus, Printer, RefreshCw, Search, Users } from "lucide-react";
import { feeNewApi } from "../lib/feeNewApi";
import { useFeeNewList, useFeeNewPagedList } from "../lib/feeNewHooks";
import {
  feeNewFieldClass,
  FeeNewButton,
  FeeNewCard,
  FeeNewField,
  FeeNewModal,
  FeeNewPager,
  FeeNewPill,
  FeeNewState,
  FeeNewTable,
} from "./FeeNewUI";
import FeeNewPrint from "./FeeNewPrint";
import { buildInvoicePrintData } from "../lib/feeNewPrintData";
import {
  effectiveDueStatus,
  findById,
  formatPaise,
  formatRupees,
  headLabel,
  idOf,
  labelFor,
  outstandingPaise,
  rupeesToPaise,
  statusTone,
  studentLabel,
} from "../lib/feeNewUtils";

function displayAmount(row, paiseKeys, rupeesKeys = []) {
  for (const key of paiseKeys) {
    if (row?.[key] !== undefined && row?.[key] !== null) return formatPaise(row[key]);
  }
  for (const key of rupeesKeys) {
    if (row?.[key] !== undefined && row?.[key] !== null) return formatRupees(row[key]);
  }
  return "—";
}

function structureLabel(structure, meta) {
  if (!structure) return "—";
  const target =
    structure.targetType === "studentGroup"
      ? `Student group: ${labelFor(meta.studentGroups, structure.studentGroupId)}`
      : structure.targetType === "group"
        ? `Fee group: ${labelFor(meta.groups, structure.groupId)}`
        : `Class: ${labelFor(meta.classes, structure.classId)}`;
  return `${structure.name || "Structure"} · ${structure.academicYear || ""} · ${target}`;
}

function assignmentStatus(row) {
  return String(row?.approval?.status || "draft").toLowerCase();
}

function assignmentStatusLabel(status) {
  if (!status) return "Draft";
  return status.charAt(0).toUpperCase() + status.slice(1);
}

function AssignmentsScreen({ meta, session }) {
  const [studentFilter, setStudentFilter] = useState("");
  const loader = useCallback(
    () => feeNewApi.listAssignments({ studentId: studentFilter }),
    [studentFilter],
  );
  const { rows, loading, reload } = useFeeNewList(loader);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [detail, setDetail] = useState(null);
  const [form, setForm] = useState(null);
  const [editing, setEditing] = useState(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkForm, setBulkForm] = useState({
    structureVersionId: "",
    classId: "",
    startMode: "year",
    startDate: "",
  });

  const availableStructures = useMemo(() => {
    const student = findById(meta.students, form?.studentId);
    const studentClassId = idOf(student?.classId);
    return (meta.structures || [])
      .filter((structure) => String(structure.status || "").toLowerCase() === "published")
      .filter((structure) => {
        if (!studentClassId) return true;
        if (structure.targetType === "studentGroup") {
          return (
            Boolean(student?.studentGroupId) &&
            idOf(structure.studentGroupId) === idOf(student.studentGroupId)
          );
        }
        if (structure.targetType === "group") {
          const group = findById(meta.groups, structure.groupId);
          return (group?.classIds || []).some((classId) => idOf(classId) === studentClassId);
        }
        return idOf(structure.classId) === studentClassId;
      });
  }, [form?.studentId, meta.groups, meta.students, meta.structures]);

  const publishedStructures = useMemo(
    () =>
      (meta.structures || []).filter(
        (structure) =>
          String(structure.status || "").toLowerCase() === "published",
      ),
    [meta.structures],
  );

  const bulkStructure = findById(
    publishedStructures,
    bulkForm.structureVersionId,
  );

  const bulkStudents = useMemo(() => {
    if (!bulkStructure) return [];
    const classId = bulkForm.classId;
    return (meta.students || []).filter((student) => {
      if (student.isActive === false) return false;
      if (classId && idOf(student.classId) !== classId) return false;
      if (bulkStructure.targetType === "class") {
        return idOf(student.classId) === idOf(bulkStructure.classId);
      }
      if (bulkStructure.targetType === "studentGroup") {
        return (
          Boolean(student.studentGroupId) &&
          idOf(student.studentGroupId) === idOf(bulkStructure.studentGroupId)
        );
      }
      if (bulkStructure.targetType === "group") {
        const group = findById(meta.groups, bulkStructure.groupId);
        return (group?.classIds || []).some(
          (groupId) => idOf(groupId) === idOf(student.classId),
        );
      }
      return false;
    });
  }, [
    bulkForm.classId,
    bulkStructure,
    meta.groups,
    meta.students,
  ]);

  const bulkClassOptions = useMemo(() => {
    if (!bulkStructure) return [];
    const classes = meta.classes || [];
    if (bulkStructure.targetType === "class") {
      return classes.filter(
        (item) => idOf(item) === idOf(bulkStructure.classId),
      );
    }
    if (bulkStructure.targetType === "group") {
      const group = findById(meta.groups, bulkStructure.groupId);
      const classIds = (group?.classIds || []).map(idOf);
      return classes.filter((item) => classIds.includes(idOf(item)));
    }
    return classes;
  }, [bulkStructure, meta.classes, meta.groups]);

  const submitBulk = async (event) => {
    event.preventDefault();
    if (!bulkForm.structureVersionId) {
      toast.error("Select a published fee structure");
      return;
    }
    if (bulkForm.startMode === "date" && !bulkForm.startDate) {
      toast.error("Select a start date, or choose full academic year");
      return;
    }
    setBulkBusy(true);
    try {
      const response = await feeNewApi.bulkAssignAssignments({
        structureVersionId: bulkForm.structureVersionId,
        classId: bulkForm.classId || null,
        startDate:
          bulkForm.startMode === "date" ? bulkForm.startDate : null,
      });
      toast.success(response?.message || "Bulk assignment completed");
      setBulkOpen(false);
      setBulkForm({
        structureVersionId: "",
        classId: "",
        startMode: "year",
        startDate: "",
      });
      await reload();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBulkBusy(false);
    }
  };

  const openForm = (row) => {
    setForm(
      row
        ? {
            studentId: idOf(row.studentId),
            academicYear: row.academicYear || session || "",
            structureVersionId: idOf(row.structureVersionId),
            planId: idOf(row.planId),
            startDate: row.startDate ? String(row.startDate).slice(0, 10) : "",
            optionalHeadIds: (row.optionalHeadIds || []).map(idOf),
            discountRuleIds: (row.discounts || [])
              .map((item) => idOf(item.ruleId))
              .filter(Boolean),
            customAdjustments: (row.customAdjustments || []).map((item) => ({
              headId: idOf(item.headId),
              label: item.label || "Custom adjustment",
              amountRupees: String(Number(item.amountPaise || 0) / 100 || ""),
              reason: item.reason || "",
            })),
            remarks: row.remarks || "",
            basedOnAssignmentId: idOf(row.basedOnAssignmentId),
          }
        : {
            studentId: studentFilter || "",
            academicYear: session || "",
            structureVersionId: "",
            planId: "",
            startDate: "",
            optionalHeadIds: [],
            discountRuleIds: [],
            customAdjustments: [],
            remarks: "",
            basedOnAssignmentId: "",
          },
    );
    setEditing(row || null);
    setOpen(true);
  };

  const toggleInList = (field, id) =>
    setForm((current) => ({
      ...current,
      [field]: current[field].includes(id)
        ? current[field].filter((value) => value !== id)
        : [...current[field], id],
    }));

  const submit = async (event) => {
    event.preventDefault();
    if (!form.studentId || !form.structureVersionId || !form.startDate) {
      toast.error("Student, structure version and start date are required");
      return;
    }
    const invalidAdjustment = form.customAdjustments.some(
      (item) => !item.headId || !item.reason.trim() || Number(item.amountRupees) <= 0,
    );
    if (invalidAdjustment) {
      toast.error("Each adjustment needs a head, positive amount and reason");
      return;
    }
    setBusy(true);
    try {
      const payload = {
        studentId: form.studentId,
        academicYear: form.academicYear,
        structureVersionId: form.structureVersionId,
        planId: form.planId || null,
        startDate: form.startDate,
        optionalHeadIds: form.optionalHeadIds,
        discounts: form.discountRuleIds.map((ruleId) => ({ ruleId })),
        customAdjustments: form.customAdjustments.map((item) => ({
          headId: item.headId,
          label:
            item.label ||
            findById(meta.heads, item.headId)?.name ||
            "Custom adjustment",
          amountPaise: rupeesToPaise(item.amountRupees),
          reason: item.reason.trim(),
        })),
        remarks: form.remarks.trim(),
        basedOnAssignmentId: form.basedOnAssignmentId || null,
      };
      if (editing) await feeNewApi.updateAssignment(idOf(editing), payload);
      else await feeNewApi.createAssignment(payload);
      toast.success(editing ? "Student fee assignment updated" : "Student fee assignment created");
      setOpen(false);
      await reload();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  };

  const approve = async (row) => {
    setBusy(true);
    try {
      const response = await feeNewApi.approveAssignment(idOf(row));
      toast.success(response?.message || "Assignment approved");
      await reload();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  };

  const view = async (row) => {
    try {
      const body = await feeNewApi.getAssignment(idOf(row));
      setDetail(body?.data ?? body ?? row);
    } catch (error) {
      toast.error(error.message);
    }
  };

  return (
    <FeeNewCard
      title="Student Fee Assignments"
      description="Assign a published structure version and plan to a student, then approve it."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <select className={`${feeNewFieldClass} w-auto min-w-[180px]`} value={studentFilter} onChange={(event) => setStudentFilter(event.target.value)}>
            <option value="">All students</option>
            {meta.students.map((student) => (
              <option key={idOf(student)} value={idOf(student)}>{studentLabel(student)}</option>
            ))}
          </select>
          <FeeNewButton onClick={() => setBulkOpen(true)}>
            <Users size={14} /> Bulk / Class Assign
          </FeeNewButton>
          <FeeNewButton variant="primary" onClick={() => openForm(null)}>
            <Plus size={14} /> New Assignment
          </FeeNewButton>
        </div>
      }
    >
      <FeeNewTable headers={["Student", "Academic year", "Structure", "Plan", "Start date", "Status", "Actions"]}>
        {rows.map((row) => {
          const approvalStatus = assignmentStatus(row);
          const isApproved = approvalStatus === "approved";
          return (
            <tr key={idOf(row)} className="hover:bg-slate-50/60">
              <td className="px-3 py-2.5 font-semibold text-slate-800">
                {studentLabel(findById(meta.students, row.studentId) || row.studentId)}
              </td>
              <td className="px-3 py-2.5">{row.academicYear || "—"}</td>
              <td className="px-3 py-2.5">
                {structureLabel(findById(meta.structures, row.structureVersionId), meta)}
              </td>
              <td className="px-3 py-2.5">{labelFor(meta.plans, row.planId)}</td>
              <td className="px-3 py-2.5">{row.startDate || "—"}</td>
              <td className="px-3 py-2.5">
                <FeeNewPill tone={statusTone(approvalStatus)}>
                  {assignmentStatusLabel(approvalStatus)}
                </FeeNewPill>
              </td>
              <td className="px-3 py-2.5">
                <div className="flex items-center gap-1">
                  <FeeNewButton size="sm" title="View details" onClick={() => view(row)}><Eye size={13} /></FeeNewButton>
                  {!isApproved && (
                    <>
                      <FeeNewButton size="sm" title="Edit assignment" onClick={() => openForm(row)}><Pencil size={13} /></FeeNewButton>
                      <FeeNewButton size="sm" title="Approve" disabled={busy} onClick={() => approve(row)}>
                        <CheckCheck size={13} /> Approve
                      </FeeNewButton>
                    </>
                  )}
                </div>
              </td>
            </tr>
          );
        })}
      </FeeNewTable>
      <FeeNewState loading={loading} empty={!loading && rows.length === 0} emptyText="No fee assignments yet." />

      <FeeNewModal
        open={open}
        title={editing ? "Edit Student Fee Assignment" : "Student Fee Assignment"}
        onClose={() => setOpen(false)}
        width="max-w-5xl"
        footer={
          <>
            <FeeNewButton onClick={() => setOpen(false)}>Cancel</FeeNewButton>
            <FeeNewButton type="submit" variant="primary" disabled={busy} form="fee-new-assignment-form">
              {busy ? "Saving…" : editing ? "Update Assignment" : "Create Assignment"}
            </FeeNewButton>
          </>
        }
      >
        {form && (
          <form id="fee-new-assignment-form" onSubmit={submit} className="space-y-4">
            <div className="grid sm:grid-cols-3 gap-3">
              <FeeNewField label="Student" required>
                <select className={feeNewFieldClass} value={form.studentId} onChange={(event) => setForm({ ...form, studentId: event.target.value })}>
                  <option value="">Select student</option>
                  {meta.students.map((student) => (
                    <option key={idOf(student)} value={idOf(student)}>{studentLabel(student)}</option>
                  ))}
                </select>
              </FeeNewField>
              <FeeNewField label="Academic year">
                <input className={feeNewFieldClass} value={form.academicYear} onChange={(event) => setForm({ ...form, academicYear: event.target.value })} placeholder="YYYY-YY" />
              </FeeNewField>
              <FeeNewField label="Structure version" required>
                <select className={feeNewFieldClass} value={form.structureVersionId} onChange={(event) => setForm({ ...form, structureVersionId: event.target.value })}>
                  <option value="">Select version</option>
                  {availableStructures.map((structure) => (
                    <option key={idOf(structure)} value={idOf(structure)}>{structureLabel(structure, meta)}</option>
                  ))}
                </select>
              </FeeNewField>
              <FeeNewField label="Installment plan">
                <select className={feeNewFieldClass} value={form.planId} onChange={(event) => setForm({ ...form, planId: event.target.value })}>
                  <option value="">None</option>
                  {meta.plans.map((plan) => (
                    <option key={idOf(plan)} value={idOf(plan)}>{plan.name} · {plan.mode || "overall"}</option>
                  ))}
                </select>
              </FeeNewField>
              <FeeNewField label="Start date" required>
                <input type="date" className={feeNewFieldClass} value={form.startDate} onChange={(event) => setForm({ ...form, startDate: event.target.value })} />
              </FeeNewField>
              <FeeNewField label="Based on assignment">
                <select className={feeNewFieldClass} value={form.basedOnAssignmentId} onChange={(event) => setForm({ ...form, basedOnAssignmentId: event.target.value })}>
                  <option value="">None</option>
                  {rows.map((row) => (
                    <option key={idOf(row)} value={idOf(row)}>
                      {studentLabel(findById(meta.students, row.studentId) || row.studentId)} · {row.academicYear || ""}
                    </option>
                  ))}
                </select>
              </FeeNewField>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div className="border border-slate-200 rounded-lg p-3">
                <div className="text-[11px] font-bold text-slate-700 mb-2">Optional heads</div>
                <div className="max-h-32 overflow-y-auto space-y-1.5">
                  {meta.heads.filter((head) => head.isOptional).length === 0 && (
                    <p className="text-[11px] text-slate-400">No optional heads configured.</p>
                  )}
                  {meta.heads.filter((head) => head.isOptional).map((head) => (
                    <label key={idOf(head)} className="flex items-center gap-2 text-[11px] text-slate-600 cursor-pointer">
                      <input type="checkbox" className="accent-[#4834b8]" checked={form.optionalHeadIds.includes(idOf(head))} onChange={() => toggleInList("optionalHeadIds", idOf(head))} />
                      {head.name}
                    </label>
                  ))}
                </div>
              </div>
              <div className="border border-slate-200 rounded-lg p-3">
                <div className="text-[11px] font-bold text-slate-700 mb-2">Discount rules</div>
                <div className="max-h-32 overflow-y-auto space-y-1.5">
                  {meta.discountRules.length === 0 && (
                    <p className="text-[11px] text-slate-400">No discount rules configured.</p>
                  )}
                  {meta.discountRules.map((rule) => (
                    <label key={idOf(rule)} className="flex items-center gap-2 text-[11px] text-slate-600 cursor-pointer">
                      <input type="checkbox" className="accent-[#4834b8]" checked={form.discountRuleIds.includes(idOf(rule))} onChange={() => toggleInList("discountRuleIds", idOf(rule))} />
                      {rule.name} {rule.requiresApproval ? "(approval)" : ""}
                    </label>
                  ))}
                </div>
              </div>
            </div>

            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-3 py-2 bg-slate-50 flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-700">Custom adjustments</span>
                <FeeNewButton size="sm" onClick={() => setForm({ ...form, customAdjustments: [
              ...form.customAdjustments,
              { headId: "", label: "", amountRupees: "", reason: "" },
            ] })}>
                  <Plus size={12} /> Add adjustment
                </FeeNewButton>
              </div>
              {form.customAdjustments.map((item, index) => (
                <div key={index} className="p-3 grid sm:grid-cols-[1.5fr_1fr_2fr_auto] gap-2 items-end">
                  <FeeNewField label="Head" required>
                    <select className={feeNewFieldClass} value={item.headId} onChange={(event) => setForm({ ...form, customAdjustments: form.customAdjustments.map((row, rowIndex) => rowIndex === index ? { ...row, headId: event.target.value } : row) })}>
                      <option value="">Select head</option>
                      {meta.heads.map((head) => (
                        <option key={idOf(head)} value={idOf(head)}>{head.name}</option>
                      ))}
                    </select>
                  </FeeNewField>
                  <FeeNewField label="Amount (₹)" required>
                    <input type="number" step="0.01" className={feeNewFieldClass} value={item.amountRupees} onChange={(event) => setForm({ ...form, customAdjustments: form.customAdjustments.map((row, rowIndex) => rowIndex === index ? { ...row, amountRupees: event.target.value } : row) })} />
                  </FeeNewField>
                  <FeeNewField label="Reason" required>
                    <input className={feeNewFieldClass} value={item.reason} onChange={(event) => setForm({ ...form, customAdjustments: form.customAdjustments.map((row, rowIndex) => rowIndex === index ? { ...row, reason: event.target.value } : row) })} />
                  </FeeNewField>
                  <FeeNewButton size="sm" variant="danger" onClick={() => setForm({ ...form, customAdjustments: form.customAdjustments.filter((_, rowIndex) => rowIndex !== index) })}>×</FeeNewButton>
                </div>
              ))}
            </div>

            <FeeNewField label="Remarks">
              <textarea rows={2} className={feeNewFieldClass} value={form.remarks} onChange={(event) => setForm({ ...form, remarks: event.target.value })} />
            </FeeNewField>
          </form>
        )}
      </FeeNewModal>

      <FeeNewModal
        open={bulkOpen}
        title="Bulk / Class Fee Assignment"
        onClose={() => setBulkOpen(false)}
        width="max-w-3xl"
        footer={
          <>
            <FeeNewButton onClick={() => setBulkOpen(false)}>Cancel</FeeNewButton>
            <FeeNewButton
              type="submit"
              variant="primary"
              disabled={bulkBusy}
              form="fee-new-bulk-assignment-form"
            >
              {bulkBusy ? "Assigning…" : "Assign & Generate Dues"}
            </FeeNewButton>
          </>
        }
      >
        <form
          id="fee-new-bulk-assignment-form"
          onSubmit={submitBulk}
          className="space-y-4"
        >
          <FeeNewField label="Published fee structure" required>
            <select
              className={feeNewFieldClass}
              value={bulkForm.structureVersionId}
              onChange={(event) =>
                setBulkForm({
                  ...bulkForm,
                  structureVersionId: event.target.value,
                  classId: "",
                })
              }
            >
              <option value="">Select a published structure</option>
              {publishedStructures.map((structure) => (
                <option key={idOf(structure)} value={idOf(structure)}>
                  {structureLabel(structure, meta)}
                </option>
              ))}
            </select>
          </FeeNewField>

          <div className="grid sm:grid-cols-2 gap-3">
            <FeeNewField
              label={
                bulkClassOptions.length > 1
                  ? "Class (optional — leave blank for all classes)"
                  : "Class"
              }
            >
              <select
                className={feeNewFieldClass}
                value={bulkForm.classId}
                disabled={
                  !bulkStructure ||
                  bulkStructure.targetType === "class" ||
                  bulkClassOptions.length <= 1
                }
                onChange={(event) =>
                  setBulkForm({ ...bulkForm, classId: event.target.value })
                }
              >
                <option value="">
                  {bulkStructure?.targetType === "class"
                    ? "Structure class"
                    : "All matching classes"}
                </option>
                {bulkClassOptions.map((item) => (
                  <option key={idOf(item)} value={idOf(item)}>
                    {item.className || item.name || idOf(item)}
                  </option>
                ))}
              </select>
            </FeeNewField>
            <FeeNewField label="Fee period" required>
              <select
                className={feeNewFieldClass}
                value={bulkForm.startMode}
                onChange={(event) =>
                  setBulkForm({
                    ...bulkForm,
                    startMode: event.target.value,
                    startDate:
                      event.target.value === "year" ? "" : bulkForm.startDate,
                  })
                }
              >
                <option value="year">Full academic year</option>
                <option value="date">From a specific date</option>
              </select>
            </FeeNewField>
            {bulkForm.startMode === "date" && (
              <FeeNewField label="Start date" required>
                <input
                  type="date"
                  className={feeNewFieldClass}
                  value={bulkForm.startDate}
                  onChange={(event) =>
                    setBulkForm({ ...bulkForm, startDate: event.target.value })
                  }
                />
              </FeeNewField>
            )}
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-[11px] text-slate-600">
            {bulkStructure ? (
              <>
                This will create or reuse one assignment for{" "}
                <strong className="text-slate-800">
                  {bulkStudents.length} student(s)
                </strong>{" "}
                matching this structure, approve drafts, and generate dues.
                Existing approved assignments and already-generated dues are
                skipped, so it is safe to run again.
              </>
            ) : (
              "Select a published structure to see how many students match."
            )}
          </div>

          {bulkStudents.length > 0 && (
            <div className="max-h-40 overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-100">
              {bulkStudents.map((student) => (
                <div
                  key={idOf(student)}
                  className="px-3 py-1.5 text-[11px] text-slate-600 flex items-center justify-between gap-2"
                >
                  <span className="font-semibold text-slate-800">
                    {studentLabel(student)}
                  </span>
                  <span>{labelFor(meta.classes, student.classId)}</span>
                </div>
              ))}
            </div>
          )}
        </form>
      </FeeNewModal>

      <FeeNewModal
        open={Boolean(detail)}
        title="Assignment details"
        onClose={() => setDetail(null)}
        width="max-w-3xl"
      >
        {detail && (
          <div className="space-y-4 text-xs">
            <div className="grid gap-2 sm:grid-cols-2">
              {[
                ["Student", studentLabel(findById(meta.students, detail.studentId) || detail.studentId)],
                ["Academic year", detail.academicYear || "—"],
                ["Structure", structureLabel(findById(meta.structures, detail.structureVersionId), meta)],
                ["Approval status", assignmentStatusLabel(assignmentStatus(detail))],
                ["Plan", labelFor(meta.plans, detail.planId)],
                ["Start date", detail.startDate || "—"],
              ].map(([label, value]) => (
                <div key={label} className="rounded-lg border border-slate-200 p-2.5">
                  <div className="text-[9px] font-bold uppercase text-slate-400">{label}</div>
                  <div className="mt-0.5 font-semibold text-slate-800">{value || "—"}</div>
                </div>
              ))}
            </div>

            <div>
              <div className="mb-1.5 font-bold text-slate-900">Fee heads</div>
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full text-left">
                  <thead className="bg-slate-50 text-[10px] uppercase text-slate-500">
                    <tr>
                      <th className="px-2.5 py-1.5">Head</th>
                      <th className="px-2.5 py-1.5">Frequency</th>
                      <th className="px-2.5 py-1.5 text-right">Original</th>
                      <th className="px-2.5 py-1.5 text-right">Discount</th>
                      <th className="px-2.5 py-1.5 text-right">Net</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(detail.snapshot?.lines || []).map((line, index) => (
                      <tr key={String(line._id || index)} className="border-t border-slate-100">
                        <td className="px-2.5 py-1.5 font-semibold text-slate-700">{line.headName || "Fee head"}</td>
                        <td className="px-2.5 py-1.5">{line.frequency || line.collectionType || "One time"}</td>
                        <td className="px-2.5 py-1.5 text-right tabular-nums">{formatPaise(line.originalPaise)}</td>
                        <td className="px-2.5 py-1.5 text-right tabular-nums">{formatPaise(line.discountPaise)}</td>
                        <td className="px-2.5 py-1.5 text-right font-semibold tabular-nums">{formatPaise(line.netPaise)}</td>
                      </tr>
                    ))}
                    {!(detail.snapshot?.lines || []).length && (
                      <tr>
                        <td colSpan={5} className="px-2.5 py-3 text-center text-slate-400">
                          No fee head snapshot.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[
                ["Original", detail.originalPaise],
                ["Discount", detail.discountPaise],
                ["Adjustment", detail.adjustmentPaise],
                ["Net payable", detail.netPaise],
              ].map(([label, value]) => (
                <div key={label} className="rounded-lg border border-slate-200 p-2.5">
                  <div className="text-[9px] font-bold uppercase text-slate-400">{label}</div>
                  <div className="mt-0.5 font-bold tabular-nums text-slate-800">{formatPaise(value)}</div>
                </div>
              ))}
            </div>

            {detail.remarks && (
              <p className="rounded-lg bg-slate-50 p-2.5 text-slate-600">{detail.remarks}</p>
            )}
          </div>
        )}
      </FeeNewModal>
    </FeeNewCard>
  );
}

function DuesScreen({ meta, session }) {
  const [studentId, setStudentId] = useState("");
  const [assignmentId, setAssignmentId] = useState("");
  const [status, setStatus] = useState("");
  const [mode, setMode] = useState("assignment");
  const [generateAssignmentId, setGenerateAssignmentId] = useState("");
  const [generateClassId, setGenerateClassId] = useState("");
  const [generateYear, setGenerateYear] = useState(session || "");
  const [busy, setBusy] = useState(false);
  const [printData, setPrintData] = useState(null);

  const assignments = useFeeNewList(
    useCallback(() => feeNewApi.listAssignments(), []),
  );
  const duesLoader = useCallback(
    ({ page, limit }) =>
      feeNewApi.listDues({ studentId, assignmentId, status, page, limit }),
    [studentId, assignmentId, status],
  );
  const dues = useFeeNewPagedList(duesLoader);

  const printDue = (row) => {
    const student = findById(meta.students, row.studentId) || row.studentId;
    setPrintData(
      buildInvoicePrintData({
        student,
        dues: [row],
        meta,
        title: "Fee Invoice",
      }),
    );
  };

  const generate = async () => {
    if (mode === "assignment" && !generateAssignmentId) {
      toast.error("Select an assignment to generate dues");
      return;
    }
    if (mode === "class" && !generateClassId) {
      toast.error("Select a class to generate dues");
      return;
    }
    setBusy(true);
    try {
      await feeNewApi.generateDues(
        mode === "assignment"
          ? { assignmentId: generateAssignmentId }
          : { classId: generateClassId, academicYear: generateYear },
      );
      toast.success("Dues generated successfully");
      await Promise.all([dues.reload(), assignments.reload()]);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <FeeNewCard
        title="Generate Dues"
        description="Create dues from an approved assignment or for a whole class/session."
      >
        <div className="flex flex-wrap items-end gap-3">
          <FeeNewField label="Mode">
            <select className={`${feeNewFieldClass} w-auto`} value={mode} onChange={(event) => setMode(event.target.value)}>
              <option value="assignment">By assignment</option>
              <option value="class">By class &amp; session</option>
            </select>
          </FeeNewField>
          {mode === "assignment" ? (
            <FeeNewField label="Assignment">
              <select className={`${feeNewFieldClass} w-auto min-w-[240px]`} value={generateAssignmentId} onChange={(event) => setGenerateAssignmentId(event.target.value)}>
                <option value="">Select assignment</option>
                {assignments.rows.map((row) => (
                  <option key={idOf(row)} value={idOf(row)}>
                    {studentLabel(findById(meta.students, row.studentId) || row.studentId)} · {row.academicYear || ""}
                  </option>
                ))}
              </select>
            </FeeNewField>
          ) : (
            <>
              <FeeNewField label="Class">
                <select className={`${feeNewFieldClass} w-auto min-w-[180px]`} value={generateClassId} onChange={(event) => setGenerateClassId(event.target.value)}>
                  <option value="">Select class</option>
                  {meta.classes.map((item) => (
                    <option key={idOf(item)} value={idOf(item)}>{item.className || item.name || idOf(item)}</option>
                  ))}
                </select>
              </FeeNewField>
              <FeeNewField label="Academic year">
                <input className={`${feeNewFieldClass} w-auto`} value={generateYear} onChange={(event) => setGenerateYear(event.target.value)} placeholder="YYYY-YY" />
              </FeeNewField>
            </>
          )}
          <FeeNewButton variant="primary" disabled={busy} onClick={generate}>
            <RefreshCw size={13} /> {busy ? "Generating…" : "Generate Dues"}
          </FeeNewButton>
        </div>
      </FeeNewCard>

      <FeeNewCard title="Dues" description="Pending and overdue dues with dates and outstanding balances.">
        <div className="mb-3 flex flex-wrap items-end gap-3">
          <FeeNewField label="Student">
            <select className={`${feeNewFieldClass} w-auto min-w-[180px]`} value={studentId} onChange={(event) => setStudentId(event.target.value)}>
              <option value="">All students</option>
              {meta.students.map((student) => (
                <option key={idOf(student)} value={idOf(student)}>{studentLabel(student)}</option>
              ))}
            </select>
          </FeeNewField>
          <FeeNewField label="Assignment">
            <select className={`${feeNewFieldClass} w-auto min-w-[200px]`} value={assignmentId} onChange={(event) => setAssignmentId(event.target.value)}>
              <option value="">All assignments</option>
              {assignments.rows.map((row) => (
                <option key={idOf(row)} value={idOf(row)}>{studentLabel(findById(meta.students, row.studentId) || row.studentId)} · {row.academicYear || ""}</option>
              ))}
            </select>
          </FeeNewField>
          <FeeNewField label="Status">
            <select className={`${feeNewFieldClass} w-auto`} value={status} onChange={(event) => setStatus(event.target.value)}>
              <option value="">All</option>
              <option value="pending">Pending</option>
              <option value="overdue">Overdue</option>
              <option value="partial">Partial</option>
              <option value="paid">Paid</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </FeeNewField>
          <FeeNewButton size="sm" onClick={dues.reload}>
            <Search size={13} /> Refresh
          </FeeNewButton>
        </div>
        <FeeNewTable headers={["Student", "Head / Label", "Due date", "Net", "Concession", "Outstanding", "Status", "Invoice"]}>
          {dues.rows.map((row) => {
            const effective = effectiveDueStatus(row);
            return (
              <tr key={idOf(row)} className="hover:bg-slate-50/60">
                <td className="px-3 py-2.5 font-semibold text-slate-800">
                  {studentLabel(findById(meta.students, row.studentId) || row.studentId)}
                </td>
                <td className="px-3 py-2.5">
                  {headLabel(meta.heads, row, row.label || row.name || "Fee due")}
                </td>
                <td className="px-3 py-2.5">
                  {row.dueDate
                    ? (() => {
                        const d = new Date(row.dueDate);
                        return Number.isNaN(d.getTime())
                          ? String(row.dueDate)
                          : d.toLocaleDateString("en-IN", {
                              day: "2-digit",
                              month: "short",
                              year: "numeric",
                            });
                      })()
                    : "—"}
                </td>
                <td className="px-3 py-2.5">
                  {displayAmount(row, ["netPaise", "amountPaise", "totalPaise"], ["amount"])}
                </td>
                <td className="px-3 py-2.5">{formatPaise(row.concessionPaise || 0)}</td>
                <td className="px-3 py-2.5 font-semibold">{formatPaise(outstandingPaise(row))}</td>
                <td className="px-3 py-2.5"><FeeNewPill tone={statusTone(effective)}>{effective}</FeeNewPill></td>
                <td className="px-3 py-2.5">
                  <FeeNewButton size="sm" title="Print invoice" onClick={() => printDue(row)}>
                    <Printer size={13} />
                  </FeeNewButton>
                </td>
              </tr>
            );
          })}
        </FeeNewTable>
        <FeeNewState loading={dues.loading} empty={!dues.loading && dues.rows.length === 0} emptyText="No dues match these filters." />
        <FeeNewPager
          page={dues.page}
          limit={dues.limit}
          total={dues.total}
          totalPages={dues.totalPages}
          onPage={dues.goToPage}
          onLimit={dues.changeLimit}
        />
      </FeeNewCard>
      <FeeNewPrint data={printData} onClose={() => setPrintData(null)} />
    </div>
  );
}

function ConcessionsScreen({ meta }) {
  const [studentFilter, setStudentFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("active");
  const loader = useCallback(
    ({ page, limit }) =>
      feeNewApi.listConcessions({
        studentId: studentFilter,
        status: statusFilter,
        page,
        limit,
      }),
    [studentFilter, statusFilter],
  );
  const list = useFeeNewPagedList(loader);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState("");

  const openForm = (row) => {
    setForm(
      row
        ? {
            studentId: idOf(row.studentId),
            headId: idOf(row.headId),
            amountRupees: String(Number(row.amountPaise || 0) / 100 || ""),
            reason: row.reason || "",
          }
        : {
            studentId: studentFilter || "",
            headId: "",
            amountRupees: "",
            reason: "",
          },
    );
    setEditing(row || null);
    setOpen(true);
  };

  const submit = async (event) => {
    event.preventDefault();
    if (
      !form.studentId ||
      !form.reason.trim() ||
      Number(form.amountRupees) <= 0
    ) {
      toast.error("Student, discount amount and reason are required");
      return;
    }
    setBusy(true);
    try {
      const payload = {
        studentId: form.studentId,
        headId: form.headId || null,
        amount: String(form.amountRupees),
        reason: form.reason.trim(),
      };
      if (editing) {
        await feeNewApi.updateConcession(idOf(editing), payload);
      } else {
        await feeNewApi.createConcession(payload);
      }
      toast.success(
        editing ? "Concession updated" : "Concession applied to student dues",
      );
      setOpen(false);
      await list.reload();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  };

  const cancel = async () => {
    if (!cancelReason.trim()) {
      toast.error("Cancellation reason is required");
      return;
    }
    setBusy(true);
    try {
      await feeNewApi.cancelConcession(idOf(cancelTarget), {
        reason: cancelReason.trim(),
      });
      toast.success("Concession cancelled; dues restored");
      setCancelTarget(null);
      setCancelReason("");
      await list.reload();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <FeeNewCard
      title="Student Concessions"
      description="Grant a one-off discount to one student. The amount is applied to that student's oldest outstanding dues first."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <select
            className={`${feeNewFieldClass} w-auto min-w-[180px]`}
            value={studentFilter}
            onChange={(event) => setStudentFilter(event.target.value)}
          >
            <option value="">All students</option>
            {meta.students.map((student) => (
              <option key={idOf(student)} value={idOf(student)}>
                {studentLabel(student)}
              </option>
            ))}
          </select>
          <select
            className={`${feeNewFieldClass} w-auto`}
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
          >
            <option value="active">Active</option>
            <option value="cancelled">Cancelled</option>
          </select>
          <FeeNewButton variant="primary" onClick={() => openForm(null)}>
            <Plus size={14} /> New Concession
          </FeeNewButton>
        </div>
      }
    >
      <FeeNewTable headers={["Student", "Fee head", "Amount", "Applied", "Reason", "Status", "Date", "Actions"]}>
        {list.rows.map((row) => (
          <tr key={idOf(row)} className="hover:bg-slate-50/60">
            <td className="px-3 py-2.5 font-semibold text-slate-800">
              {studentLabel(findById(meta.students, row.studentId) || row.studentId)}
            </td>
            <td className="px-3 py-2.5">
              {row.headId ? headLabel(meta.heads, row, "Unknown head") : "All heads"}
            </td>
            <td className="px-3 py-2.5">{formatPaise(row.amountPaise)}</td>
            <td className="px-3 py-2.5">{formatPaise(row.appliedPaise)}</td>
            <td className="px-3 py-2.5 max-w-[280px] truncate" title={row.reason}>
              {row.reason || "—"}
            </td>
            <td className="px-3 py-2.5">
              <FeeNewPill tone={row.status === "cancelled" ? "red" : "green"}>
                {row.status || "active"}
              </FeeNewPill>
            </td>
            <td className="px-3 py-2.5 text-slate-500">
              {row.createdAt ? String(row.createdAt).slice(0, 10) : "—"}
            </td>
            <td className="px-3 py-2.5">
              <div className="flex items-center gap-1">
                <FeeNewButton
                  size="sm"
                  title="Edit concession"
                  disabled={row.status === "cancelled"}
                  onClick={() => openForm(row)}
                >
                  <Pencil size={13} />
                </FeeNewButton>
                <FeeNewButton
                  size="sm"
                  variant="danger"
                  title="Cancel concession"
                  disabled={row.status === "cancelled"}
                  onClick={() => {
                    setCancelTarget(row);
                    setCancelReason("");
                  }}
                >
                  <Ban size={13} />
                </FeeNewButton>
              </div>
            </td>
          </tr>
        ))}
      </FeeNewTable>
      <FeeNewState
        loading={list.loading}
        empty={!list.loading && list.rows.length === 0}
        emptyText="No concessions match these filters."
      />
      <FeeNewPager
        page={list.page}
        limit={list.limit}
        total={list.total}
        totalPages={list.totalPages}
        onPage={list.goToPage}
        onLimit={list.changeLimit}
      />

      <FeeNewModal
        open={open}
        title={editing ? "Edit Student Concession" : "New Student Concession"}
        description="Enter the discount amount in rupees. It will be adjusted against this student's pending dues."
        onClose={() => setOpen(false)}
        footer={
          <>
            <FeeNewButton onClick={() => setOpen(false)}>Cancel</FeeNewButton>
            <FeeNewButton
              type="submit"
              variant="primary"
              disabled={busy}
              form="fee-new-concession-form"
            >
              {busy ? "Saving…" : editing ? "Update Concession" : "Apply Concession"}
            </FeeNewButton>
          </>
        }
      >
        {form && (
          <form id="fee-new-concession-form" onSubmit={submit} className="space-y-3">
            <div className="grid sm:grid-cols-2 gap-3">
              <FeeNewField label="Student" required>
                <select
                  className={feeNewFieldClass}
                  value={form.studentId}
                  disabled={Boolean(editing)}
                  onChange={(event) => setForm({ ...form, studentId: event.target.value })}
                >
                  <option value="">Select student</option>
                  {meta.students.map((student) => (
                    <option key={idOf(student)} value={idOf(student)}>
                      {studentLabel(student)}
                    </option>
                  ))}
                </select>
              </FeeNewField>
              <FeeNewField label="Fee head" hint="Optional — leave blank to apply across all dues">
                <select
                  className={feeNewFieldClass}
                  value={form.headId}
                  onChange={(event) => setForm({ ...form, headId: event.target.value })}
                >
                  <option value="">All heads</option>
                  {meta.heads.map((head) => (
                    <option key={idOf(head)} value={idOf(head)}>
                      {head.name}
                    </option>
                  ))}
                </select>
              </FeeNewField>
              <FeeNewField label="Discount amount (₹)" required>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  className={feeNewFieldClass}
                  value={form.amountRupees}
                  onChange={(event) => setForm({ ...form, amountRupees: event.target.value })}
                />
              </FeeNewField>
            </div>
            <FeeNewField label="Reason" required>
              <textarea
                rows={2}
                className={feeNewFieldClass}
                value={form.reason}
                onChange={(event) => setForm({ ...form, reason: event.target.value })}
                placeholder="e.g. Approved fee concession for this student"
              />
            </FeeNewField>
          </form>
        )}
      </FeeNewModal>

      <FeeNewModal
        open={Boolean(cancelTarget)}
        title="Cancel concession"
        description="The applied discount will be removed and the student's dues will be restored."
        onClose={() => setCancelTarget(null)}
        width="max-w-md"
        footer={
          <>
            <FeeNewButton onClick={() => setCancelTarget(null)}>Keep active</FeeNewButton>
            <FeeNewButton variant="danger" disabled={busy} onClick={cancel}>
              {busy ? "Cancelling…" : "Cancel concession"}
            </FeeNewButton>
          </>
        }
      >
        <FeeNewField label="Cancellation reason" required>
          <textarea
            rows={2}
            className={feeNewFieldClass}
            value={cancelReason}
            onChange={(event) => setCancelReason(event.target.value)}
          />
        </FeeNewField>
      </FeeNewModal>
    </FeeNewCard>
  );
}

function LedgerScreen({ meta }) {
  const [studentId, setStudentId] = useState("");
  const loader = useCallback(
    () => (studentId ? feeNewApi.getLedger(studentId) : Promise.resolve({ data: [] })),
    [studentId],
  );
  const { rows, loading, reload } = useFeeNewList(loader);
  const totalDebit = rows.reduce((sum, row) => sum + Number(row.debitPaise || 0), 0);
  const totalCredit = rows.reduce((sum, row) => sum + Number(row.creditPaise || 0), 0);

  return (
    <FeeNewCard
      title="Student Ledger"
      description="Chronological account activity across dues, collections and refunds."
      actions={
        <div className="flex items-center gap-2">
          <select className={`${feeNewFieldClass} w-auto min-w-[220px]`} value={studentId} onChange={(event) => setStudentId(event.target.value)}>
            <option value="">Select student</option>
            {meta.students.map((student) => (
              <option key={idOf(student)} value={idOf(student)}>{studentLabel(student)}</option>
            ))}
          </select>
          <FeeNewButton size="sm" disabled={!studentId} onClick={reload}><Search size={13} /> Load</FeeNewButton>
        </div>
      }
    >
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-4">
        <FeeNewStatLite label="Entries" value={rows.length} />
        <FeeNewStatLite label="Debit (fees)" value={formatPaise(totalDebit)} />
        <FeeNewStatLite label="Credit (payments)" value={formatPaise(totalCredit)} />
      </div>
      <FeeNewTable headers={["Date", "Particulars", "Debit", "Credit", "Balance", "Reference"]}>
        {rows.map((row, index) => (
          <tr key={idOf(row) || index} className="hover:bg-slate-50/60">
            <td className="px-3 py-2.5">{row.date || row.createdAt ? String(row.date || row.createdAt).slice(0, 10) : "—"}</td>
            <td className="px-3 py-2.5">{row.particulars || row.description || row.narration || row.type || "—"}</td>
            <td className="px-3 py-2.5">{row.debitPaise ? formatPaise(row.debitPaise) : "—"}</td>
            <td className="px-3 py-2.5">{row.creditPaise ? formatPaise(row.creditPaise) : "—"}</td>
            <td className="px-3 py-2.5 font-semibold">{displayAmount(row, ["balancePaise", "runningBalancePaise"], ["balance"])}</td>
            <td className="px-3 py-2.5 text-slate-500">{row.referenceNo || row.receiptNo || row.voucherNo || "—"}</td>
          </tr>
        ))}
      </FeeNewTable>
      <FeeNewState loading={loading} empty={!loading && rows.length === 0} emptyText={studentId ? "No ledger entries for this student." : "Select a student to view the ledger."} />
    </FeeNewCard>
  );
}

function FeeNewStatLite({ label, value }) {
  return (
    <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
      <div className="text-[10px] font-semibold uppercase text-slate-500">{label}</div>
      <div className="text-sm font-bold text-slate-900 mt-0.5">{value}</div>
    </div>
  );
}

export default function FeeNewStudentFees({ screen, meta, session }) {
  switch (screen) {
    case "dues":
      return <DuesScreen meta={meta} session={session} />;
    case "concessions":
      return <ConcessionsScreen meta={meta} />;
    case "ledger":
      return <LedgerScreen meta={meta} />;
    case "assignments":
    default:
      return <AssignmentsScreen meta={meta} session={session} />;
  }
}
