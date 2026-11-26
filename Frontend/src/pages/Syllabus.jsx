import { sortClassesByName } from "../utils/sortClasses";
import { useEffect, useRef, useState } from "react";
import axios from "axios";
import {
  FiChevronDown,
  FiPlus,
  FiEdit2,
  FiTrash2,
  FiX,
  FiFileText,
  FiUpload,
  FiDownload,
} from "react-icons/fi";
import { FaCloudDownloadAlt } from "react-icons/fa";
import { FaArrowLeft } from "react-icons/fa";
import { toast } from "react-toastify";
import TermManagement from "../components/TermManagement";
import LoadingSpinner from "../components/LoadingSpinner";
import ImportSyllabusCatalog from "../components/ImportSyllabusCatalog";
import ChapterPdfViewer from "../components/ChapterPdfViewer";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

function Syllabus() {
  const API = import.meta.env.VITE_API_URL;
  const navigate = useNavigate();
  const { user } = useAuth();
  const isTeacher = user?.role === "teacher_admin";
  const pdfInputRef = useRef(null);

  // ==================== STATE ====================
  const [classes, setClasses] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [selectedClass, setSelectedClass] = useState("");
  const [selectedSubject, setSelectedSubject] = useState("");
  const [selectedTerm, setSelectedTerm] = useState("");
  const [terms, setTerms] = useState([]);
  const [showTerm, setShowTerm] = useState(false);

  const [chapters, setChapters] = useState([]);
  const [topics, setTopics] = useState({});
  const [expandedChapters, setExpandedChapters] = useState(new Set());

  const [loading, setLoading] = useState(false);
  const [activeModal, setActiveModal] = useState(null);
  const [formData, setFormData] = useState({});

  const [syllabusPdf, setSyllabusPdf] = useState(null);
  const [pdfUploading, setPdfUploading] = useState(false);

  const [confirmState, setConfirmState] = useState({
    open: false,
    type: "", // "chapter" | "topic" | "pdf"
    id: null,
  });
  const [showImportCatalog, setShowImportCatalog] = useState(false);

  const isMobile = window.innerWidth <= 768;

  // ==================== FETCH DATA ====================
  useEffect(() => {
    const fetchClasses = async () => {
      try {
        const url = isTeacher
          ? `${API}/classes/teacher/my-classes`
          : `${API}/classes/all`;
        const res = await axios.get(url, {
          withCredentials: true,
        });
        setClasses(sortClassesByName(res.data.classes || []));
      } catch (err) {
        console.error("Error fetching classes:", err);
      }
    };
    fetchClasses();
  }, [API, isTeacher]);

  useEffect(() => {
    if (!selectedClass) {
      setSubjects([]);
      return;
    }

    const selected = classes.find((cls) => cls._id === selectedClass);

    if (!selected || !selected.details?.length) {
      setSubjects([]);
      return;
    }

    const allSubjects = selected.details.flatMap((detail) => {
      const isClassTeacher =
        isTeacher &&
        String(detail.teacherId?._id || detail.teacherId) ===
          String(user?.teacher_id);

      return (detail.subjectTeachers || [])
        .filter((st) => {
          if (!isTeacher) return true;
          if (isClassTeacher) return true;
          const tid = st.teacherId?._id || st.teacherId;
          return String(tid) === String(user?.teacher_id);
        })
        .map((st) => st.subjectId);
    });

    // ✅ remove duplicates
    const uniqueSubjects = Array.from(
      new Map(
        allSubjects.filter(Boolean).map((sub) => [sub._id || sub, sub]),
      ).values(),
    );

    setSubjects(uniqueSubjects);

    // reset dependent states
    setSelectedSubject("");
    setChapters([]);
    setTopics({});
  }, [selectedClass, classes, isTeacher, user?.teacher_id]);

  useEffect(() => {
    if (selectedSubject && selectedClass) {
      fetchChapters();
    }
  }, [selectedSubject, selectedTerm]);

  useEffect(() => {
    if (selectedClass && selectedSubject && selectedTerm) {
      fetchSyllabusPdf();
    } else {
      setSyllabusPdf(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedClass, selectedSubject, selectedTerm]);

  const fetchTerms = async () => {
    const res = await axios.get(`${API}/terms`, { withCredentials: true });
    setTerms(res.data.terms);
  };

  useEffect(() => {
    fetchTerms();
  }, []);

  const fetchSyllabusPdf = async () => {
    try {
      const res = await axios.get(`${API}/syllabus/pdf`, {
        params: {
          classId: selectedClass,
          subjectId: selectedSubject,
          termId: selectedTerm,
        },
        withCredentials: true,
      });
      setSyllabusPdf(res.data.data || null);
    } catch (err) {
      console.error("Error fetching syllabus PDF:", err);
      setSyllabusPdf(null);
    }
  };

  const handlePdfUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.type !== "application/pdf") {
      toast.error("Only PDF files are allowed");
      e.target.value = "";
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast.error("PDF must be under 10MB");
      e.target.value = "";
      return;
    }
    if (!selectedClass || !selectedSubject || !selectedTerm) {
      toast.error("Select class, subject and term first");
      e.target.value = "";
      return;
    }

    const fd = new FormData();
    fd.append("pdf", file);
    fd.append("classId", selectedClass);
    fd.append("subjectId", selectedSubject);
    fd.append("termId", selectedTerm);

    try {
      setPdfUploading(true);
      const { data } = await axios.post(`${API}/syllabus/pdf`, fd, {
        withCredentials: true,
        headers: { "Content-Type": "multipart/form-data" },
      });
      setSyllabusPdf(data.data);
      toast.success(data.message || "Syllabus PDF uploaded");
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to upload PDF");
    } finally {
      setPdfUploading(false);
      e.target.value = "";
    }
  };

  const handlePdfDelete = async () => {
    try {
      await axios.delete(`${API}/syllabus/pdf`, {
        params: {
          classId: selectedClass,
          subjectId: selectedSubject,
          termId: selectedTerm,
        },
        withCredentials: true,
      });
      setSyllabusPdf(null);
      toast.success("Syllabus PDF removed");
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to delete PDF");
    }
  };

  const fetchChapters = async () => {
    try {
      if (!selectedClass || !selectedSubject || !selectedTerm) return;

      setLoading(true);
      const res = await axios.get(`${API}/syllabus/chapters`, {
        params: {
          classId: selectedClass,
          subjectId: selectedSubject,
          termId: selectedTerm,
        },
        withCredentials: true,
      });
      setChapters(res.data.chapters || []);

      // Fetch all topics for these chapters
      const chaptersData = res.data.chapters || [];
      const topicsData = {};
      for (const chapter of chaptersData) {
        const topicsRes = await axios.get(`${API}/syllabus/topics`, {
          params: { chapterId: chapter._id },
          withCredentials: true,
        });
        topicsData[chapter._id] = topicsRes.data.topics || [];
      }
      setTopics(topicsData);
    } catch (err) {
      console.error("Error fetching chapters:", err);
    } finally {
      setLoading(false);
    }
  };

  // ==================== MODAL HANDLERS ====================
  const openChapterModal = (chapter = null) => {
    if (chapter) {
      setFormData({
        termId: chapter.termId || "",
        type: "editChapter",
        id: chapter._id,
        name: chapter.name,
        description: chapter.description || "",
        content: chapter.content || chapter.description || "",
        learningOutcomes: chapter.learningOutcomes?.join("\n") || "",
      });
    } else {
      setFormData({
        type: "addChapter",
        name: "",
        description: "",
        content: "",
        learningOutcomes: "",
      });
    }
    setActiveModal("chapter");
  };

  const openViewChapter = (chapter) => {
    setFormData({
      type: "viewChapter",
      _id: chapter._id,
      name: chapter.name,
      order: chapter.order,
      content: chapter.content || chapter.description || "",
      description: chapter.description || "",
      ncertPortalUrl: chapter.ncertPortalUrl || "",
      ncertPdfUrl: chapter.ncertPdfUrl || "",
      pdf: chapter.pdf || null,
      learningOutcomes: chapter.learningOutcomes || [],
      topics: topics[chapter._id] || [],
    });
    setActiveModal("viewChapter");
  };

  const openTopicModal = (chapterId, topic = null) => {
    if (topic) {
      setFormData({
        type: "editTopic",
        id: topic._id,
        chapterId,
        name: topic.name,
        content: topic.content || "",
        difficultyLevel: topic.difficultyLevel || "medium",
        keywords: topic.keywords?.join(", ") || "",
        pageFrom: topic.pageFrom || "",
        pageTo: topic.pageTo || "",
      });
    } else {
      setFormData({
        type: "addTopic",
        chapterId,
        name: "",
        content: "",
        difficultyLevel: "medium",
        keywords: "",
        pageFrom: "",
        pageTo: "",
      });
    }
    setActiveModal("topic");
  };

  const closeModal = () => {
    setActiveModal(null);
    setFormData({});
  };

  // ==================== SUBMIT HANDLERS ====================
  const submitChapter = async () => {
    if (!formData.termId) {
      toast.error("Please select term");
      return;
    }
    try {
      const payload = {
        classId: selectedClass,
        subjectId: selectedSubject,
        termId: formData.termId,
        name: formData.name,
        description: formData.description,
        content: formData.content || formData.description || "",
        learningOutcomes: formData.learningOutcomes
          .split("\n")
          .filter((item) => item.trim()),
      };

      const toastloading = toast.loading("Processing ..");

      try {
        if (formData.type === "addChapter") {
          await axios.post(`${API}/syllabus/chapters`, payload, {
            withCredentials: true,
          });
          toast.update(toastloading, {
            render: "Chapter added",
            type: "success",
            isLoading: false,
            autoClose: 2500,
          });
        } else {
          await axios.put(`${API}/syllabus/chapters/${formData.id}`, payload, {
            withCredentials: true,
          });
          toast.update(toastloading, {
            render: "Chapter updated",
            type: "success",
            isLoading: false,
            autoClose: 2500,
          });
        }

        await fetchChapters();
        closeModal();
      } catch (saveErr) {
        toast.update(toastloading, {
          render:
            saveErr.response?.data?.message || "Error saving chapter",
          type: "error",
          isLoading: false,
          autoClose: 3000,
        });
        throw saveErr;
      }
    } catch (err) {
      console.error("Error saving chapter:", err);
    }
  };

  const submitTopic = async () => {
    try {
      const payload = {
        classId: selectedClass,
        subjectId: selectedSubject,
        chapterId: formData.chapterId,
        name: formData.name,
        content: formData.content,
        difficultyLevel: formData.difficultyLevel,
        pageFrom: formData.pageFrom || null,
        pageTo: formData.pageTo || null,
        keywords: formData.keywords
          .split(",")
          .map((k) => k.trim())
          .filter((k) => k),
      };
      const toastloading = toast.loading("Processing ..");

      try {
        if (formData.type === "addTopic") {
          await axios.post(`${API}/syllabus/topics`, payload, {
            withCredentials: true,
          });
          toast.update(toastloading, {
            render: "Topic added successfully",
            type: "success",
            isLoading: false,
            autoClose: 2500,
          });
        } else {
          await axios.put(`${API}/syllabus/topics/${formData.id}`, payload, {
            withCredentials: true,
          });
          toast.update(toastloading, {
            render: "Topic updated successfully",
            type: "success",
            isLoading: false,
            autoClose: 2500,
          });
        }

        await fetchChapters();
        closeModal();
      } catch (saveErr) {
        toast.update(toastloading, {
          render: saveErr.response?.data?.message || "Error saving topic",
          type: "error",
          isLoading: false,
          autoClose: 3000,
        });
        throw saveErr;
      }
    } catch (err) {
      console.error("Error saving topic:", err);
    }
  };

  const deleteChapter = (chapterId) => {
    setConfirmState({
      open: true,
      type: "chapter",
      id: chapterId,
    });
  };

  const deleteTopic = (topicId) => {
    setConfirmState({
      open: true,
      type: "topic",
      id: topicId,
    });
  };
  const handleConfirmDelete = async () => {
    try {
      if (confirmState.type === "pdf") {
        await handlePdfDelete();
      } else if (confirmState.type === "chapter") {
        await axios.delete(`${API}/syllabus/chapters/${confirmState.id}`, {
          withCredentials: true,
        });
        await fetchChapters();
      } else if (confirmState.type === "topic") {
        await axios.delete(`${API}/syllabus/topics/${confirmState.id}`, {
          withCredentials: true,
        });
        await fetchChapters();
      }
    } catch (err) {
      console.error("Delete error:", err);
      toast.error(err.response?.data?.message || "Delete failed");
    } finally {
      setConfirmState({ open: false, type: "", id: null });
    }
  };

  const toggleChapter = (chapterId) => {
    const newExpanded = new Set(expandedChapters);
    if (newExpanded.has(chapterId)) {
      newExpanded.delete(chapterId);
    } else {
      newExpanded.add(chapterId);
    }
    setExpandedChapters(newExpanded);
  };

  return (
    <div className="min-h-screen text-[rgb(var(--text))]">
      <div className="max-w-6xl mx-auto p-6">
        {/* 🔙 BACK BUTTON */}
        {isMobile && (
          <div className="px-4 pt-4">
            <button
              onClick={() => navigate(-1)}
              className="flex items-center gap-2 px-3 py-1.5 rounded-xl
                         bg-white shadow-sm border border-slate-100
                         text-sm font-bold text-slate-600 active:scale-95 transition-transform mb-2.5"
            >
              <FaArrowLeft size={16} />
              Back
            </button>
          </div>
        )}
        {/* Header */}
        <div className="mb-8 text-[rgb(var(--text))] flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-4xl py-1 font-bold bg-clip-text mb-2">
              Syllabus Management
            </h1>
            <p className="font-bold mt-2">
              Add chapters and topics, or import NCERT / CBSE / RBSE from the
              global catalog.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowImportCatalog(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold border border-slate-200 bg-[rgb(var(--surface))] hover:bg-slate-50"
          >
            <FaCloudDownloadAlt size={16} />
            Import from catalog
          </button>
        </div>

        {/* Filters */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
          {/* Class Select */}
          <div className="relative">
            <label className="block text-sm font-semibold mb-2">
              Select Class
            </label>
            <div className="relative">
              <select
                value={selectedClass}
                onChange={(e) => setSelectedClass(e.target.value)}
                className="w-full px-4 py-3  border border-slate-700 rounded-lg 
                  text-[rgb(var(--text))] bg-[rgb(var(--surface))]
                focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20 outline-none transition appearance-none cursor-pointer"
              >
                <option
                  value=""
                  className="text-[rgb(var(--text))] bg-[rgb(var(--surface))]"
                >
                  Choose a class...
                </option>
                {classes.map((cls) => (
                  <option key={cls._id} value={cls._id}>
                    {cls.name}
                  </option>
                ))}
              </select>
              <FiChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400 pointer-events-none" />
            </div>
          </div>

          {/* Subject Select */}
          <div className="relative">
            <label className="block text-sm font-semibold  mb-2">
              Select Subject
            </label>
            <div className="relative">
              <select
                value={selectedSubject}
                onChange={(e) => setSelectedSubject(e.target.value)}
                disabled={!selectedClass}
                className="w-full px-4 py-3  border border-slate-700 rounded-lg 
                  text-[rgb(var(--text))] bg-[rgb(var(--surface))]
                focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20 outline-none transition appearance-none cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <option value="">Choose a subject...</option>
                {subjects.map((sub) => (
                  <option key={sub._id} value={sub._id}>
                    {sub.name}
                  </option>
                ))}
              </select>
              <FiChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400 pointer-events-none" />
            </div>
          </div>
          {/* Term Select */}
          <div className="relative">
            <label className="block text-sm font-semibold mb-2">
              Select Term
            </label>
            <div className="relative">
              <select
                value={selectedTerm}
                onChange={(e) => setSelectedTerm(e.target.value)}
                disabled={!selectedSubject}
                className="w-full px-4 py-3  border border-slate-700 rounded-lg 
                text-[rgb(var(--text))] bg-[rgb(var(--surface))]
                focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20 outline-none transition appearance-none cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <option value="">Select Term</option>
                {terms?.map((t) => (
                  <option key={t._id} value={t._id}>
                    {t.name}{" "}
                  </option>
                ))}
              </select>
              <FiChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400 pointer-events-none" />
            </div>
          </div>
        </div>
        <div className="flex justify-stretch md:justify-end mb-8">
          <button
            onClick={() => setShowTerm((p) => !p)}
            className="app-btn-primary app-btn-block md:w-auto md:min-w-[10rem]"
          >
            {showTerm ? "Hide Terms" : "Manage Terms"}
          </button>
        </div>
        {showTerm && <TermManagement onDataChange={fetchTerms} />}
        {/* Content Area */}
        {selectedSubject && (
          <div className="space-y-4 text-[rgb(var(--text))] bg-[rgb(var(--surface))]">
            {/* Syllabus PDF upload */}
            {selectedTerm ? (
              <div className="rounded-xl border border-slate-200 bg-[rgb(var(--bg))] p-4 flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                    <FiFileText size={20} />
                  </div>
                  <div className="min-w-0">
                    <p className="font-semibold text-sm">Syllabus PDF</p>
                    {syllabusPdf?.pdf?.url ? (
                      <p className="text-xs text-[rgb(var(--text-muted))] truncate mt-0.5">
                        {syllabusPdf.pdf.name || "syllabus.pdf"}
                        {syllabusPdf.updatedAt
                          ? ` · Updated ${new Date(
                              syllabusPdf.updatedAt,
                            ).toLocaleDateString("en-IN")}`
                          : ""}
                      </p>
                    ) : (
                      <p className="text-xs text-[rgb(var(--text-muted))] mt-0.5">
                        Upload the term syllabus as a PDF (max 10MB)
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <input
                    ref={pdfInputRef}
                    type="file"
                    accept="application/pdf,.pdf"
                    className="hidden"
                    onChange={handlePdfUpload}
                  />
                  {syllabusPdf?.pdf?.url && (
                    <>
                      <a
                        href={syllabusPdf.pdf.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 text-white text-xs font-bold"
                      >
                        <FiDownload size={14} /> View / Download
                      </a>
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmState({ open: true, type: "pdf", id: null })
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rose-200 text-rose-600 text-xs font-bold"
                      >
                        <FiTrash2 size={14} /> Remove
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    disabled={pdfUploading}
                    onClick={() => pdfInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[rgb(var(--primary))] text-[rgb(var(--text))] text-xs font-bold disabled:opacity-50"
                  >
                    <FiUpload size={14} />
                    {pdfUploading
                      ? "Uploading…"
                      : syllabusPdf?.pdf?.url
                        ? "Replace PDF"
                        : "Upload PDF"}
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-xs text-amber-700 bg-amber-50 border border-amber-100 rounded-lg px-3 py-2">
                Select a term to upload or view the syllabus PDF.
              </p>
            )}

            {/* Add Chapter Button */}
            <div className="flex flex-wrap items-center justify-end gap-2 w-full">
              <button
                type="button"
                onClick={() => openChapterModal()}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-white bg-[rgb(var(--primary))] font-semibold rounded-lg transition hover:opacity-90 cursor-pointer"
              >
                <FiPlus className="w-5 h-5" />
                Add Chapter
              </button>
            </div>

            {/* Loading State */}
            {loading && (
              <LoadingSpinner label="Loading chapters…" />
            )}

            {/* Chapters List */}
            {!loading && chapters.length > 0 && (
              <div className="space-y-3">
                {chapters.map((chapter) => (
                  <div
                    key={chapter._id}
                    className=" border border-slate-700 rounded-lg overflow-hidden transition"
                  >
                    {/* Chapter Header */}
                    <div
                      onClick={() => toggleChapter(chapter._id)}
                      className="flex items-center gap-3 p-4 cursor-pointer  transition"
                    >
                      <FiChevronDown
                        className={`w-5 h-5 text-[rgb(var(--primary))] transition-transform ${
                          expandedChapters.has(chapter._id) ? "rotate-180" : ""
                        }`}
                      />
                      <div className="flex-1">
                        <h3 className="text-lg font-semibold ">
                          Chapter {chapter.order}: {chapter.name}
                        </h3>
                        {(chapter.content || chapter.description) && (
                          <p className="text-sm mt-1 line-clamp-2 text-slate-600">
                            {chapter.content || chapter.description}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            openViewChapter(chapter);
                          }}
                          className="px-3 py-2 text-xs font-semibold text-[rgb(var(--text))] bg-[rgb(var(--primary))] rounded-xl transition cursor-pointer"
                        >
                          View content
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            openChapterModal(chapter);
                          }}
                          className="p-2 text-[rgb(var(--text))] bg-[rgb(var(--primary))] rounded-2xl transition cursor-pointer"
                        >
                          <FiEdit2 className="w-5 h-5" />
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteChapter(chapter._id);
                          }}
                          className="p-2 text-[rgb(var(--text))] bg-[rgb(var(--bg))] rounded-2xl transition cursor-pointer "
                        >
                          <FiTrash2 className="w-5 h-5" />
                        </button>
                      </div>
                    </div>

                    {/* Topics */}
                    {expandedChapters.has(chapter._id) && (
                      <div className="border-t border-slate-700  p-4 space-y-3">
                        <button
                          onClick={() => openTopicModal(chapter._id)}
                          className="flex items-center gap-2 px-3 py-2 text-sm text-[rgb(var(--text))] bg-[rgb(var(--primary))] rounded cursor-pointer transition"
                        >
                          <FiPlus className="w-4 h-4" />
                          Add Topic
                        </button>

                        {topics[chapter._id]?.length > 0 ? (
                          <div className="space-y-2">
                            {topics[chapter._id].map((topic) => (
                              <div
                                key={topic._id}
                                className="flex items-start gap-3 p-3  rounded-lg border border-slate-700 hover:border-slate-600 transition"
                              >
                                <div className="flex-1">
                                  <div className="flex items-center gap-2">
                                    <span className="text-xs px-2 py-1  rounded">
                                      {topic.difficultyLevel}
                                    </span>
                                    <h4 className=" font-medium">
                                      Topic {topic.order}: {topic.name}
                                    </h4>
                                  </div>
                                  {topic.content && (
                                    <p className="text-sm  mt-1 line-clamp-2">
                                      {topic.content}
                                    </p>
                                  )}
                                  {topic.keywords?.length > 0 && (
                                    <div className="flex flex-wrap gap-1 mt-2">
                                      {topic.keywords.map((kw, idx) => (
                                        <span
                                          key={idx}
                                          className="text-xs px-2 py-1 bg-[rgb(var(--primary))]  rounded"
                                        >
                                          {kw}
                                        </span>
                                      ))}
                                    </div>
                                  )}
                                </div>
                                <div className="flex items-center gap-2 ml-2">
                                  <button
                                    onClick={() =>
                                      openTopicModal(chapter._id, topic)
                                    }
                                    className="p-1 text-[rgb(var(--text))]  transition"
                                  >
                                    <FiEdit2 className="w-4 h-4" />
                                  </button>
                                  <button
                                    onClick={() => deleteTopic(topic._id)}
                                    className="p-1 text-[rgb(var(--text))]  transition"
                                  >
                                    <FiTrash2 className="w-4 h-4" />
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p className="text-sm  text-center py-4">
                            No topics yet
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {!loading && chapters.length === 0 && selectedSubject && (
              <div className="text-center py-12 ">
                <p className="text-lg mb-4">No chapters created yet</p>
                <p className="text-sm">Click "Add Chapter" to get started</p>
              </div>
            )}
          </div>
        )}

        {!selectedSubject && selectedClass && (
          <div className="text-center py-12 ">
            <p className="text-lg">Select a subject to begin</p>
          </div>
        )}
      </div>
      {/* delete modal */}
      {confirmState.open && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 overflow-y-auto">
          <div className="text-[rgb(var(--text))] bg-[rgb(var(--surface))] rounded-2xl shadow-xl w-[90%] max-w-sm p-6 my-auto max-h-[min(92vh,880px)] overflow-y-auto">
            <h2 className="text-lg font-semibold mb-2">
              Delete{" "}
              {confirmState.type === "pdf"
                ? "Syllabus PDF"
                : confirmState.type === "chapter"
                  ? "Chapter"
                  : "Topic"}
            </h2>

            <p className="text-sm  mb-6">
              {confirmState.type === "pdf"
                ? "This will permanently remove the uploaded syllabus PDF."
                : confirmState.type === "chapter"
                  ? "This will delete the chapter and all its topics."
                  : "This will delete the topic permanently."}
            </p>

            <div className="flex justify-end gap-3">
              <button
                onClick={() =>
                  setConfirmState({ open: false, type: "", id: null })
                }
                className="px-4 py-2 text-sm rounded-md border"
              >
                Cancel
              </button>

              <button
                onClick={handleConfirmDelete}
                className="px-4 py-2 text-sm rounded-md bg-red-500 text-white hover:bg-red-600"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODALS */}
      {activeModal === "chapter" && (
        <ChapterModal
          formData={formData}
          setFormData={setFormData}
          onSubmit={submitChapter}
          onClose={closeModal}
          terms={terms}
        />
      )}

      {activeModal === "topic" && (
        <TopicModal
          formData={formData}
          setFormData={setFormData}
          onSubmit={submitTopic}
          onClose={closeModal}
        />
      )}

      {activeModal === "viewChapter" && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="text-[rgb(var(--text))] bg-[rgb(var(--surface))] rounded-lg shadow-xl max-w-4xl w-full border border-slate-700 max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between p-5 border-b border-slate-700">
              <div>
                <h2 className="text-lg font-bold">
                  Chapter {formData.order}: {formData.name}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {(formData.topics || []).length} modules
                </p>
              </div>
              <button onClick={closeModal} className="transition">
                <FiX className="w-6 h-6" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-4">
              <ChapterPdfViewer
                chapter={{
                  _id: formData._id,
                  name: formData.name,
                  pdf: formData.pdf,
                  ncertPdfUrl: formData.ncertPdfUrl,
                  ncertPortalUrl: formData.ncertPortalUrl,
                }}
                topics={formData.topics || []}
                source="school"
              />
              <div className="rounded-xl border-2 border-amber-200 bg-amber-50/70 px-4 py-4">
                <p className="text-xs font-bold uppercase text-amber-800 mb-2">
                  Study outline (Eduaitor)
                </p>
                <p className="text-sm whitespace-pre-wrap leading-relaxed">
                  {formData.content?.trim()
                    ? formData.content
                    : "No study outline added for this chapter yet."}
                </p>
              </div>
              {(formData.learningOutcomes || []).length > 0 && (
                <div>
                  <p className="text-xs font-bold uppercase text-slate-500 mb-2">
                    Learning outcomes
                  </p>
                  <ul className="list-disc pl-5 space-y-1">
                    {formData.learningOutcomes.map((lo, i) => (
                      <li key={i} className="text-sm">
                        {lo}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <div>
                <p className="text-xs font-bold uppercase text-slate-500 mb-2">
                  Modules / topics
                </p>
                {(formData.topics || []).length === 0 ? (
                  <p className="text-sm text-slate-500">No topics yet</p>
                ) : (
                  <div className="space-y-2">
                    {formData.topics.map((t, idx) => (
                      <div
                        key={t._id || idx}
                        className="rounded-xl border border-slate-200 px-3 py-2"
                      >
                        <p className="text-sm font-semibold">
                          {idx + 1}. {t.name}
                          {t.pageFrom ? (
                            <span className="ml-2 text-[10px] font-semibold text-emerald-700">
                              p.{t.pageFrom}
                              {t.pageTo ? `–${t.pageTo}` : ""}
                            </span>
                          ) : null}
                        </p>
                        <p className="text-xs text-slate-600 mt-1 whitespace-pre-wrap">
                          {t.content?.trim()
                            ? t.content
                            : "No topic content yet."}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <div className="p-4 border-t border-slate-700">
              <button
                onClick={closeModal}
                className="w-full py-2.5 rounded-xl text-sm font-medium bg-[rgb(var(--primary))]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      <ImportSyllabusCatalog
        open={showImportCatalog}
        onClose={() => setShowImportCatalog(false)}
        classes={classes}
        terms={terms}
        subjects={subjects}
        selectedClass={selectedClass}
        selectedSubject={selectedSubject}
        selectedTerm={selectedTerm}
        onImported={() => {
          if (selectedSubject && selectedClass) fetchChapters();
        }}
      />
    </div>
  );
}

// ==================== CHAPTER MODAL ====================
function ChapterModal({ formData, setFormData, onSubmit, onClose, terms }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/50 p-4 backdrop-blur-sm">
      <div className="my-auto flex max-h-[min(92vh,880px)] w-full max-w-md flex-col overflow-hidden rounded-lg border border-slate-700 bg-[rgb(var(--surface))] text-[rgb(var(--text))] shadow-xl">
        <div className="flex shrink-0 items-center justify-between border-b border-slate-700 p-4 sm:p-6">
          <h2 className="text-xl font-bold">
            {formData.type === "addChapter" ? "Add Chapter" : "Edit Chapter"}
          </h2>
          <button type="button" onClick={onClose} className="transition">
            <FiX className="h-6 w-6" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-4 sm:p-6">
          <div className="relative">
            <label className="mb-2 block text-sm font-semibold">
              Select Term
            </label>
            <div className="relative">
              <select
                value={formData.termId || ""}
                onChange={(e) =>
                  setFormData({ ...formData, termId: e.target.value })
                }
                className="w-full cursor-pointer appearance-none rounded-lg border border-slate-700 bg-[rgb(var(--surface))] px-4 py-3 text-[rgb(var(--text))] outline-none transition focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20"
              >
                <option value="">All Terms</option>
                {terms?.map((t) => (
                  <option key={t._id} value={t._id}>
                    {t.name}{" "}
                  </option>
                ))}
              </select>
              <FiChevronDown className="pointer-events-none absolute right-3 top-1/2 h-5 w-5 -translate-y-1/2" />
            </div>
          </div>

          <div>
            <label className="mb-2 block text-sm font-semibold">
              Chapter Name *
            </label>
            <input
              type="text"
              value={formData.name || ""}
              onChange={(e) =>
                setFormData({ ...formData, name: e.target.value })
              }
              placeholder="e.g., Introduction to Biology"
              className="w-full rounded-lg border border-slate-600 px-4 py-2 outline-none transition placeholder:text-slate-400"
            />
          </div>

          <div>
            <label className="mb-2 block text-sm font-semibold">
              Main content *
            </label>
            <textarea
              value={formData.content || formData.description || ""}
              onChange={(e) =>
                setFormData({
                  ...formData,
                  content: e.target.value,
                  description: formData.description || e.target.value,
                })
              }
              placeholder="Write the full main content of this chapter"
              rows="6"
              className="max-h-48 w-full resize-y rounded-lg border border-slate-600 px-4 py-2 outline-none transition placeholder:text-slate-400"
            />
          </div>

          <div>
            <label className="mb-2 block text-sm font-semibold">
              Learning Outcomes (one per line)
            </label>
            <textarea
              value={formData.learningOutcomes || ""}
              onChange={(e) =>
                setFormData({ ...formData, learningOutcomes: e.target.value })
              }
              placeholder="Students will be able to...&#10;Understand..."
              rows="3"
              className="w-full resize-y rounded-lg border border-slate-600 px-4 py-2 outline-none transition placeholder:text-slate-400"
            />
          </div>
        </div>

        <div className="flex shrink-0 gap-3 border-t border-slate-700 p-4 sm:p-6">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-lg border border-slate-600 bg-[rgb(var(--primary))] px-4 py-2 text-[rgb(var(--text))] transition"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onSubmit}
            className="flex-1 rounded-lg bg-[rgb(var(--primary))] px-4 py-2 font-semibold text-[rgb(var(--text))] transition"
          >
            {formData.type === "addChapter" ? "Create" : "Update"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ==================== TOPIC MODAL ====================
function TopicModal({ formData, setFormData, onSubmit, onClose }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/50 p-4 backdrop-blur-sm">
      <div className="my-auto flex max-h-[min(92vh,880px)] w-full max-w-md flex-col overflow-hidden rounded-lg border border-slate-700 bg-[rgb(var(--surface))] text-[rgb(var(--text))] shadow-xl">
        <div className="flex shrink-0 items-center justify-between border-b border-slate-700 p-4 sm:p-6">
          <h2 className="text-xl font-bold ">
            {formData.type === "addTopic" ? "Add Topic" : "Edit Topic"}
          </h2>
          <button type="button" onClick={onClose} className=" transition">
            <FiX className="w-6 h-6" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-4 sm:p-6">
          <div>
            <label className="block text-sm font-semibold t300 mb-2">
              Topic Name *
            </label>
            <input
              type="text"
              value={formData.name || ""}
              onChange={(e) =>
                setFormData({ ...formData, name: e.target.value })
              }
              placeholder="e.g., Cell Structure"
              className="w-full px-4 py-2 border border-slate-600 rounded-lg placeholder-slate-400  outline-none transition"
            />
          </div>

          <div>
            <label className="block text-sm font-semibold  mb-2">Content</label>
            <textarea
              value={formData.content || ""}
              onChange={(e) =>
                setFormData({ ...formData, content: e.target.value })
              }
              placeholder="Topic content/description"
              rows="5"
              className="max-h-40 w-full resize-y rounded-lg border border-slate-600 px-4 py-2 outline-none transition placeholder:text-slate-400 focus:border-cyan-400"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-semibold mb-2">
                PDF page from
              </label>
              <input
                type="number"
                min={1}
                value={formData.pageFrom ?? ""}
                onChange={(e) =>
                  setFormData({ ...formData, pageFrom: e.target.value })
                }
                placeholder="e.g. 1"
                className="w-full px-4 py-2 border border-slate-600 rounded-lg outline-none transition"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold mb-2">
                PDF page to
              </label>
              <input
                type="number"
                min={1}
                value={formData.pageTo ?? ""}
                onChange={(e) =>
                  setFormData({ ...formData, pageTo: e.target.value })
                }
                placeholder="e.g. 3"
                className="w-full px-4 py-2 border border-slate-600 rounded-lg outline-none transition"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-semibold  mb-2">
              Difficulty Level
            </label>
            <select
              value={formData.difficultyLevel || "medium"}
              onChange={(e) =>
                setFormData({ ...formData, difficultyLevel: e.target.value })
              }
              className="w-full px-4 py-2 text-[rgb(var(--text))] bg-[rgb(var(--surface))] border-slate-600 rounded-lg outline-none transition"
            >
              <option value="easy">Easy</option>
              <option value="medium">Medium</option>
              <option value="hard">Hard</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-semibold  mb-2">
              Keywords (comma separated)
            </label>
            <input
              type="text"
              value={formData.keywords || ""}
              onChange={(e) =>
                setFormData({ ...formData, keywords: e.target.value })
              }
              placeholder="e.g., mitochondria, ATP, respiration"
              className="w-full px-4 py-2  border border-slate-600 rounded-lg placeholder-slate-400 focus:border-cyan-400 outline-none transition"
            />
          </div>
        </div>

        <div className="flex shrink-0 gap-3 border-t border-slate-700 p-4 sm:p-6">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-lg border border-slate-600 px-4 py-2 transition"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onSubmit}
            className="flex-1 rounded-lg bg-[rgb(var(--primary))] px-4 py-2 font-semibold text-[rgb(var(--text))] transition"
          >
            {formData.type === "addTopic" ? "Create" : "Update"}
          </button>
        </div>
      </div>
    </div>
  );
}

export default Syllabus;
