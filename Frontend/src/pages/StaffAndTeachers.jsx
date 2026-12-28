import { useCallback, useEffect, useMemo, useState } from "react";
import axios from "axios";
import { toast } from "react-toastify";
import { useNavigate } from "react-router-dom";
import * as XLSX from "xlsx";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Briefcase,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  GraduationCap,
  KeyRound,
  Mail,
  PenLine,
  Phone,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserMinus,
  Users,
} from "lucide-react";
import { ConfirmDialog, ModalDialog, isSnapshotDirty, serializeFormSnapshot } from "../components/PopupSystem";
import MessageButton from "../components/MessageButton";
import {
  ALL_ERP_MODULE_IDS,
  ERP_MODULES,
  MODULE_BY_ID,
  buildDummyStaffFormValues,
  buildRoleGroups,
  generateDefaultUsername,
  generateNextStaffCode,
  getDefaultRoleIdForCategory,
  getRolePresetById,
  getRolePresetsForCategory,
  mergeRolePresets,
  moduleIdsFromPermissions,
  permissionKeysForModuleIds,
  resolveModuleAccessForRole,
  summarizeRoleAccessDiff,
} from "../constants/staffForm.js";
import { expandSubmoduleIds } from "../utils/submodulePermissions.js";
import { getApiErrorMessage } from "../utils/apiError.js";
import { getTodayDateInputValue, validateStaffDob } from "../utils/dobValidation.js";

const API = import.meta.env.VITE_API_URL;
const TODAY_DATE_INPUT = getTodayDateInputValue();

const STEPS = [
  { step: 1, title: "Personal & Contact", pct: 20 },
  { step: 2, title: "Qualification & Status", pct: 40 },
  { step: 3, title: "Designation & Payroll", pct: 60 },
  { step: 4, title: "Role & Module Access", pct: 80 },
  { step: 5, title: "Review & Submit", pct: 100 },
];

const SHIFT_OPTIONS = [
  "Full Day (08:00 AM - 04:00 PM)",
  "Morning (08:00 AM - 02:30 PM)",
  "Hostel / Rotational Shift",
  "Transport / Split Shift",
];

const toDateInput = (value) => {
  if (!value) return "";
  return String(value).slice(0, 10);
};

const normalizeIds = (value = []) =>
  (Array.isArray(value) ? value : []).map((item) =>
    typeof item === "object" ? item?._id || item?.id : item,
  ).filter(Boolean);

const formatRoleLabel = (value) => {
  if (!value) return "";
  return String(value)
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
};

const isTeacherRecord = (member) =>
  Boolean(
    member &&
      (member.model === "Teacher" ||
        member.personType === "Teaching" ||
        (!member.model && member.staffRole === "teacher")),
  );

/** PAN (AAAAA9999A) and Aadhaar (12 digits) are the required government IDs. */
const getPanError = (value) => {
  const compact = String(value || "").replace(/[\s-]/g, "").toUpperCase();
  if (!compact) return "Please enter PAN number.";
  if (!/^[A-Z]{5}\d{4}[A-Z]$/.test(compact))
    return "PAN must be 10 characters (e.g. ABCDE1234F).";
  return "";
};

const getAadhaarError = (value) => {
  const digits = String(value || "").replace(/[\s-]/g, "");
  if (!digits) return "Please enter Aadhaar number.";
  if (!/^\d+$/.test(digits)) return "Aadhaar number must contain only digits.";
  if (digits.length !== 12) return "Aadhaar number must be exactly 12 digits.";
  return "";
};

const STAFF_EXPORT_COLUMNS = [
  ["Staff Code", (m) => m.code],
  ["Full Name", (m) => m.name],
  ["Category", (m) => m.category],
  ["Role", (m) => m.roleLabel],
  ["Designation / Subject", (m) => m.designation],
  ["Email", (m) => m.email],
  ["Mobile", (m) => m.mobile],
  ["Gender", (m) => m.gender],
  ["DOB", (m) => m.dob],
  ["Qualification", (m) => m.qualification],
  ["Experience (yrs)", (m) => m.experienceYears],
  ["PAN", (m) => m.panNumber],
  ["Aadhaar", (m) => m.aadhaarNumber],
  ["Employment Type", (m) => m.employmentType],
  ["Monthly Salary", (m) => m.monthlySalary],
  ["Joining Date", (m) => m.joined],
  ["Status", (m) => m.status],
  ["Duty Area", (m) => m.dutyArea],
  ["Shift", (m) => m.shiftTiming],
];

const roleValueFor = (member, category) => {
  if (category === "Teaching") {
    const designation = String(member?.designation || "");
    if (/principal|vice/i.test(designation)) return "principal_vice_principal";
    if (/coordinator|\bhod\b/i.test(designation)) return "academic_coordinator";
    if (/pti|sports|physical/i.test(designation)) return "sports_activity_coach";
    if (/subject/i.test(designation)) return "subject_teacher";
    return "teacher";
  }

  const role = String(member?.staffRole || "");
  const byStaffRole = {
    principal: "principal_vice_principal",
    administrator: "erp_admin",
    librarian: "librarian",
    accountant: "accountant",
    receptionist: "office_assistant",
    counselor: "admission_counselor",
    hostel_warden: "hostel_warden",
    driver: "driver",
  };
  return byStaffRole[role] || "support_staff";
};

const scopeFor = (member) => {
  const lines = [];
  if (isTeacherRecord(member)) {
    const classes = normalizeIds(member?.assignedClasses);
    const subjects = normalizeIds(member?.subjects);
    if (classes.length) lines.push(`${classes.length} Class${classes.length === 1 ? "" : "es"} Assigned`);
    if (subjects.length) lines.push(`${subjects.length} Subject${subjects.length === 1 ? "" : "s"} Assigned`);
    if (!lines.length) lines.push("Class assignments not mapped yet");
    return lines;
  }

  if (member?.model === "Driver") {
    if (member.busLabel) lines.push(`Bus: ${member.busLabel}`);
    if (member.routeLabel) lines.push(`Route: ${member.routeLabel}`);
  } else {
    if (member?.dutyArea) lines.push(member.dutyArea);
    if (member?.department) lines.push(member.department);
    if (member?.staffRoleCustom) lines.push(member.staffRoleCustom);
  }
  if (!lines.length) lines.push("Work scope not set");
  return lines;
};

const normalizeMember = (raw) => {
  const category =
    isTeacherRecord(raw) || raw?.staffRole === "principal"
      ? "Teaching"
      : "Non-Teaching";
  const permissions = Array.isArray(raw?.permissions) ? raw.permissions : [];
  const roleId = raw?.customRoleId
    ? `school-role:${raw.customRoleId}`
    : roleValueFor(raw, category);
  const preset = getRolePresetById(roleId);
  const code = raw?.staffId || raw?.teacherId || "—";

  return {
    ...raw,
    _id: raw?._id,
    code,
    name: raw?.fullName || raw?.name || "Unnamed member",
    qualification: raw?.qualification || "",
    experienceYears: Number(raw?.experience ?? raw?.experienceYears ?? 0),
    dob: toDateInput(raw?.dob || raw?.dateOfBirth || raw?.birthDate),
    joined: toDateInput(raw?.joiningDate),
    category,
    roleId,
    roleLabel:
      raw?.customRoleName ||
      preset?.title ||
      formatRoleLabel(raw?.staffRole) ||
      "Staff Member",
    designation:
      raw?.designation ||
      (raw?.staffRole === "other" ? raw?.staffRoleCustom : "") ||
      preset?.suggestedDesignation ||
      formatRoleLabel(raw?.staffRole) ||
      "—",
    department: raw?.department || "",
    governmentId: raw?.governmentId || "",
    panNumber: raw?.panNumber || "",
    aadhaarNumber: raw?.aadhaarNumber || "",
    address: raw?.address || "",
    dutyArea: raw?.dutyArea || "",
    shiftTiming: raw?.shiftTiming || "",
    employmentType: raw?.employmentType || "Full-Time",
    monthlySalary: Number(raw?.salary ?? raw?.monthlySalary ?? 0),
    username: raw?.username || "",
    isHostelWarden: Boolean(raw?.isHostelWarden),
    photoUrl: raw?.photo?.url || raw?.photoUrl || "",
    permissions,
    moduleIds: moduleIdsFromPermissions(permissions),
    modules: permissions.length,
    mobile: raw?.phone || "",
    email: raw?.email || "",
    scope: scopeFor(raw),
    scopeTone: category === "Teaching" && scopeFor(raw)[0]?.includes("Assigned") ? "class" : "plain",
    status: raw?.status === "Inactive" ? "Inactive" : "Active",
  };
};

const createFormState = (category, staffCode) => {
  const roleId = getDefaultRoleIdForCategory(category);
  const preset = getRolePresetById(roleId);
  return {
    staffCode,
    category,
    name: "",
    dob: "",
    gender: "Male",
    mobile: "",
    email: "",
    governmentId: "",
    panNumber: "",
    aadhaarNumber: "",
    address: "",
    photo: null,
    photoDataUrl: "",
    photoFileName: "",
    qualification: "",
    experienceYears: "0",
    status: "Active",
    dutyArea: category === "Non-Teaching" ? "Main Admin Office" : "",
    shiftTiming:
      category === "Non-Teaching"
        ? "Full Day (08:00 AM - 04:00 PM)"
        : "Morning (08:00 AM - 02:30 PM)",
    designation: preset?.suggestedDesignation || "",
    joiningDate: new Date().toISOString().slice(0, 10),
    employmentType: "Full-Time",
    monthlySalary: "",
    roleId,
    isHostelWarden: false,
    moduleAccess: resolveModuleAccessForRole(roleId, false),
    username: "",
    password: "",
    subjectIds: [],
  };
};

