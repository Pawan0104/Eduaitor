import { useEffect, useState, useCallback } from "react";
import axios from "axios";
import { useParams, useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import {
  FaArrowLeft,
  FaIdCard,
  FaPrint,
  FaCalendarCheck,
  FaHome,
  FaBookOpen,
  FaTasks,
  FaEdit,
  FaClock,
  FaPhone,
  FaEnvelope,
  FaFileAlt,
} from "react-icons/fa";
import { useAuth } from "../context/AuthContext";
import MessageButton from "./MessageButton";
import { canModuleAction } from "../utils/submodulePermissions";
import { feeNewApi, feeNewList } from "../lib/feeNewApi";
import {
  effectiveDueStatus,
  findById,
  formatPaise,
  idOf,
  labelFor,
} from "../lib/feeNewUtils";

const API = import.meta.env.VITE_API_URL;

const FEE_VIEW_ROLES = ["school_admin", "staff_admin"];
const EMPTY_FEE_STATE = {
  loading: false,
  assignments: [],
  dues: [],
  meta: null,
};

const feeNumber = (value) => Number(value || 0);
const sumFeePaise = (rows, key) =>
  rows.reduce((total, row) => total + feeNumber(row?.[key]), 0);
const feeDate = (value) => {
  if (!value) return "—";
  const text = String(value);
  return /^\d{4}-\d{2}-\d{2}/.test(text) ? text.slice(0, 10) : text;
};
const feeTitle = (value) => {
  const text = String(value || "");
  return text ? text[0].toUpperCase() + text.slice(1) : "—";
};
const feeStatusClass = (status) => {
  const key = String(status || "").toLowerCase();
  if (["paid", "completed", "active"].includes(key))
    return "bg-emerald-50 text-emerald-700";
  if (["overdue", "cancelled", "rejected", "failed"].includes(key))
    return "bg-red-50 text-red-700";
  return "bg-amber-50 text-amber-700";
};

const DOCUMENT_ENTRIES = [
  { key: "studentPhoto", label: "Student Photo" },
  { key: "fatherPhoto", label: "Father Photo" },
  { key: "motherPhoto", label: "Mother Photo" },
  { key: "guardianPhoto", label: "Guardian Photo" },
  { key: "birthCertificate", label: "Birth Certificate" },
  { key: "transferCertificate", label: "Transfer Certificate" },
  { key: "studentAadhar", label: "Student Aadhar" },
  { key: "fatherAadhar", label: "Father Aadhar" },
  { key: "motherAadhar", label: "Mother Aadhar" },
];

const StudentView = () => {
  const { user } = useAuth();
  const { id } = useParams();
  const navigate = useNavigate();

  const [student, setStudent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [photoBroken, setPhotoBroken] = useState(false);
  const [statusSaving, setStatusSaving] = useState(false);
  const [feeData, setFeeData] = useState(EMPTY_FEE_STATE);
  const [houses, setHouses] = useState([]);
  const [selectedHouseId, setSelectedHouseId] = useState("");
  const [houseSaving, setHouseSaving] = useState(false);

  const isTeacher = user?.role === "teacher_admin";
  const isSchoolAdmin = ["school_admin", "staff_admin"].includes(user?.role);
  const showQuickActions = isTeacher || isSchoolAdmin;
  const portalBase =
    user?.role === "teacher_admin"
      ? "/teacher"
      : user?.role === "staff_admin"
        ? "/staff"
        : "/school";
  const canViewFees = FEE_VIEW_ROLES.includes(user?.role);
  const canEditStudent =
    isSchoolAdmin ||
    (isTeacher && canModuleAction(user, "students", "edit"));
  const canChangeHouse =
    isSchoolAdmin ||
    (isTeacher &&
      (Array.isArray(user?.permissions)
        ? user.permissions.includes("house")
        : true));

  const fetchFeeData = useCallback(async () => {
    if (!canViewFees || !id) {
      setFeeData(EMPTY_FEE_STATE);
      return;
    }
    setFeeData((current) => ({ ...current, loading: true }));
    try {
      const [assignmentsRes, duesRes, metaRes] = await Promise.allSettled([
        feeNewApi.listAssignments({ studentId: id, limit: 500 }),
        feeNewApi.listDues({ studentId: id, limit: 500 }),
        feeNewApi.getMeta(),
      ]);
      const assignments = feeNewList(
        assignmentsRes.status === "fulfilled" ? assignmentsRes.value : null,
      );
      const dues = feeNewList(
        duesRes.status === "fulfilled" ? duesRes.value : null,
      );
      const meta = metaRes.status === "fulfilled" ? metaRes.value : null;
      setFeeData({ loading: false, assignments, dues, meta });
    } catch {
      // Fee history is supplementary; never block the student profile.
      setFeeData(EMPTY_FEE_STATE);
    }
  }, [canViewFees, id]);

  const fetchStudent = useCallback(async () => {
    try {
      const res = await axios.get(`${API}/students/${id}`, {
        withCredentials: true,
      });
      setStudent(res.data.data);
      setSelectedHouseId(
        String(res.data.data?.houseId?._id || res.data.data?.houseId || ""),
      );
      setPhotoBroken(false);
    } catch {
      toast.error("Failed to load student");
      setStudent(null);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    setLoading(true);
    fetchStudent();
    fetchFeeData();
  }, [fetchStudent, fetchFeeData]);

  // Refetch when returning from Edit so changes show immediately
  useEffect(() => {
    const onFocus = () => {
      fetchStudent();
      fetchFeeData();
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [fetchStudent, fetchFeeData]);

  useEffect(() => {
    if (!canChangeHouse) return;
    let cancelled = false;
    axios
      .get(`${API}/house`, { withCredentials: true })
      .then((res) => {
        if (!cancelled) setHouses(res.data?.data || []);
      })
      .catch(() => {
        if (!cancelled) setHouses([]);
      });
    return () => {
      cancelled = true;
    };
  }, [canChangeHouse]);

  const updateHouse = async () => {
    if (!student?._id || houseSaving) return;
    const nextHouseId = selectedHouseId || null;
    try {
      setHouseSaving(true);
      await axios.post(
        `${API}/house/assign`,
        { studentId: student._id, houseId: nextHouseId },
        { withCredentials: true },
      );
      const house = nextHouseId
        ? houses.find((h) => String(h._id) === String(nextHouseId)) || null
        : null;
      setStudent((prev) => ({ ...prev, houseId: house }));
      toast.success(
        house
          ? `${student.firstName || "Student"} assigned to ${house.name}`
          : "House cleared",
      );
    } catch (err) {
      toast.error(err?.response?.data?.message || "Could not update house");
    } finally {
      setHouseSaving(false);
    }
  };

  const toggleActiveStatus = async () => {
    if (!student?._id || statusSaving) return;
    const nextActive = student.isActive === false;
    try {
      setStatusSaving(true);
      const data = new FormData();
      data.append("isActive", nextActive ? "true" : "false");
      const res = await axios.put(`${API}/students/${student._id}`, data, {
        withCredentials: true,
      });
      setStudent(res.data?.data || { ...student, isActive: nextActive });
      toast.success(
        nextActive ? "Student marked Active" : "Student marked Inactive",
      );
    } catch (err) {
      toast.error(err.response?.data?.message || "Could not update status");
    } finally {
      setStatusSaving(false);
    }
  };

  if (loading) return <Loader />;
  if (!student) return <Empty />;

  const isActiveStudent = student.isActive !== false;
  const canToggleStatus = [
    "school_admin",
    "staff_admin",
    "super_admin",
  ].includes(user?.role);

  const docsRaw = student.documents;
  const docs =
    docsRaw && typeof docsRaw.toObject === "function"
      ? docsRaw.toObject()
      : docsRaw || {};
  const extraDocs = Array.isArray(student.extraDocuments)
    ? student.extraDocuments
    : [];
  const studentCreds = student.studentCredentials || {};
  const parentCreds = student.parentCredentials || {};
  const canViewDocuments = [
    "school_admin",
    "staff_admin",
    "teacher_admin",
  ].includes(user?.role);

  const feeAssignments = feeData.assignments.filter(
    (row) => idOf(row?.studentId) === id,
  );
  const sortedFeeAssignments = [...feeAssignments].sort((left, right) =>
    String(right?.createdAt || "").localeCompare(String(left?.createdAt || "")),
  );
  const feeAssignment =
    sortedFeeAssignments.find(
      (row) => row?.approval?.status === "approved",
    ) || sortedFeeAssignments[0] || null;
  const feeDues = feeData.dues
    .filter(
      (row) =>
        idOf(row?.studentId) === id ||
        (feeAssignment && idOf(row?.assignmentId) === idOf(feeAssignment)),
    )
    .sort((left, right) =>
      String(left?.dueDate || "").localeCompare(String(right?.dueDate || "")),
    );
  const feeMetaRaw = feeData.meta?.data ?? feeData.meta ?? {};
  const feeMetaList = (key) => feeNewList(feeMetaRaw[key], []);
  const feeStructures = feeMetaList("structures");
  const feeGroups = feeMetaList("groups");
  const studentClassId = idOf(student.classId);
  const currentStructure =
    feeStructures.find(
      (structure) =>
        structure?.targetType === "class" &&
        idOf(structure?.classId) === studentClassId,
    ) ||
    feeStructures.find((structure) => {
      if (structure?.targetType !== "group") return false;
      const group = feeGroups.find(
        (item) => idOf(item) === idOf(structure?.groupId),
      );
      return (group?.classIds || []).some(
        (classId) => idOf(classId) === studentClassId,
      );
    }) ||
    null;
  const currentStructureTarget =
    currentStructure?.targetType === "group"
      ? `Group: ${labelFor(feeGroups, currentStructure?.groupId)}`
      : `Class: ${labelFor(feeMetaList("classes"), currentStructure?.classId)}`;
  const currentStructureName = currentStructure
    ? `${currentStructure.name || "Fee Structure"}${
        currentStructure.academicYear ? ` · ${currentStructure.academicYear}` : ""
      } · ${currentStructureTarget}`
    : "";
  const currentLines = currentStructure?.lines || [];
  const feeStructure = findById(
    feeStructures,
    feeAssignment?.structureVersionId,
  );
  const feeStructureTarget =
    feeStructure?.targetType === "group"
      ? `Group: ${labelFor(feeMetaList("groups"), feeStructure?.groupId)}`
      : `Class: ${labelFor(feeMetaList("classes"), feeStructure?.classId)}`;
  const feeStructureName = feeStructure
    ? `${feeStructure.name || "Fee Structure"}${
        feeStructure.academicYear ? ` · ${feeStructure.academicYear}` : ""
      } · ${feeStructureTarget}`
    : feeAssignment
      ? `Fee Structure v${feeAssignment.snapshot?.version ?? 0}`
      : "";
  const feeLines = feeAssignment?.snapshot?.lines || [];
  const hasNewFee = Boolean(feeAssignment || feeDues.length || currentStructure);
  const assignedFeePaise = feeAssignment
    ? feeNumber(feeAssignment.netPaise)
    : feeDues.length
      ? sumFeePaise(feeDues, "netPaise")
      : sumFeePaise(currentLines, "originalPaise");
  const assignedFeeLabel =
    feeAssignment || feeDues.length ? "Assigned Fee" : "Structure Total";
  const discountFeePaise = feeAssignment
    ? feeNumber(feeAssignment.discountPaise) +
      feeNumber(feeAssignment.adjustmentPaise)
    : feeDues.reduce(
        (total, row) =>
          total +
          feeNumber(row?.discountPaise) +
          feeNumber(row?.concessionPaise),
        0,
      );
  const paidFeePaise = sumFeePaise(feeDues, "paidPaise");
  const outstandingFeePaise = feeDues.length
    ? sumFeePaise(feeDues, "outstandingPaise")
    : Math.max(0, assignedFeePaise - paidFeePaise);

  const photoUrl = docs.studentPhoto?.url || "";
  const initials =
    `${student.firstName?.[0] || ""}${student.lastName?.[0] || ""}`.toUpperCase() ||
    "?";

  const uploadedCount =
    DOCUMENT_ENTRIES.filter((d) => docs[d.key]?.url).length +
    extraDocs.filter((d) => d?.url).length;

  const quickActionCls =
    "inline-flex items-center gap-1.5 rounded-lg border border-[rgb(var(--border))] bg-[rgb(var(--surface))] px-3 py-2 text-xs font-semibold text-[rgb(var(--text))] hover:border-indigo-300 hover:bg-indigo-50 text-left";
  const messageActionCls =
    "!rounded-lg !border !border-[rgb(var(--border))] !bg-[rgb(var(--surface))] !px-3 !py-2 !text-xs !font-semibold !text-[rgb(var(--text))] hover:!bg-indigo-50";
  const houseColor = student.houseId?.color || "#6366F1";

  return (
    <div className=" min-h-screen">
      <button
        onClick={() => {
          if (!user?.role) return;
          navigate(
            user.role === "teacher_admin"
              ? "/teacher/students"
              : user.role === "staff_admin"
                ? "/staff/students"
                : "/school/students",
          );
        }}
        className="flex items-center gap-2 text-[rgb(var(--text))]  bg-[rgb(var(--primary))] mb-4 cursor-pointer m-4 p-2 rounded-xl print:hidden"
      >
        <FaArrowLeft />
        Back to Students
      </button>

      <div className="bg-[rgb(var(--surface))] px-6 py-5 sm:px-8 border-b-[rgb(var(--border))] print:hidden">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[rgb(var(--text))] text-base sm:text-2xl mb-0.5">
              Student Profile
            </p>
            <p className="text-xs text-[rgb(var(--text-muted))]">
              Status:{" "}
              <span
                className={
                  isActiveStudent
                    ? "font-semibold text-emerald-700"
                    : "font-semibold text-slate-500"
                }
              >
                {isActiveStudent ? "Active" : "Inactive"}
              </span>
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {canToggleStatus && (
              <button
                type="button"
                onClick={toggleActiveStatus}
                disabled={statusSaving}
                className={`px-4 py-2 rounded-lg text-sm font-medium disabled:opacity-60 ${
                  isActiveStudent
                    ? "bg-slate-200 text-slate-800"
                    : "bg-emerald-600 text-white"
                }`}
              >
                {statusSaving
                  ? "Saving…"
                  : isActiveStudent
                    ? "Mark Inactive"
                    : "Mark Active"}
              </button>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="px-4 py-2 bg-slate-700 text-white rounded-lg text-sm font-medium flex items-center gap-2"
            >
              <FaPrint /> Print Form
            </button>
            <button
              type="button"
              onClick={() =>
                navigate(
                  user?.role === "teacher_admin"
                    ? `/teacher/id-card/student/${student._id}`
                    : user?.role === "staff_admin"
                      ? `/staff/id-card/student/${student._id}`
                      : `/school/id-card/student/${student._id}`,
                )
              }
              className="px-4 py-2 bg-emerald-600 text-white rounded-lg text-sm font-medium flex items-center gap-2"
            >
              <FaIdCard /> Download ID Card
            </button>
            {user?.role === "school_admin" && (
              <button
                type="button"
                onClick={() =>
                  navigate(`/school/student-manage/${student._id}`)
                }
                className="px-4 py-2 bg-[rgb(var(--primary))] text-[rgb(var(--text))] rounded-lg text-sm font-medium  transition"
              >
                Edit Student
              </button>
            )}
          </div>
        </div>
      </div>

      <div
        id="student-form-print"
        className="px-4 sm:px-6 lg:px-8 py-6 max-w-7xl mx-auto"
      >
        <div className="mb-4 hidden print:block">
          <h1 className="text-xl font-semibold text-black">Student Form</h1>
          <p className="text-sm text-slate-600">
            {[student.firstName, student.lastName].filter(Boolean).join(" ") ||
              "Student"}
            {student.studentId ? ` · ${student.studentId}` : ""}
          </p>
        </div>
        <div className="bg-[rgb(var(--surface))] rounded-2xl border border-gray-100 shadow-sm p-6 mb-6 flex flex-col sm:flex-row gap-6 items-center sm:items-start text-[rgb(var(--text))]">
          {photoUrl && !photoBroken ? (
            <img
              key={photoUrl}
              src={photoUrl}
              onError={() => setPhotoBroken(true)}
              alt="student"
              className="w-24 h-24 rounded-full object-cover ring-4 ring-indigo-100 shrink-0"
            />
          ) : (
            <div className="w-24 h-24 rounded-full ring-4 ring-indigo-100 shrink-0 flex items-center justify-center bg-indigo-100 text-indigo-700 text-2xl font-bold">
              {initials}
            </div>
          )}
          <div className="flex-1 text-center sm:text-left">
            <h2 className="text-xl font-semibold">
              {student.firstName} {student.lastName}
            </h2>
            <p className="text-[rgb(var(--text))] text-sm mt-1">
              {student.classId?.name || "—"}
              {student.sectionId?.name
                ? ` · Section ${student.sectionId.name}`
                : ""}
              {student.rollNo ? ` · Roll No. ${student.rollNo}` : ""}
            </p>
            <div className="flex flex-wrap gap-2 mt-3 justify-center sm:justify-start">
              {student.studentType && (
                <span className="px-3 py-1 text-xs rounded-full bg-indigo-100 text-indigo-700 font-medium">
                  {student.studentType}
                </span>
              )}
              {student.gender && (
                <span className="px-3 py-1 text-xs rounded-full bg-gray-100 text-gray-600 font-medium">
                  {student.gender}
                </span>
              )}
              {student.bloodGroup && (
                <span className="px-3 py-1 text-xs rounded-full bg-red-50 text-red-600 font-medium">
                  {student.bloodGroup}
                </span>
              )}
            </div>
          </div>

          <div className="flex sm:flex-col gap-4 sm:gap-3 text-center sm:text-right shrink-0">
            <div>
              <p className="text-xs text-[rgb(var(--text))] uppercase tracking-wide">
                Admission
              </p>
              <p className="text-sm font-medium text-[rgb(var(--text))]">
                {formatDate(student.admissionDate)}
              </p>
            </div>
            <div>
              <p className="text-xs text-[rgb(var(--text))] uppercase tracking-wide">
                Student ID
              </p>
              <p className="text-sm font-medium text-[rgb(var(--text))]">
                {student.studentId || "—"}
              </p>
            </div>
            <div>
              <p className="text-xs text-[rgb(var(--text))] uppercase tracking-wide">
                Document
              </p>
              <p className="text-sm font-medium text-[rgb(var(--text))]">
                {student.confirmationStatus === "Confirmed" ? "Yes" : "No"}
              </p>
            </div>
          </div>
        </div>

        {/* Role quick actions — everything for this student in one place */}
        {showQuickActions && (
          <div className="mb-6 bg-[rgb(var(--surface))] rounded-2xl border border-indigo-100 shadow-sm p-5 print:hidden">
            <div className="flex flex-wrap items-start justify-between gap-2 mb-4">
              <div>
                <h3 className="text-base font-semibold text-[rgb(var(--text))] flex items-center gap-2">
                  <FaTasks className="text-[rgb(var(--primary))]" /> Quick Actions
                  for {student.firstName || "Student"}
                </h3>
                <p className="text-xs text-[rgb(var(--text-muted))] mt-0.5">
                  {isTeacher
                    ? "All actions available to a teacher / class teacher for this student — no need to open separate menus."
                    : "All actions available to a school admin for this student — no need to open separate menus."}
                </p>
              </div>
              <span
                className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold text-white"
                style={{ backgroundColor: houseColor }}
              >
                <FaHome size={10} />
                House: {student.houseId?.name || "Unassigned"}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {/* Attendance */}
              <div className="rounded-xl border border-teal-100 bg-teal-50/40 p-3">
                <p className="text-[11px] font-extrabold uppercase tracking-wide text-teal-800 mb-2 flex items-center gap-1.5">
                  <FaCalendarCheck /> Attendance
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      navigate(
                        isTeacher
                          ? `/teacher/attendance/student/${student._id}`
                          : user?.role === "school_admin"
                            ? `/school/attendance/student/${student._id}`
                            : "/staff/students",
                      )
                    }
                    className={quickActionCls}
                  >
                    View Attendance
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      navigate(
                        isTeacher
                          ? "/teacher/attendance/mark"
                          : user?.role === "school_admin"
                            ? "/school/attendance/student"
                            : "/staff/attendance",
                      )
                    }
                    className={quickActionCls}
                  >
                    {isTeacher ? "Mark Class Attendance" : "Student Attendance"}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      navigate(
                        isTeacher
                          ? "/teacher/attendance/report"
                          : user?.role === "school_admin"
                            ? "/school/attendance/dashboard"
                            : "/staff/attendance",
                      )
                    }
                    className={quickActionCls}
                  >
                    {isTeacher ? "Attendance Report" : "Attendance Dashboard"}
                  </button>
                </div>
              </div>

              {/* House */}
              <div className="rounded-xl border border-violet-100 bg-violet-50/40 p-3">
                <p className="text-[11px] font-extrabold uppercase tracking-wide text-violet-800 mb-2 flex items-center gap-1.5">
                  <FaHome /> House
                </p>
                {canChangeHouse ? (
                  <div className="space-y-2">
                    <select
                      value={selectedHouseId}
                      onChange={(e) => setSelectedHouseId(e.target.value)}
                      disabled={houseSaving}
                      className="w-full rounded-lg border border-slate-200 bg-[rgb(var(--surface))] px-2.5 py-2 text-sm"
                    >
                      <option value="">Unassigned</option>
                      {houses
                        .filter(
                          (h) =>
                            h.status === "Active" ||
                            String(h._id) === String(selectedHouseId),
                        )
                        .map((h) => (
                          <option key={h._id} value={h._id}>
                            {h.name}
                            {h.code ? ` (${h.code})` : ""}
                          </option>
                        ))}
                    </select>
                    <button
                      type="button"
                      onClick={updateHouse}
                      disabled={
                        houseSaving ||
                        String(selectedHouseId) ===
                          String(student.houseId?._id || "")
                      }
                      className="w-full rounded-lg bg-violet-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-50"
                    >
                      {houseSaving ? "Updating…" : "Update House"}
                    </button>
                    <p className="text-[11px] text-slate-500">
                      The parent is notified when the house changes.
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">
                    House: {student.houseId?.name || "Unassigned"}. House editing
                    is not enabled for this teacher.
                  </p>
                )}
              </div>

              {/* Daily classroom */}
              <div className="rounded-xl border border-sky-100 bg-sky-50/40 p-3">
                <p className="text-[11px] font-extrabold uppercase tracking-wide text-sky-800 mb-2 flex items-center gap-1.5">
                  <FaBookOpen /> Daily Classroom
                </p>
                <div className="flex flex-wrap gap-2">
                  {isTeacher ? (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          navigate(
                            `/teacher/diary?classId=${studentClassId}&sectionId=${idOf(student.sectionId)}`,
                          )
                        }
                        className={quickActionCls}
                      >
                        Diary / Homework
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          navigate(`/teacher/assignment?classId=${studentClassId}`)
                        }
                        className={quickActionCls}
                      >
                        Create Assignment
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          navigate(
                            `/teacher/subject-content?classId=${studentClassId}`,
                          )
                        }
                        className={quickActionCls}
                      >
                        Subject Content
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate("/teacher/class-test")}
                        className={quickActionCls}
                      >
                        Class Test
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate("/teacher/exam")}
                        className={quickActionCls}
                      >
                        Marks Entry
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate("/teacher/report-card")}
                        className={quickActionCls}
                      >
                        Report Card
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => navigate(`${portalBase}/diary`)}
                        className={quickActionCls}
                      >
                        School Diary
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate("/school/class-test")}
                        className={quickActionCls}
                      >
                        Class Tests
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate("/school/exam-marks-entry")}
                        className={quickActionCls}
                      >
                        Marks Entry
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate("/school/exam-marks")}
                        className={quickActionCls}
                      >
                        Exam Marks
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate(`${portalBase}/report-card`)}
                        className={quickActionCls}
                      >
                        Report Card
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate(`${portalBase}/timetable`)}
                        className={quickActionCls}
                      >
                        Timetable
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate(`${portalBase}/syllabus`)}
                        className={quickActionCls}
                      >
                        Syllabus
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Finance & office (admin/staff only) */}
              {isSchoolAdmin && (
                <div className="rounded-xl border border-emerald-100 bg-emerald-50/40 p-3">
                  <p className="text-[11px] font-extrabold uppercase tracking-wide text-emerald-800 mb-2 flex items-center gap-1.5">
                    <FaFileAlt /> Finance &amp; Office
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        navigate(
                          `${portalBase}/modified-fee-management?tab=collect`,
                        )
                      }
                      className={quickActionCls}
                    >
                      Collect Fee
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        navigate(
                          `${portalBase}/modified-fee-management?tab=payment-history`,
                        )
                      }
                      className={quickActionCls}
                    >
                      Payment History
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        navigate(`${portalBase}/modified-fee-management?tab=dues-list`)
                      }
                      className={quickActionCls}
                    >
                      Dues
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        navigate(`${portalBase}/modified-fee-management?tab=defaulters`)
                      }
                      className={quickActionCls}
                    >
                      Fee Defaulters
                    </button>
                    {user?.role === "school_admin" && (
                      <>
                        <button
                          type="button"
                          onClick={() => navigate("/school/certificates")}
                          className={quickActionCls}
                        >
                          Issue Certificate
                        </button>
                        <button
                          type="button"
                          onClick={() => navigate("/school/certificates/settings")}
                          className={quickActionCls}
                        >
                          Certificate Designs
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => navigate(`${portalBase}/documents`)}
                      className={quickActionCls}
                    >
                      Student Documents
                    </button>
                  </div>
                </div>
              )}

              {/* Communication */}
              <div className="rounded-xl border border-pink-100 bg-pink-50/40 p-3">
                <p className="text-[11px] font-extrabold uppercase tracking-wide text-pink-800 mb-2 flex items-center gap-1.5">
                  <FaEnvelope /> Communication
                </p>
                <div className="flex flex-wrap gap-2 items-center">
                  <MessageButton
                    targetId={student._id}
                    targetModel="Student"
                    label="Message Parent / Student"
                    className={messageActionCls}
                  />
                  {student.fatherMobile && (
                    <a
                      href={`tel:${student.fatherMobile}`}
                      className={quickActionCls}
                    >
                      <FaPhone size={11} /> {student.fatherMobile}
                    </a>
                  )}
                  {student.fatherEmail && (
                    <a
                      href={`mailto:${student.fatherEmail}`}
                      className={quickActionCls}
                    >
                      <FaEnvelope size={11} /> Email Parent
                    </a>
                  )}
                  {user?.role === "school_admin" && (
                    <button
                      type="button"
                      onClick={() => navigate("/school/notification")}
                      className={quickActionCls}
                    >
                      Send Notification
                    </button>
                  )}
                </div>
              </div>

              {/* Profile & records */}
              <div className="rounded-xl border border-amber-100 bg-amber-50/40 p-3">
                <p className="text-[11px] font-extrabold uppercase tracking-wide text-amber-800 mb-2 flex items-center gap-1.5">
                  <FaFileAlt /> Profile &amp; Records
                </p>
                <div className="flex flex-wrap gap-2">
                  {canEditStudent && (
                    <button
                      type="button"
                      onClick={() =>
                        navigate(`${portalBase}/student-manage/${student._id}`)
                      }
                      className={quickActionCls}
                    >
                      <FaEdit size={11} /> Edit Student
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      navigate(`${portalBase}/id-card/student/${student._id}`)
                    }
                    className={quickActionCls}
                  >
                    <FaIdCard size={11} /> ID Card
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate(`${portalBase}/timetable`)}
                    className={quickActionCls}
                  >
                    <FaClock size={11} /> Timetable
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate(`${portalBase}/students`)}
                    className={quickActionCls}
                  >
                    Student List
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {canViewFees && (
          <div className="mb-6">
            {feeData.loading ? (
              <p className="text-xs text-[rgb(var(--text-muted))]">
                Loading fee details…
              </p>
            ) : hasNewFee ? (
              <>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <StatCard
                    label={assignedFeeLabel}
                    value={formatPaise(assignedFeePaise)}
                    color="bg-blue-100 text-blue-900"
                  />
                  <StatCard
                    label="Concession"
                    value={formatPaise(discountFeePaise)}
                    color="bg-amber-100 text-amber-900"
                  />
                  <StatCard
                    label="Total Paid"
                    value={formatPaise(paidFeePaise)}
                    color="bg-indigo-100 text-indigo-900"
                  />
                  <StatCard
                    label="Outstanding"
                    value={formatPaise(outstandingFeePaise)}
                    color="bg-green-100 text-green-900"
                  />
                </div>
                <p className="mt-2 text-xs text-[rgb(var(--text-muted))]">
                  Fee figures come from Fee Management (New)
                  {feeStructureName ? ` · ${feeStructureName}` : ""}.
                </p>
              </>
            ) : (
              <p className="text-xs text-[rgb(var(--text-muted))]">
                No published matching Fee Management (New) structure or assignment found. Open Fee Management (New) to assign and reconcile fees; no classic fee record is shown.
              </p>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 mb-4 ">
          <Section title="Student Details" icon="👤">
            <Row label="First Name" value={student.firstName} />
            <Row label="Last Name" value={student.lastName} />
            <Row label="Date of Birth" value={formatDate(student.dob)} />
            <Row label="Gender" value={student.gender} />
            <Row label="Blood Group" value={student.bloodGroup} />
            <Row
              label="Admission Date"
              value={formatDate(student.admissionDate)}
            />
          </Section>

          {(user?.role === "school_admin" ||
            user?.role === "staff_admin" ||
            user?.role === "teacher_admin") && (
            <Section title="Class Details" icon="🏫">
              <Row label="Class" value={student.classId?.name} />
              <Row label="Section" value={student.sectionId?.name} />
              <Row label="Roll Number" value={student.rollNo} />
              <Row label="Student Type" value={student.studentType} />
              <Row
                label="House"
                value={
                  student.houseId?.name
                    ? `${student.houseId.name}${student.houseId.code ? ` (${student.houseId.code})` : ""}`
                    : "Unassigned"
                }
              />
            </Section>
          )}

          <Section title="Previous School" icon="📚">
            <Row label="School Name" value={student.previousSchoolName} />
            <Row label="Class" value={student.previousSchoolClass} />
            <Row label="Result" value={student.previousSchoolResult} />
          </Section>

          <Section title="Father Details" icon="👨">
            <Row label="Name" value={student.fatherName} />
            <Row label="Mobile" value={student.fatherMobile} />
            <Row label="Email" value={student.fatherEmail} />
            {docs.fatherPhoto?.url && (
              <div className="pt-2">
                <img
                  src={docs.fatherPhoto.url}
                  alt="Father"
                  className="w-12 h-12 rounded-full object-cover ring-2 ring-gray-100"
                />
              </div>
            )}
          </Section>

          <Section title="Mother Details" icon="👩">
            <Row label="Name" value={student.motherName} />
            <Row label="Mobile" value={student.motherMobile} />
            <Row label="Email" value={student.motherEmail} />
            {docs.motherPhoto?.url && (
              <div className="pt-2">
                <img
                  src={docs.motherPhoto.url}
                  alt="Mother"
                  className="w-12 h-12 rounded-full object-cover ring-2 ring-gray-100"
                />
              </div>
            )}
          </Section>

          {user?.role === "school_admin" && (
            <Section title="Guardian Details" icon="🧑">
              <Row label="Guardian Name" value={student.guardianName} />
              <Row label="Mobile" value={student.guardianMobile} />
              <Row label="Relation" value={student.guardianRelation} />
              <Row label="Address" value={student.address} />
            </Section>
          )}
        </div>

        {/* Documents — full width so TC / PDF / downloads are obvious */}
        {canViewDocuments && (
          <div className="mb-4">
            <Section
              title={`Documents${uploadedCount ? ` (${uploadedCount})` : ""}`}
              icon="📄"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {DOCUMENT_ENTRIES.map((item) => (
                  <DocRow
                    key={item.key}
                    label={item.label}
                    file={docs[item.key]}
                  />
                ))}
                {extraDocs.map((doc, idx) => (
                  <DocRow
                    key={doc.fieldName || doc.label || idx}
                    label={
                      doc.label ||
                      doc.fieldName ||
                      `Extra document ${idx + 1}`
                    }
                    file={doc}
                  />
                ))}
              </div>
              {uploadedCount === 0 && (
                <p className="text-xs text-[rgb(var(--text-muted))] pt-2">
                  No documents uploaded yet. Use Edit Student → Documents to
                  upload photos, TC, Aadhaar, and certificates.
                </p>
              )}
            </Section>
          </div>
        )}

        {user?.role === "school_admin" && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 print:hidden">
            <CredentialsCard
              title="Student Login"
              icon="🎓"
              creds={studentCreds}
            />
            <CredentialsCard
              title="Parent Login"
              icon="🔐"
              creds={parentCreds}
            />
          </div>
        )}

        {canViewFees && (
          <div className="mb-4">
            <Section title="Fee Details (New Fee Management)" icon="💰">
              {feeData.loading ? (
                <p className="text-xs text-[rgb(var(--text-muted))]">
                  Loading fee details…
                </p>
              ) : !hasNewFee ? (
                <p className="text-xs text-[rgb(var(--text-muted))]">
                  No published fee structure, assignment or dues are linked to
                  this student in the new Fee Management workspace yet.
                </p>
              ) : (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2">
                    <Row
                      label="Current Structure"
                      value={currentStructureName || "—"}
                    />
                    <Row
                      label="Assigned Structure"
                      value={feeStructureName || "—"}
                    />
                    <Row
                      label="Status"
                      value={
                        feeAssignment
                          ? feeTitle(
                              feeAssignment.approval?.status ||
                                (feeAssignment.approvedAt
                                  ? "approved"
                                  : "draft"),
                            )
                          : "Dues only"
                      }
                    />
                    <Row
                      label="Assigned"
                      value={formatPaise(assignedFeePaise)}
                    />
                    <Row
                      label="Concession"
                      value={formatPaise(discountFeePaise)}
                    />
                    <Row label="Paid" value={formatPaise(paidFeePaise)} />
                    <Row
                      label="Outstanding"
                      value={formatPaise(outstandingFeePaise)}
                    />
                  </div>

                  <FeeLinesTable
                    title="Current published structure"
                    hint="Updates from the latest published structure for this class/group."
                    lines={currentLines}
                  />

                  {feeLines.length > 0 && (
                    <FeeLinesTable
                      title="Assigned structure snapshot"
                      hint="Frozen with this student's assignment; existing dues are not changed by later structure versions."
                      lines={feeLines}
                    />
                  )}

                  {feeDues.length > 0 && (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs border-collapse">
                        <thead>
                          <tr className="text-left text-[rgb(var(--text-muted))] border-b border-[rgb(var(--border))]">
                            <th className="py-2 pr-3">Due</th>
                            <th className="py-2 pr-3">Date</th>
                            <th className="py-2 pr-3 text-right">Amount</th>
                            <th className="py-2 pr-3 text-right">Paid</th>
                            <th className="py-2 pr-3 text-right">Balance</th>
                            <th className="py-2 text-right">Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {feeDues.map((due, index) => {
                            const status = effectiveDueStatus(due);
                            return (
                              <tr
                                key={due?._id || `${due?.planLineId}-${index}`}
                                className="border-b border-[rgb(var(--border))]/60 last:border-0"
                              >
                                <td className="py-2 pr-3 font-medium">
                                  {due?.label || due?.headName || "Fee"}
                                  {due?.collectionType === "One Time" && (
                                    <span className="ml-1 text-[10px] text-amber-700">
                                      · One Time
                                    </span>
                                  )}
                                </td>
                                <td className="py-2 pr-3">
                                  {feeDate(due?.dueDate)}
                                </td>
                                <td className="py-2 pr-3 text-right">
                                  {formatPaise(due?.netPaise)}
                                </td>
                                <td className="py-2 pr-3 text-right">
                                  {formatPaise(due?.paidPaise)}
                                </td>
                                <td className="py-2 pr-3 text-right">
                                  {formatPaise(due?.outstandingPaise)}
                                </td>
                                <td className="py-2 text-right">
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${feeStatusClass(status)}`}
                                  >
                                    {feeTitle(status)}
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </Section>
          </div>
        )}
      </div>

      <style>{`
        @media print {
          body * { visibility: hidden !important; }
          #student-form-print, #student-form-print * { visibility: visible !important; }
          #student-form-print {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
            max-width: none;
            margin: 0;
            padding: 12mm;
            background: #fff !important;
            color: #111 !important;
            box-shadow: none !important;
          }
          #student-form-print .shadow-sm,
          #student-form-print .rounded-2xl,
          #student-form-print .rounded-xl {
            box-shadow: none !important;
          }
          #student-form-print a { color: inherit; text-decoration: none; }
          @page { size: auto; margin: 10mm; }
        }
      `}</style>
    </div>
  );
};

export default StudentView;

/* ================= SUB-COMPONENTS ================= */

const Section = ({ title, icon, children }) => (
  <div className="bg-[rgb(var(--surface))] rounded-2xl border border-[rgb(var(--border))] shadow-sm p-5">
    <div className="flex items-center gap-2 mb-4">
      <span className="text-base">{icon}</span>
      <h3 className="text-base font-semibold text-[rgb(var(--text))]">
        {title}
      </h3>
    </div>
    <div className="space-y-2.5 text-sm">{children}</div>
  </div>
);

const Row = ({ label, value }) => (
  <div className="flex justify-between gap-3 py-0.5">
    <span className="text-[rgb(var(--text-muted))] shrink-0">{label}</span>
    <span className="font-medium text-[rgb(var(--text))] text-right">
      {value || "—"}
    </span>
  </div>
);

const FeeLinesTable = ({ title, hint, lines = [] }) => (
  <div>
    {title && (
      <p className="mb-1 text-xs font-semibold text-[rgb(var(--text))]">
        {title}
      </p>
    )}
    {hint && (
      <p className="mb-2 text-[11px] text-[rgb(var(--text-muted))]">{hint}</p>
    )}
    {lines.length === 0 ? (
      <p className="text-xs text-[rgb(var(--text-muted))]">
        No fee heads in this structure.
      </p>
    ) : (
      <div className="overflow-x-auto">
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="text-left text-[rgb(var(--text-muted))] border-b border-[rgb(var(--border))]">
              <th className="py-2 pr-3">Fee Head</th>
              <th className="py-2 pr-3">Type</th>
              <th className="py-2 pr-3">Frequency</th>
              <th className="py-2 pr-3 text-right">Total</th>
              <th className="py-2 pr-3 text-right">Per Installment</th>
              <th className="py-2 text-right">First Due</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((line, index) => {
              const oneTime = line?.collectionType === "One Time";
              return (
                <tr
                  key={line?._id || `${line?.headId}-${index}`}
                  className="border-b border-[rgb(var(--border))]/60 last:border-0"
                >
                  <td className="py-2 pr-3 font-medium">
                    {line?.headName || "Fee Head"}
                  </td>
                  <td className="py-2 pr-3">
                    {oneTime ? "One Time" : "Recurring"}
                  </td>
                  <td className="py-2 pr-3">
                    {oneTime ? "—" : feeTitle(line?.frequency)}
                  </td>
                  <td className="py-2 pr-3 text-right">
                    {formatPaise(line?.originalPaise)}
                  </td>
                  <td className="py-2 pr-3 text-right">
                    {formatPaise(
                      oneTime
                        ? feeNumber(line?.originalPaise ?? line?.netPaise)
                        : feeNumber(
                            line?.installmentAmountPaise || line?.netPaise,
                          ),
                    )}
                  </td>
                  <td className="py-2 text-right">{feeDate(line?.dueDate)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    )}
  </div>
);

const DocRow = ({ label, file }) => {
  const url = file?.url || "";
  const type = (file?.type || "").toLowerCase();
  const isPdf =
    type === "application/pdf" || /\.pdf(\?|$)/i.test(url);
  const isImage =
    url &&
    !isPdf &&
    (/\.(png|jpe?g|gif|webp|bmp|svg)(\?|$)/i.test(url) ||
      /\/image\/upload\//i.test(url) ||
      type.startsWith("image/"));

  return (
    <div className="flex items-start justify-between gap-3 p-3 rounded-xl border border-[rgb(var(--border))] bg-[rgb(var(--bg))]/30">
      <div className="min-w-0 flex-1">
        <p className="text-[rgb(var(--text-muted))] text-xs mb-1">{label}</p>
        {url ? (
          <div className="flex flex-wrap gap-2 mt-0.5">
            <a
              href={url}
              target="_blank"
              rel="noreferrer"
              className="text-indigo-600 font-medium hover:underline text-sm"
            >
              {isPdf ? "Preview PDF" : "View"} ↗
            </a>
            <a
              href={url}
              download
              target="_blank"
              rel="noreferrer"
              className="text-emerald-700 font-medium hover:underline text-sm"
            >
              Download
            </a>
          </div>
        ) : (
          <span className="text-[rgb(var(--text-muted))] text-sm opacity-60">
            Not uploaded
          </span>
        )}
      </div>
      {url && isImage && (
        <a href={url} target="_blank" rel="noreferrer" className="shrink-0">
          <img
            src={url}
            alt={label}
            className="w-14 h-14 rounded-lg object-cover border border-[rgb(var(--border))]"
          />
        </a>
      )}
      {url && isPdf && (
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          className="shrink-0 w-14 h-14 rounded-lg border border-[rgb(var(--border))] bg-rose-50 text-rose-700 flex flex-col items-center justify-center text-[10px] font-bold"
        >
          PDF
        </a>
      )}
    </div>
  );
};

const StatCard = ({ label, value, color }) => (
  <div className={`rounded-xl p-4 ${color}`}>
    <p className="text-xs uppercase tracking-wide opacity-70 mb-1">{label}</p>
    <p className="text-lg font-semibold">{value}</p>
  </div>
);

const CredentialsCard = ({ title, icon, creds }) => {
  const { user } = useAuth();
  return (
  <div className="bg-[rgb(var(--surface))] rounded-2xl border border-gray-100 shadow-sm p-5">
    <div className="flex items-center gap-2 mb-4">
      <span className="text-base">{icon}</span>
      <h3 className="text-base font-semibold text-[rgb(var(--text))]">
        {title}
      </h3>
      <span className="ml-auto text-xs text-[rgb(var(--text-muted))] bg-[rgb(var(--surface))] border border-[rgb(var(--border))] px-2 py-0.5 rounded-full">
        Dev visible
      </span>
    </div>

    <div className="flex flex-col sm:flex-row gap-3">
      <div className="flex-1 bg-[rgb(var(--primary))] border border-indigo-100 rounded-xl p-4">
        <p className="text-xs text-[rgb(var(--text))] uppercase tracking-wide mb-1">
          Username
        </p>
        <p className="text-base font-semibold text-[rgb(var(--text))]">
          {creds.username || "—"}
        </p>
      </div>
      <div className="flex-1 bg-[rgb(var(--primary))] border border-purple-100 rounded-xl p-4">
        <p className="text-xs text-[rgb(var(--text))] uppercase tracking-wide mb-1">
          Password (temp)
        </p>
        <p className="text-base font-semibold text-[rgb(var(--text))] tracking-widest">
          {creds.temp_password || "—"}
        </p>
        {user?.role === "school_admin" && (
          <button
            type="button"
            onClick={async () => {
              const np = window.prompt("Enter new password for student (min 4 chars):");
              if (!np) return;
              if (np.length < 4) return toast.error("Password too short");
              try {
                await axios.post(
                  `${API}/auth/admin/student-password`,
                  { newPassword: np, studentId: student._id },
                  { withCredentials: true },
                );
                toast.success("Student password updated");
                // refresh student
                if (typeof fetchStudent === "function") fetchStudent();
              } catch (e) {
                toast.error(e?.response?.data?.message || "Failed to update password");
              }
            }}
            className="mt-2 text-xs font-bold text-white bg-[rgb(var(--primary-dark, var(--primary)))] px-3 py-1 rounded-lg"
          >
            Update Password
          </button>
        )}
      </div>
    </div>

    <div className="flex justify-between gap-3 mt-3 pt-3 border-t border-[rgb(var(--border))] text-sm">
      <span className="text-[rgb(var(--text-muted))]">First-time login</span>
      <span className="font-medium text-[rgb(var(--text))]">
        {creds.firstTimeLogin === false ? "No — password changed" : "Yes"}
      </span>
    </div>
  </div>
);
};

const Loader = () => (
  <div className="min-h-screen flex items-center justify-center text-[rgb(var(--text-muted))]">
    Loading...
  </div>
);

const Empty = () => (
  <div className="min-h-screen flex items-center justify-center text-[rgb(var(--text))]">
    Student not found
  </div>
);

const formatDate = (date) => {
  if (!date) return "—";
  return new Date(date).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};
