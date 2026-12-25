import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "react-toastify";
import { AlertTriangle, RefreshCw, UserCog, Users, Wand2 } from "lucide-react";
import { feeNewApi } from "../lib/feeNewApi";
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
import { formatPaise, idOf, studentLabel } from "../lib/feeNewUtils";

const FALLBACK_GROUP_TYPES = [
  {
    code: "DAY_SCHOLAR",
    label: "Day Scholar",
    description: "Hostel: No · Day Boarding: No · Transport: No",
  },
  {
    code: "DAY_SCHOLAR_TRANSPORT",
    label: "Day Scholar with Transport",
    description: "Hostel: No · Day Boarding: No · Transport: Yes",
  },
  {
    code: "RESIDENTIAL",
    label: "Residential",
    description: "Hostel: Yes · Day Boarding: No",
  },
  {
    code: "DAY_BOARDING",
    label: "Day Boarding",
    description: "Hostel: No · Day Boarding: Yes · Transport: No",
  },
  {
    code: "DAY_BOARDING_TRANSPORT",
    label: "Day Boarding with Transport",
    description: "Hostel: No · Day Boarding: Yes · Transport: Yes",
  },
];

const ASSIGNMENT_TONE = {
  assigned: "green",
  needs_review: "amber",
  unassigned: "slate",
  error: "red",
};

const FEE_TONE = {
  generated: "green",
  needs_mapping: "amber",
  failed: "red",
  not_started: "slate",
};

const FEE_LABELS = {
  generated: "Dues generated",
  needs_mapping: "Needs fee mapping",
  failed: "Fee mapping failed",
  not_started: "Not started",
};

const statusLabel = (value) =>
  String(value || "")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());

function preferenceSummary(student = {}) {
  const parts = [];
  if (student.hostelOpted) parts.push("Hostel");
  if (student.dayBoardingOpted) parts.push("Day boarding");
  if (student.transportOpted || student.transport) parts.push("Transport");
  return parts.length ? parts.join(" · ") : "Day scholar";
}