const formStateFromMember = (member) => {
  const roleId = member.roleId || getDefaultRoleIdForCategory(member.category);
  return {
    staffCode: member.code === "—" ? generateNextStaffCode([member]) : member.code,
    category: member.category,
    name: member.name || "",
    dob: toDateInput(member.dob),
    gender: member.gender || "Male",
    mobile: member.mobile || "",
    email: member.email || "",
    governmentId: member.governmentId || "",
    panNumber: member.panNumber || "",
    aadhaarNumber: member.aadhaarNumber || "",
    address: member.address || "",
    photo: null,
    photoDataUrl: member.photoUrl || "",
    photoFileName: "",
    qualification: member.qualification || "",
    experienceYears: String(member.experienceYears || 0),
    status: member.status || "Active",
    dutyArea: member.dutyArea || (member.category === "Non-Teaching" ? "Main Admin Office" : ""),
    shiftTiming: member.shiftTiming || SHIFT_OPTIONS[0],
    designation: member.designation && member.designation !== "—" ? member.designation : "",
    joiningDate: member.joined || "",
    employmentType: member.employmentType || "Full-Time",
    monthlySalary: String(member.monthlySalary || ""),
    roleId,
    isHostelWarden: Boolean(member.isHostelWarden),
    moduleAccess:
      member.moduleIds?.length > 0
        ? [...member.moduleIds]
        : resolveModuleAccessForRole(roleId, Boolean(member.isHostelWarden)),
    username: member.username || generateDefaultUsername(member.name, member.code),
    password: "",
    subjectIds: normalizeIds(member.subjects),
  };
};

