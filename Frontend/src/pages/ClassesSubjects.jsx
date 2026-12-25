import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import { toast } from "react-toastify";
import { useAuth } from "../context/AuthContext";
import LoadingSpinner from "../components/LoadingSpinner";
import AcademicSetupNav from "../components/AcademicSetupNav";
import EditClassModal from "../components/EditClassModal";
import { sortClassesByName } from "../utils/sortClasses";
import { getSchoolStreamNames } from "../utils/streamNames";
import useSelectedClassId, { getSelectedClassId } from "../hooks/useSelectedClassId";
import { notifyAcademicDataChanged } from "../utils/academicDataEvents";

const API = import.meta.env.VITE_API_URL;

export default function ClassesSubjects() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isTeacher = user?.role === "teacher_admin";

  const [classes, setClasses] = useState([]);
  const [sections, setSections] = useState([]);
  const [streams, setStreams] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedClassId, setSelectedClassId] = useSelectedClassId();
  const [activeTab, setActiveTab] = useState("classes");

  // New Class modal state
  const [newClassOpen, setNewClassOpen] = useState(false);
  // Roster modal state
  const [rosterOpen, setRosterOpen] = useState(false);
  const [rosterSection, setRosterSection] = useState(null);
  const [sectionMenuIndex, setSectionMenuIndex] = useState(null);
  const [rosterStudents, setRosterStudents] = useState([]);
  const [rosterUnassigned, setRosterUnassigned] = useState([]);
  const [rosterMonitor, setRosterMonitor] = useState(null);
  const [assignPanelOpen, setAssignPanelOpen] = useState(false);
  const [assigningStudentId, setAssigningStudentId] = useState(null);
  // Shift students between sections
  const [shiftOpen, setShiftOpen] = useState(false);
  const [shiftFromId, setShiftFromId] = useState("");
  const [shiftToId, setShiftToId] = useState("");
  const [shiftAllStudents, setShiftAllStudents] = useState([]);
  const [shiftSelected, setShiftSelected] = useState([]);
  const [shiftLoading, setShiftLoading] = useState(false);
  const [shifting, setShifting] = useState(false);
  const [rollNoOpen, setRollNoOpen] = useState(false);
  const [rollNoSection, setRollNoSection] = useState(null);
  const [rollNoStudents, setRollNoStudents] = useState([]);
  const [rollNoLoading, setRollNoLoading] = useState(false);
  const [rollNoOrder, setRollNoOrder] = useState("alpha");
  const [rollNoStart, setRollNoStart] = useState(1);
  // Add Section modal state
  const [newSectionOpen, setNewSectionOpen] = useState(false);
  const [newSectionNames, setNewSectionNames] = useState("");
  const [newSectionCapacity, setNewSectionCapacity] = useState(40);
  const [newSectionRoom, setNewSectionRoom] = useState("");
  // Assign existing stream to class modal state
  const [assignStreamOpen, setAssignStreamOpen] = useState(false);
  const [selectedStreamIds, setSelectedStreamIds] = useState([]);
  // Edit Section modal state
  const [editSectionOpen, setEditSectionOpen] = useState(false);
  const [editSectionClass, setEditSectionClass] = useState(null);
  const [editSectionDetail, setEditSectionDetail] = useState(null);
  const [editSectionName, setEditSectionName] = useState("");
  const [editSectionCapacity, setEditSectionCapacity] = useState(40);
  const [editSectionRoom, setEditSectionRoom] = useState("");
  const [rosterLoading, setRosterLoading] = useState(false);
  const [newClassName, setNewClassName] = useState("");
  const [sectionCount, setSectionCount] = useState(2);
  const [sectionNames, setSectionNames] = useState(["A", "B"]);
  const [sectionInput, setSectionInput] = useState("A, B");
  const [maxStrength, setMaxStrength] = useState(40);
  const [roomNumber, setRoomNumber] = useState("");
  const [streamMode, setStreamMode] = useState("direct"); // "direct" | "streams"
  const [availableClassStreams, setAvailableClassStreams] = useState([]);
  const [selectedStreams, setSelectedStreams] = useState([]);
  const [creatingClass, setCreatingClass] = useState(false);

  // Full class-edit modal state
  const [editClassOpen, setEditClassOpen] = useState(false);
  const [editClassData, setEditClassData] = useState(null);

  const fetchAll = async () => {
    try {
      setLoading(true);
      if (isTeacher) {
        const [cls] = await Promise.all([
          axios.get(`${API}/classes/teacher/my-classes`, { withCredentials: true }),
        ]);
        setClasses(sortClassesByName(cls.data.classes || []));
      } else {
        const [cls, sec, strm] = await Promise.all([
          axios.get(`${API}/classes/all`, { withCredentials: true }),
          axios.get(`${API}/sections/all`, { withCredentials: true }),
          axios.get(`${API}/streams/all`, { params: { status: "Active" }, withCredentials: true }),
        ]);
        setClasses(sortClassesByName(cls.data.classes || []));
        setSections(sec.data.sections || []);
        setStreams(strm.data?.streams || strm.data?.data || []);
      }
    } catch {
      toast.error("Failed to load data");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAll();
  }, []);

  useEffect(() => {
    if (!classes.length) return;
    const stored = getSelectedClassId();
    const next = classes.some((c) => c._id === stored) ? stored : classes[0]._id;
    if (next !== selectedClassId) setSelectedClassId(next);
  }, [classes, selectedClassId]);

  const selectedClass = classes.find((c) => c._id === selectedClassId);

  const sectionsForClass = (cls) =>
    (cls?.details || []).map((d) => {
      const sec = sections.find((s) => s._id === (d.sectionId?._id || d.sectionId));
      return { ...d, sectionName: sec?.name || sec?.sectionName || "Section" };
    });

  const streamsForClass = (cls) => {
    const classId = String(cls?._id || "");
    return (streams || []).filter(
      (st) =>
        (cls?.streamIds || []).map(String).includes(String(st._id)) ||
        (st.classIds || []).map(String).includes(classId),
    );
  };

  const loadRoster = async (sectionDetail, { openAssign = false } = {}) => {
    if (!selectedClass || !sectionDetail) return;
    setRosterSection(sectionDetail);
    setRosterOpen(true);
    setRosterLoading(true);
    setRosterStudents([]);
    setRosterUnassigned([]);
    setRosterMonitor(null);
    setAssignPanelOpen(openAssign);
    try {
      // Default API page size is 10, so a section could look empty even when
      // the class has students beyond the first page.
      const res = await axios.get(`${API}/students`, {
        params: { classId: selectedClass._id, status: "all", limit: "all" },
        withCredentials: true,
      });
      const all = res.data?.data || res.data || [];
      const list = Array.isArray(all) ? all : [];
      const secId = sectionDetail.sectionId?._id || sectionDetail.sectionId;
      setRosterStudents(
        list.filter(
          (st) => String(st.sectionId?._id || st.sectionId) === String(secId),
        ),
      );
      setRosterUnassigned(
        list.filter((st) => !(st.sectionId?._id || st.sectionId)),
      );
    } catch (err) {
      toast.error(err?.response?.data?.message || "Failed to load roster.");
    } finally {
      setRosterLoading(false);
    }
  };

  const assignStudentToRosterSection = async (student) => {
    if (!rosterSection || assigningStudentId) return;
    const secId = rosterSection.sectionId?._id || rosterSection.sectionId;
    if (!secId) {
      toast.error("This section is not saved yet.");
      return;
    }
    setAssigningStudentId(student._id);
    try {
      await axios.put(
        `${API}/students/${student._id}`,
        { sectionId: secId },
        { withCredentials: true },
      );
      const name =
        `${student.firstName || ""} ${student.lastName || ""}`.trim() ||
        "Student";
      toast.success(`${name} assigned to Section ${rosterSection.sectionName}`);
      setRosterUnassigned((prev) =>
        prev.map((x) => (x._id === student._id ? { ...x, __assigned: true } : x)),
      );
      setRosterStudents((prev) => [
        ...prev,
        { ...student, sectionId: secId },
      ]);
      setClasses((prev) =>
        prev.map((c) => {
          if (c._id !== selectedClass._id) return c;
          return {
            ...c,
            details: (c.details || []).map((d) =>
              String(d.sectionId?._id || d.sectionId) === String(secId)
                ? { ...d, studentCount: (Number(d.studentCount) || 0) + 1 }
                : d,
            ),
          };
        }),
      );
      notifyAcademicDataChanged();
    } catch (err) {
      toast.error(err?.response?.data?.message || "Failed to assign student.");
    } finally {
      setAssigningStudentId(null);
    }
  };

  const deleteSectionFromClass = async (d) => {
    const secId = sectionKey(d);
    if (!secId) {
      toast.error("This section is not saved yet.");
      return;
    }
    if (sectionsForClass(selectedClass).length <= 1) {
      toast.error("A class must keep at least one section.");
      return;
    }
    const enrolled = Number(d.studentCount) || 0;
    if (enrolled > 0) {
      toast.error(
        `Cannot delete Section ${d.sectionName}: ${enrolled} student(s) are assigned. Shift them to another section first.`,
      );
      return;
    }
    if (!window.confirm(`Delete section ${d.sectionName}? This cannot be undone.`)) return;
    try {
      await axios.delete(
        `${API}/classes/${selectedClass._id}/sections/${secId}`,
        { withCredentials: true },
      );
      toast.success(`Section ${d.sectionName} deleted.`);
      setClasses((prev) =>
        prev.map((c) =>
          c._id === selectedClass._id
            ? {
                ...c,
                details: (c.details || []).filter(
                  (x) => sectionKey(x) !== secId,
                ),
              }
            : c,
        ),
      );
      notifyAcademicDataChanged();
    } catch (err) {
      toast.error(err?.response?.data?.message || "Failed to delete section.");
    }
  };

  const openEditClassModal = (cls) => {
    setEditClassData(cls);
    setEditClassOpen(true);
  };

  /* ---------------- SHIFT STUDENTS BETWEEN SECTIONS ---------------- */

  const shiftSections = selectedClass ? sectionsForClass(selectedClass) : [];
  const sectionKey = (d) => String(d?.sectionId?._id || d?.sectionId || "");
  const shiftFromStudents = shiftAllStudents.filter(
    (st) => String(st.sectionId?._id || st.sectionId) === shiftFromId,
  );
  const shiftToSection = shiftSections.find((d) => sectionKey(d) === shiftToId);
  const shiftFromSection = shiftSections.find((d) => sectionKey(d) === shiftFromId);
  const shiftFreeSeats = shiftToSection
    ? Math.max(
        (Number(shiftToSection.capacity) || 0) -
          (Number(shiftToSection.studentCount) || 0),
        0,
      )
    : 0;

  const openShiftModal = async () => {
    if (!selectedClass) {
      toast.error("Select a class first.");
      return;
    }
    const secs = sectionsForClass(selectedClass);
    if (secs.length < 2) {
      toast.error("At least 2 sections are needed to shift students.");
      return;
    }
    setShiftOpen(true);
    setShiftFromId(sectionKey(secs[0]));
    setShiftToId(sectionKey(secs[1]));
    setShiftSelected([]);
    setShiftAllStudents([]);
    setShiftLoading(true);
    try {
      const res = await axios.get(`${API}/students`, {
        params: { classId: selectedClass._id, status: "all", limit: "all" },
        withCredentials: true,
      });
      const all = res.data?.data || res.data || [];
      setShiftAllStudents(Array.isArray(all) ? all : []);
    } catch (err) {
      toast.error(err?.response?.data?.message || "Failed to load students.");
    } finally {
      setShiftLoading(false);
    }
  };

  const toggleShiftStudent = (id) => {
    setShiftSelected((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const moveShiftStudents = async () => {
    if (shifting) return;
    if (!shiftFromId || !shiftToId) {
      toast.error("Select both sections.");
      return;
    }
    if (shiftFromId === shiftToId) {
      toast.error("Choose two different sections.");
      return;
    }
    if (shiftSelected.length === 0) {
      toast.error("Select at least one student.");
      return;
    }
    if (shiftSelected.length > shiftFreeSeats) {
      toast.error(
        `Only ${shiftFreeSeats} seat(s) free in ${shiftToSection?.sectionName || "the target section"}.`,
      );
      return;
    }
    setShifting(true);
    let moved = 0;
    let failed = 0;
    let lastError = "";
    for (const id of shiftSelected) {
      try {
        await axios.put(
          `${API}/students/${id}`,
          { sectionId: shiftToId },
          { withCredentials: true },
        );
        moved += 1;
      } catch (err) {
        failed += 1;
        lastError = err?.response?.data?.message || "Failed";
      }
    }
    if (moved > 0) {
      setClasses((prev) =>
        prev.map((c) => {
          if (c._id !== selectedClass._id) return c;
          return {
            ...c,
            details: (c.details || []).map((d) => {
              const key = String(d.sectionId?._id || d.sectionId);
              if (key === shiftFromId)
                return {
                  ...d,
                  studentCount: Math.max(
                    0,
                    (Number(d.studentCount) || 0) - moved,
                  ),
                };
              if (key === shiftToId)
                return {
                  ...d,
                  studentCount: (Number(d.studentCount) || 0) + moved,
                };
              return d;
            }),
          };
        }),
      );
      setShiftAllStudents((prev) =>
        prev.map((st) =>
          shiftSelected.includes(st._id) ? { ...st, sectionId: shiftToId } : st,
        ),
      );
      notifyAcademicDataChanged();
    }
    setShiftSelected([]);
    if (moved > 0) toast.success(`${moved} student(s) shifted successfully.`);
    if (failed > 0)
      toast.error(
        `${failed} student(s) could not be shifted${lastError ? `: ${lastError}` : "."}`,
      );
    setShifting(false);
  };

  const openAssignStreamModal = () => {
    if (!selectedClass) {
      toast.error("Select a class first.");
      return;
    }
    const alreadyLinked = new Set(
      [
        ...(selectedClass.streamIds || []),
        ...streamsForClass(selectedClass),
      ]
        .map((s) => String(s?._id || s))
        .filter(Boolean),
    );
    setSelectedStreamIds([...alreadyLinked]);
    setAssignStreamOpen(true);
  };

  const toggleAssignStream = (streamId) => {
    const key = String(streamId);
    setSelectedStreamIds((prev) =>
      prev.includes(key) ? prev.filter((id) => id !== key) : [...prev, key],
    );
  };

  const buildClassPayload = (cls, streamIds) => ({
    name: cls.name,
    status: cls.status || "Active",
    streamIds,
    details: (cls.details || []).map((d) => ({
      _id: d._id,
      sectionId: d.sectionId?._id || d.sectionId || null,
      roomNumber: d.roomNumber || "",
      teacherId: d.teacherId?._id || d.teacherId || null,
      capacity: d.capacity || 40,
      subjectTeachers: (d.subjectTeachers || []).map((st) => ({
        subjectId: st.subjectId?._id || st.subjectId,
        teacherId: st.teacherId?._id || st.teacherId || null,
      })),
    })),
  });

  const assignStreamsToClass = async () => {
    if (!selectedClass) return;
    if (!selectedStreamIds.length) {
      toast.error("Select at least one stream");
      return;
    }
    try {
      await axios.put(
        `${API}/classes/update/${selectedClass._id}`,
        buildClassPayload(selectedClass, selectedStreamIds),
        { withCredentials: true },
      );
      toast.success("Streams assigned to this class successfully!");
      notifyAcademicDataChanged();
      setAssignStreamOpen(false);
      await fetchAll();
    } catch (err) {
      toast.error(err?.response?.data?.message || "Failed to assign streams.");
    }
  };

  const unassignStreamFromClass = async (streamId, keepModalOpen = false) => {
    if (!selectedClass) return;
    const key = String(streamId);
    const streamName = streams.find((s) => String(s._id) === key)?.name;
    if (!window.confirm(`Remove stream "${streamName || "this stream"}" from this class? This cannot be undone.`)) return;
    const nextStreamIds = (selectedClass.streamIds || [])
      .map((s) => String(s?._id || s))
      .filter((id) => id && id !== key);
    try {
      await axios.put(
        `${API}/classes/update/${selectedClass._id}`,
        buildClassPayload(selectedClass, nextStreamIds),
        { withCredentials: true },
      );
      setSelectedStreamIds((prev) => prev.filter((id) => id !== key));
      toast.success("Stream removed from this class.");
      notifyAcademicDataChanged();
      if (!keepModalOpen) setAssignStreamOpen(false);
      await fetchAll();
    } catch (err) {
      toast.error(err?.response?.data?.message || "Failed to remove stream from class.");
    }
  };

  const totalSeats = sectionNames.length * (maxStrength || 0);

  const applySectionCount = (n) => {
    setSectionCount(n);
    const names = [];
    for (let i = 0; i < n; i++) names.push(String.fromCharCode(65 + i));
    setSectionNames(names);
    setSectionInput(names.join(", "));
  };

  const handleSectionInput = (val) => {
    setSectionInput(val);
    const names = val.split(",").map((x) => x.trim()).filter(Boolean);
    if (names.length > 0) {
      setSectionNames(names);
      setSectionCount(names.length);
    }
  };

  const updateSectionName = (index, value) => {
    setSectionNames((prev) =>
      prev.map((name, idx) => (idx === index ? value : name)),
    );
    setSectionInput((prev) => {
      const values = prev.split(",").map((part, idx) =>
        idx === index ? value : part.trim(),
      );
      return values.join(", ");
    });
  };

  const isClassStreamSelected = (name) =>
    selectedStreams.some(
      (s) => String(s).toLowerCase() === String(name).trim().toLowerCase(),
    );

  const toggleClassStreamSelection = (name) => {
    const key = String(name).toLowerCase();
    setSelectedStreams((prev) => {
      if (prev.some((s) => String(s).toLowerCase() === key)) {
        return prev.filter((s) => String(s).toLowerCase() !== key);
      }
      const canonical =
        availableClassStreams.find((s) => String(s).toLowerCase() === key) || name;
      return [...prev, canonical];
    });
  };

  const resetModal = () => {
    setNewClassName("");
    setSectionCount(2);
    setSectionNames(["A", "B"]);
    setSectionInput("A, B");
    setMaxStrength(40);
    setRoomNumber("");
    setStreamMode("direct");
    setAvailableClassStreams(getSchoolStreamNames(streams));
    setSelectedStreams([]);
    setCreatingClass(false);
  };

  const resolveClassSectionIds = async () => {
    const { data } = await axios.get(`${API}/sections/all`, {
      withCredentials: true,
    });
    const existing = data?.sections || data?.data || [];
    const byName = new Map(
      existing.map((s) => [String(s.name || "").trim().toLowerCase(), s._id]),
    );
    const ids = [];
    for (const name of sectionNames) {
      const trimmed = String(name || "").trim();
      if (!trimmed) {
        ids.push(null);
        continue;
      }
      const key = trimmed.toLowerCase();
      if (byName.has(key)) {
        ids.push(byName.get(key));
        continue;
      }
      const res = await axios.post(
        `${API}/sections/create`,
        { name: trimmed, status: "Active" },
        { withCredentials: true },
      );
      const created = res.data?.section || res.data?.data;
      if (created?._id) {
        byName.set(key, created._id);
        ids.push(created._id);
      } else {
        ids.push(null);
      }
    }
    return ids;
  };

  const createClassFromModal = async () => {
    if (!newClassName.trim()) {
      toast.error("Class name is required");
      return;
    }
    if (sectionNames.some((n) => !String(n || "").trim())) {
      toast.error("All section names are required");
      return;
    }
    setCreatingClass(true);
    try {
      const sectionIds = await resolveClassSectionIds();
      const streamIds = streams
        .filter((s) => isClassStreamSelected(s.name))
        .map((s) => s._id);
      await axios.post(
        `${API}/classes/create`,
        {
          name: newClassName.trim(),
          status: "Active",
          streamIds,
          details: sectionNames.map((name, i) => ({
            sectionId: sectionIds[i] || null,
            roomNumber: roomNumber.trim()
              ? sectionNames.length > 1
                ? `${roomNumber.trim()}-${name.trim()}`
                : roomNumber.trim()
              : "",
            teacherId: null,
            capacity: maxStrength || 40,
            subjectTeachers: [],
          })),
        },
        { withCredentials: true },
      );
      toast.success("Class created successfully!");
      notifyAcademicDataChanged();
      setNewClassOpen(false);
      resetModal();
      await fetchAll();
    } catch (err) {
      toast.error(err?.response?.data?.message || "Failed to create class.");
    } finally {
      setCreatingClass(false);
    }
  };

  if (loading) return <LoadingSpinner />;

  return (
    <>
    <div className="space-y-6 p-6">
      {/* Horizontal navbar */}
      <AcademicSetupNav active="classes" />

      {activeTab !== "classes" && (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
          Coming soon
        </div>
      )}

      {activeTab === "classes" && (
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Classes Directory */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Classes Directory
              </h3>
              <p className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                {classes.length} Active Classes
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                resetModal();
                setNewClassOpen(true);
              }}
              className="px-2.5 py-1.5 rounded-lg bg-[#4834b8] hover:bg-[#3a289c] text-white text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14"></path><path d="M12 5v14"></path></svg>
              New Class
            </button>
          </div>
          <div className="space-y-1.5 max-h-[520px] overflow-y-auto pr-0.5">
            {classes.map((cls) => (
              <div
                key={cls._id}
                onClick={() => setSelectedClassId(cls._id)}
                className={`rounded-lg border px-3 py-2 text-xs transition cursor-pointer ${
                  selectedClassId === cls._id
                    ? "bg-[#4834b8]/10 border-[#4834b8] text-[#4834b8]"
                    : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex-1 text-left min-w-0">
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-bold text-slate-900">{cls.name}</span>
                      <span className="text-[10px] font-mono tabular-nums text-slate-500">
                        {cls.details?.reduce((a, d) => a + (d.capacity || 0), 0) || 0} seats
                      </span>
                    </div>
                    <div className="text-[10.5px] text-slate-500 mt-0.5 font-mono tabular-nums truncate">
                      {cls.details?.length || 0} Sec · {(cls.streamIds || []).length > 0 ? `${cls.streamIds.length} Streams` : "Direct"} · {(() => {
                        const ids = new Set();
                        (cls.details || []).forEach((d) => {
                          (d.subjectTeachers || []).forEach((st) => {
                            const sid = st.subjectId?._id || st.subjectId;
                            if (sid) ids.add(String(sid));
                          });
                        });
                        return ids.size;
                      })()} Common
                    </div>
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      aria-label={`Edit ${cls.name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        openEditClassModal(cls);
                      }}
                      className="p-1 text-slate-400 hover:text-[#4834b8] rounded cursor-pointer"
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M13 21h8"></path><path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"></path></svg>
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${cls.name}`}
                      onClick={async (e) => {
                        e.stopPropagation();
                        if (!window.confirm(`Delete class "${cls.name}"?`)) return;
                        try {
                          await axios.delete(`${API}/classes/delete/${cls._id}`, { withCredentials: true });
                          toast.success("Class deleted successfully!");
                          if (selectedClassId === cls._id) setSelectedClassId("");
                          fetchAll();
                        } catch (err) {
                          toast.error(err?.response?.data?.message || "Failed to delete class.");
                        }
                      }}
                      className="p-1 text-slate-400 hover:text-rose-600 rounded cursor-pointer"
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M10 11v6"></path><path d="M14 11v6"></path><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"></path><path d="M3 6h18"></path><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
                    </button>
                  </div>
                </div>
              </div>
            ))}
            {classes.length === 0 && (
              <p className="text-xs text-slate-400 text-center py-6">No classes yet.</p>
            )}
          </div>
        </div>

        {/* Sections & Strength */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Sections &amp; Strength Capacity
                {selectedClass ? ` — ${selectedClass.name}` : ""}
              </h3>

            </div>
            <div className="flex flex-wrap items-center justify-end gap-2 max-w-full ml-auto">
              {selectedClass && (
                <span className="px-2.5 py-1 rounded-md bg-indigo-50 border border-indigo-200 text-[#4834b8] font-mono font-bold text-[11px] tabular-nums min-w-0 max-w-full truncate">
                  {sectionsForClass(selectedClass).length} Sec ({sectionsForClass(selectedClass).map((d) => d.sectionName).join(", ") || "—"})
                </span>
              )}
              <div className="flex flex-col items-end gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    if (!selectedClass) {
                      toast.error("Select a class first.");
                      return;
                    }
                    setNewSectionNames("");
                    setNewSectionCapacity(40);
                    setNewSectionRoom("");
                    setNewSectionOpen(true);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#4834b8] hover:bg-[#3a289c] text-white font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer text-[11px]"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14"></path><path d="M12 5v14"></path></svg>
                  <span>Add Section(s)</span>
                </button>
                <button
                  type="button"
                  onClick={openShiftModal}
                  className="px-3 py-1.5 rounded-lg border border-[#4834b8] bg-white hover:bg-indigo-50 text-[#4834b8] font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer text-[11px]"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M8 3 4 7l4 4"></path><path d="M4 7h16"></path><path d="m16 21 4-4-4-4"></path><path d="M20 17H4"></path></svg>
                  <span>Shift Students</span>
                </button>
              </div>
            </div>
          </div>
          {selectedClass && Number(selectedClass.unassignedStudentCount) > 0 && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-900">
              {selectedClass.unassignedStudentCount} student(s) in this class
              have no section. Use a section's View → Add / Assign Students to
              assign them.
            </div>
          )}
          <div className="space-y-2.5">
            {selectedClass ? (
              sectionsForClass(selectedClass).length > 0 ? (
                sectionsForClass(selectedClass).map((d, i) => {
                  const cap = d.capacity || 0;
                  const enrolled = Number(d.studentCount) || 0;
                  const free = Math.max(cap - enrolled, 0);
                  const pct = cap > 0 ? Math.round((enrolled / cap) * 100) : 0;
                  return (
                    <div key={i} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/40">
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-slate-900 text-[13px]">Section {d.sectionName}</span>
                            {d.roomNumber ? (
                              <span className="text-[11px] text-slate-500">· {d.roomNumber}</span>
                            ) : null}
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono tabular-nums font-bold text-xs text-slate-800">
                              {enrolled} / {cap} Students ({free} seats free)
                            </span>
                            <button
                              type="button"
                              onClick={() => loadRoster(d)}
                              className="px-2 py-1 rounded border border-slate-200 bg-white hover:bg-indigo-50 hover:border-indigo-300 text-[#4834b8] text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                            >
                              <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"></path><path d="M16 3.128a4 4 0 0 1 0 7.744"></path><path d="M22 21v-2a4 4 0 0 0-3-3.87"></path><circle cx="9" cy="7" r="4"></circle></svg>
                              <span>View</span>
                            </button>
                            <div className="relative inline-block text-left">
                              <button
                                type="button"
                                aria-label={`Actions for Section ${d.sectionName}`}
                                onClick={() => setSectionMenuIndex(sectionMenuIndex === i ? null : i)}
                                className="inline-flex items-center justify-center px-2 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
                              >
                                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="1"></circle><circle cx="12" cy="5" r="1"></circle><circle cx="12" cy="19" r="1"></circle></svg>
                              </button>
                              {sectionMenuIndex === i && (
                                <div className="absolute right-0 mt-1 w-48 bg-white border border-slate-200 rounded-lg shadow-lg z-10 py-1">
                                  <button type="button" onClick={() => { setSectionMenuIndex(null); loadRoster(d, { openAssign: true }); }} className="w-full text-left px-3 py-2 text-xs text-slate-700 hover:bg-slate-50">Add / Assign Students</button>
                                  <button type="button" onClick={async () => { setSectionMenuIndex(null); setRollNoSection(d); setRollNoOpen(true); setRollNoLoading(true); setRollNoStudents([]); try { const res = await axios.get(`${API}/students`, { params: { classId: selectedClass._id, status: "all", limit: "all" }, withCredentials: true }); const all = res.data?.data || res.data || []; const secId = d.sectionId?._id || d.sectionId; const filtered = (Array.isArray(all) ? all : []).filter((st) => String(st.sectionId?._id || st.sectionId) === String(secId)); setRollNoStudents(filtered); } catch (err) { toast.error(err?.response?.data?.message || "Failed to load students."); } finally { setRollNoLoading(false); } }} className="w-full text-left px-3 py-2 text-xs text-slate-700 hover:bg-slate-50">Auto-Assign Roll No.</button>
                                  <button type="button" onClick={() => { setSectionMenuIndex(null); setEditSectionClass(selectedClass); setEditSectionDetail(d); setEditSectionName(d.sectionName || ""); setEditSectionCapacity(d.capacity || 40); setEditSectionRoom(d.roomNumber || ""); setEditSectionOpen(true); }} className="w-full text-left px-3 py-2 text-xs text-slate-700 hover:bg-slate-50">Edit Section Details</button>
                                  <button type="button" onClick={() => { setSectionMenuIndex(null); deleteSectionFromClass(d); }} className="w-full text-left px-3 py-2 text-xs text-rose-600 hover:bg-rose-50">Delete Section</button>
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                        <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                          <div className="h-full transition-all bg-[#4834b8]" style={{ width: `${pct}%` }}></div>
                        </div>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="space-y-2">
                  {["A", "B", "C"].map((letter) => (
                    <div
                      key={letter}
                      className="p-3.5 rounded-xl border border-dashed border-slate-300 bg-slate-50/40 text-xs text-slate-400"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-slate-500 text-[13px]">Section {letter}</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono tabular-nums font-bold text-xs text-slate-500">0 / — Students (— seats free)</span>
                          </div>
                        </div>
                        <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                          <div className="h-full transition-all bg-slate-300" style={{ width: "0%" }}></div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )
            ) : (
              <p className="text-xs text-slate-400 text-center py-6">
                Select a class to view sections.
              </p>
            )}
          </div>
        </div>

        {/* Academic Streams */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Academic Streams (Optional)
                {selectedClass ? ` — ${selectedClass.name}` : ""}
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Assign optional streams to this class.
              </p>
            </div>
            <button
              type="button"
              onClick={openAssignStreamModal}
              className="px-3 py-1.5 rounded-lg bg-[#4834b8] hover:bg-[#3a289c] text-white font-bold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer text-[11px]"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14"></path><path d="M12 5v14"></path></svg>
              <span>Assign Streams</span>
            </button>
          </div>
          <div className="space-y-2 max-h-[520px] overflow-y-auto pr-0.5">
            {selectedClass ? (
              streamsForClass(selectedClass).map((st) => (
                <div
                  key={st._id}
                  className="rounded-lg border border-slate-200 bg-slate-50/40 p-3 text-xs flex items-start justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-slate-900 truncate">{st.name}</div>
                    {st.compulsorySubjectIds?.length ? (
                      <div className="text-[10.5px] text-slate-500 mt-0.5">
                        {st.compulsorySubjectIds.length} compulsory subjects
                      </div>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    aria-label={`Remove ${st.name} from ${selectedClass.name}`}
                    title={`Remove ${st.name} from this class`}
                    onClick={() => unassignStreamFromClass(st._id)}
                    className="p-1.5 shrink-0 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M10 11v6"></path><path d="M14 11v6"></path><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"></path><path d="M3 6h18"></path><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
                  </button>
                </div>
              ))
            ) : (
              <p className="text-xs text-slate-400 text-center py-6">
                Select a class to view streams.
              </p>
            )}
            {selectedClass && streamsForClass(selectedClass).length === 0 && (
              <p className="text-xs text-slate-400 text-center py-6">No streams assigned.</p>
            )}
          </div>
        </div>
      </div>
      )}
      {/* Bottom navigation */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate("/school/streams")}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm font-semibold hover:bg-slate-50 cursor-pointer"
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m12 19-7-7 7-7"></path><path d="M19 12H5"></path></svg>
          Stream Master
        </button>
        <button
          type="button"
          onClick={() => navigate("/school/compulsory-subjects")}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#4834b8] hover:bg-[#3a289c] text-white text-sm font-semibold cursor-pointer"
        >
          Next Step: Compulsory Subject
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14"></path><path d="m12 5 7 7-7 7"></path></svg>
        </button>
      </div>
    </div>
    {newSectionOpen && (
      <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl w-full max-w-lg shadow-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-slate-900">Add Section(s)</h3>
              {selectedClass && (
                <p className="text-xs text-slate-500 mt-0.5">For class: {selectedClass.name}</p>
              )}
            </div>
            <button type="button" onClick={() => setNewSectionOpen(false)} className="text-slate-400 hover:text-slate-600">✕</button>
          </div>
          <div className="p-5 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Section Name(s) *</label>
              <input
                type="text"
                value={newSectionNames}
                onChange={(e) => setNewSectionNames(e.target.value)}
                placeholder="E.G. C, D OR A, B"
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Max Strength</label>
              <input
                type="number"
                value={newSectionCapacity}
                onChange={(e) => setNewSectionCapacity(Number(e.target.value) || 0)}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Room / Wing Label (Optional)</label>
              <input
                type="text"
                value={newSectionRoom}
                onChange={(e) => setNewSectionRoom(e.target.value)}
                placeholder="e.g North Wing :Room 104 "
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="px-5 py-4 border-t border-slate-200 flex justify-end gap-2">
            <button type="button" onClick={() => setNewSectionOpen(false)} className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg">Cancel</button>
            <button
              type="button"
              onClick={() => {
                if (!newSectionNames.trim()) { toast.error("Section name is required"); return; }
                toast.info("Section creation requires the full Class editor. Open the Class page to add sections.");
                setNewSectionOpen(false);
              }}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#4834b8] rounded-lg"
            >
              Add Section
            </button>
          </div>
        </div>
      </div>
    )}
    {editSectionOpen && (
      <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl w-full max-w-lg shadow-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-slate-900">Edit Section Details</h3>
              {editSectionClass && (
                <p className="text-xs text-slate-500 mt-0.5">For class: {editSectionClass.name}</p>
              )}
            </div>
            <button type="button" onClick={() => setEditSectionOpen(false)} className="text-slate-400 hover:text-slate-600">✕</button>
          </div>
          <div className="p-5 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Section Name *</label>
              <input
                type="text"
                value={editSectionName}
                onChange={(e) => setEditSectionName(e.target.value)}
                placeholder="E.G. C, D OR A, B"
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Max Strength</label>
              <input
                type="number"
                value={editSectionCapacity}
                onChange={(e) => setEditSectionCapacity(Number(e.target.value) || 0)}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Room / Wing Label (Optional)</label>
              <input
                type="text"
                value={editSectionRoom}
                onChange={(e) => setEditSectionRoom(e.target.value)}
                placeholder="e.g North Wing :Room 104 "
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="px-5 py-4 border-t border-slate-200 flex justify-end gap-2">
            <button type="button" onClick={() => setEditSectionOpen(false)} className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg">Cancel</button>
            <button
              type="button"
              onClick={async () => {
                if (!editSectionName.trim()) { toast.error("Section name is required"); return; }
                if (!editSectionClass) { toast.error("No class selected"); return; }
                try {
                  const secId = editSectionDetail?.sectionId?._id || editSectionDetail?.sectionId;
                  // Update section name if changed
                  if (secId && editSectionName.trim() && editSectionName.trim() !== (editSectionDetail?.sectionName || "")) {
                    await axios.put(
                      `${API}/sections/update/${secId}`,
                      { name: editSectionName.trim() },
                      { withCredentials: true },
                    );
                  }
                  const updatedDetails = (editSectionClass.details || []).map((d) => {
                    const dSecId = d.sectionId?._id || d.sectionId;
                    if (String(dSecId) === String(secId)) {
                      return { ...d, roomNumber: editSectionRoom, capacity: editSectionCapacity || d.capacity };
                    }
                    return d;
                  });
                  await axios.put(
                    `${API}/classes/update/${editSectionClass._id}`,
                    {
                      name: editSectionClass.name,
                      status: editSectionClass.status || "Active",
                      streamIds: (editSectionClass.streamIds || []).map((s) => s?._id || s),
                      details: updatedDetails.map((d) => ({
                        _id: d._id,
                        sectionId: d.sectionId?._id || d.sectionId || null,
                        roomNumber: d.roomNumber || "",
                        teacherId: d.teacherId?._id || d.teacherId || null,
                        capacity: d.capacity || 40,
                        subjectTeachers: (d.subjectTeachers || []).map((st) => ({
                          subjectId: st.subjectId?._id || st.subjectId,
                          teacherId: st.teacherId?._id || st.teacherId || null,
                        })),
                      })),
                    },
                    { withCredentials: true },
                  );
                  toast.success("Section updated successfully!");
                  setEditSectionOpen(false);
                  fetchAll();
                } catch (err) {
                  toast.error(err?.response?.data?.message || "Failed to update section.");
                }
              }}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#4834b8] rounded-lg"
            >
              Save
            </button>
          </div>
        </div>
      </div>
    )}
    {assignStreamOpen && selectedClass && (
      <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl w-full max-w-lg shadow-xl overflow-hidden max-h-[90vh] flex flex-col">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
            <div>
              <h3 className="text-base font-bold text-slate-900">Assign Streams to Class</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Choose from streams already created in Stream Master.
              </p>
            </div>
            <button type="button" onClick={() => setAssignStreamOpen(false)} className="text-slate-400 hover:text-slate-600">✕</button>
          </div>
          <div className="p-5 space-y-4 overflow-y-auto">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Class (fixed)</label>
              <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                <span className="text-sm font-bold text-slate-900 flex-1">{selectedClass.name}</span>
                <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wide">Locked</span>
              </div>
              <p className="text-[11px] text-slate-400 mt-1">
                The class cannot be changed while assigning streams.
              </p>
            </div>
            <div>
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-bold text-slate-700">Available Streams</p>
                <span className="text-[10px] text-slate-400">{selectedStreamIds.length} selected</span>
              </div>
              {streams.length === 0 ? (
                <p className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-3 py-5 text-center text-xs text-slate-400">
                  No streams created yet. Add streams from Stream Master first.
                </p>
              ) : (
                <div className="max-h-64 space-y-1.5 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-2">
                  {streams.map((st) => {
                    const checked = selectedStreamIds.includes(String(st._id));
                    return (
                      <div
                        key={st._id}
                        className={`flex items-center gap-2 rounded-md border px-2.5 py-2 text-xs transition ${
                          checked
                            ? "border-[#4834b8] bg-indigo-50 text-[#4834b8] font-semibold"
                            : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        <label className="flex items-center gap-2 flex-1 min-w-0 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleAssignStream(st._id)}
                            className="w-3.5 h-3.5 accent-[#4834b8]"
                          />
                          <span className="truncate flex-1">{st.name}</span>
                          {checked && <span className="text-[10px]">Assigned</span>}
                        </label>
                        {checked && (
                          <button
                            type="button"
                            aria-label={`Remove ${st.name} from ${selectedClass.name}`}
                            title="Remove from this class"
                            onClick={() => unassignStreamFromClass(st._id, true)}
                            className="p-1 shrink-0 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                          >
                            <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M10 11v6"></path><path d="M14 11v6"></path><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"></path><path d="M3 6h18"></path><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
          <div className="px-5 py-4 border-t border-slate-200 flex justify-end gap-2 shrink-0">
            <button type="button" onClick={() => setAssignStreamOpen(false)} className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg">Cancel</button>
            <button
              type="button"
              onClick={assignStreamsToClass}
              disabled={streams.length === 0}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#4834b8] hover:bg-[#3a289c] rounded-lg disabled:opacity-50"
            >
              Assign to Class
            </button>
          </div>
        </div>
      </div>
    )}
    <EditClassModal
      open={editClassOpen}
      classData={editClassData}
      sections={sections}
      streams={streams}
      onClose={() => {
        setEditClassOpen(false);
        setEditClassData(null);
      }}
      onSaved={fetchAll}
    />
    {newClassOpen && (
      <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl w-full max-w-lg shadow-xl overflow-hidden max-h-[90vh] flex flex-col">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
            <div>
              <h3 className="text-base font-bold text-slate-900">Create New Class — Sections &amp; Optional Streams Setup</h3>
            </div>
            <button type="button" onClick={() => setNewClassOpen(false)} className="text-slate-400 hover:text-slate-600">✕</button>
          </div>
          <div className="p-5 space-y-4 flex-1 overflow-y-auto min-h-0">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">1. Class Name *</label>
              <input type="text" value={newClassName} onChange={(e) => setNewClassName(e.target.value)} placeholder="e.g. 5th, LKG, 11th" className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">2. Multiple Sections (Quick Select)</label>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {[1, 2, 3, 4, 5, 6].map((n) => {
                  const selected = sectionCount === n;
                  return (
                    <button
                      key={n}
                      type="button"
                      onClick={() => applySectionCount(n)}
                      className={`w-8 h-8 rounded-md text-xs font-mono font-bold flex items-center justify-center border ${selected ? "bg-[#4834b8] text-white border-[#4834b8]" : "bg-white border-slate-300 text-slate-600 hover:bg-slate-50"}`}
                    >
                      {n}
                    </button>
                  );
                })}
              </div>
              <div className="space-y-2 mt-2">
                {sectionNames.map((name, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <span className="text-[11px] font-semibold text-slate-500 w-16">Section {idx + 1}</span>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => updateSectionName(idx, e.target.value)}
                      placeholder={`e.g. ${String.fromCharCode(65 + idx)}`}
                      className="flex-1 border border-slate-300 rounded-lg px-3 py-2 text-sm"
                    />
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-slate-500 mt-2">
                Creating {sectionNames.length} section(s): {sectionNames.filter(Boolean).join(", ")} ({totalSeats} total seats)
              </p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">3. Max Strength per Section</label>
              <input
                type="number"
                value={maxStrength}
                onChange={(e) => setMaxStrength(Number(e.target.value) || 0)}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
              />

            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">4. Room Number *</label>
              <input
                type="text"
                value={roomNumber}
                onChange={(e) => setRoomNumber(e.target.value)}
                placeholder="e.g. Room 101"
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
              />
              <p className="text-[11px] text-slate-500 mt-1">For multiple sections, the section letter is appended automatically (e.g. Room 101-A, Room 101-B).</p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">5. Does this Class have Academic Streams? (Optional)</label>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => { setStreamMode("direct"); setSelectedStreams([]); }}
                  className={`px-3 py-2 rounded-lg text-xs font-semibold border ${streamMode === "direct" ? "bg-slate-900 text-white border-slate-900" : "bg-white text-slate-700 border-slate-300"}`}
                >
                  No Streams (Direct Class)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStreamMode("streams");
                    setSelectedStreams((prev) =>
                      prev.length > 0 ? prev : [...availableClassStreams],
                    );
                  }}
                  className={`px-3 py-2 rounded-lg text-xs font-semibold border ${streamMode === "streams" ? "bg-[#4834b8] text-white border-[#4834b8]" : "bg-white text-slate-700 border-slate-300"}`}
                >
                  Has Streams
                </button>
              </div>
              {streamMode === "streams" && (
                <div className="mt-3">
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                    <p className="mb-2 text-[11px] font-semibold text-slate-600">
                      Available streams for this class: {availableClassStreams.length}
                    </p>
                    {availableClassStreams.length === 0 ? (
                      <p className="text-[11px] text-slate-400">
                        No streams available. Add streams from Subject Master.
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {availableClassStreams.map((name) => (
                          <label key={name} className="flex items-center gap-2 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={isClassStreamSelected(name)}
                              onChange={() => toggleClassStreamSelection(name)}
                              className="w-3.5 h-3.5 accent-[#4834b8]"
                            />
                            <span className="truncate">{name}</span>
                          </label>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
          <div className="px-5 py-4 border-t border-slate-200 flex justify-end gap-2 shrink-0 bg-white">
            <button type="button" onClick={() => { setNewClassOpen(false); resetModal(); }} className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg">Cancel</button>
            <button
              type="button"
              onClick={createClassFromModal}
              disabled={creatingClass}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#4834b8] rounded-lg inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              {creatingClass ? "Creating…" : "Create Class"}
            </button>
          </div>
        </div>
      </div>
    )}
    {rosterOpen && (
      <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl w-full max-w-3xl shadow-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Students — Section {rosterSection?.sectionName}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {selectedClass?.name} · {rosterStudents.length} student(s)
              </p>
            </div>
            <button type="button" onClick={() => setRosterOpen(false)} className="text-slate-400 hover:text-slate-600">✕</button>
          </div>
          <div className="p-5 max-h-[60vh] overflow-y-auto">
            {!rosterLoading && rosterStudents.length > 0 && (
              <div className="grid grid-cols-3 gap-2 mb-4">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Enrolled Students</div>
                  <div className="text-lg font-bold text-slate-900 mt-0.5">{rosterStudents.length}</div>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Class Teacher</div>
                  <div className="text-sm font-bold text-slate-900 mt-0.5 truncate">{rosterSection?.teacherId?.name || rosterSection?.teacherId?.fullName || "—"}</div>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Class Monitor</div>
                  <div className="text-sm font-bold text-slate-900 mt-0.5 truncate">
                    {rosterMonitor
                      ? `${rosterMonitor.firstName || ""} ${rosterMonitor.lastName || ""}`.trim() || "Selected"
                      : "Not Selected"}
                  </div>
                </div>
              </div>
            )}
            <div className="mb-4 rounded-xl border border-slate-200 overflow-hidden">
              <button
                type="button"
                onClick={() => setAssignPanelOpen((v) => !v)}
                className="w-full flex items-center justify-between gap-2 px-3 py-2 bg-slate-50 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <span>
                  Add / Assign Students
                  {rosterUnassigned.filter((s) => !s.__assigned).length > 0
                    ? ` (${rosterUnassigned.filter((s) => !s.__assigned).length} unassigned)`
                    : ""}
                </span>
                <span className="text-slate-500">{assignPanelOpen ? "−" : "+"}</span>
              </button>
              {assignPanelOpen && (
                <div className="max-h-56 overflow-y-auto p-2 space-y-1">
                  {rosterUnassigned.length === 0 ? (
                    <p className="text-xs text-slate-400 text-center py-3">
                      No unassigned students in this class.
                    </p>
                  ) : (
                    rosterUnassigned.map((st) => {
                      const busy = assigningStudentId === st._id;
                      const done = Boolean(st.__assigned);
                      const name =
                        `${st.firstName || ""} ${st.lastName || ""}`.trim() ||
                        "Unnamed";
                      return (
                        <label
                          key={st._id}
                          className={`flex items-center gap-2 px-2 py-1.5 rounded-lg ${done ? "bg-emerald-50/60" : "hover:bg-slate-50"} ${busy ? "opacity-60 pointer-events-none" : "cursor-pointer"}`}
                        >
                          <input
                            type="checkbox"
                            checked={done}
                            disabled={done || busy}
                            onChange={() => { if (!done && !busy) assignStudentToRosterSection(st); }}
                            className="w-4 h-4 accent-indigo-500"
                          />
                          <span className="text-xs font-medium text-slate-800 truncate">{name}</span>
                          <span className="text-[11px] text-slate-400 truncate">{st.studentId || "—"}</span>
                          {busy && <span className="ml-auto text-[11px] text-indigo-500">Assigning…</span>}
                          {done && <span className="ml-auto text-[11px] text-emerald-600">Assigned</span>}
                        </label>
                      );
                    })
                  )}
                </div>
              )}
            </div>
            {rosterLoading ? (
              <p className="text-sm text-slate-400 text-center py-6">Loading…</p>
            ) : rosterStudents.length === 0 ? (
              <p className="text-sm text-slate-400 text-center py-6">No students in this section.</p>
            ) : (
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="text-left px-3 py-2 font-semibold">Adm. No.</th>
                    <th className="text-left px-3 py-2 font-semibold">Roll No.</th>
                    <th className="text-left px-3 py-2 font-semibold">Name</th>
                    <th className="text-left px-3 py-2 font-semibold">Father</th>
                    <th className="text-left px-3 py-2 font-semibold">Mobile</th>
                    <th className="text-left px-3 py-2 font-semibold">Class Monitor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rosterStudents.map((st) => (
                    <tr key={st._id} className="hover:bg-slate-50">
                      <td className="px-3 py-2 font-mono tabular-nums">{st.studentId || st.admissionNumber || "—"}</td>
                      <td className="px-3 py-2 font-mono tabular-nums">{st.rollNo || "—"}</td>
                      <td className="px-3 py-2 font-medium text-slate-900">
                        {`${st.firstName || ""} ${st.lastName || ""}`.trim() || "—"}
                      </td>
                      <td className="px-3 py-2 text-slate-600">{st.fatherName || "—"}</td>
                      <td className="px-3 py-2 text-slate-600">{st.fatherMobile || st.parentMobile || "—"}</td>
                      <td className="px-3 py-2">
                        {String(rosterMonitor?._id) === String(st._id) ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600">
                            ✓ Monitor
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setRosterMonitor(st);
                              toast.success(
                                `${`${st.firstName || ""} ${st.lastName || ""}`.trim() || "Student"} assigned as class monitor.`,
                              );
                            }}
                            className="px-2 py-1 rounded border border-slate-200 bg-white hover:bg-indigo-50 hover:border-indigo-300 text-[#4834b8] text-[11px] font-semibold whitespace-nowrap cursor-pointer"
                          >
                            Assign Monitor
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    )}
    {shiftOpen && (
      <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl w-full max-w-2xl shadow-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Shift Students Between Sections
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {selectedClass?.name} · Move students from one section to another
              </p>
            </div>
            <button type="button" onClick={() => setShiftOpen(false)} className="text-slate-400 hover:text-slate-600">✕</button>
          </div>
          <div className="p-5 space-y-4 max-h-[60vh] overflow-y-auto">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">From Section</label>
                <select
                  value={shiftFromId}
                  onChange={(e) => {
                    const next = e.target.value;
                    setShiftFromId(next);
                    setShiftSelected([]);
                    if (next === shiftToId) {
                      const other = shiftSections.find(
                        (d) => sectionKey(d) !== next,
                      );
                      setShiftToId(other ? sectionKey(other) : "");
                    }
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  {shiftSections.map((d) => (
                    <option key={sectionKey(d)} value={sectionKey(d)}>
                      Section {d.sectionName} ({Number(d.studentCount) || 0} students)
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">To Section</label>
                <select
                  value={shiftToId}
                  onChange={(e) => setShiftToId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  {shiftSections
                    .filter((d) => sectionKey(d) !== shiftFromId)
                    .map((d) => (
                      <option key={sectionKey(d)} value={sectionKey(d)}>
                        Section {d.sectionName} ({Number(d.studentCount) || 0}/{d.capacity || 0})
                      </option>
                    ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="text-slate-500">
                {shiftFromSection?.sectionName || "From"} → {shiftToSection?.sectionName || "To"} · {shiftFreeSeats} seat(s) free in target
              </span>
              {shiftFromStudents.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setShiftSelected(
                      shiftSelected.length === shiftFromStudents.length
                        ? []
                        : shiftFromStudents.map((st) => st._id),
                    )
                  }
                  className="font-semibold text-[#4834b8] hover:underline"
                >
                  {shiftSelected.length === shiftFromStudents.length ? "Clear all" : "Select all"}
                </button>
              )}
            </div>

            {shiftLoading ? (
              <p className="text-sm text-slate-400 text-center py-6">Loading students…</p>
            ) : shiftFromStudents.length === 0 ? (
              <p className="text-sm text-slate-400 text-center py-6">No students in this section.</p>
            ) : (
              <div className="space-y-1.5">
                {shiftFromStudents.map((st) => {
                  const checked = shiftSelected.includes(st._id);
                  return (
                    <label
                      key={st._id}
                      className={`flex items-center gap-2 px-3 py-2 rounded-lg border cursor-pointer ${checked ? "border-indigo-300 bg-indigo-50/60" : "border-slate-200 hover:bg-slate-50"}`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleShiftStudent(st._id)}
                        className="w-4 h-4 accent-indigo-500"
                      />
                      <span className="text-xs font-medium text-slate-800 truncate">
                        {`${st.firstName || ""} ${st.lastName || ""}`.trim() || "Unnamed"}
                      </span>
                      <span className="text-[11px] text-slate-400 truncate">
                        {st.studentId || "—"} · Roll {st.rollNo || "—"}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>
          <div className="px-5 py-3 border-t border-slate-200 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShiftOpen(false)}
              className="px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={moveShiftStudents}
              disabled={shifting || shiftSelected.length === 0}
              className="px-3 py-2 rounded-lg bg-[#4834b8] hover:bg-[#3a289c] disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold"
            >
              {shifting ? "Moving…" : `Move ${shiftSelected.length || ""} Student(s)`}
            </button>
          </div>
        </div>
      </div>
    )}
    {rollNoOpen && (
      <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl w-full max-w-3xl shadow-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Auto-Assign Roll No. — Section {rollNoSection?.sectionName}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">{selectedClass?.name}</p>
            </div>
            <button type="button" onClick={() => setRollNoOpen(false)} className="text-slate-400 hover:text-slate-600">✕</button>
          </div>
          <div className="p-5 space-y-4">
            <div className="flex flex-wrap gap-4 items-end">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Ordering Criteria</label>
                <select
                  value={rollNoOrder}
                  onChange={(e) => setRollNoOrder(e.target.value)}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white"
                >
                  <option value="alpha">Alphabetical (A-Z)</option>
                  <option value="admission">Admission Number</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Starting Roll Number</label>
                <input type="number" value={rollNoStart} onChange={(e) => setRollNoStart(Number(e.target.value) || 1)} className="w-28 border border-slate-300 rounded-lg px-3 py-2 text-sm" />
              </div>
            </div>
            {rollNoLoading ? (
              <p className="text-sm text-slate-400 text-center py-6">Loading…</p>
            ) : rollNoStudents.length === 0 ? (
              <p className="text-sm text-slate-400 text-center py-6">No students in this section.</p>
            ) : (
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="text-left px-3 py-2 font-semibold">Adm No.</th>
                    <th className="text-left px-3 py-2 font-semibold">Student Name</th>
                    <th className="text-left px-3 py-2 font-semibold">Current Roll</th>
                    <th className="text-left px-3 py-2 font-semibold">New Roll</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(() => {
                    const sorted = [...rollNoStudents].sort((a, b) => {
                      if (rollNoOrder === "alpha") {
                        const na = `${a.firstName || ""} ${a.lastName || ""}`.trim().toLowerCase();
                        const nb = `${b.firstName || ""} ${b.lastName || ""}`.trim().toLowerCase();
                        return na.localeCompare(nb);
                      }
                      return String(a.studentId || a.admissionNumber || "").localeCompare(String(b.studentId || b.admissionNumber || ""));
                    });
                    return sorted.map((st, idx) => (
                      <tr key={st._id} className="hover:bg-slate-50">
                        <td className="px-3 py-2 font-mono tabular-nums">{st.studentId || st.admissionNumber || "—"}</td>
                        <td className="px-3 py-2 font-medium text-slate-900">{`${st.firstName || ""} ${st.lastName || ""}`.trim() || "—"}</td>
                        <td className="px-3 py-2 text-slate-600">{st.rollNo || "—"}</td>
                        <td className="px-3 py-2 font-bold text-[#4834b8]">{rollNoStart + idx}</td>
                      </tr>
                    ));
                  })()}
                </tbody>
              </table>
            )}
          </div>
          <div className="px-5 py-4 border-t border-slate-200 flex justify-end gap-2">
            <button type="button" onClick={() => setRollNoOpen(false)} className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg">Cancel</button>
            <button
              type="button"
              onClick={async () => {
                if (rollNoStudents.length === 0) { toast.error("No students to update."); return; }
                const sorted = [...rollNoStudents].sort((a, b) => {
                  if (rollNoOrder === "alpha") {
                    const na = `${a.firstName || ""} ${a.lastName || ""}`.trim().toLowerCase();
                    const nb = `${b.firstName || ""} ${b.lastName || ""}`.trim().toLowerCase();
                    return na.localeCompare(nb);
                  }
                  return String(a.studentId || a.admissionNumber || "").localeCompare(String(b.studentId || b.admissionNumber || ""));
                });
                try {
                  for (let i = 0; i < sorted.length; i++) {
                    await axios.put(`${API}/students/${sorted[i]._id}`, { rollNo: String(rollNoStart + i) }, { withCredentials: true });
                  }
                  toast.success("Roll numbers assigned successfully!");
                  setRollNoOpen(false);
                } catch (err) {
                  toast.error(err?.response?.data?.message || "Failed to assign roll numbers.");
                }
              }}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#4834b8] rounded-lg"
            >
              Apply
            </button>
          </div>
        </div>
      </div>
    )}
    </>
  );
}
