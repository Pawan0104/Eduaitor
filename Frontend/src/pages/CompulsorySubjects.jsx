import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import { toast } from "react-toastify";
import LoadingSpinner from "../components/LoadingSpinner";
import AcademicHeaderActions from "../components/AcademicHeaderActions";
import AcademicSetupNav from "../components/AcademicSetupNav";
import EditClassModal from "../components/EditClassModal";
import { sortClassesByName } from "../utils/sortClasses";
import { getSchoolStreamNames, resolveClassStreams } from "../utils/streamNames";
import useSelectedClassId, { getSelectedClassId } from "../hooks/useSelectedClassId";
import { notifyAcademicDataChanged } from "../utils/academicDataEvents";

const API = import.meta.env.VITE_API_URL;

export default function CompulsorySubjects() {
  const navigate = useNavigate();
  const [classes, setClasses] = useState([]);
  const [sections, setSections] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [selectedClassId, setSelectedClassId] = useSelectedClassId();
  const [loading, setLoading] = useState(true);
  const [commonSelected, setCommonSelected] = useState(new Set());
  const [streamSelected, setStreamSelected] = useState({});
  const [selectedStream, setSelectedStream] = useState("");
  // New Class modal state
  const [newClassOpen, setNewClassOpen] = useState(false);
  const [newClassName, setNewClassName] = useState("");
  const [sectionCount, setSectionCount] = useState(2);
  const [sectionNames, setSectionNames] = useState(["A", "B"]);
  const [maxStrength, setMaxStrength] = useState(40);
  const [streamMode, setStreamMode] = useState("direct");
  const [availableClassStreams, setAvailableClassStreams] = useState([]);
  const [selectedStreams, setSelectedStreams] = useState([]);
  const [streams, setStreams] = useState([]);
  const [creatingClass, setCreatingClass] = useState(false);
  // Rename modal state
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameClass, setRenameClass] = useState(null);
  const [fullEditOpen, setFullEditOpen] = useState(false);
  const [fullEditClass, setFullEditClass] = useState(null);
  const [renameName, setRenameName] = useState("");
  // Delete modal state
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteClass, setDeleteClass] = useState(null);

  const fetchAll = async () => {
    try {
      setLoading(true);
      const [clsRes, secRes, subRes, strmRes] = await Promise.all([
        axios.get(`${API}/classes/all`, { withCredentials: true }),
        axios.get(`${API}/sections/all`, { withCredentials: true }).catch(() => ({ data: {} })),
        axios.get(`${API}/subjects/all`, { withCredentials: true }),
        axios.get(`${API}/streams/all`, { params: { status: "Active" }, withCredentials: true }).catch(() => ({ data: {} })),
      ]);
      const cls = sortClassesByName(clsRes.data.classes || clsRes.data.data || []);
      setClasses(sortClassesByName(cls));
      setSections(secRes.data.sections || secRes.data.data || []);
      setSubjects(subRes.data.subjects || subRes.data.data || []);
      setStreams(strmRes.data?.streams || strmRes.data?.data || []);
      if (cls.length) {
        const stored = getSelectedClassId();
        const next = cls.some((c) => c._id === stored) ? stored : cls[0]._id;
        if (next !== selectedClassId) setSelectedClassId(next);
      }
      return cls;
    } catch {
      toast.error("Failed to load data");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchAll(); }, []);

  const selectedClass = classes.find((c) => c._id === selectedClassId);
  const streamsForClass = (cls) => resolveClassStreams(cls?.streamIds || [], streams);

  // Load already-assigned common + stream subjects whenever the class/streams change
  useEffect(() => {
    if (!selectedClass) {
      setCommonSelected(new Set());
      setStreamSelected({});
      return;
    }

    const ids = new Set();
    (selectedClass.details || []).forEach((d) => (d.subjectTeachers || []).forEach((st) => {
      const sid = st.subjectId?._id || st.subjectId;
      if (sid) ids.add(String(sid));
    }));
    setCommonSelected(ids);

    const classStreams = resolveClassStreams(selectedClass.streamIds || [], streams);
    const initialStreamSelection = {};
    classStreams.forEach((st) => {
      initialStreamSelection[String(st._id)] = new Set(
        (st.compulsorySubjectIds || [])
          .map(String)
          .filter((sid) => !ids.has(sid)),
      );
    });
    setStreamSelected(initialStreamSelection);
    setSelectedStream((prev) =>
      classStreams.some((st) => String(st._id) === String(prev)) ? prev : classStreams[0]?._id || "",
    );
  }, [selectedClassId, streams]);

  const [savingNext, setSavingNext] = useState(false);

  const getSavedCommonIds = () => {
    const ids = new Set();
    (selectedClass?.details || []).forEach((d) =>
      (d.subjectTeachers || []).forEach((st) => {
        const sid = st.subjectId?._id || st.subjectId;
        if (sid) ids.add(String(sid));
      }),
    );
    return Array.from(ids).sort();
  };

  const isCommonDirty = () => {
    if (!selectedClass) return false;
    const saved = getSavedCommonIds().join(",");
    const current = Array.from(commonSelected).map(String).sort().join(",");
    return saved !== current;
  };

  const handleStepNavigate = async (targetPath) => {
    if (savingNext) return;
    if (!isCommonDirty()) {
      navigate(targetPath);
      return;
    }
    setSavingNext(true);
    const okSave = await saveCommonSubjects({ silent: true });
    setSavingNext(false);
    if (okSave) {
      toast.success("Common subjects saved automatically.");
      navigate(targetPath);
    }
  };

  const saveCommonSubjects = async ({ silent = false } = {}) => {
    if (!selectedClass) { toast.error("Select a class first"); return false; }
    try {
      const selectedIds = Array.from(commonSelected).map(String);
      const details = (selectedClass.details || []).map((d) => {
        const existing = (d.subjectTeachers || []).map((st) => ({
          subjectId: String(st.subjectId?._id || st.subjectId),
          teacherId: st.teacherId?._id || st.teacherId || null,
        }));
        return {
          _id: d._id,
          sectionId: d.sectionId?._id || d.sectionId || null,
          roomNumber: d.roomNumber || "",
          teacherId: d.teacherId?._id || d.teacherId || null,
          capacity: d.capacity || 40,
          subjectTeachers: selectedIds.map((sid) => ({
            subjectId: sid,
            teacherId: existing.find((x) => x.subjectId === sid)?.teacherId || null,
          })),
        };
      });
      await axios.put(`${API}/classes/update/${selectedClass._id}`, {
        name: selectedClass.name,
        status: selectedClass.status || "Active",
        streamIds: (selectedClass.streamIds || []).map((s) => s?._id || s),
        details,
      }, { withCredentials: true });
      if (!silent) {
        toast.success(`Saved ${selectedIds.length} common compulsory subject(s) for ${selectedClass.name}.`);
      }
      await fetchAll();
      return true;
    } catch (err) {
      toast.error(err?.response?.data?.message || "Failed to save common subjects.");
      return false;
    }
  };

  const saveStreamSubjects = async () => {
    if (!selectedClass) { toast.error("Select a class first"); return; }
    const classStreams = streamsForClass(selectedClass);
    if (!classStreams.length) { toast.error("No streams assigned to this class"); return; }

    try {
      await Promise.all(
        classStreams.map((st) =>
          axios.put(
            `${API}/streams/update/${st._id}`,
            {
              compulsorySubjectIds: Array.from(streamSelected[st._id] || []),
              allowEmptyCompulsorySubjects: true,
            },
            { withCredentials: true },
          ),
        ),
      );
      const total = classStreams.reduce(
        (sum, st) => sum + (streamSelected[st._id]?.size || 0),
        0,
      );
      toast.success(`Saved ${total} stream compulsory subject mapping(s) for ${classStreams.length} stream(s).`);
      await fetchAll();
    } catch (err) {
      toast.error(err?.response?.data?.message || "Failed to save stream subjects.");
    }
  };
  const totalSeats = sectionNames.length * (maxStrength || 0);

  const applySectionCount = (n) => {
    setSectionCount(n);
    const names = [];
    for (let i = 0; i < n; i++) names.push(String.fromCharCode(65 + i));
    setSectionNames(names);
  };

  const updateSectionName = (index, value) => {
    setSectionNames((prev) =>
      prev.map((name, idx) => (idx === index ? value : name)),
    );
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

  const resetNewClassModal = () => {
    setNewClassName("");
    setSectionCount(2);
    setSectionNames(["A", "B"]);
    setMaxStrength(40);
    setStreamMode("direct");
    setAvailableClassStreams(getSchoolStreamNames(streams));
    setSelectedStreams([]);
  };

  const createClassFromModal = async (assignSubjects = false) => {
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
      const response = await axios.post(
        `${API}/classes/create`,
        {
          name: newClassName.trim(),
          status: "Active",
          streamIds,
          details: sectionNames.map((name, i) => ({
            sectionId: sectionIds[i] || null,
            roomNumber: "",
            teacherId: null,
            capacity: maxStrength || 40,
            subjectTeachers: [],
          })),
        },
        { withCredentials: true },
      );
      const createdClass = response.data?.class || response.data?.data;
      const createdName = newClassName.trim();
      toast.success("Class created successfully!");
      notifyAcademicDataChanged();
      setNewClassOpen(false);
      resetNewClassModal();
      const refreshed = await fetchAll();
      const createdId =
        createdClass?._id ||
        refreshed?.find(
          (c) => String(c.name || "").trim().toLowerCase() === createdName.toLowerCase(),
        )?._id;
      if (createdId) setSelectedClassId(createdId);
      if (assignSubjects) {
        toast.info(`Now assign compulsory subjects for ${createdName}.`);
        window.requestAnimationFrame(() =>
          document
            .getElementById("compulsory-subject-workspace")
            ?.scrollIntoView({ behavior: "smooth", block: "start" }),
        );
      }
    } catch (err) {
      toast.error(err?.response?.data?.message || "Failed to create class.");
    } finally {
      setCreatingClass(false);
    }
  };

  if (loading) return <LoadingSpinner />;

  const toggleCommon = (id) => {
    const key = String(id);
    const next = new Set(commonSelected);
    if (next.has(key)) {
      next.delete(key);
    } else {
      next.add(key);
      // A subject chosen for the entire class cannot stay stream-specific.
      setStreamSelected((prev) => {
        const cleaned = {};
        Object.entries(prev).forEach(([streamId, selected]) => {
          const updated = new Set(selected);
          updated.delete(key);
          cleaned[streamId] = updated;
        });
        return cleaned;
      });
    }
    setCommonSelected(next);
  };

  const toggleStream = (streamId, subjId) => {
    const key = String(subjId);
    if (commonSelected.has(key)) return;
    const next = { ...streamSelected };
    const set = new Set(next[streamId] || []);
    if (set.has(key)) set.delete(key); else set.add(key);
    next[streamId] = set;
    setStreamSelected(next);
  };

  const streamList = selectedClass ? streamsForClass(selectedClass) : [];

  return (
    <>
    <div className="space-y-6 p-6">
      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-xl px-5 py-4 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-lg font-bold text-slate-900 tracking-tight">Academic Curriculum &amp; Class Setup</h2>
            <span className="text-xs font-mono text-slate-400">·</span>
            <span className="text-xs font-semibold text-[#4834b8]">Class → Stream (Optional) → Section (Strength) → Subjects → Teachers</span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">Step-by-step workflow: first create Class with Sections &amp; optional Streams, configure Class &amp; Stream subjects, then assign Class &amp; Subject Teachers from Staff Panel.</p>
        </div>
        <AcademicHeaderActions />
      </div>

      {/* Navbar */}
      <AcademicSetupNav active="compulsory" beforeNavigate={handleStepNavigate} />

      <div id="compulsory-subject-workspace" className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Classes Directory */}
        <aside className="lg:col-span-3 space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">Classes Directory</h3>
                <p className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">{classes.length} Active Classes</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  resetNewClassModal();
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
                  className={`rounded-lg border px-3 py-2 text-xs transition cursor-pointer ${selectedClassId === cls._id ? "bg-indigo-50/90 border-[#4834b8] text-[#4834b8]" : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <button type="button" className="flex-1 text-left cursor-pointer min-w-0">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-bold text-slate-900">{cls.name}</span>
                        <span className="text-[10px] font-mono tabular-nums text-slate-500">{cls.details?.reduce((a, d) => a + (d.capacity || 0), 0) || 0} seats</span>
                      </div>
                      <div className="text-[10.5px] text-slate-500 mt-0.5 font-mono tabular-nums truncate">{cls.details?.length || 0} Sec · {(cls.streamIds || []).length > 0 ? `${cls.streamIds.length} Streams` : "Direct"} · {(() => { const ids = new Set(); (cls.details || []).forEach((d) => (d.subjectTeachers || []).forEach((st) => { const sid = st.subjectId?._id || st.subjectId; if (sid) ids.add(String(sid)); })); return ids.size; })()} Common</div>
                    </button>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        aria-label={`Edit ${cls.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setFullEditClass(cls);
                          setFullEditOpen(true);
                        }}
                        className="p-1 text-slate-400 hover:text-[#4834b8] rounded cursor-pointer"
                      >
                        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M13 21h8"></path><path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"></path></svg>
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${cls.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setDeleteClass(cls);
                          setDeleteOpen(true);
                        }}
                        className="p-1 text-slate-400 hover:text-rose-600 rounded cursor-pointer"
                      >
                        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M10 11v6"></path><path d="M14 11v6"></path><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"></path><path d="M3 6h18"></path><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
              {classes.length === 0 && <p className="text-xs text-slate-400 text-center py-6">No classes yet.</p>}
            </div>
          </div>
        </aside>

        {/* Assignment panel */}
        <section className="lg:col-span-9 space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Compulsory Subjects Assignment — {selectedClass?.name || "Class"}</h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Assigned at Class &amp; Stream level — automatically applies uniformly across all sections.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input placeholder="Filter subjects..." className="pl-3 pr-3 py-1.5 border border-slate-300 rounded-lg w-44 focus:outline-none focus:border-[#4834b8] text-sm" type="text" />
                <button type="button" onClick={() => (navigate("/school/subjects-master"))} className="px-3 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-[#4834b8] font-semibold inline-flex items-center gap-1.5 cursor-pointer text-xs">
                  Open Subjects Master
                </button>
              </div>
            </div>

            {/* A. Common Compulsory */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                <div>
                  <h4 className="text-sm font-bold text-slate-900">A. Common Compulsory Subjects (Entire Class)</h4>
                  <p className="text-[11px] text-slate-500 mt-0.5">Mandatory for EVERY student across all Streams &amp; Sections.</p>
                </div>
                <button type="button" onClick={saveCommonSubjects} className="px-4 py-2 rounded-lg bg-[#4834b8] hover:bg-[#3a289c] text-white font-bold inline-flex items-center gap-1.5 cursor-pointer text-xs">
                  Save Common Subjects ({commonSelected.size})
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                {subjects.map((sub) => {
                  const checked = commonSelected.has(String(sub._id));
                  return (
                    <label key={sub._id} className={`p-2.5 rounded-lg border flex items-center gap-2.5 cursor-pointer transition ${checked ? "bg-indigo-50 border-[#4834b8] text-[#4834b8] font-semibold" : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"}`}>
                      <input type="checkbox" checked={checked} onChange={() => toggleCommon(sub._id)} className="accent-[#4834b8] w-4 h-4" />
                      <div className="min-w-0">
                        <div className="truncate text-sm">{sub.name}</div>
                        <div className="text-[10px] font-mono text-slate-400">{sub.code || sub._id?.slice(-6)}</div>
                      </div>
                    </label>
                  );
                })}
                {subjects.length === 0 && <p className="text-xs text-slate-400 col-span-full text-center py-4">No subjects found.</p>}
              </div>
              <div className="flex justify-end pt-2">
                <button type="button" onClick={saveCommonSubjects} className="px-4 py-2 rounded-lg bg-[#4834b8] hover:bg-[#3a289c] text-white font-bold inline-flex items-center gap-1.5 cursor-pointer text-xs">
                  Save Common Subjects ({commonSelected.size})
                </button>
              </div>
            </div>

            {/* B. Stream Compulsory */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                <div>
                  <h4 className="text-sm font-bold text-slate-900">B. Stream Compulsory Subjects</h4>
                  <p className="text-[11px] text-slate-500 mt-0.5">Mandatory for students in the selected Stream. Subjects selected in Common are disabled here.</p>
                </div>
                <button
                  type="button"
                  onClick={saveStreamSubjects}
                  disabled={!streamList.length}
                  className="px-4 py-2 rounded-lg bg-[#4834b8] hover:bg-[#3a289c] text-white font-bold inline-flex items-center gap-1.5 cursor-pointer text-xs disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Save Stream Subjects
                </button>
              </div>
              {streamList.length > 0 ? (
                <div className="space-y-3">
                  <select
                    value={selectedStream}
                    onChange={(e) => setSelectedStream(e.target.value)}
                    className="border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white"
                  >
                    <option value="">Select a stream</option>
                    {streamList.map((st) => (
                      <option key={st._id} value={st._id}>{st.name}</option>
                    ))}
                  </select>
                  {selectedStream && (
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                      {subjects.map((sub) => {
                        const set = streamSelected[selectedStream] || new Set();
                        const isCommon = commonSelected.has(String(sub._id));
                        const checked = !isCommon && set.has(String(sub._id));
                        return (
                          <label
                            key={sub._id}
                            title={isCommon ? "Already selected in Common Compulsory Subjects" : undefined}
                            className={`p-2.5 rounded-lg border flex items-center gap-2.5 transition ${
                              isCommon
                                ? "bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed opacity-60"
                                : checked
                                  ? "bg-indigo-50 border-[#4834b8] text-[#4834b8] font-semibold cursor-pointer"
                                  : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={isCommon}
                              onChange={() => toggleStream(selectedStream, sub._id)}
                              className="accent-[#4834b8] w-4 h-4"
                            />
                            <div className="min-w-0">
                              <div className="truncate text-sm">{sub.name}</div>
                              <div className="text-[10px] font-mono text-slate-400">{sub.code || sub._id?.slice(-6)}</div>
                              {isCommon && <div className="text-[10px] text-slate-400">In Common</div>}
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-center py-6 space-y-2">
                  <p className="text-xs text-slate-400">No streams assigned to this class.</p>
                  <button
                    type="button"
                    onClick={() => (navigate("/school/classes-subjects"))}
                    className="px-4 py-2 rounded-lg border border-[#4834b8] bg-white text-[#4834b8] text-xs font-bold hover:bg-indigo-50 cursor-pointer"
                  >
                    Configure Stream in Step 1
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Bottom step navigation */}
          <div className="bg-white border border-slate-200 rounded-xl px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleStepNavigate("/school/classes-subjects")}
                className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="lucide lucide-arrow-left w-3.5 h-3.5" aria-hidden="true"><path d="m12 19-7-7 7-7"></path><path d="M19 12H5"></path></svg>
                <span>Step 1: Class &amp; Sections</span>
              </button>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={savingNext}
                onClick={() => handleStepNavigate("/school/optional-groups")}
                className="px-4 py-2 rounded-lg bg-[#4834b8] hover:bg-[#3a289c] text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <span>{savingNext ? "Saving & moving next…" : "Next: Step 3 · Optional Groups"}</span>
                <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="lucide lucide-arrow-right w-3.5 h-3.5" aria-hidden="true"><path d="M5 12h14"></path><path d="m12 5 7 7-7 7"></path></svg>
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
    <EditClassModal
      open={fullEditOpen}
      classData={fullEditClass}
      sections={sections}
      streams={streams}
      onClose={() => {
        setFullEditOpen(false);
        setFullEditClass(null);
      }}
      onSaved={fetchAll}
    />
    {renameOpen && (
      <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl w-full max-w-md shadow-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-base font-bold text-slate-900">Rename</h3>
            <button type="button" onClick={() => setRenameOpen(false)} className="text-slate-400 hover:text-slate-600">✕</button>
          </div>
          <div className="p-5 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Class Name *</label>
              <input
                type="text"
                value={renameName}
                onChange={(e) => setRenameName(e.target.value)}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="px-5 py-4 border-t border-slate-200 flex justify-end gap-2">
            <button type="button" onClick={() => setRenameOpen(false)} className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg">Cancel</button>
            <button
              type="button"
              onClick={async () => {
                if (!renameName.trim()) { toast.error("Class name is required"); return; }
                if (!renameClass) return;
                try {
                  await axios.put(`${API}/classes/update/${renameClass._id}`, { name: renameName.trim(), status: renameClass.status || "Active", streamIds: (renameClass.streamIds || []).map((s) => s?._id || s), details: (renameClass.details || []).map((d) => ({ _id: d._id, sectionId: d.sectionId?._id || d.sectionId || null, roomNumber: d.roomNumber || "", teacherId: d.teacherId?._id || d.teacherId || null, capacity: d.capacity || 40, subjectTeachers: (d.subjectTeachers || []).map((st) => ({ subjectId: st.subjectId?._id || st.subjectId, teacherId: st.teacherId?._id || st.teacherId || null })) })) }, { withCredentials: true });
                  toast.success("Class renamed successfully!");
                  setRenameOpen(false);
                  fetchAll();
                } catch (err) {
                  toast.error(err?.response?.data?.message || "Failed to rename class.");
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
    {deleteOpen && deleteClass && (
      <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl w-full max-w-md shadow-xl overflow-hidden">
          <div className="px-5 py-6 text-center">
            <h3 className="text-base font-bold text-slate-900">
              Delete {deleteClass.name} along with all its sections, streams, compulsory mappings, and optional groups?
            </h3>
          </div>
          <div className="px-5 py-4 border-t border-slate-200 flex justify-end gap-2">
            <button type="button" onClick={() => { setDeleteOpen(false); setDeleteClass(null); }} className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg">Cancel</button>
            <button
              type="button"
              onClick={async () => {
                if (!deleteClass) return;
                try {
                  await axios.delete(`${API}/classes/delete/${deleteClass._id}`, { withCredentials: true });
                  toast.success("Class deleted successfully!");
                  if (selectedClassId === deleteClass._id) setSelectedClassId("");
                  setDeleteOpen(false);
                  setDeleteClass(null);
                  fetchAll();
                } catch (err) {
                  toast.error(err?.response?.data?.message || "Failed to delete class.");
                }
              }}
              className="px-4 py-2 text-sm font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg"
            >
              Confirm Delete Class
            </button>
          </div>
        </div>
      </div>
    )}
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
                      onClick={() => {
                        setSectionCount(n);
                        const names = [];
                        for (let i = 0; i < n; i++) names.push(String.fromCharCode(65 + i));
                        setSectionNames(names);
                      }}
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
                Creating {sectionNames.length} section(s): {sectionNames.filter(Boolean).join(", ")} ({sectionNames.length * (maxStrength || 0)} total seats)
              </p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">3. Max Strength per Section</label>
              <input type="number" value={maxStrength} onChange={(e) => setMaxStrength(Number(e.target.value) || 0)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">4. Does this Class have Academic Streams? (Optional)</label>
              <div className="flex gap-2">
                <button type="button" onClick={() => { setStreamMode("direct"); setSelectedStreams([]); }} className={`px-3 py-2 rounded-lg text-xs font-semibold border ${streamMode === "direct" ? "bg-slate-900 text-white border-slate-900" : "bg-white text-slate-700 border-slate-300"}`}>No Streams (Direct Class)</button>
                <button type="button" onClick={() => {
                  setStreamMode("streams");
                  setSelectedStreams((prev) => prev.length > 0 ? prev : [...availableClassStreams]);
                }} className={`px-3 py-2 rounded-lg text-xs font-semibold border ${streamMode === "streams" ? "bg-[#4834b8] text-white border-[#4834b8]" : "bg-white text-slate-700 border-slate-300"}`}>Has Streams</button>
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
            <button type="button" onClick={() => setNewClassOpen(false)} className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg">Cancel</button>
            <button
              type="button"
              onClick={() => createClassFromModal(false)}
              disabled={creatingClass}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#4834b8] rounded-lg inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              {creatingClass ? "Creating…" : "Create Class"}
            </button>
          </div>
        </div>
      </div>
    )}
    </>
  );
}