function StatCard({ label, value, note, tone, icon }) {
  const tones = {
    indigo: { text: "text-slate-900", label: "text-slate-500", icon: "bg-indigo-50 text-[#4834b8]" },
    emerald: { text: "text-emerald-700", label: "text-emerald-700", icon: "bg-emerald-50 text-emerald-700" },
    sky: { text: "text-sky-700", label: "text-sky-700", icon: "bg-sky-50 text-sky-700" },
    amber: { text: "text-amber-700", label: "text-amber-700", icon: "bg-amber-50 text-amber-700" },
  };
  const colors = tones[tone];
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex items-center justify-between">
      <div>
        <div className={`text-[11px] font-semibold uppercase tracking-wide ${colors.label}`}>{label}</div>
        <div className={`text-2xl font-bold mt-1 font-mono tabular-nums ${colors.text}`}>{value}</div>
        <div className="text-[11px] text-slate-500 mt-0.5">{note}</div>
      </div>
      <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${colors.icon}`}>{icon}</div>
    </div>
  );
}

function RoleGroupPicker({ groups, value, onChange, expanded, onToggleGroup }) {
  return (
    <div className="rounded-lg border border-slate-300 bg-white overflow-hidden focus-within:border-[#4834b8]">
      <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
        {groups.map((group) => {
          const hasChildren = group.children.length > 0;
          const open = Boolean(expanded[group.key]);
          const selected = value === group.parent.id;
          return (
            <div key={group.key}>
              <div
                className={`flex items-center gap-2 px-3 py-2 transition ${
                  selected ? "bg-indigo-50/70" : "hover:bg-slate-50"
                }`}
              >
                {hasChildren ? (
                  <button
                    type="button"
                    onClick={() => onToggleGroup(group.key)}
                    aria-expanded={open}
                    aria-label={`${open ? "Hide" : "Show"} ${group.children.length} sub-role${
                      group.children.length === 1 ? "" : "s"
                    } under ${group.parent.title}`}
                    className="w-5 h-5 shrink-0 inline-flex items-center justify-center rounded border border-slate-300 text-slate-600 bg-white hover:border-[#4834b8] hover:text-[#4834b8] cursor-pointer"
                  >
                    <Plus className={`w-3 h-3 transition-transform ${open ? "rotate-45" : ""}`} />
                  </button>
                ) : (
                  <span className="w-5 h-5 shrink-0" aria-hidden="true" />
                )}
                <label className="flex-1 min-w-0 flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selected}
                    onChange={() => onChange(group.parent.id)}
                    className="rounded border-slate-300 text-[#4834b8] focus:ring-[#4834b8]"
                  />
                  <span className="truncate text-sm font-semibold text-slate-800">
                    {group.parent.title}
                  </span>
                  {group.parent.isSchoolRole && (
                    <span className="shrink-0 text-[9px] font-bold uppercase tracking-wide text-indigo-700 bg-indigo-100 px-1.5 py-0.5 rounded">
                      School role
                    </span>
                  )}
                </label>
                {hasChildren && (
                  <span className="shrink-0 text-[10px] font-semibold text-slate-500">
                    {group.children.length} sub-role{group.children.length === 1 ? "" : "s"}
                  </span>
                )}
              </div>
              {hasChildren && open && (
                <div className="pl-10 pr-3 pb-2 space-y-1">
                  {group.children.map((child) => {
                    const childSelected = value === child.id;
                    return (
                      <label
                        key={child.id}
                        className={`flex items-center gap-2 px-2 py-1.5 rounded-lg cursor-pointer transition ${
                          childSelected ? "bg-indigo-50/70" : "hover:bg-slate-50"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={childSelected}
                          onChange={() => onChange(child.id)}
                          className="rounded border-slate-300 text-[#4834b8] focus:ring-[#4834b8]"
                        />
                        <span className="truncate text-sm text-slate-700">
                          {child.title}
                        </span>
                        {child.isSchoolRole && (
                          <span className="shrink-0 text-[9px] font-bold uppercase tracking-wide text-indigo-700 bg-indigo-100 px-1.5 py-0.5 rounded">
                            School role
                          </span>
                        )}
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

const StaffAndTeachers = () => {
  const navigate = useNavigate();

  const [staff, setStaff] = useState([]);
  const [schoolRoles, setSchoolRoles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState(false);

  const [categoryFilter, setCategoryFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [roleFilter, setRoleFilter] = useState("ALL");
  const [query, setQuery] = useState("");
  const [modal, setModal] = useState(null);
  const [step, setStep] = useState(1);
  const [formState, setFormState] = useState(() => createFormState("Teaching", "STF-001"));
  const [formSnapshot, setFormSnapshot] = useState(null);
  const [formError, setFormError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [usernameTouched, setUsernameTouched] = useState(false);
  const [subjects, setSubjects] = useState([]);

  const loadStaff = useCallback(async () => {
    try {
      setLoading(true);
      setLoadError("");
      const { data } = await axios.get(`${API}/staff`, { withCredentials: true });
      if (!data?.success) throw new Error(data?.message || "Failed to load staff");
      setStaff((data.data || []).map(normalizeMember));
    } catch (err) {
      const message = getApiErrorMessage(err, "Failed to load staff directory");
      setLoadError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStaff();
  }, [loadStaff]);

  // Subject picker for the teaching form: links teacher -> subjects only.
  // Class/section linkage is managed in Classes & Subjects.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const subRes = await axios.get(`${API}/subjects/all`, {
          withCredentials: true,
        });
        if (cancelled) return;
        setSubjects(subRes.data?.subjects || []);
      } catch {
        // non-blocking: the rest of the staff form still works
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const loadSchoolRoles = useCallback(async () => {
    try {
      const { data } = await axios.get(`${API}/school-staff-roles`, {
        withCredentials: true,
      });
      setSchoolRoles(Array.isArray(data?.data) ? data.data : []);
    } catch {
      // Fall back to built-in presets when roles cannot be loaded.
      setSchoolRoles([]);
    }
  }, []);

  useEffect(() => {
    loadSchoolRoles();
  }, [loadSchoolRoles]);

  const rolePresets = useMemo(
    () => mergeRolePresets(schoolRoles),
    [schoolRoles],
  );
  const rolePresetFor = useCallback(
    (roleId) => getRolePresetById(roleId, rolePresets),
    [rolePresets],
  );
  const resolveRoleAccess = useCallback(
    (roleId, isHostelWarden = false) =>
      resolveModuleAccessForRole(roleId, isHostelWarden, rolePresets),
    [rolePresets],
  );
  const rolesForCategory = useCallback(
    (category) => getRolePresetsForCategory(category, rolePresets),
    [rolePresets],
  );

  const filteredStaff = useMemo(() => {
    const q = query.trim().toLowerCase();
    return staff.filter((member) => {
      if (categoryFilter !== "All" && member.category !== categoryFilter) return false;
      if (statusFilter !== "All" && member.status !== statusFilter) return false;
      if (roleFilter !== "ALL" && member.roleId !== roleFilter) return false;
      if (!q) return true;
      return [member.name, member.code, member.roleLabel, member.designation, member.mobile, member.email]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [staff, categoryFilter, statusFilter, roleFilter, query]);

  const kpi = useMemo(
    () => ({
      total: staff.length,
      teaching: staff.filter((member) => member.category === "Teaching" && member.status === "Active").length,
      nonTeaching: staff.filter((member) => member.category === "Non-Teaching").length,
      inactive: staff.filter((member) => member.status !== "Active").length,
    }),
    [staff],
  );

  const exportStaffExcel = () => {
    try {
      const rows = staff.map((member) =>
        Object.fromEntries(
          STAFF_EXPORT_COLUMNS.map(([label, get]) => [
            label,
            get(member) ?? "",
          ]),
        ),
      );
      const ws = XLSX.utils.json_to_sheet(rows);
      ws["!cols"] = STAFF_EXPORT_COLUMNS.map(([label]) => ({
        wch: Math.max(14, label.length + 2),
      }));
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Staff Directory");
      XLSX.writeFile(
        wb,
        `staff-directory-${new Date().toISOString().slice(0, 10)}.xlsx`,
      );
      toast.success("Staff directory exported to Excel");
    } catch {
      toast.error("Could not export Excel");
    }
  };

  const exportStaffPdf = async () => {
    try {
      const [{ jsPDF }, autoTableModule] = await Promise.all([
        import("jspdf"),
        import("jspdf-autotable"),
      ]);
      const autoTable = autoTableModule.default || autoTableModule.autoTable;
      const doc = new jsPDF({
        orientation: "landscape",
        unit: "pt",
        format: "a4",
      });
      doc.setFontSize(14);
      doc.text("Staff Directory", 40, 40);
      doc.setFontSize(9);
      doc.text(
        `Generated ${new Date().toLocaleString()} - ${staff.length} records`,
        40,
        56,
      );

      const skip = new Set(["Qualification", "Experience (yrs)", "Duty Area", "Shift"]);
      const columns = STAFF_EXPORT_COLUMNS.filter(([label]) => !skip.has(label));
      autoTable(doc, {
        startY: 70,
        head: [columns.map(([label]) => label)],
        body: staff.map((member) =>
          columns.map(([, get]) => String(get(member) ?? "")),
        ),
        styles: { fontSize: 6.5, cellPadding: 2.5, overflow: "linebreak" },
        headStyles: { fillColor: [72, 52, 184], fontSize: 7 },
        margin: { left: 30, right: 30 },
      });
      doc.save(`staff-directory-${new Date().toISOString().slice(0, 10)}.pdf`);
      toast.success("Staff directory exported to PDF");
    } catch {
      toast.error("Could not export PDF");
    }
  };

  const activeRolePreset = rolePresetFor(formState.roleId);
  const availableRoles = useMemo(() => {
    const categoryRoles = rolesForCategory(formState.category);
    // Editing a staff record whose school role belongs to another category
    // should still show that role instead of silently dropping the selection.
    if (
      activeRolePreset &&
      !categoryRoles.some((role) => role.id === activeRolePreset.id)
    ) {
      return [activeRolePreset, ...categoryRoles];
    }
    return categoryRoles;
  }, [activeRolePreset, formState.category, rolesForCategory]);
  const roleGroups = useMemo(() => buildRoleGroups(availableRoles), [availableRoles]);
  const [expandedRoleGroups, setExpandedRoleGroups] = useState({});

  // Open the group that owns the selected role so the current sub-role stays
  // visible while editing an existing staff member.
  useEffect(() => {
    const group = roleGroups.find((item) =>
      item.children.some((child) => child.id === formState.roleId),
    );
    if (!group) return;
    setExpandedRoleGroups((previous) =>
      previous[group.key] ? previous : { ...previous, [group.key]: true },
    );
  }, [roleGroups, formState.roleId]);

  const toggleRoleGroup = (key) =>
    setExpandedRoleGroups((previous) => ({
      ...previous,
      [key]: !previous[key],
    }));
  const roleAccessDiff = summarizeRoleAccessDiff(
    formState.roleId,
    formState.moduleAccess,
    formState.isHostelWarden,
    rolePresets,
  );

  const editingDriver = Boolean(
    modal?.member && modal.member.model === "Driver",
  );

  const setFormValue = (key, value) =>
    setFormState((previous) => ({ ...previous, [key]: value }));

  const toggleFormArray = (key, id) => {
    const value = String(id);
    setFormState((previous) => {
      const list = Array.isArray(previous[key]) ? previous[key] : [];
      const next = list.includes(value)
        ? list.filter((item) => item !== value)
        : [...list, value];
      return { ...previous, [key]: next };
    });
  };

  const openForm = (member, startAtStep = 1) => {
    const nextState = member
      ? formStateFromMember(member)
      : createFormState("Teaching", generateNextStaffCode(staff));
    setFormState(nextState);
    setFormSnapshot(serializeFormSnapshot(nextState));
    setFormError("");
    setShowPassword(false);
    setUsernameTouched(Boolean(member));
    setStep(startAtStep);
    setModal({ type: "form", member: member || null });
  };

  const closeForm = () => {
    setModal(null);
    setFormSnapshot(null);
    setFormError("");
  };

  const handleCategoryChange = (nextCategory) => {
    if (nextCategory === formState.category) return;
    if (modal?.member) return;
    const defaultRoleId = getDefaultRoleIdForCategory(nextCategory);
    const preset = getRolePresetById(defaultRoleId);
    setFormError("");
    setFormState((previous) => ({
      ...previous,
      category: nextCategory,
      roleId: defaultRoleId,
      isHostelWarden: false,
      moduleAccess: resolveRoleAccess(defaultRoleId, false),
      dutyArea: nextCategory === "Non-Teaching" ? previous.dutyArea || "Main Admin Office" : previous.dutyArea,
      designation:
        !previous.designation.trim() ||
        rolePresets.some((role) => role.suggestedDesignation === previous.designation)
          ? preset?.suggestedDesignation || ""
          : previous.designation,
    }));
  };

  const handleRoleChange = (nextRoleId) => {
    const preset = rolePresetFor(nextRoleId);
    const keepWardenAddon = preset?.includesHostel ? false : formState.isHostelWarden;
    setFormState((previous) => ({
      ...previous,
      roleId: nextRoleId,
      isHostelWarden: keepWardenAddon,
      moduleAccess: resolveRoleAccess(nextRoleId, keepWardenAddon),
      designation:
        !previous.designation.trim() ||
        rolePresets.some((role) => role.suggestedDesignation === previous.designation)
          ? preset?.suggestedDesignation || previous.designation
          : previous.designation,
    }));
  };

  const handleToggleWardenAddon = (enabled) => {
    setFormState((previous) => {
      const selected = new Set(previous.moduleAccess);
      if (enabled) selected.add("hostel_management");
      else selected.delete("hostel_management");
      return {
        ...previous,
        isHostelWarden: enabled,
        moduleAccess: ALL_ERP_MODULE_IDS.filter((id) => selected.has(id)),
      };
    });
  };

  const handleToggleModule = (moduleId) => {
    setFormState((previous) => {
      const exists = previous.moduleAccess.includes(moduleId);
      const selected = new Set(previous.moduleAccess);
      if (exists) selected.delete(moduleId);
      else selected.add(moduleId);
      return {
        ...previous,
        moduleAccess: ALL_ERP_MODULE_IDS.filter((id) => selected.has(id)),
        isHostelWarden: moduleId === "hostel_management" && exists ? false : previous.isHostelWarden,
      };
    });
  };

  const handleResetToRoleDefault = () =>
    setFormState((previous) => ({
      ...previous,
      moduleAccess: resolveRoleAccess(previous.roleId, previous.isHostelWarden),
    }));

  const handleSelectAllModules = () => setFormValue("moduleAccess", [...ALL_ERP_MODULE_IDS]);

  const handleClearModules = () =>
    setFormState((previous) => ({
      ...previous,
      isHostelWarden: false,
      moduleAccess: [],
    }));

  const handlePhotoUpload = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setFormError("Photo must be 2MB or smaller.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setFormError("");
      setFormState((previous) => ({
        ...previous,
        photo: file,
        photoDataUrl: typeof reader.result === "string" ? reader.result : "",
        photoFileName: file.name,
      }));
    };
    reader.readAsDataURL(file);
  };

  const handleFillDummyData = () => {
    const dummy = buildDummyStaffFormValues(
      formState.category,
      formState.staffCode || generateNextStaffCode(staff),
    );
    setFormError("");
    setUsernameTouched(true);
    setFormState((previous) => ({ ...previous, ...dummy }));
  };

  const validateStep = (targetStep) => {
    if (targetStep === 1) {
      if (!formState.name.trim()) return "Please enter staff member full name.";
      if (!formState.staffCode.trim()) return "Please enter a staff code (e.g. STF-020).";
      const dobError = validateStaffDob(formState.dob);
      if (dobError) return dobError;
      const phoneDigits = formState.mobile.replace(/\D/g, "");
      if (phoneDigits.length < 10) {
        return "Please enter a valid phone number (10 digits, optional country code).";
      }
      if (!formState.email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(formState.email.trim())) {
        return "Please enter a valid email address.";
      }
      if (formState.category === "Teaching") {
        const panError = getPanError(formState.panNumber);
        if (panError) return panError;
        const aadhaarError = getAadhaarError(formState.aadhaarNumber);
        if (aadhaarError) return aadhaarError;
      } else if (editingDriver) {
        if (!formState.governmentId.trim()) {
          return "Please enter the driving license number.";
        }
      } else {
        const panError = getPanError(formState.panNumber);
        if (panError) return panError;
        const aadhaarError = getAadhaarError(formState.aadhaarNumber);
        if (aadhaarError) return aadhaarError;
      }
    }
    if (targetStep === 2) {
      if (!formState.qualification.trim()) return "Please enter qualification details.";
    }
    if (targetStep === 3) {
      if (!formState.designation.trim()) {
        return formState.category === "Teaching"
          ? "Please enter the teacher subject name."
          : "Please enter staff designation.";
      }
      if (!formState.joiningDate) return "Please select joining date.";
      const salary = Number(formState.monthlySalary);
      if (!formState.monthlySalary.trim() || Number.isNaN(salary) || salary <= 0) {
        return "Please enter a valid monthly salary amount.";
      }
    }
    if (targetStep === 4) {
      if (!formState.roleId) return "Please choose a predefined staff role.";
      if (formState.moduleAccess.length === 0) {
        return "Please assign at least 1 ERP module access permission.";
      }
      if (!formState.username.trim()) return "Please enter portal username.";
      if (!modal?.member && formState.password.trim().length < 4) {
        return "Please enter a portal password (minimum 4 characters).";
      }
    }
    return null;
  };

  const handleNextStep = () => {
    const error = validateStep(step);
    if (error) {
      setFormError(error);
      return;
    }
    setFormError("");
    setStep((previous) => Math.min(5, previous + 1));
  };

  const handleStepJump = (targetStep) => {
    if (targetStep === step) return;
    if (targetStep > step) {
      for (let current = step; current < targetStep; current += 1) {
        const error = validateStep(current);
        if (error) {
          setFormError(error);
          setStep(current);
          return;
        }
      }
    }
    setFormError("");
    setStep(targetStep);
  };

  const saveForm = async (event) => {
    event?.preventDefault();
    if (step !== 5) {
      setFormError("Please review the details on step 5, then submit.");
      return;
    }
    for (let current = 1; current <= 4; current += 1) {
      const error = validateStep(current);
      if (error) {
        setFormError(error);
        setStep(current);
        return;
      }
    }

    const member = modal?.member;
    const isEditing = Boolean(member);
    const memberModel = member?.model || (isTeacherRecord(member) ? "Teacher" : "Staff");
    const teacherFlow = isEditing
      ? memberModel === "Teacher"
      : formState.category === "Teaching";
    const driverFlow = isEditing && memberModel === "Driver";
    const preset = rolePresetFor(formState.roleId);
    // The id is embedded in the preset key, so a role still resolves even if
    // the school-role list has not finished loading in the form.
    const customRoleId =
      preset?.customRoleId ||
      (String(formState.roleId).startsWith("school-role:")
        ? String(formState.roleId).slice("school-role:".length)
        : "");
    const permissions = permissionKeysForModuleIds(formState.moduleAccess);
    const submodulePermissions = expandSubmoduleIds(permissions, []);
    if (formState.isHostelWarden && !permissions.includes("hostel")) {
      permissions.push("hostel");
    }

    const payload = {
      fullName: formState.name.trim(),
      email: formState.email.trim(),
      phone: formState.mobile.replace(/\s+/g, ""),
      dob: formState.dob || undefined,
      gender: formState.gender,
      address: formState.address.trim() || undefined,
      joiningDate: formState.joiningDate,
      employmentType: formState.employmentType,
      salary: formState.monthlySalary,
      status: formState.status,
      permissions,
      submodulePermissions,
      isHostelWarden: formState.isHostelWarden,
      staffRole: preset?.staffRole || "other",
      staffRoleCustom:
        preset?.staffRole === "other"
          ? formState.designation.trim() || preset?.title || ""
          : "",
      customRoleId,
      roleId: formState.roleId,
      username: formState.username.trim(),
      staffId: formState.staffCode.trim().toUpperCase(),
      dutyArea: formState.dutyArea,
      shiftTiming: formState.shiftTiming,
    };
    // When a school role is chosen the backend derives permissions from it.
    // Teachers reject role + direct permissions together, so omit the list.
    if (customRoleId) {
      delete payload.permissions;
      delete payload.submodulePermissions;
    }
    if (formState.password) payload.password = formState.password;

    if (teacherFlow) {
      Object.assign(payload, {
        panNumber: formState.panNumber.trim(),
        aadhaarNumber: formState.aadhaarNumber.trim(),
        qualification: formState.qualification.trim(),
        experience: Number.parseInt(formState.experienceYears || "0", 10) || 0,
        designation: formState.designation.trim(),
        department: member?.department || preset?.title || "",
        subjects: normalizeIds(formState.subjectIds),
        assignedClasses: normalizeIds(member?.assignedClasses),
      });
      delete payload.staffRole;
      delete payload.staffRoleCustom;
    }

    if (driverFlow) {
      Object.assign(payload, {
        name: formState.name.trim(),
        phone: formState.mobile.replace(/\D/g, "").slice(-10),
        license: formState.governmentId.trim() || member?.license || "",
        licenseExpiry: member?.licenseExpiry || null,
        experience: formState.experienceYears || member?.experience || "",
        status: formState.status,
        bus: normalizeIds([member?.bus])[0] || undefined,
        route: normalizeIds([member?.route])[0] || undefined,
      });
    } else if (!teacherFlow) {
      payload.panNumber = formState.panNumber.trim();
      payload.aadhaarNumber = formState.aadhaarNumber.trim();
    }

    const cleanPayload = Object.fromEntries(
      Object.entries(payload).filter(([key, value]) => {
        // Always send a selected school role; on edits also send an empty value
        // so choosing "Individual permissions" actually clears a previous role.
        if (key === "customRoleId") return isEditing || Boolean(value);
        return value !== undefined && value !== null && value !== "";
      }),
    );

    try {
      setSaving(true);
      const endpoint = teacherFlow
        ? `${API}/teachers${isEditing ? `/${member._id}` : ""}`
        : driverFlow
          ? `${API}/transport/drivers/${member._id}`
          : `${API}/staff${isEditing ? `/${member._id}` : ""}`;
      const needsMultipart = Boolean(formState.photo);
      if (needsMultipart) {
        const formData = new FormData();
        Object.entries(cleanPayload).forEach(([key, value]) => {
          if (Array.isArray(value)) formData.append(key, JSON.stringify(value));
          else formData.append(key, value);
        });
        formData.append("photo", formState.photo);
        if (isEditing) {
          await axios.put(endpoint, formData, {
            headers: { "Content-Type": "multipart/form-data" },
            withCredentials: true,
          });
        } else {
          await axios.post(endpoint, formData, {
            headers: { "Content-Type": "multipart/form-data" },
            withCredentials: true,
          });
        }
      } else if (isEditing) {
        await axios.put(endpoint, cleanPayload, { withCredentials: true });
      } else {
        const formData = new FormData();
        Object.entries(cleanPayload).forEach(([key, value]) => {
          if (Array.isArray(value)) formData.append(key, JSON.stringify(value));
          else formData.append(key, value);
        });
        await axios.post(endpoint, formData, {
          headers: { "Content-Type": "multipart/form-data" },
          withCredentials: true,
        });
      }

      toast.success(
        isEditing
          ? `${driverFlow ? "Driver" : "Staff member"} updated successfully`
          : teacherFlow
            ? "Teacher added to the staff directory"
            : "Staff member added to the directory",
      );
      closeForm();
      await loadStaff();
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Failed to save staff member"));
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (member) => {
    if (saving) return;
    try {
      setSaving(true);
      const { data } = await axios.patch(
        `${API}/staff/${member._id}/toggle-status`,
        {},
        { withCredentials: true },
      );
      const nextStatus = data?.data?.status || (member.status === "Active" ? "Inactive" : "Active");
      toast.success(`${member.name} marked ${nextStatus}`);
      await loadStaff();
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Failed to update status"));
    } finally {
      setSaving(false);
    }
  };

  const removeStaff = async () => {
    if (modal?.type !== "delete" || saving) return;
    const member = modal.member;
    const model = member.model || (isTeacherRecord(member) ? "Teacher" : "Staff");
    try {
      setSaving(true);
      await axios.delete(
        `${API}/staff/${member._id}?model=${encodeURIComponent(model)}`,
        { withCredentials: true },
      );
      toast.success(`${member.name} removed from the directory`);
      setModal(null);
      await loadStaff();
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Failed to remove staff member"));
    } finally {
      setSaving(false);
    }
  };

  const moduleTabClass = (active, primary = false) =>
    `px-3 py-1 rounded-md font-semibold transition cursor-pointer whitespace-nowrap ${
      active
        ? primary
          ? "bg-[#4834b8] text-white"
          : "bg-slate-800 text-white"
        : "text-slate-600 hover:text-slate-900"
    }`;

  const currentStepMeta = STEPS[step - 1] || STEPS[0];
  const isFormDirty = modal?.type === "form" && isSnapshotDirty(formSnapshot, formState);

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Briefcase className="w-5 h-5 text-[#4834b8]" />
            <h2 className="text-lg font-bold text-slate-900">
              Staff Panel &amp; Role-Based Access Directory
            </h2>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Onboard <span className="font-semibold text-[#4834b8]">Teaching</span> and{" "}
            <span className="font-semibold text-slate-700">Non-Teaching</span> staff with predefined
            roles, auto-assigned ERP modules, and flexible overrides. Subject &amp; section mapping
            stays cleanly inside <span className="font-semibold text-slate-700">Subjects &amp; Groups</span>.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={exportStaffExcel}
            className="px-3.5 py-2 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Excel</span>
          </button>
          <button
            type="button"
            onClick={exportStaffPdf}
            className="px-3.5 py-2 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export PDF</span>
          </button>
          <button
            type="button"
            onClick={() => setModal({ type: "roles" })}
            className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-[#4834b8]" />
            <span>Role Permissions</span>
          </button>
          <button
            type="button"
            onClick={() => navigate("/school/teachers-assignment")}
            className="px-3.5 py-2 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-[#4834b8] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap"
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Assign Subject Teachers</span>
          </button>
          <button
            type="button"
            onClick={() => openForm(null)}
            className="px-4 py-2 rounded-lg bg-[#4834b8] hover:bg-[#3a289c] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Add Staff Member</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="Total Staff Roster" value={kpi.total} note="All registered employees" tone="indigo" icon={<Users className="w-5 h-5" />} />
        <StatCard label="Active Teaching Faculty" value={kpi.teaching} note="Synced to Subject Teacher dropdowns" tone="emerald" icon={<GraduationCap className="w-5 h-5" />} />
        <StatCard label="Non-Teaching Staff" value={kpi.nonTeaching} note="Office, Accounts, Library & Support" tone="sky" icon={<Briefcase className="w-5 h-5" />} />
        <StatCard label="Inactive / On Leave" value={kpi.inactive} note="Excluded from new teacher assignments" tone="amber" icon={<UserMinus className="w-5 h-5" />} />
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
            <button type="button" className={moduleTabClass(categoryFilter === "All", true)} onClick={() => setCategoryFilter("All")}>
              All Categories ({staff.length})
            </button>
            <button type="button" className={moduleTabClass(categoryFilter === "Teaching")} onClick={() => setCategoryFilter("Teaching")}>
              Teaching
            </button>
            <button type="button" className={moduleTabClass(categoryFilter === "Non-Teaching")} onClick={() => setCategoryFilter("Non-Teaching")}>
              Non-Teaching
            </button>
          </div>
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
            <button type="button" className={moduleTabClass(statusFilter === "All")} onClick={() => setStatusFilter("All")}>All</button>
            <button type="button" className={moduleTabClass(statusFilter === "Active")} onClick={() => setStatusFilter("Active")}>Active</button>
            <button type="button" className={moduleTabClass(statusFilter === "Inactive")} onClick={() => setStatusFilter("Inactive")}>Inactive</button>
          </div>
          <select
            aria-label="Filter by staff role"
            value={roleFilter}
            onChange={(event) => setRoleFilter(event.target.value)}
            className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-slate-700 font-medium focus:outline-none focus:border-[#4834b8]"
          >
            <option value="ALL">All Staff Roles</option>
            {rolePresets.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.title} ({preset.category})
              </option>
            ))}
          </select>
        </div>
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search name, code, role, mobile..."
            aria-label="Search staff directory"
            className="w-full pl-9 pr-3 py-1.5 border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-[#4834b8]"
          />
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70">
          <div className="text-xs font-bold text-slate-800">Staff Directory ({filteredStaff.length} shown)</div>
          <div className="text-[11px] text-slate-500">
            Live Staff + Teacher records · Predefined role assigns ERP modules automatically · Click{" "}
            <span className="font-semibold text-[#4834b8]">Manage Access</span> to add or customize modules
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#5c5987] text-white font-semibold">
                <th className="py-2.5 px-3">Code</th>
                <th className="py-2.5 px-3">Staff Name &amp; Qualification</th>
                <th className="py-2.5 px-3">Category</th>
                <th className="py-2.5 px-3">Role &amp; Designation</th>
                <th className="py-2.5 px-3">Module Access</th>
                <th className="py-2.5 px-3">Contact</th>
                <th className="py-2.5 px-3">Class / Work Scope</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {loading && (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-500">Loading staff directory…</td>
                </tr>
              )}
              {!loading && loadError && (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-rose-600">
                    {loadError}
                    <button type="button" onClick={loadStaff} className="ml-2 underline font-semibold cursor-pointer">Retry</button>
                  </td>
                </tr>
              )}
              {!loading && !loadError && filteredStaff.map((member) => (
                <tr
                  key={member._id}
                  onClick={() => setModal({ type: "view", member })}
                  className="hover:bg-indigo-50/30 transition cursor-pointer"
                >
                  <td className="py-2.5 px-3 font-mono font-bold text-slate-700 whitespace-nowrap tabular-nums">{member.code}</td>
                  <td className="py-2.5 px-3">
                    <div className="font-bold text-slate-900">{member.name}</div>
                    <div className="text-[11px] text-slate-500">
                      {member.qualification || "—"} · Joined {member.joined || "—"}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap text-[11px] font-semibold">
                    <span className={member.category === "Teaching" ? "text-[#4834b8]" : "text-slate-700"}>
                      {member.category}
                    </span>
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="font-semibold text-slate-900">
                      {member.roleLabel}
                      {member.isHostelWarden && <span className="text-[10px] text-amber-700"> · Hostel Warden</span>}
                    </div>
                    <div className="text-[11px] text-slate-500">{member.designation}</div>
                  </td>
                  <td
                    className="py-2.5 px-3 whitespace-nowrap"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="font-mono font-semibold text-slate-800 tabular-nums">
                      {member.moduleIds.length}/{ALL_ERP_MODULE_IDS.length} Modules
                    </div>
                    <button
                      type="button"
                      onClick={() => openForm(member, 4)}
                      className="text-[#4834b8] font-semibold hover:underline cursor-pointer mt-0.5 text-[10.5px]"
                    >
                      Manage Access
                    </button>
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <div className="flex items-center gap-1 font-mono text-slate-800 tabular-nums">
                      <Phone className="w-3 h-3 text-slate-400" />
                      <span>{member.mobile || "—"}</span>
                    </div>
                    <div className="flex items-center gap-1 text-[10.5px] text-slate-500 mt-0.5">
                      <Mail className="w-3 h-3 text-slate-400" />
                      <span className="truncate max-w-[175px]">{member.email || "—"}</span>
                    </div>
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="space-y-0.5 text-[11px]">
                      {member.scope.map((line, index) => (
                        <div
                          key={`${line}-${index}`}
                          className={
                            member.scopeTone === "class" && index === 0
                              ? "font-semibold text-amber-800"
                              : member.scopeTone === "class" && index === 1
                                ? "font-semibold text-emerald-700 font-mono tabular-nums"
                                : "text-slate-500"
                          }
                        >
                          {line}
                        </div>
                      ))}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap text-[11px] font-bold">
                    <span className={member.status === "Active" ? "text-emerald-700" : "text-amber-700"}>
                      {member.status}
                    </span>
                  </td>
                  <td
                    className="py-2.5 px-3 text-right whitespace-nowrap"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        title={`View details for ${member.name}`}
                        aria-label={`View details for ${member.name}`}
                        onClick={() => setModal({ type: "view", member })}
                        className="p-1.5 rounded border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 hover:text-slate-900 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        title={`Edit ${member.name}`}
                        aria-label={`Edit ${member.name}`}
                        onClick={() => openForm(member)}
                        className="p-1.5 rounded border border-slate-200 bg-white hover:bg-indigo-50 text-slate-600 hover:text-[#4834b8] cursor-pointer"
                      >
                        <PenLine className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        title={`Mark ${member.name} ${member.status === "Active" ? "Inactive" : "Active"}`}
                        aria-label={`Mark ${member.name} ${member.status === "Active" ? "Inactive" : "Active"}`}
                        onClick={() => toggleStatus(member)}
                        disabled={saving}
                        className="p-1.5 rounded border bg-white cursor-pointer border-amber-200 text-amber-700 hover:bg-amber-50 disabled:opacity-50"
                      >
                        <UserMinus className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        title={`Remove ${member.name}`}
                        aria-label={`Remove ${member.name}`}
                        onClick={() => setModal({ type: "delete", member })}
                        className="p-1.5 rounded border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {!loading && !loadError && filteredStaff.length === 0 && (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-400">
                    No staff members match the current filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <ModalDialog
        open={modal?.type === "roles"}
        onClose={() => setModal(null)}
        title="Role Permissions"
        subtitle="Reference-aligned ERP module catalog and configurable role grants."
        size="lg"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {ERP_MODULES.map((module) => (
            <div key={module.id} className="flex items-center justify-between border border-slate-200 rounded-lg px-3 py-2 text-xs">
              <span className="font-medium text-slate-700">{module.label}</span>
              <span className="text-[10px] font-mono text-[#4834b8]">Configurable</span>
            </div>
          ))}
        </div>
      </ModalDialog>

      <ModalDialog
        open={modal?.type === "form"}
        onClose={closeForm}
        title={modal?.member ? `Edit Staff Member — ${formState.name || formState.staffCode}` : "Add New Staff Member"}
        subtitle="Personal details, predefined role & automatic ERP module access"
        size="xl"
        isDirty={isFormDirty}
        submitting={saving}
        testId="staff-wizard-modal"
        footer={
          <div className="w-full flex items-center justify-between gap-3">
            <div>
              {step > 1 ? (
                <button
                  type="button"
                  onClick={() => { setFormError(""); setStep((previous) => Math.max(1, previous - 1)); }}
                  className="px-4 py-2 rounded-lg bg-[#4834b8] hover:bg-[#3a289c] text-white font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={closeForm}
                  className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold whitespace-nowrap cursor-pointer"
                >
                  Cancel
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              {step < 5 ? (
                <button
                  type="button"
                  onClick={handleNextStep}
                  className="px-5 py-2 rounded-lg bg-[#4834b8] hover:bg-[#3a289c] text-white font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <span>Next</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              ) : (
                <button
                  type="submit"
                  form="staff-wizard-form"
                  disabled={saving}
                  className="px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold whitespace-nowrap cursor-pointer disabled:opacity-60"
                >
                  {saving
                    ? "Saving…"
                    : modal?.member
                      ? "Update Staff Member"
                      : "Submit"}
                </button>
              )}
            </div>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="pb-3 border-b border-slate-100 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="font-bold text-slate-900">
                  Step {currentStepMeta.step} of 5 · {currentStepMeta.title}
                </span>
                <span className="font-mono font-bold text-slate-500 tabular-nums">
                  ({currentStepMeta.pct}%)
                </span>
              </div>
              <div className="inline-flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-xs">
                {["Teaching", "Non-Teaching"].map((category) => (
                  <button
                    key={category}
                    type="button"
                    disabled={Boolean(modal?.member)}
                    onClick={() => handleCategoryChange(category)}
                    className={`px-3 py-1 rounded-md font-semibold transition cursor-pointer whitespace-nowrap disabled:opacity-60 ${
                      formState.category === category
                        ? "bg-[#4834b8] text-white shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                    title={modal?.member ? "Category cannot be changed after creation" : "Switch staff category"}
                  >
                    {category} Staff
                  </button>
                ))}
              </div>
            </div>

            <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
              <div className="h-full bg-[#4834b8] transition-all duration-200 rounded-full" style={{ width: `${currentStepMeta.pct}%` }} />
            </div>

            <div className="grid grid-cols-5 gap-1.5 pt-0.5">
              {STEPS.map((item) => {
                const isCurrent = item.step === step;
                const isPast = item.step < step;
                return (
                  <button
                    key={item.step}
                    type="button"
                    onClick={() => handleStepJump(item.step)}
                    className={`px-2 py-1 rounded-md text-[11px] font-semibold text-left truncate transition cursor-pointer ${
                      isCurrent
                        ? "bg-indigo-50 text-[#4834b8] border border-indigo-200"
                        : isPast
                          ? "text-emerald-700 hover:bg-slate-50"
                          : "text-slate-500 hover:bg-slate-50"
                    }`}
                  >
                    {item.step}. {item.title}
                  </button>
                );
              })}
            </div>
          </div>

          <form id="staff-wizard-form" onSubmit={saveForm} onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            const tag = event.target?.tagName;
            if (tag === "TEXTAREA" || tag === "BUTTON") return;
            if (step < 5) {
              event.preventDefault();
              handleNextStep();
            }
          }} className="space-y-4 text-xs">
            <div className="rounded-xl border border-dashed border-amber-400 bg-amber-50/60 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-bold text-amber-900 text-xs">Test data</div>
                <div className="text-[11px] text-amber-800">
                  Fills every step of the {formState.category.toLowerCase()} staff form with sample values.
                </div>
              </div>
              <button
                type="button"
                onClick={handleFillDummyData}
                className="px-3 py-1.5 rounded-lg border border-amber-400 bg-white hover:bg-amber-50 text-amber-900 font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                <span>Fill dummy data</span>
              </button>
            </div>

            {formError && (
              <div role="alert" className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-semibold">
                {formError}
              </div>
            )}

            {step === 1 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label htmlFor="staffName" className="block font-bold text-slate-700 mb-1">Full Name *</label>
                  <input
                    id="staffName"
                    type="text"
                    value={formState.name}
                    onChange={(event) => {
                      const nextName = event.target.value;
                      setFormState((previous) => ({
                        ...previous,
                        name: nextName,
                        username:
                          !usernameTouched && !modal?.member
                            ? generateDefaultUsername(nextName, previous.staffCode)
                            : previous.username,
                      }));
                    }}
                    placeholder={formState.category === "Teaching" ? "e.g. Mrs. Meenakshi Sharma" : "e.g. Mr. Harishankar Pareek"}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-[#4834b8]"
                  />
                </div>
                <div>
                  <label htmlFor="staffDob" className="block font-bold text-slate-700 mb-1">Date of Birth *</label>
                  <input
                    id="staffDob"
                    type="date"
                    autoComplete="off"
                    max={TODAY_DATE_INPUT}
                    value={formState.dob}
                    onChange={(event) => setFormValue("dob", event.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-[#4834b8]"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">Staff must be at least 18 years old.</p>
                </div>
                <div>
                  <label htmlFor="staffGender" className="block font-bold text-slate-700 mb-1">Gender</label>
                  <select
                    id="staffGender"
                    value={formState.gender}
                    onChange={(event) => setFormValue("gender", event.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#4834b8]"
                  >
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="staffMobile" className="block font-bold text-slate-700 mb-1">Phone *</label>
                  <input
                    id="staffMobile"
                    type="text"
                    maxLength={10}
                    value={formState.mobile}
                    onChange={(event) => setFormValue("mobile", event.target.value)}
                    placeholder="10-digit mobile number"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono focus:outline-none focus:border-[#4834b8]"
                  />
                </div>
                <div>
                  <label htmlFor="staffEmail" className="block font-bold text-slate-700 mb-1">Email *</label>
                  <input
                    id="staffEmail"
                    type="email"
                    value={formState.email}
                    onChange={(event) => setFormValue("email", event.target.value)}
                    placeholder="staff@taparia-vidhyalay.edu.in"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-[#4834b8]"
                  />
                </div>
                {editingDriver ? (
                  <div>
                    <label htmlFor="staffGovId" className="block font-bold text-slate-700 mb-1">
                      Driving License *
                    </label>
                    <input
                      id="staffGovId"
                      type="text"
                      value={formState.governmentId}
                      onChange={(event) => setFormValue("governmentId", event.target.value)}
                      placeholder="Driving license number"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono focus:outline-none focus:border-[#4834b8]"
                    />
                  </div>
                ) : (
                  <>
                    <div>
                      <label htmlFor="staffPan" className="block font-bold text-slate-700 mb-1">PAN Number *</label>
                      <input
                        id="staffPan"
                        type="text"
                        maxLength={10}
                        value={formState.panNumber}
                        onChange={(event) => setFormValue("panNumber", event.target.value.toUpperCase())}
                        placeholder="e.g. ABCDE1234F"
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono uppercase focus:outline-none focus:border-[#4834b8]"
                      />
                      {getPanError(formState.panNumber) && formState.panNumber.trim() && (
                        <p className="text-xs text-rose-600 mt-1">{getPanError(formState.panNumber)}</p>
                      )}
                    </div>
                    <div>
                      <label htmlFor="staffAadhaar" className="block font-bold text-slate-700 mb-1">Aadhaar Number *</label>
                      <input
                        id="staffAadhaar"
                        type="text"
                        inputMode="numeric"
                        maxLength={12}
                        value={formState.aadhaarNumber}
                        onChange={(event) =>
                          setFormValue("aadhaarNumber", event.target.value.replace(/\D/g, "").slice(0, 12))
                        }
                        placeholder="12-digit Aadhaar number"
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono focus:outline-none focus:border-[#4834b8]"
                      />
                      {getAadhaarError(formState.aadhaarNumber) && formState.aadhaarNumber.trim() && (
                        <p className="text-xs text-rose-600 mt-1">{getAadhaarError(formState.aadhaarNumber)}</p>
                      )}
                    </div>
                  </>
                )}
                <div className="sm:col-span-2">
                  <label htmlFor="staffAddress" className="block font-bold text-slate-700 mb-1">Address</label>
                  <input
                    id="staffAddress"
                    type="text"
                    value={formState.address}
                    onChange={(event) => setFormValue("address", event.target.value)}
                    placeholder="Residential address"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-[#4834b8]"
                  />
                </div>
                <div>
                  <label htmlFor="staffCode" className="block font-bold text-slate-700 mb-1">Staff Code *</label>
                  <input
                    id="staffCode"
                    type="text"
                    value={formState.staffCode}
                    onChange={(event) => setFormValue("staffCode", event.target.value)}
                    placeholder="e.g. STF-020"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono uppercase focus:outline-none focus:border-[#4834b8]"
                  />
                </div>
                <div>
                  <label htmlFor="staffPhoto" className="block font-bold text-slate-700 mb-1">
                    {formState.category === "Teaching" ? "Teacher Photo" : "Staff Photo"}
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="staffPhoto"
                      type="file"
                      accept="image/*"
                      onChange={handlePhotoUpload}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs file:mr-2.5 file:py-1 file:px-2.5 file:rounded file:border-0 file:bg-slate-100 file:text-slate-700 file:font-semibold"
                    />
                    {formState.photoDataUrl && (
                      <img src={formState.photoDataUrl} alt="Staff preview" className="w-9 h-9 rounded-lg object-cover border border-slate-200 shrink-0" />
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1">
                    Max size: 2MB {formState.photoFileName ? `· ${formState.photoFileName}` : ""}
                  </div>
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-6 gap-3.5">
                  <div className="sm:col-span-2">
                    <label htmlFor="staffQualification" className="block font-bold text-slate-700 mb-1">Qualification *</label>
                    <input
                      id="staffQualification"
                      type="text"
                      value={formState.qualification}
                      onChange={(event) => setFormValue("qualification", event.target.value)}
                      placeholder={formState.category === "Teaching" ? "e.g. M.Sc. Mathematics, B.Ed." : "e.g. M.Com., Tally Prime / B.Lib.Sc."}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-[#4834b8]"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="staffExperience" className="block font-bold text-slate-700 mb-1">Experience (Years)</label>
                    <input
                      id="staffExperience"
                      type="number"
                      min={0}
                      max={60}
                      value={formState.experienceYears}
                      onChange={(event) => setFormValue("experienceYears", event.target.value)}
                      placeholder="e.g. 5"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono focus:outline-none focus:border-[#4834b8]"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="staffStatus" className="block font-bold text-slate-700 mb-1">Employment Status</label>
                    <select
                      id="staffStatus"
                      value={formState.status}
                      onChange={(event) => setFormValue("status", event.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#4834b8]"
                    >
                      <option value="Active">Active</option>
                      <option value="Inactive">Inactive</option>
                    </select>
                  </div>
                  {formState.category === "Non-Teaching" && (
                    <>
                      <div className="sm:col-span-3">
                        <label htmlFor="staffDutyArea" className="block font-bold text-slate-700 mb-1">Duty Area / Operational Desk</label>
                        <input
                          id="staffDutyArea"
                          type="text"
                          value={formState.dutyArea}
                          onChange={(event) => setFormValue("dutyArea", event.target.value)}
                          placeholder="e.g. Accounts & Fee Desk, Main Office, Library"
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-[#4834b8]"
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <label htmlFor="staffShiftTiming" className="block font-bold text-slate-700 mb-1">Shift / Duty Hours</label>
                        <select
                          id="staffShiftTiming"
                          value={formState.shiftTiming}
                          onChange={(event) => setFormValue("shiftTiming", event.target.value)}
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#4834b8]"
                        >
                          {SHIFT_OPTIONS.map((option) => <option key={option} value={option}>{option}</option>)}
                        </select>
                      </div>
                    </>
                  )}
                </div>

                {formState.category === "Teaching" && (
                  <div className="p-3 rounded-lg bg-indigo-50/70 border border-indigo-200 text-indigo-900 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-[#4834b8] shrink-0" />
                    <span>
                      Subjects and section teaching slots are assigned directly inside{" "}
                      <strong>Subjects &amp; Groups → Teachers Assignment</strong> once this teacher is saved.
                    </span>
                  </div>
                )}
              </div>
            )}

            {step === 3 && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label htmlFor="staffDesignation" className="block font-bold text-slate-700 mb-1">
                      {formState.category === "Teaching"
                        ? "Teacher Subject Name *"
                        : "Designation *"}
                    </label>
                    <input
                      id="staffDesignation"
                      type="text"
                      value={formState.designation}
                      onChange={(event) => setFormValue("designation", event.target.value)}
                      placeholder={formState.category === "Teaching" ? "e.g. PGT Mathematics, TGT Science" : "e.g. Office Assistant, Senior Accountant, Librarian"}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-[#4834b8]"
                    />
                  </div>
                  <div>
                    <label htmlFor="staffJoiningDate" className="block font-bold text-slate-700 mb-1">Joining Date *</label>
                    <input
                      id="staffJoiningDate"
                      type="date"
                      value={formState.joiningDate}
                      onChange={(event) => setFormValue("joiningDate", event.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-[#4834b8]"
                    />
                  </div>
                  <div>
                    <label htmlFor="staffEmploymentType" className="block font-bold text-slate-700 mb-1">Employment Type *</label>
                    <select
                      id="staffEmploymentType"
                      value={formState.employmentType}
                      onChange={(event) => setFormValue("employmentType", event.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#4834b8]"
                    >
                      <option value="Full-Time">Full-Time</option>
                      <option value="Part-Time">Part-Time</option>
                      <option value="Contract">Contract</option>
                      <option value="Visiting">Visiting</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="staffSalary" className="block font-bold text-slate-700 mb-1">Salary (Monthly ₹) *</label>
                    <input
                      id="staffSalary"
                      type="number"
                      min={0}
                      value={formState.monthlySalary}
                      onChange={(event) => setFormValue("monthlySalary", event.target.value)}
                      placeholder="e.g. 45000"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono focus:outline-none focus:border-[#4834b8]"
                    />
                  </div>
                </div>

                {formState.category === "Teaching" && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <details className="rounded-xl border border-slate-300 bg-white" open>
                      <summary className="cursor-pointer px-3 py-2 font-bold text-slate-700">
                        Subjects ({formState.subjectIds.length} selected)
                      </summary>
                      <div className="max-h-52 overflow-y-auto border-t border-slate-100 p-2 grid gap-1">
                        {subjects.map((subject) => (
                          <label key={subject._id} className="flex items-center gap-2 rounded px-2 py-1 hover:bg-slate-50 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={formState.subjectIds.includes(String(subject._id))}
                              onChange={() => toggleFormArray("subjectIds", subject._id)}
                              className="rounded border-slate-300 text-[#4834b8]"
                            />
                            <span>{subject.name}</span>
                          </label>
                        ))}
                        {!subjects.length && (
                          <p className="px-2 py-1 text-slate-400">No subjects yet.</p>
                        )}
                      </div>
                    </details>
                  </div>
                )}
              </div>
            )}

            {step === 4 && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                  <div className="lg:col-span-5 space-y-3.5">
                    <div>
                      <div className="block font-bold text-slate-700 mb-1">
                        {formState.category === "Teaching" ? "Predefined Teacher Role *" : "Predefined Non-Teaching Role *"}
                      </div>
                      <RoleGroupPicker
                        groups={roleGroups}
                        value={formState.roleId}
                        onChange={handleRoleChange}
                        expanded={expandedRoleGroups}
                        onToggleGroup={toggleRoleGroup}
                      />
                      <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                        Use <span className="font-bold text-slate-700">+</span> to open sub-roles (for example
                        {" "}Driver under Transport &amp; Fleet Incharge), then tick the exact role for this staff member.
                      </p>
                    </div>

                    {activeRolePreset && (
                      <div className="p-3 rounded-xl border border-indigo-200 bg-indigo-50/60 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 font-bold text-[#4834b8]">
                            <ShieldCheck className="w-4 h-4 shrink-0" />
                            <span>{activeRolePreset.title}</span>
                          </div>
                          <span className="font-mono text-[11px] font-bold text-slate-700 tabular-nums">
                            Default: {activeRolePreset.defaultModules.length} modules
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-600 leading-relaxed">{activeRolePreset.description}</p>
                        {activeRolePreset.isSchoolRole && (
                          <p className="text-[10.5px] text-indigo-700 leading-relaxed">
                            Permissions follow this school role and stay in sync with Access Control → Role-Based Access.
                          </p>
                        )}
                        {roleAccessDiff.isCustomized && (
                          <div className="pt-1.5 border-t border-indigo-200/70 flex items-center justify-between gap-2 text-[11px]">
                            <span className="font-semibold text-emerald-800">
                              Customized access
                              {roleAccessDiff.extraModules.length > 0 ? ` (+${roleAccessDiff.extraModules.length} extra)` : ""}
                              {roleAccessDiff.removedModules.length > 0 ? ` (-${roleAccessDiff.removedModules.length} removed)` : ""}
                            </span>
                            <button
                              type="button"
                              onClick={handleResetToRoleDefault}
                              className="inline-flex items-center gap-1 font-semibold text-[#4834b8] hover:underline cursor-pointer"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Reset to Role Default</span>
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      <div>
                        <label htmlFor="staffUsername" className="block font-bold text-slate-700 mb-1">Username *</label>
                        <div className="relative">
                          <KeyRound className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            id="staffUsername"
                            type="text"
                            value={formState.username}
                            onChange={(event) => {
                              setUsernameTouched(true);
                              setFormValue("username", event.target.value);
                            }}
                            placeholder="staff.username"
                            className="w-full pl-8 pr-3 py-2 border border-slate-300 rounded-lg font-mono focus:outline-none focus:border-[#4834b8]"
                          />
                        </div>
                      </div>
                      <div>
                        <label htmlFor="staffPassword" className="block font-bold text-slate-700 mb-1">
                          Password {modal?.member ? "(Optional)" : "*"}
                        </label>
                        <div className="relative">
                          <input
                            id="staffPassword"
                            type={showPassword ? "text" : "password"}
                            value={formState.password}
                            onChange={(event) => setFormValue("password", event.target.value)}
                            placeholder="••••••••"
                            className="w-full pl-3 pr-9 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-[#4834b8]"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword((previous) => !previous)}
                            aria-label={showPassword ? "Hide password" : "Show password"}
                            className="p-1 text-slate-400 hover:text-slate-700 absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
                          >
                            {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="lg:col-span-7 space-y-2.5">
                    <div className="block font-bold text-slate-700">Module Access *</div>
                    {!activeRolePreset?.includesHostel && (
                      <label
                        htmlFor="hostelWardenToggle"
                        className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 cursor-pointer"
                      >
                        <input
                          id="hostelWardenToggle"
                          type="checkbox"
                          checked={formState.isHostelWarden}
                          onChange={(event) => handleToggleWardenAddon(event.target.checked)}
                          className="mt-0.5 rounded border-slate-300 text-[#4834b8] focus:ring-[#4834b8]"
                        />
                        <div>
                          <div className="font-bold text-slate-900">Also assign as Hostel Warden</div>
                          <div className="text-[11px] text-slate-500">
                            Adds Hostel Management module access automatically. Uncheck to revoke both.
                          </div>
                        </div>
                      </label>
                    )}

                    <div className="border border-slate-300 rounded-xl p-3 bg-white space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                        <span className="font-mono text-[11px] font-semibold text-slate-600 tabular-nums">
                          {formState.moduleAccess.length} of {ALL_ERP_MODULE_IDS.length} selected
                        </span>
                        <div className="flex items-center gap-3 text-[11px] font-semibold">
                          <button type="button" onClick={handleResetToRoleDefault} className="text-slate-600 hover:text-[#4834b8] cursor-pointer">Role default</button>
                          <button type="button" onClick={handleSelectAllModules} className="text-[#4834b8] hover:underline cursor-pointer">Select all</button>
                          <button type="button" onClick={handleClearModules} className="text-slate-500 hover:text-rose-600 cursor-pointer">Clear</button>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 max-h-56 overflow-y-auto pr-1">
                        {ERP_MODULES.map((module) => {
                          const checked = formState.moduleAccess.includes(module.id);
                          const isExtra =
                            checked &&
                            !activeRolePreset?.defaultModules.includes(module.id) &&
                            !(formState.isHostelWarden && module.id === "hostel_management");
                          return (
                            <label
                              key={module.id}
                              className={`flex items-start gap-2 px-2 py-1.5 rounded-lg cursor-pointer transition ${
                                checked ? "bg-indigo-50/70 text-slate-900" : "hover:bg-slate-50 text-slate-600"
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => handleToggleModule(module.id)}
                                className="mt-0.5 rounded border-slate-300 text-[#4834b8] focus:ring-[#4834b8]"
                              />
                              <span className="leading-tight">
                                {module.label}
                                {isExtra && <span className="ml-1 text-[9px] font-bold text-emerald-700">EXTRA</span>}
                                {!module.permissionKey && (
                                  <span className="ml-1 text-[9px] font-bold text-amber-700">REFERENCE</span>
                                )}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {step === 5 && (
              <div className="space-y-3">
                <div className="font-bold text-slate-900">Review Details</div>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    ["Staff Category & Code", `${formState.category} Staff · ${formState.staffCode}`],
                    ["Status", formState.status],
                    ["Full Name", formState.name],
                    ["Email", formState.email],
                    ["Phone", formState.mobile],
                    ["Gender & DOB", `${formState.gender} · ${formState.dob || "—"}`],
                    ["Qualification", formState.qualification],
                    editingDriver
                      ? ["Experience & License", `${formState.experienceYears} yr(s) · ${formState.governmentId || "—"}`]
                      : ["Experience & PAN/Aadhaar", `${formState.experienceYears} yr(s) · ${formState.panNumber || "—"} / ${formState.aadhaarNumber || "—"}`],
                    ["Subject / Designation", formState.designation],
                    ["Employment Type & Salary", `${formState.employmentType} · ₹${Number(formState.monthlySalary || 0).toLocaleString("en-IN")}/mo`],
                    ["Staff Role", activeRolePreset?.title || "—"],
                    ["Module Access", `${formState.moduleAccess.length} module(s) selected`],
                    ["Username", formState.username],
                    formState.category === "Teaching"
                      ? ["Academic Assignment", "Managed via Subjects & Groups"]
                      : ["Duty Area & Shift", `${formState.dutyArea || "—"} · ${formState.shiftTiming || "—"}`],
                  ].map(([label, value]) => (
                    <div key={label} className="border border-slate-200 rounded-lg p-2.5">
                      <div className="text-[9px] uppercase font-bold text-slate-400">{label}</div>
                      <div className="font-semibold text-slate-800 mt-0.5 break-words">{value || "—"}</div>
                    </div>
                  ))}
                </div>
                <div className="p-3 rounded-lg border border-indigo-200 bg-indigo-50/60">
                  <div className="font-bold text-[#4834b8] mb-1">Granted ERP Modules Preview</div>
                  <div className="text-[11px] text-slate-700 leading-relaxed">
                    {formState.moduleAccess
                      .map((id) => MODULE_BY_ID[id]?.label || id)
                      .join(" · ")}
                  </div>
                </div>
              </div>
            )}
          </form>
        </div>
      </ModalDialog>

      <ConfirmDialog
        open={modal?.type === "delete"}
        onCancel={() => setModal(null)}
        onConfirm={removeStaff}
        title="Delete Staff Member"
        description={`Are you sure you want to delete ${modal?.member?.name || ""} (${modal?.member?.code || ""}) from the Staff Directory? Their role and module access will be removed as well.`}
        confirmLabel={saving ? "Deleting…" : "Delete Staff Member"}
        submitting={saving}
      />

      <ModalDialog
        open={modal?.type === "view"}
        onClose={() => setModal(null)}
        title={
          modal?.member
            ? `${modal.member.name} (${modal.member.code})`
            : "Staff Profile"
        }
        subtitle={
          modal?.member
            ? `${modal.member.category} Staff · ${modal.member.designation} · ${modal.member.status}`
            : undefined
        }
        size="lg"
        testId="staff-view-modal"
        footer={
          modal?.member ? (
            <>
              <button
                type="button"
                onClick={() => openForm(modal.member, 4)}
                className="px-3.5 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-[#4834b8] font-semibold whitespace-nowrap cursor-pointer"
              >
                Manage Access
              </button>
              <button
                type="button"
                onClick={() => openForm(modal.member, 1)}
                className="px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold whitespace-nowrap cursor-pointer"
              >
                Edit Staff Member
              </button>
              <button
                type="button"
                onClick={() => setModal(null)}
                className="px-4 py-1.5 rounded-lg bg-[#4834b8] hover:bg-[#3a289c] text-white font-bold whitespace-nowrap cursor-pointer"
              >
                Close
              </button>
            </>
          ) : undefined
        }
      >
        {modal?.member &&
          (() => {
            const member = modal.member;
            const memberModules =
              member.moduleIds?.length > 0
                ? member.moduleIds
                : resolveModuleAccessForRole(
                    member.roleId,
                    Boolean(member.isHostelWarden),
                  );
            const resolvedRoleTitle =
              member.roleLabel ||
              getRolePresetById(member.roleId)?.title ||
              (member.category === "Teaching" ? "Subject Teacher" : "Office Staff");
            const countFromScope = (pattern) => {
              const line = (member.scope || []).find((item) => pattern.test(item));
              return Number(line?.match(/\d+/)?.[0] || 0);
            };
            const subjectSlots = countFromScope(/Subject/i);
            const classSections = countFromScope(/Class/i);
            const scopeSummary =
              member.category === "Teaching"
                ? `${subjectSlots} Subject Slot(s)${
                    classSections ? ` · CT: ${classSections} Class(es)` : ""
                  }`
                : `${member.dutyArea || "Campus Administration"} (${
                    member.shiftTiming || "Full Day"
                  })`;

            return (
              <div className="space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200">
                  <div>
                    <span className="text-[11px] text-slate-500 block">Staff Code</span>
                    <span className="font-mono font-bold text-slate-900">{member.code}</span>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-500 block">
                      Role &amp; Designation
                    </span>
                    <span className="font-semibold text-slate-900">
                      {resolvedRoleTitle} · {member.designation}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-500 block">
                      Employment &amp; Joining
                    </span>
                    <span className="font-semibold text-slate-900">
                      {member.employmentType || "Full-Time"} · {member.joined || "—"}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-500 block">Mobile</span>
                    <span className="font-mono font-semibold text-slate-900">
                      {member.mobile || "—"}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-500 block">Email</span>
                    <span className="font-semibold text-slate-900 break-all">
                      {member.email || "—"}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-500 block">
                      Qualification &amp; Exp.
                    </span>
                    <span className="font-semibold text-slate-900">
                      {member.qualification || "—"} ({member.experienceYears || 0} yrs)
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-500 block">
                      Portal Username
                    </span>
                    <span className="font-mono font-semibold text-slate-900">
                      {member.username ||
                        generateDefaultUsername(member.name, member.code)}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-500 block">
                      Portal Password (initial)
                    </span>
                    <span className="font-mono font-semibold text-slate-900">
                      {member.temp_password || "—"}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-500 block">
                      Monthly Payroll
                    </span>
                    <span className="font-mono font-bold text-slate-900 tabular-nums">
                      ₹{Number(member.monthlySalary || 0).toLocaleString("en-IN")}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-500 block">
                      {member.category === "Teaching"
                        ? "Subject Slots"
                        : "Duty Area & Shift"}
                    </span>
                    <span className="font-semibold text-slate-900">{scopeSummary}</span>
                  </div>
                </div>

                <div className="p-4 rounded-xl border border-indigo-100 bg-indigo-50/40 space-y-3">
                  <p className="text-[11px] font-extrabold uppercase tracking-wide text-indigo-800">
                    Quick Actions
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setModal(null);
                        navigate(`/school/id-card/staff/${member._id}`);
                      }}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:border-indigo-300 hover:bg-indigo-50"
                    >
                      Staff ID Card
                    </button>
                    {isTeacherRecord(member) && (
                      <button
                        type="button"
                        onClick={() => {
                          setModal(null);
                          navigate(`/school/teacher-view/${member._id}`);
                        }}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:border-indigo-300 hover:bg-indigo-50"
                      >
                        Open Full Teacher Profile
                      </button>
                    )}
                    {member.model !== "Driver" && (
                      <MessageButton
                        targetId={member._id}
                        targetModel={
                          isTeacherRecord(member) ? "Teacher" : "Staff"
                        }
                        label={
                          isTeacherRecord(member)
                            ? "Message Teacher"
                            : "Message Staff"
                        }
                        className="!rounded-lg !border !border-slate-200 !bg-white !px-3 !py-2 !text-xs !font-semibold !text-slate-700 hover:!border-indigo-300 hover:!bg-indigo-50"
                      />
                    )}
                    {member.mobile && (
                      <a
                        href={`tel:${member.mobile}`}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:border-indigo-300 hover:bg-indigo-50"
                      >
                        <Phone className="w-3 h-3" /> {member.mobile}
                      </a>
                    )}
                    {member.email && (
                      <a
                        href={`mailto:${member.email}`}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:border-indigo-300 hover:bg-indigo-50"
                      >
                        <Mail className="w-3 h-3" /> Email
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setModal(null);
                        navigate("/school/staff-attendance");
                      }}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:border-indigo-300 hover:bg-indigo-50"
                    >
                      Staff Attendance
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setModal(null);
                        navigate("/school/staff-leave");
                      }}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:border-indigo-300 hover:bg-indigo-50"
                    >
                      Staff Leave
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleStatus(member)}
                      disabled={saving}
                      className="rounded-lg border border-amber-200 bg-white px-3 py-2 text-xs font-semibold text-amber-700 hover:bg-amber-50 disabled:opacity-50"
                    >
                      {member.status === "Active"
                        ? "Mark Inactive"
                        : "Mark Active"}
                    </button>
                  </div>
                </div>

                <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900">
                      Granted ERP Module Access ({memberModules.length}/
                      {ALL_ERP_MODULE_IDS.length})
                    </span>
                    {member.isHostelWarden && (
                      <span className="text-[11px] font-semibold text-amber-700">
                        + Hostel Warden Access
                      </span>
                    )}
                  </div>
                  <div className="text-[11.5px] text-slate-700 leading-relaxed">
                    {memberModules.length > 0
                      ? memberModules
                          .map((id) => MODULE_BY_ID[id]?.label || id)
                          .join(" · ")
                      : "No modules assigned."}
                  </div>
                </div>
              </div>
            );
          })()}
      </ModalDialog>
    </div>
  );
};

export default StaffAndTeachers;