function dateLabel(value) {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "—";
  return parsed.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function groupTypeLabel(types, code) {
  if (!code) return "—";
  return (
    types.find((item) => item.code === code)?.label ||
    String(code).replace(/_/g, " ")
  );
}

function classLabel(classes, classId) {
  const row = classes.find((item) => idOf(item) === idOf(classId));
  return row?.name || row?.className || "—";
}

export default function FeeNewStudentGroups({ meta = {}, session, refreshMeta }) {
  const year = session || "";
  const classes = Array.isArray(meta.classes) ? meta.classes : [];
  const groupTypes =
    Array.isArray(meta.studentGroupTypes) && meta.studentGroupTypes.length
      ? meta.studentGroupTypes
      : FALLBACK_GROUP_TYPES;

  const [groups, setGroups] = useState([]);
  const [loadingGroups, setLoadingGroups] = useState(false);
  // Once the user edits the automation switches, background meta refreshes must
  // not silently revert the checkboxes to the saved configuration.
  const settingsTouchedRef = useRef(false);
  const [settings, setSettings] = useState({
    enabledGroupTypes: FALLBACK_GROUP_TYPES.map((item) => item.code),
    autoAssign: true,
    autoApplyFeeMapping: true,
  });
  const [savingSettings, setSavingSettings] = useState(false);
  const [generating, setGenerating] = useState(false);

  const [students, setStudents] = useState([]);
  const [studentsMeta, setStudentsMeta] = useState({
    page: 1,
    limit: 25,
    total: 0,
    totalPages: 1,
  });
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [classFilter, setClassFilter] = useState("");
  const [assignmentFilter, setAssignmentFilter] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [bulkBusy, setBulkBusy] = useState(false);

  const [editing, setEditing] = useState(null);
  const [editForm, setEditForm] = useState(null);
  const [savingStudent, setSavingStudent] = useState(false);

  const [reconciliation, setReconciliation] = useState(null);
  const [reconcileBusy, setReconcileBusy] = useState(false);
  const [reconcileOpen, setReconcileOpen] = useState(false);

  const loadGroups = useCallback(async () => {
    setLoadingGroups(true);
    try {
      const body = await feeNewApi.listStudentGroups({
        academicYear: year,
      });
      setGroups(Array.isArray(body?.data) ? body.data : []);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setLoadingGroups(false);
    }
  }, [year]);

  const loadSettings = useCallback(async () => {
    try {
      const body = await feeNewApi.getStudentGroupSettings();
      if (body?.data && !settingsTouchedRef.current) {
        setSettings((current) => ({
          ...current,
          ...body.data,
          enabledGroupTypes:
            body.data.enabledGroupTypes?.length
              ? body.data.enabledGroupTypes
              : current.enabledGroupTypes,
        }));
      }
    } catch (error) {
      toast.error(error.message);
    }
  }, []);

  const loadStudents = useCallback(async () => {
    setLoadingStudents(true);
    try {
      const body = await feeNewApi.listStudentGroupStudents({
        academicYear: year,
        page: studentsMeta.page,
        limit: studentsMeta.limit,
        classId: classFilter || undefined,
        assignmentStatus: assignmentFilter || undefined,
        search: search || undefined,
      });
      setStudents(Array.isArray(body?.data) ? body.data : []);
      setStudentsMeta((current) => ({
        ...current,
        page: Number(body?.page || current.page || 1),
        limit: Number(body?.limit || current.limit || 25),
        total: Number(body?.total || 0),
        totalPages: Number(body?.totalPages || 1),
      }));
    } catch (error) {
      toast.error(error.message);
    } finally {
      setLoadingStudents(false);
    }
  }, [
    assignmentFilter,
    classFilter,
    search,
    studentsMeta.limit,
    studentsMeta.page,
    year,
  ]);

  useEffect(() => {
    loadGroups();
  }, [loadGroups]);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  useEffect(() => {
    if (settingsTouchedRef.current) return;
    setSettings((current) => ({
      ...current,
      ...(meta.studentGroupSettings || {}),
      enabledGroupTypes:
        meta.studentGroupSettings?.enabledGroupTypes?.length
          ? meta.studentGroupSettings.enabledGroupTypes
          : current.enabledGroupTypes,
    }));
  }, [meta.studentGroupSettings]);

  useEffect(() => {
    loadStudents();
  }, [loadStudents]);

  const groupsForStudents = useMemo(() => {
    const byClass = new Map();
    groups.forEach((group) => {
      const key = idOf(group.classId);
      if (!byClass.has(key)) byClass.set(key, []);
      byClass.get(key).push(group);
    });
    return byClass;
  }, [groups]);

  // The Groups table follows the checked categories so it always matches the
  // automation that Generate will actually run.
  const visibleGroups = useMemo(() => {
    const enabled = new Set(settings.enabledGroupTypes || []);
    if (!enabled.size) return groups;
    return groups.filter((group) => enabled.has(group.groupType));
  }, [groups, settings.enabledGroupTypes]);

  const toggleGroupType = (code) => {
    settingsTouchedRef.current = true;
    setSettings((current) => {
      const enabled = current.enabledGroupTypes || [];
      return {
        ...current,
        enabledGroupTypes: enabled.includes(code)
          ? enabled.filter((item) => item !== code)
          : [...enabled, code],
      };
    });
  };

  const saveSettings = async () => {
    if (!settings.enabledGroupTypes?.length) {
      toast.error("Choose at least one student group category");
      return;
    }
    setSavingSettings(true);
    try {
      const body = await feeNewApi.updateStudentGroupSettings({
        enabledGroupTypes: settings.enabledGroupTypes,
        autoAssign: settings.autoAssign,
        autoApplyFeeMapping: settings.autoApplyFeeMapping,
      });
      if (body?.data) setSettings((current) => ({ ...current, ...body.data }));
      settingsTouchedRef.current = false;
      toast.success(body?.message || "Student group settings saved");
      await refreshMeta?.();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setSavingSettings(false);
    }
  };

  const generateGroups = async () => {
    const selectedTypes = settings.enabledGroupTypes || [];
    if (selectedTypes.length === 0) {
      toast.error("Select at least one student group category");
      return;
    }
    setGenerating(true);
    try {
      const body = await feeNewApi.generateStudentGroups({
        academicYear: year,
        groupTypes: selectedTypes,
      });
      toast.success(body?.message || "Student groups generated");
      await loadGroups();
      await loadStudents();
      await refreshMeta?.();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setGenerating(false);
    }
  };

  const bulkAssign = async () => {
    setBulkBusy(true);
    try {
      const body = await feeNewApi.bulkAssignStudentGroups({
        academicYear: year,
        onlyPending: true,
        classId: classFilter || undefined,
      });
      toast.success(body?.message || "Pending students assigned");
      await loadStudents();
      await loadGroups();
      await refreshMeta?.();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBulkBusy(false);
    }
  };

  const previewReconciliation = async () => {
    setReconcileBusy(true);
    try {
      const body = await feeNewApi.reconcileStudentGroups({
        academicYear: year,
        preview: true,
        classId: classFilter || undefined,
      });
      setReconciliation(body?.data || null);
      setReconcileOpen(true);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setReconcileBusy(false);
    }
  };

  const applyReconciliation = async () => {
    setReconcileBusy(true);
    try {
      const body = await feeNewApi.reconcileStudentGroups({
        academicYear: year,
        preview: false,
        classId: classFilter || undefined,
      });
      toast.success(body?.message || "Reconciliation applied");
      setReconcileOpen(false);
      setReconciliation(null);
      await loadStudents();
      await loadGroups();
      await refreshMeta?.();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setReconcileBusy(false);
    }
  };

  const openEditor = (student) => {
    setEditing(student);
    setEditForm({
      hostelOpted: Boolean(student.hostelOpted),
      dayBoardingOpted: Boolean(student.dayBoardingOpted),
      transportOpted: Boolean(student.transportOpted || student.transport),
      groupId: "",
      effectiveDate: new Date().toISOString().slice(0, 10),
      reason: "",
    });
  };

  const closeEditor = () => {
    setEditing(null);
    setEditForm(null);
  };

  const saveStudent = async () => {
    if (!editing || !editForm) return;
    if (editForm.hostelOpted && editForm.dayBoardingOpted) {
      toast.error("Hostel and Day Boarding cannot both be selected");
      return;
    }
    const classId = idOf(editing.classId);
    const classGroups = groupsForStudents.get(classId) || [];
    if (!classGroups.length) {
      toast.error("Generate student groups for this class first");
      return;
    }
    setSavingStudent(true);
    try {
      const body = await feeNewApi.updateStudentPreferences(editing._id, {
        hostelOpted: editForm.hostelOpted,
        dayBoardingOpted: editForm.dayBoardingOpted,
        transportOpted: editForm.transportOpted,
        groupId: editForm.groupId || undefined,
        effectiveDate: editForm.effectiveDate || undefined,
        reason: editForm.reason || "Updated from Student Groups",
        source: editForm.groupId ? "Admin Override" : "Student Profile",
        academicYear: year,
      });
      toast.success(
        body?.data?.assignment?.status === "assigned"
          ? "Student group updated and fees synced"
          : body?.message || "Student preferences saved",
      );
      closeEditor();
      await loadStudents();
      await loadGroups();
      await refreshMeta?.();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setSavingStudent(false);
    }
  };

  const editClassGroups = useMemo(() => {
    if (!editing) return [];
    return groupsForStudents.get(idOf(editing.classId)) || [];
  }, [editing, groupsForStudents]);

  const mismatchRows = Array.isArray(reconciliation?.mismatches)
    ? reconciliation.mismatches
    : [];

  return (
    <div className="space-y-4">
      <FeeNewCard
        title="Student group automation"
        description="Class-wise groups are generated from the five standard categories. Saving preferences re-evaluates the group, applies the best published fee mapping and generates dues automatically."
        actions={
          <>
            <FeeNewButton size="sm" onClick={loadGroups}>
              <RefreshCw size={13} /> Refresh
            </FeeNewButton>
            <FeeNewButton
              size="sm"
              variant="primary"
              disabled={generating}
              onClick={generateGroups}
            >
              <Wand2 size={13} /> {generating ? "Generating…" : "Generate groups"}
            </FeeNewButton>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <div className="text-[11px] font-semibold text-slate-600 mb-2">
              Enabled categories
            </div>
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {groupTypes.map((type) => {
                const checked = (settings.enabledGroupTypes || []).includes(
                  type.code,
                );
                return (
                  <label
                    key={type.code}
                    className={`flex cursor-pointer items-start gap-2 rounded-xl border p-3 transition ${
                      checked
                        ? "border-[#4834b8] bg-indigo-50/60"
                        : "border-slate-200 bg-white hover:bg-slate-50"
                    }`}
                  >
                    <input
                      type="checkbox"
                      className="mt-0.5 accent-[#4834b8]"
                      checked={checked}
                      onChange={() => toggleGroupType(type.code)}
                    />
                    <span className="min-w-0">
                      <span className="block text-[11px] font-semibold text-slate-800">
                        {type.label}
                      </span>
                      <span className="block text-[10px] text-slate-500">
                        {type.description}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600">
              <input
                type="checkbox"
                className="accent-[#4834b8]"
                checked={Boolean(settings.autoAssign)}
                onChange={(event) => {
                  settingsTouchedRef.current = true;
                  setSettings((current) => ({
                    ...current,
                    autoAssign: event.target.checked,
                  }));
                }}
              />
              Auto-assign on admission / profile change
            </label>
            <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600">
              <input
                type="checkbox"
                className="accent-[#4834b8]"
                checked={Boolean(settings.autoApplyFeeMapping)}
                onChange={(event) => {
                  settingsTouchedRef.current = true;
                  setSettings((current) => ({
                    ...current,
                    autoApplyFeeMapping: event.target.checked,
                  }));
                }}
              />
              Auto-apply fee mapping and generate dues
            </label>
            <FeeNewButton
              size="sm"
              disabled={savingSettings}
              onClick={saveSettings}
            >
              {savingSettings ? "Saving…" : "Save automation settings"}
            </FeeNewButton>
          </div>
        </div>
      </FeeNewCard>

      <FeeNewCard
        title={`Groups${year ? ` · ${year}` : ""}`}
        description="One group per class and category. Generate creates only the missing groups for the categories checked above; this list shows only those categories."
        actions={
          <FeeNewPill tone={visibleGroups.length ? "green" : "slate"}>
            {visibleGroups.length} group{visibleGroups.length === 1 ? "" : "s"}
          </FeeNewPill>
        }
      >
        <FeeNewState
          loading={loadingGroups}
          empty={!loadingGroups && visibleGroups.length === 0}
          emptyText={
            groups.length === 0
              ? "No student groups yet. Click Generate groups to create them."
              : "No groups for the checked categories. Tick a category above to see its groups."
          }
        />
        {visibleGroups.length > 0 && (
          <FeeNewTable
            headers={["Group", "Class", "Category", "Students", "Automated fee"]}
            minWidth="min-w-[680px]"
          >
            {visibleGroups.map((group) => (
              <tr key={idOf(group)} className="text-slate-700">
                <td className="px-3 py-2.5 font-semibold text-slate-800">
                  {group.name}
                </td>
                <td className="px-3 py-2.5">
                  {group.className ||
                    classLabel(classes, group.classId) ||
                    "—"}
                </td>
                <td className="px-3 py-2.5">
                  {groupTypeLabel(groupTypes, group.groupType)}
                </td>
                <td className="px-3 py-2.5">
                  {Number(group.studentCount || 0)}
                  <span className="text-[10px] text-slate-400">
                    {" "}
                    / {Number(group.membershipCount || 0)} active
                  </span>
                </td>
                <td className="px-3 py-2.5">
                  <FeeNewPill tone={group.status === "Active" ? "green" : "slate"}>
                    {group.status || "Active"}
                  </FeeNewPill>
                </td>
              </tr>
            ))}
          </FeeNewTable>
        )}
      </FeeNewCard>

      <FeeNewCard
        title="Student group assignment"
        description="Search, review preferences and assign students. Paid/posted dues are never overwritten; fee history is preserved."
        actions={
          <>
            <FeeNewButton
              size="sm"
              onClick={previewReconciliation}
              disabled={reconcileBusy}
            >
              <AlertTriangle size={13} />
              {reconcileBusy ? "Checking…" : "Reconcile"}
            </FeeNewButton>
            <FeeNewButton
              size="sm"
              variant="primary"
              disabled={bulkBusy}
              onClick={bulkAssign}
            >
              <Users size={13} />
              {bulkBusy ? "Assigning…" : "Assign pending"}
            </FeeNewButton>
          </>
        }
      >
        <div className="mb-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <FeeNewField label="Class">
            <select
              className={feeNewFieldClass}
              value={classFilter}
              onChange={(event) => {
                setClassFilter(event.target.value);
                setStudentsMeta((current) => ({ ...current, page: 1 }));
              }}
            >
              <option value="">All classes</option>
              {classes.map((item) => (
                <option key={idOf(item)} value={idOf(item)}>
                  {item.name || item.className}
                </option>
              ))}
            </select>
          </FeeNewField>
          <FeeNewField label="Assignment status">
            <select
              className={feeNewFieldClass}
              value={assignmentFilter}
              onChange={(event) => {
                setAssignmentFilter(event.target.value);
                setStudentsMeta((current) => ({ ...current, page: 1 }));
              }}
            >
              <option value="">All students</option>
              <option value="unassigned">Unassigned</option>
              <option value="assigned">Assigned</option>
              <option value="needs_review">Needs review</option>
              <option value="error">Error</option>
            </select>
          </FeeNewField>
          <form
            className="sm:col-span-2"
            onSubmit={(event) => {
              event.preventDefault();
              setSearch(searchInput.trim());
              setStudentsMeta((current) => ({ ...current, page: 1 }));
            }}
          >
            <FeeNewField label="Search student">
              <div className="flex items-center gap-2">
                <input
                  className={feeNewFieldClass}
                  value={searchInput}
                  onChange={(event) => setSearchInput(event.target.value)}
                  placeholder="Name, admission number, parent…"
                />
                <FeeNewButton size="sm" type="submit">
                  Search
                </FeeNewButton>
                {search && (
                  <FeeNewButton
                    size="sm"
                    onClick={() => {
                      setSearchInput("");
                      setSearch("");
                      setStudentsMeta((current) => ({ ...current, page: 1 }));
                    }}
                  >
                    Clear
                  </FeeNewButton>
                )}
              </div>
            </FeeNewField>
          </form>
        </div>

        <FeeNewState
          loading={loadingStudents}
          empty={!loadingStudents && students.length === 0}
          emptyText="No students match these filters."
        />

        {students.length > 0 && (
          <>
            <FeeNewTable
              headers={[
                "Student",
                "Class",
                "Preferences",
                "Current group",
                "Assignment",
                "Fee",
                "Dues",
                "",
              ]}
              minWidth="min-w-[1080px]"
            >
              {students.map((student) => (
                <tr key={idOf(student)} className="text-slate-700">
                  <td className="px-3 py-2.5">
                    <div className="font-semibold text-slate-800">
                      {studentLabel(student)}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {student.studentId || ""}
                      {student.fatherName ? ` · ${student.fatherName}` : ""}
                    </div>
                  </td>
                  <td className="px-3 py-2.5">
                    {student.className || classLabel(classes, student.classId)}
                  </td>
                  <td className="px-3 py-2.5 text-[11px]">
                    {preferenceSummary(student)}
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="text-[11px] font-semibold text-slate-700">
                      {student.groupTypeLabel ||
                        groupTypeLabel(groupTypes, student.studentGroupType)}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      Expected: {student.expectedGroupTypeLabel || "—"}
                    </div>
                  </td>
                  <td className="px-3 py-2.5">
                    <FeeNewPill
                      tone={
                        ASSIGNMENT_TONE[student.groupAssignmentStatus] || "slate"
                      }
                    >
                      {statusLabel(student.groupAssignmentStatus || "unassigned")}
                    </FeeNewPill>
                    {student.groupEffectiveFrom && (
                      <div className="mt-1 text-[10px] text-slate-400">
                        {dateLabel(student.groupEffectiveFrom)}
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-2.5">
                    <FeeNewPill
                      tone={FEE_TONE[student.groupFeeStatus] || "slate"}
                    >
                      {FEE_LABELS[student.groupFeeStatus] ||
                        statusLabel(student.groupFeeStatus || "not started")}
                    </FeeNewPill>
                    {student.groupFeeError && (
                      <div className="mt-1 max-w-[220px] text-[10px] text-rose-500">
                        {student.groupFeeError}
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="font-semibold text-slate-800">
                      {formatPaise(student.duePaise || 0)}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {Number(student.dueCount || 0)} open due
                      {Number(student.dueCount || 0) === 1 ? "" : "s"}
                    </div>
                  </td>
                  <td className="px-3 py-2.5">
                    <FeeNewButton size="sm" onClick={() => openEditor(student)}>
                      <UserCog size={13} /> Manage
                    </FeeNewButton>
                  </td>
                </tr>
              ))}
            </FeeNewTable>
            <FeeNewPager
              page={studentsMeta.page}
              totalPages={studentsMeta.totalPages}
              total={studentsMeta.total}
              limit={studentsMeta.limit}
              onPage={(page) =>
                setStudentsMeta((current) => ({ ...current, page }))
              }
              onLimit={(limit) =>
                setStudentsMeta((current) => ({
                  ...current,
                  page: 1,
                  limit,
                }))
              }
            />
          </>
        )}
      </FeeNewCard>

      <FeeNewModal
        open={Boolean(editing && editForm)}
        title="Manage student group"
        description={
          editing
            ? `${studentLabel(editing)} · ${editing.className || classLabel(classes, editing.classId)}`
            : undefined
        }
        onClose={closeEditor}
        footer={
          <>
            <FeeNewButton onClick={closeEditor}>Cancel</FeeNewButton>
            <FeeNewButton
              variant="primary"
              disabled={savingStudent}
              onClick={saveStudent}
            >
              {savingStudent ? "Saving…" : "Save and sync fees"}
            </FeeNewButton>
          </>
        }
      >
        {editForm && (
          <div className="space-y-4">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="mb-2 text-[11px] font-semibold text-slate-600">
                Service preferences
              </div>
              <div className="space-y-2">
                <label className="flex items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    className="accent-[#4834b8]"
                    checked={editForm.hostelOpted}
                    onChange={(event) =>
                      setEditForm((current) => ({
                        ...current,
                        hostelOpted: event.target.checked,
                        dayBoardingOpted: event.target.checked
                          ? false
                          : current.dayBoardingOpted,
                      }))
                    }
                  />
                  Hostel / Residential
                </label>
                <label className="flex items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    className="accent-[#4834b8]"
                    checked={editForm.dayBoardingOpted}
                    onChange={(event) =>
                      setEditForm((current) => ({
                        ...current,
                        dayBoardingOpted: event.target.checked,
                        hostelOpted: event.target.checked
                          ? false
                          : current.hostelOpted,
                      }))
                    }
                  />
                  Day Boarding
                </label>
                <label className="flex items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    className="accent-[#4834b8]"
                    checked={editForm.transportOpted}
                    onChange={(event) =>
                      setEditForm((current) => ({
                        ...current,
                        transportOpted: event.target.checked,
                      }))
                    }
                  />
                  Transport
                </label>
              </div>
              <p className="mt-2 text-[10px] text-slate-500">
                These choices resolve to the standard group category
                automatically. Hostel and Day Boarding cannot both be selected.
              </p>
            </div>

            <FeeNewField
              label="Override group (optional)"
              hint="Only groups for this student's class and academic year are listed. Leave blank to use the preference-derived category."
            >
              <select
                className={feeNewFieldClass}
                value={editForm.groupId}
                onChange={(event) =>
                  setEditForm((current) => ({
                    ...current,
                    groupId: event.target.value,
                  }))
                }
              >
                <option value="">Use preference-derived group</option>
                {editClassGroups.map((group) => (
                  <option key={idOf(group)} value={idOf(group)}>
                    {group.name} · {groupTypeLabel(groupTypes, group.groupType)}
                  </option>
                ))}
              </select>
            </FeeNewField>

            <div className="grid gap-3 sm:grid-cols-2">
              <FeeNewField label="Effective from">
                <input
                  type="date"
                  className={feeNewFieldClass}
                  value={editForm.effectiveDate}
                  onChange={(event) =>
                    setEditForm((current) => ({
                      ...current,
                      effectiveDate: event.target.value,
                    }))
                  }
                />
              </FeeNewField>
              <FeeNewField label="Reason">
                <input
                  className={feeNewFieldClass}
                  value={editForm.reason}
                  onChange={(event) =>
                    setEditForm((current) => ({
                      ...current,
                      reason: event.target.value,
                    }))
                  }
                  placeholder="e.g. Parent opted for transport"
                />
              </FeeNewField>
            </div>
          </div>
        )}
      </FeeNewModal>

      <FeeNewModal
        open={reconcileOpen}
        title="Group reconciliation"
        description={
          reconciliation
            ? `${reconciliation.total || 0} student(s) checked · ${reconciliation.mismatchCount || 0} mismatch(es)`
            : undefined
        }
        onClose={() => {
          setReconcileOpen(false);
          setReconciliation(null);
        }}
        width="max-w-4xl"
        footer={
          <>
            <FeeNewButton
              onClick={() => {
                setReconcileOpen(false);
                setReconciliation(null);
              }}
            >
              Close
            </FeeNewButton>
            <FeeNewButton
              variant="primary"
              disabled={reconcileBusy || mismatchRows.length === 0}
              onClick={applyReconciliation}
            >
              {reconcileBusy ? "Applying…" : "Apply reconciliation"}
            </FeeNewButton>
          </>
        }
      >
        {reconciliation && (
          <div className="space-y-3">
            <p className="text-xs text-slate-600">
              Applying reconciliation re-evaluates these students and applies
              the published fee mapping. Existing paid/posted dues are not
              overwritten.
            </p>
            <FeeNewState
              empty={mismatchRows.length === 0}
              emptyText="All students match their current preferences."
            />
            {mismatchRows.length > 0 && (
              <FeeNewTable
                headers={[
                  "Student",
                  "Class",
                  "Current",
                  "Expected",
                  "Issue",
                ]}
                minWidth="min-w-[720px]"
              >
                {mismatchRows.map((row) => (
                  <tr key={row.studentId} className="text-slate-700">
                    <td className="px-3 py-2.5">
                      <div className="font-semibold text-slate-800">
                        {row.name || row.admissionNumber}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {row.admissionNumber || ""}
                      </div>
                    </td>
                    <td className="px-3 py-2.5">{row.className || "—"}</td>
                    <td className="px-3 py-2.5">
                      {row.currentGroupTypeLabel || "Unassigned"}
                    </td>
                    <td className="px-3 py-2.5">
                      {row.expectedGroupTypeLabel || "—"}
                    </td>
                    <td className="px-3 py-2.5 text-[11px] text-rose-500">
                      {row.error || "Group differs from preferences"}
                    </td>
                  </tr>
                ))}
              </FeeNewTable>
            )}
          </div>
        )}
      </FeeNewModal>
    </div>
  );
}
