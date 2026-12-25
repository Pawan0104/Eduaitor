import { sortClassesByName } from "../utils/sortClasses";
import { useEffect, useMemo, useRef, useState } from "react";
import axios from "axios";
import { toast } from "react-toastify";
import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import { FaArrowLeft, FaPlus } from "react-icons/fa";
import { FiX } from "react-icons/fi";
import { MODULES } from "../constants/module.js";
import ModulePermissionTree from "../components/ModulePermissionTree.jsx";
import { getSubmoduleIdsForModule, SUBMODULE_BY_ID } from "../constants/submodules.js";
import { expandSubmoduleIds } from "../utils/submodulePermissions.js";
import { useAuth } from "../context/AuthContext";
import LoadingSpinner from "../components/LoadingSpinner";
import DummyFillBar from "../components/DummyFill.jsx";
import { createDummyImageFile } from "../components/DummyFill.js";
import { getApiErrorMessage } from "../utils/apiError.js";

const API = import.meta.env.VITE_API_URL;

const steps = [
  "Basic Information",
  "Professional Details",
  "Employment Details",
  "ERP Mapping",
  "Review",
];

/** PAN (AAAAA9999A) and Aadhaar (12 digits) are the required government IDs. */
const getPanError = (value) => {
  const compact = String(value || "").replace(/[\s-]/g, "").toUpperCase();
  if (!compact) return "PAN number required";
  if (!/^[A-Z]{5}\d{4}[A-Z]$/.test(compact))
    return "PAN must be 10 characters (e.g. ABCDE1234F)";
  return "";
};

const getAadhaarError = (value) => {
  const digits = String(value || "").replace(/[\s-]/g, "");
  if (!digits) return "Aadhaar number required";
  if (!/^\d+$/.test(digits)) return "Aadhaar number must contain only digits";
  if (digits.length !== 12) return "Aadhaar number must be exactly 12 digits";
  return "";
};

const emptyForm = {
  fullName: "",
  dob: "",
  gender: "",
  phone: "",
  email: "",
  address: "",
  panNumber: "",
  aadhaarNumber: "",
  photo: null,

  qualification: "",
  experience: "",
  subjects: [],
  department: "",

  designation: "",
  joiningDate: "",
  employmentType: "",
  salary: "",

  assignedClasses: [],
  role: "",
  username: "",
  password: "",

  // Module access is granted per person, with no role indirection.
  permissions: [],
  submodulePermissions: [],

  // A teacher may additionally act as a hostel warden.
  isHostelWarden: false,
};

/** Compare snapshots so system defaults and restored drafts are not edits. */
const formsEqual = (a, b) => {
  if (a === b) return true;
  if (a instanceof File || b instanceof File) {
    return Boolean(
      a && b && a.name === b.name && a.size === b.size && a.lastModified === b.lastModified,
    );
  }
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const aKeys = Object.keys(a);
  const bKeys = Object.keys(b);
  if (aKeys.length !== bKeys.length) return false;
  return aKeys.every(
    (key) => Object.prototype.hasOwnProperty.call(b, key) && formsEqual(a[key], b[key]),
  );
};

const TEACHER_DRAFT_PREFIX = "eduaitor:teacher-create-draft:";

const teacherDraftKey = (schoolId) =>
  `${TEACHER_DRAFT_PREFIX}${schoolId || "default"}`;

const loadTeacherDraft = (schoolId) => {
  try {
    const raw = localStorage.getItem(teacherDraftKey(schoolId));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    const { step: savedStep, form: savedForm } = parsed;
    if (!savedForm || typeof savedForm !== "object") return null;
    return {
      step:
        Number.isFinite(Number(savedStep)) && Number(savedStep) >= 1
          ? Math.min(Number(savedStep), steps.length)
          : 1,
      form: {
        ...emptyForm,
        ...savedForm,
        // File inputs cannot be restored from storage
        photo: null,
        subjects: Array.isArray(savedForm.subjects) ? savedForm.subjects : [],
        assignedClasses: Array.isArray(savedForm.assignedClasses)
          ? savedForm.assignedClasses
          : [],
      },
    };
  } catch {
    return null;
  }
};

const saveTeacherDraft = (schoolId, step, form) => {
  try {
    const { photo, ...rest } = form || {};
    localStorage.setItem(
      teacherDraftKey(schoolId),
      JSON.stringify({
        step,
        form: {
          ...rest,
          photo: null,
        },
        savedAt: Date.now(),
      }),
    );
  } catch {
    /* ignore quota / private mode */
  }
};

const clearTeacherDraft = (schoolId) => {
  try {
    localStorage.removeItem(teacherDraftKey(schoolId));
  } catch {
    /* ignore */
  }
};

const TeacherManagement = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, loading: authLoading } = useAuth();

  const isEdit = Boolean(id);
  const basePath = user?.role === "staff_admin" ? "/staff" : "/school";
  const fromStaff = searchParams.get("from") === "staff";
  const listPath = fromStaff ? `${basePath}/staff` : `${basePath}/teachers`;
  const schoolId = user?.school_id;

  const [step, setStep] = useState(1);
  const [form, setForm] = useState(emptyForm);
  // Defaults, a restored draft, or a loaded teacher are the clean baseline;
  // only changes made after that should trigger the unsaved-changes guard.
  const baselineFormRef = useRef(emptyForm);
  const [draftReady, setDraftReady] = useState(false);
  const [errors, setErrors] = useState({});

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmAction, setConfirmAction] = useState(null);
  const [confirmMessage, setConfirmMessage] = useState("");
  const [formError, setFormError] = useState("");

  // Dropdowns
  const [subjects, setSubjects] = useState([]);
const [classes, setClasses] = useState([]);
    const [loading, setLoading] = useState(true);
  const [showAddSubject, setShowAddSubject] = useState(false);
  const [newSubjectName, setNewSubjectName] = useState("");
  const [savingSubject, setSavingSubject] = useState(false);
  const isMobile = window.innerWidth <= 768;
  const progress = (step / steps.length) * 100;

/* Only modules the school is actually subscribed to can be granted. */
  const schoolModules = MODULES.filter((m) =>
    (user?.subscribed_modules || []).includes(m.key),
  );

  const effectiveSubmodules = useMemo(
    () => expandSubmoduleIds(form.permissions, form.submodulePermissions),
    [form.permissions, form.submodulePermissions],
  );

  const togglePermission = (key) => {
    setForm((prev) => {
      const current = Array.isArray(prev.permissions) ? prev.permissions : [];
      const children = getSubmoduleIdsForModule(key);
      const enabled = current.includes(key);
      const base = effectiveSubmodules.filter(
        (id) => SUBMODULE_BY_ID[id]?.module !== key,
      );

      return {
        ...prev,
        permissions: enabled
          ? current.filter((k) => k !== key)
          : [...current, key],
        submodulePermissions: enabled
          ? base
          : [...new Set([...base, ...children])],
      };
    });
    setErrors((prev) => ({ ...prev, permissions: undefined }));
  };

  const toggleSubmodulePermission = (id) => {
    const current = effectiveSubmodules;
    const next = current.includes(id)
      ? current.filter((item) => item !== id)
      : [...current, id];
    const parent = SUBMODULE_BY_ID[id]?.module;
    const parentStillGranted =
      !parent || next.some((item) => SUBMODULE_BY_ID[item]?.module === parent);

    setForm((prev) => ({
      ...prev,
      permissions: parentStillGranted
        ? prev.permissions
        : (prev.permissions || []).filter((key) => key !== parent),
      submodulePermissions: next,
    }));
  };

  /* Warden duty is authorised through the "hostel" module, so the checkbox
     keeps that module in sync with the flag in both directions. */
  const toggleWarden = () => {
    setForm((prev) => {
      const next = !prev.isHostelWarden;
      const perms = Array.isArray(prev.permissions) ? prev.permissions : [];
      const hostelChildren = getSubmoduleIdsForModule("hostel");
      const currentSubmodules = effectiveSubmodules;
      const baseSubmodules = currentSubmodules.filter(
        (id) => !hostelChildren.includes(id),
      );

      return {
        ...prev,
        isHostelWarden: next,
        permissions: next
          ? [...new Set([...perms, "hostel"])]
          : perms.filter((k) => k !== "hostel"),
        submodulePermissions: next
          ? [...new Set([...baseSubmodules, ...hostelChildren])]
          : baseSubmodules,
      };
    });
  };

  /* QA helper: fills the whole teacher wizard with sample values at once. */
  const fillTeacherDummy = () => {
    const firstClass = classes?.[0]?._id || classes?.[0]?.id || "";
    const firstSubject = subjects?.[0]?._id || subjects?.[0]?.id || "";
    const today = new Date().toISOString().split("T")[0];
    setForm((prev) => ({
      ...prev,
      fullName: "Test Teacher",
      dob: "1990-04-12",
      gender: "Female",
      phone: "9876500001",
      email: "teacher.test@example.com",
      address: "12 Test Park Lane, Test City, Test State 500001",
      panNumber: "ABCDE1234F",
      aadhaarNumber: "123456789012",
      photo: createDummyImageFile("teacher-photo.png"),
      qualification: "M.Sc. Mathematics, B.Ed.",
      experience: "5",
      subjects: firstSubject ? [firstSubject] : [],
      department: "Sciences",
      designation: "PGT",
      joiningDate: today,
      employmentType: "Full-Time",
      salary: "45000",
      role: "Teacher",
      assignedClasses: firstClass ? [firstClass] : [],
      username: "test.teacher",
      password: "Test@1234",
      permissions: schoolModules.map((m) => m.key),
      submodulePermissions: schoolModules.flatMap((m) =>
        getSubmoduleIdsForModule(m.key),
      ),
    }));
    toast.info("Teacher form filled with test data");
  };

  /* RESTORE CREATE DRAFT (skip when editing) */
  useEffect(() => {
    if (isEdit) {
      setDraftReady(true);
      return;
    }
    if (authLoading || !schoolId) return;
    const draft = loadTeacherDraft(schoolId);
    if (draft) {
      baselineFormRef.current = draft.form;
      setForm(draft.form);
      setStep(draft.step);
    }
    setDraftReady(true);
  }, [isEdit, schoolId, authLoading]);

  /* PERSIST CREATE DRAFT */
  useEffect(() => {
    if (isEdit || !draftReady || !schoolId) return;
    saveTeacherDraft(schoolId, step, form);
  }, [isEdit, draftReady, schoolId, step, form]);

  /* FETCH DROPDOWN DATA */

  useEffect(() => {
    const fetchDropdownData = async () => {
      try {
        setLoading(true);

        const [subjectsRes, classesRes] = await Promise.all([
          axios.get(`${API}/subjects/all`, { withCredentials: true }),
          axios.get(`${API}/classes/all`, { withCredentials: true }),
        ]);

        setSubjects(subjectsRes.data.subjects || []);
        setClasses(sortClassesByName(classesRes.data.classes || []));
      } catch (error) {
        toast.error("Failed to load dropdown data");
        console.error(error);
      } finally {
        setLoading(false);
      }
    };

    fetchDropdownData();
  }, [id]);

  /* FETCH TEACHER */

  useEffect(() => {
    if (!id) return;

    const fetchTeacher = async () => {
      try {
        const res = await axios.get(`${API}/teachers/${id}`, {
          withCredentials: true,
        });

        const t = res.data.data;

        const nextForm = {
          ...emptyForm,
          ...t,
          dob: t.dob ? t.dob.split("T")[0] : "",
          joiningDate: t.joiningDate ? t.joiningDate.split("T")[0] : "",
          // Module access now lives on the teacher record itself.
          permissions: Array.isArray(t.permissions) ? t.permissions : [],
          submodulePermissions: Array.isArray(t.submodulePermissions)
            ? t.submodulePermissions
            : [],
          subjects: (t.subjects || []).map((s) => String(s?._id || s)),
          isHostelWarden: Boolean(t.isHostelWarden),
          customRoleId: "",
          // Normalize to plain IDs in case they come back as populated objects
          assignedClasses: (t.assignedClasses || []).map((c) =>
            typeof c === "object" ? c._id : c,
          ),
          // Never prefill the stored (hashed) password on edit — an empty
          // field means "keep the current password".
          password: "",
        };
        baselineFormRef.current = nextForm;
        setForm(nextForm);
      } catch {
        toast.error("Failed to load teacher");
      }
    };

    fetchTeacher();
  }, [id]);

  /* FORM CHANGE */

  const handleChange = (e) => {
    const { name, value } = e.target;

    setForm((prev) => ({
      ...prev,
      [name]: value,
    }));

    if (errors[name]) {
      setErrors((prev) => {
        const updated = { ...prev };
        delete updated[name];
        return updated;
      });
    }
  };

  const toggleSubject = (subjectId) => {
    const value = String(subjectId);
    setForm((prev) => {
      const list = (prev.subjects || []).map(String);
      const next = list.includes(value)
        ? list.filter((id) => id !== value)
        : [...list, value];
      return { ...prev, subjects: next };
    });
    setErrors((prev) => {
      if (!prev.subjects) return prev;
      const updated = { ...prev };
      delete updated.subjects;
      return updated;
    });
  };

  /* FILE */

  const handleFileChange = (e) => {
    const { name, files } = e.target;
    const file = files[0];

    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
      toast.error("File must be less than 2MB");
      return;
    }

    if (errors[name]) {
      setErrors((prev) => {
        const updated = { ...prev };
        delete updated[name];
        return updated;
      });
    }

    setForm((prev) => ({
      ...prev,
      [name]: file,
    }));
  };

  /* MULTI SELECT FOR CLASSES */
  const handleClassChange = (e) => {
    const options = Array.from(e.target.selectedOptions);
    const values = options.map((opt) => opt.value);

    setForm((prev) => ({
      ...prev,
      assignedClasses: values,
    }));
  };

  /* DIRTY CHECK */

  const isDirty = () => !formsEqual(form, baselineFormRef.current);

  /* A photo counts as provided if a NEW file was just picked (Blob)
     or an existing one is already stored on the teacher record. */

  const hasTeacherPhoto = () => {
    const p = form.photo;

    if (!p) return false;

    if (typeof p === "object" && p instanceof Blob) return true;

    return Boolean(p.url || p.public_id || p.secure_url);
  };

  /* VALIDATION */

  const validateStep = () => {
    const errors = [];

    if (step === 1) {
      if (!(form.fullName || "").trim()) errors.push("Full Name required");
      if (!(form.phone || "").trim()) errors.push("Phone required");
      if (!form.dob) {
        errors.push("Date of Birth required");
      } else {
        const dob = new Date(form.dob);
        const today = new Date();

        let age = today.getFullYear() - dob.getFullYear();
        const monthDiff = today.getMonth() - dob.getMonth();

        if (
          monthDiff < 0 ||
          (monthDiff === 0 && today.getDate() < dob.getDate())
        ) {
          age--;
        }

        if (age < 18) {
          errors.push("Teacher must be at least 18 years old");
        }
      }
      if (!form.email.trim()) errors.push("Email required");

      if (form.phone && !/^\d{10}$/.test(form.phone))
        errors.push("Invalid phone number");

      if (form.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email))
        errors.push("Invalid email format");

      const panError = getPanError(form.panNumber);
      if (panError) errors.push(panError);
      const aadhaarError = getAadhaarError(form.aadhaarNumber);
      if (aadhaarError) errors.push(aadhaarError);

      if (!hasTeacherPhoto()) errors.push("Teacher Photo required");
    }

    if (step === 2) {
      if (!form.qualification) errors.push("Qualification required");
    }

    if (step === 3) {
      if (!form.designation) errors.push("Teacher subject name required");
      if (!form.joiningDate) {
        errors.push("Joining Date required");
      } else {
        const joiningDate = new Date(form.joiningDate);
        const today = new Date();

        today.setHours(0, 0, 0, 0);

        // Future date check
        if (joiningDate > today) {
          errors.push("Joining Date cannot be a future date");
        }

        // Age check on joining date
        if (form.dob) {
          const dob = new Date(form.dob);

          let ageAtJoining = joiningDate.getFullYear() - dob.getFullYear();

          const monthDiff = joiningDate.getMonth() - dob.getMonth();

          if (
            monthDiff < 0 ||
            (monthDiff === 0 && joiningDate.getDate() < dob.getDate())
          ) {
            ageAtJoining--;
          }

          if (ageAtJoining < 18) {
            errors.push(
              "Teacher must be at least 18 years old on the joining date",
            );
          }
        }
      }

      // Employment details are mandatory for every teacher.
      if (!form.employmentType) errors.push("Employment Type required");

      if (form.salary === "" || form.salary === null || form.salary === undefined) {
        errors.push("Salary required");
      } else if (Number(form.salary) < 0) {
        errors.push("Salary cannot be negative");
      }
    }

    if (step === 4) {
      if (!form.username) errors.push("Username required");
      if (!isEdit && !form.password) errors.push("Password required");
      if (!form.role) errors.push("Job title required");
      if (!(form.permissions || []).length)
        errors.push("Select at least one module");
    }

    return errors;
  };

  const next = () => {
    const stepErrorsArray = validateStep();

    if (stepErrorsArray.length > 0) {
      const errorMap = {};

      stepErrorsArray.forEach((err) => {
        const lowerErr = err.toLowerCase();

        if (lowerErr.includes("full name")) errorMap.fullName = err;
        if (
          lowerErr.includes("date of birth") ||
          lowerErr.includes("18 years old")
        ) {
          errorMap.dob = err;
        }
        if (lowerErr.includes("phone") || lowerErr.includes("invalid phone"))
          errorMap.phone = err;
        if (lowerErr.includes("email") || lowerErr.includes("invalid email"))
          errorMap.email = err;
        if (lowerErr.includes("pan")) errorMap.panNumber = err;
        if (lowerErr.includes("aadhaar")) errorMap.aadhaarNumber = err;
        if (lowerErr.includes("teacher photo")) errorMap.photo = err;
        if (lowerErr.includes("qualification")) errorMap.qualification = err;
        if (lowerErr.includes("subject")) errorMap.subjects = err;
        if (lowerErr.includes("designation")) errorMap.designation = err;
      if (lowerErr.includes("employment type")) errorMap.employmentType = err;
      if (lowerErr.includes("salary")) errorMap.salary = err;
        if (
          lowerErr.includes("joining date") ||
          lowerErr.includes("18 years old on the joining date")
        ) {
          errorMap.joiningDate = err;
        }
        if (lowerErr.includes("username")) errorMap.username = err;
        if (lowerErr.includes("password")) errorMap.password = err;
if (lowerErr.includes("job title")) errorMap.role = err;
      if (lowerErr.includes("at least one module")) errorMap.permissions = err;
      });

      setErrors(errorMap);
      toast.error("Please fill in the required fields.");
      return;
    }

    setErrors({});
    setStep((s) => s + 1);
  };

  const prev = () => {
    if (step > 1) setStep((s) => s - 1);
  };

  const handleQuickAddSubject = async () => {
    const name = newSubjectName.trim();
    if (!name) {
      toast.error("Subject name is required");
      return;
    }
    try {
      setSavingSubject(true);
      const { data } = await axios.post(
        `${API}/subjects/create`,
        { name, status: "Active" },
        { withCredentials: true },
      );
      const created = data?.subject;
      if (!created?._id) {
        toast.error("Subject created but response was incomplete");
        return;
      }
      setSubjects((prev) => {
        const exists = prev.some((s) => String(s._id) === String(created._id));
        return exists ? prev : [created, ...prev];
      });
      setForm((prev) => {
        const current = Array.isArray(prev.subjects) ? prev.subjects : [];
        const id = String(created._id);
        if (current.map(String).includes(id)) return prev;
        return { ...prev, subjects: [...current, id] };
      });
      setShowAddSubject(false);
      setNewSubjectName("");
      toast.success("Subject added");
    } catch (err) {
      toast.error(err?.response?.data?.message || "Failed to create subject");
    } finally {
      setSavingSubject(false);
    }
  };

  /* RESET */

  const resetForm = () => {
    if (!isDirty()) {
      baselineFormRef.current = emptyForm;
      setForm(emptyForm);
      setStep(1);
      if (!isEdit) clearTeacherDraft(schoolId);
      return;
    }

    setConfirmMessage("Are you sure you want to reset the form?");

    setConfirmAction(() => () => {
      baselineFormRef.current = emptyForm;
      setForm(emptyForm);
      setStep(1);
      setErrors({});
      if (!isEdit) clearTeacherDraft(schoolId);
    });

    setConfirmOpen(true);
  };

  /* SUBMIT */

  const handleSubmit = () => {
    setConfirmMessage(
      isEdit
        ? "Are you sure you want to update this teacher?"
        : "Are you sure you want to save this teacher?",
    );

    setConfirmAction(() => submitTeacher);

    setConfirmOpen(true);
  };

  const submitTeacher = async () => {
    try {
      setFormError("");
      const data = new FormData();

      Object.keys(form).forEach((key) => {
        const value = form[key];

        // skip these always
        const forbidden = [
          "_id",
          "__v",
          "createdAt",
          "updatedAt",
          "teacherId",
          "photo",
        ];
        if (forbidden.includes(key)) return;

if (
          key === "subjects" ||
          key === "assignedClasses" ||
          key === "permissions" ||
          key === "submodulePermissions"
        ) {
            data.append(key, JSON.stringify(value));
            return;
          }

        if (value === null || value === "" || value === undefined) return;

        data.append(key, value);
      });

      // Only append photo if user picked a NEW file
      if (
        form.photo &&
        typeof form.photo === "object" &&
        form.photo instanceof Blob
      ) {
        data.append("photo", form.photo);
      }
      // if form.photo is the existing {url, public_id, type} object → don't send it at all
      // backend will keep the existing photo as-is

      if (isEdit) {
        await axios.put(`${API}/teachers/${id}`, data, {
          withCredentials: true,
        });
        toast.success("Teacher updated successfully");
      } else {
        await axios.post(`${API}/teachers`, data, { withCredentials: true });
        clearTeacherDraft(schoolId);
        toast.success("Teacher added successfully");
      }

      navigate(listPath);
    } catch (err) {
      const msg = getApiErrorMessage(err, "Operation failed");
      setFormError(msg);
      toast.error(msg, { autoClose: 5000 });
    }
  };

  /* REFRESH WARNING */

  useEffect(() => {
    const handleBeforeUnload = (e) => {
      if (isDirty()) {
        e.preventDefault();
        e.returnValue = "";
      }
    };

    window.addEventListener("beforeunload", handleBeforeUnload);

    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [form]);

  /* RESOLVE SUBJECT NAMES for Review */

  const resolvedSubjectNames = subjects
    .filter((s) => (form.subjects || []).includes(s._id))
    .map((s) => s.name)
    .join(", ");

  if (loading) {
    return (
      <div className="p-8 flex items-center justify-center min-h-screen">
        <LoadingSpinner label="Loading…" />
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 bg-[rgb(var(--bg))] min-h-screen">
      {/* HEADER */}
      {/* 🔙 BACK BUTTON */}
      {isMobile && (
        <div className="pt-4">
          <button
            onClick={() => navigate(-1)}
            className="flex items-center gap-2 px-3 py-1.5 rounded-xl
                 bg-[rgb(var(--surface))] shadow-sm border border-slate-100
                 text-sm font-bold text-[rgb(var(--text))] active:scale-95 transition-transform mb-2.5"
          >
            <FaArrowLeft size={16} />
            Back
          </button>
        </div>
      )}{" "}
      <div className="flex flex-col sm:flex-row sm:justify-between gap-3 mb-6">
        <h1 className="text-2xl sm:text-3xl font-bold">
          {isEdit ? "Edit Teaching Staff" : "Add Teaching Staff"}
        </h1>

        <button
          onClick={resetForm}
          className="px-4 py-2 bg-[rgb(var(--primary))] 0 text-[rgb(var(--text))]  rounded-lg transition"
        >
          Reset
        </button>
      </div>
      <div className="grid grid-cols-12 gap-6">
        {/* STEP SIDEBAR */}

        <div className="col-span-12 lg:col-span-3">
          <div className="bg-[rgb(var(--surface))] rounded-xl shadow p-4 sticky top-6">
            {steps.map((s, i) => {
              const index = i + 1;

              const status =
                step === index
                  ? "active"
                  : step > index
                    ? "complete"
                    : "pending";

              return (
                <div
                  key={i}
                  onClick={() => {
                    const errors = validateStep();

                    if (index > step && errors.length) {
                      toast.error("Complete this step first");
                      return;
                    }

                    setStep(index);
                  }}
                  className={`flex items-center gap-3 p-3 rounded-lg mb-2 cursor-pointer transition
                  ${
                    status === "active"
                      ? "bg-[rgb(var(--primary))] text-[rgb(var(--text))]"
                      : "bg-[rgb(var(--surface))] hover:bg-[rgb(var(--surface-hover))]"
                  }`}
                >
                  <div
                    className={`w-7 h-7 flex items-center justify-center rounded-full text-sm font-semibold
                    ${
                      status === "complete"
                        ? "bg-[rgb(var(--surface))] text-[rgb(var(--text))]"
                        : status === "active"
                          ? "text-[rgb(var(--text))] bg-[rgb(var(--surface))]"
                          : "bg-gray-300"
                    }`}
                  >
                    {status === "complete" ? "✓" : index}
                  </div>

                  <span className="text-sm font-medium">{s}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* FORM */}

        <div className="col-span-12 lg:col-span-9">
          <div className="bg-[rgb(var(--surface))] text-[rgb(var(--text))] rounded-xl shadow p-6 lg:p-8">
            {/* PROGRESS */}

            <div className="mb-6">
              <div className="flex justify-between text-sm mb-2">
                <span className="font-medium">
                  Step {step} of {steps.length}
                </span>

                <span className="text-gray-600">{Math.round(progress)}%</span>
              </div>

              <div className="w-full bg-gray-200 h-2 rounded-full">
                <div
                  className="bg-indigo-600 h-2 rounded-full transition-all"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>

            <DummyFillBar
              onFill={fillTeacherDummy}
              hint="Fills every step of the teacher form with sample values."
            />

            {/* STEP CONTENT */}

            {step === 1 && (
              <div className="grid md:grid-cols-2 gap-6">
                <Input
                  label="Full Name *"
                  name="fullName"
                  value={form.fullName}
                  onChange={handleChange}
                  placeholder="Enter full name"
                  error={errors.fullName}
                />
                <Input
                  type="date"
                  label="Date of Birth *"
                  name="dob"
                  value={form.dob}
                  onChange={handleChange}
                  error={errors.dob}
                  max={new Date().toISOString().split("T")[0]}
                />
                <Select
                  label="Gender"
                  name="gender"
                  value={form.gender}
                  options={["Male", "Female", "Other"]}
                  onChange={handleChange}
                />
                <Input
                  label="Phone *"
                  name="phone"
                  type="tel"
                  value={form.phone}
                  onChange={handleChange}
                  placeholder="10-digit mobile number"
                  error={errors.phone}
                />
                <Input
                  type="email"
                  label="Email *"
                  name="email"
                  value={form.email}
                  onChange={handleChange}
                  placeholder="teacher@example.com"
                  error={errors.email}
                />
                <Input
                  label="PAN Number *"
                  name="panNumber"
                  value={form.panNumber}
                  onChange={handleChange}
                  placeholder="e.g. ABCDE1234F"
                  error={errors.panNumber}
                />
                <Input
                  label="Aadhaar Number *"
                  name="aadhaarNumber"
                  value={form.aadhaarNumber}
                  onChange={handleChange}
                  placeholder="12-digit Aadhaar number"
                  error={errors.aadhaarNumber}
                />
                <Input
                  label="Address"
                  name="address"
                  value={form.address}
                  onChange={handleChange}
                  placeholder="Full address"
                  className="md:col-span-2"
                />
                <File
                  label="Teacher Photo *"
                  name="photo"
                  onChange={handleFileChange}
                  error={errors.photo}
                />
              </div>
            )}

            {step === 2 && (
              <div className="grid md:grid-cols-2 gap-6">
                <Input
                  label="Qualification *"
                  name="qualification"
                  value={form.qualification}
                  onChange={handleChange}
                  placeholder="B.Ed, M.A, etc"
                  error={errors.qualification}
                />
                <Input
                  type="number"
                  label="Experience (Years)"
                  name="experience"
                  value={form.experience}
                  onChange={handleChange}
                  placeholder="Years of teaching"
                />
                <div className="md:col-span-2 rounded-xl border border-dashed border-indigo-300 bg-indigo-50/40 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <div>
                      <label className="block text-sm font-semibold text-[rgb(var(--text))]">
                        Subjects{" "}
                        <span className="font-normal text-slate-500">(optional)</span>
                      </label>
                      <p className="text-xs text-slate-500">
                        You can save the teacher now and assign subjects later.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setNewSubjectName("");
                        setShowAddSubject(true);
                      }}
                      className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 shadow-sm"
                    >
                      <FaPlus className="text-xs" />
                      Add subject
                    </button>
                  </div>
                  <div className="max-h-52 overflow-y-auto rounded-lg border border-slate-300 bg-white p-2 grid gap-1">
                    {subjects.map((s) => (
                      <label
                        key={s._id}
                        className="flex items-center gap-2 rounded px-2 py-1 hover:bg-slate-50 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={(form.subjects || [])
                            .map(String)
                            .includes(String(s._id))}
                          onChange={() => toggleSubject(s._id)}
                          className="rounded border-slate-300 text-indigo-600"
                        />
                        <span>{s.name}</span>
                      </label>
                    ))}
                    {subjects.length === 0 && (
                      <p className="px-2 py-1 text-xs text-slate-400">
                        No subjects yet.
                      </p>
                    )}
                  </div>
                  {subjects.length === 0 && (
                    <p className="text-xs text-amber-700 mt-2">
                      No subjects in this school yet. Click{" "}
                      <button
                        type="button"
                        className="underline font-semibold"
                        onClick={() => {
                          setNewSubjectName("");
                          setShowAddSubject(true);
                        }}
                      >
                        Add subject
                      </button>{" "}
                      to create one here.
                    </p>
                  )}
                  {errors.subjects && (
                    <span className="text-xs text-red-500 font-medium">
                      {errors.subjects}
                    </span>
                  )}
                </div>
                <Input
                  label="Department"
                  name="department"
                  value={form.department}
                  onChange={handleChange}
                  placeholder="e.g., Science, Arts"
                />
              </div>
            )}

            {step === 3 && (
              <div className="grid md:grid-cols-2 gap-6">
                <Input
                  label="Teacher Subject Name *"
                  name="designation"
                  value={form.designation}
                  onChange={handleChange}
                  placeholder="e.g., Mathematics"
                  error={errors.designation}
                />
                <Input
                  type="date"
                  label="Joining Date *"
                  name="joiningDate"
                  value={form.joiningDate}
                  onChange={handleChange}
                  error={errors.joiningDate}
                  max={new Date().toISOString().split("T")[0]}
                />
                <Select
                  label="Employment Type *"
                  name="employmentType"
                  value={form.employmentType}
                  options={["Full-Time", "Part-Time", "Contract"]}
                  onChange={handleChange}
                  error={errors.employmentType}
                />
                <Input
                  type="number"
                  label="Salary *"
                  name="salary"
                  value={form.salary}
                  onChange={handleChange}
                  placeholder="Monthly salary"
                  error={errors.salary}
                />
              </div>
            )}

            {step === 4 && (
              <div className="grid md:grid-cols-2 gap-6">
                <div className="md:col-span-2">
                  <label className="block text-sm mb-1 text-gray-600">
                    Assigned Classes
                  </label>
                  <select
                    multiple
                    value={form.assignedClasses}
                    onChange={handleClassChange}
                    className="w-full border px-3 py-2 rounded-lg h-32"
                  >
                    {classes.map((c) => (
                      <option key={c._id} value={c._id}>
                        {c.name || c.className}
                      </option>
                    ))}
                  </select>
                  <p className="text-xs text-gray-500 mt-1">
                    Hold Ctrl/Cmd to select multiple classes
                  </p>
                </div>

                <Select
                  label="Job Title *"
                  name="role"
                  value={form.role}
                  options={["Teacher", "Class Teacher", "HOD", "Coordinator"]}
                  onChange={handleChange}
                  error={errors.role}
                />

                <div>
                  <label className="block text-sm font-medium mb-1">
                    Module Access <span className="text-red-500">*</span>
                  </label>

                  <label className="flex items-start gap-2 mb-3 px-3 py-2 rounded-lg border border-[rgb(var(--border))] cursor-pointer hover:bg-[rgba(var(--primary),0.05)]">
                      <input
                        type="checkbox"
                        checked={Boolean(form.isHostelWarden)}
                        onChange={toggleWarden}
                        className="w-4 h-4 mt-0.5 accent-[rgb(var(--primary))]"
                      />
                      <span>
                        <span className="text-sm font-medium text-[rgb(var(--text))]">
                          Also assign as Hostel Warden
                        </span>
                        <span className="block text-[11px] text-[rgb(var(--text-muted))]">
                          Adds Hostel module access automatically. Remove it to
                          revoke both.
                        </span>
                      </span>
                    </label>

                  <div
                    className={`rounded-xl border p-3 bg-[rgb(var(--surface))] ${
                      errors.permissions ? "border-red-500" : ""
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <p className="text-xs text-[rgb(var(--text-muted))]">
                        {(form.permissions || []).length} of {schoolModules.length}
                        {" "}modules · {effectiveSubmodules.length} sub-modules selected
                      </p>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const allModules = schoolModules.map((m) => m.key);
                            setForm((prev) => ({
                              ...prev,
                              permissions: allModules,
                              submodulePermissions: allModules.flatMap((key) =>
                                getSubmoduleIdsForModule(key),
                              ),
                            }));
                          }}
                          className="text-[11px] font-semibold text-[rgb(var(--primary))] underline"
                        >
                          Select all
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setForm((prev) => ({
                              ...prev,
                              permissions: [],
                              submodulePermissions: [],
                            }))
                          }
                          className="text-[11px] font-semibold text-gray-500 underline"
                        >
                          Clear
                        </button>
                      </div>
                    </div>

                    <ModulePermissionTree
                      modules={schoolModules}
                      permissions={form.permissions || []}
                      submodulePermissions={effectiveSubmodules}
                      onToggleModule={togglePermission}
                      onToggleSubmodule={toggleSubmodulePermission}
                    />
                    <p className="mt-2 text-[10.5px] text-[rgb(var(--text-muted))]">
                      Use <strong>+</strong> to expand a module and adjust its child
                      sub-modules individually. The module checkbox grants or revokes
                      every child at once.
                    </p>
                  </div>

                  {errors.permissions && (
                    <p className="text-xs text-red-500 mt-1">
                      {errors.permissions}
                    </p>
                  )}
                </div>

                <Input
                  label="Username *"
                  name="username"
                  value={form.username}
                  onChange={handleChange}
                  placeholder="Login username"
                  error={errors.username}
                />

                <Input
                  type="password"
                  label={
                    isEdit
                      ? "Password (leave blank to keep current)"
                      : "Password *"
                  }
                  defaultValue="123456"
                  name="password"
                  value={form.password}
                  onChange={handleChange}
                  placeholder="Create password"
                  error = {errors.password}
                />
              </div>
            )}

            {step === 5 && (
              <div>
                <h3 className="text-lg font-semibold mb-4">Review Details</h3>
                {formError ? (
                  <div
                    role="alert"
                    className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
                  >
                    {formError}
                  </div>
                ) : null}
                <div className="grid md:grid-cols-2 gap-4">
                  <ReviewField label="Full Name" value={form.fullName} />
                  <ReviewField label="Email" value={form.email} />
                  <ReviewField label="Phone" value={form.phone} />
                  <ReviewField label="Gender" value={form.gender} />
                  <ReviewField
                    label="Qualification"
                    value={form.qualification}
                  />
                  <ReviewField
                    label="Subjects"
                    value={resolvedSubjectNames || "Not provided"}
                  />
                  <ReviewField label="Teacher Subject" value={form.designation} />
                  <ReviewField
                    label="Employment Type"
                    value={form.employmentType}
                  />
                  <ReviewField label="Job Title" value={form.role} />
<ReviewField
                      label="Module Access"
                      value={`${(form.permissions || []).length} modules · ${effectiveSubmodules.length} sub-modules`}
                    />
                  <ReviewField label="Username" value={form.username} />
                  <ReviewField
                    label="Assigned Classes"
                    value={`${form.assignedClasses.length} class(es) selected`}
                  />
                </div>
              </div>
            )}

            {/* NAVIGATION */}

            <div className="flex justify-between mt-8">
              {step > 1 && (
                <button
                  onClick={prev}
                  className="px-6 py-2 bg-[rgb(var(--primary))]  rounded-lg  text-[rgb(var(--text))] transition"
                >
                  Back
                </button>
              )}

              {step < steps.length ? (
                <button
                  onClick={next}
                  className={`px-6 py-2 rounded-lg text-white ml-auto transition
                  ${
                    validateStep().length
                      ? "bg-[rgb(var(--primary))]"
                      : "bg-[rgb(var(--primary))]"
                  }`}
                >
                  Next
                </button>
              ) : (
                <button
                  onClick={handleSubmit}
                  className="px-6 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition ml-auto"
                >
                  {isEdit ? "Update Teacher" : "Save Teacher"}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
      {confirmOpen && (
        <ConfirmModal
          message={confirmMessage}
          onCancel={() => setConfirmOpen(false)}
          onConfirm={() => {
            confirmAction?.();
            setConfirmOpen(false);
          }}
        />
      )}

      {showAddSubject && (
        <div
          className="fixed inset-0 z-[10040] flex items-center justify-center p-4 overflow-y-auto"
          style={{ background: "rgba(15, 23, 42, 0.55)" }}
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl bg-white shadow-xl border border-slate-200 p-5 my-auto max-h-[min(92vh,880px)] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-slate-800">Add subject</h3>
              <button
                type="button"
                onClick={() => setShowAddSubject(false)}
                className="p-1 rounded-lg text-slate-500 hover:bg-slate-100"
                aria-label="Close"
              >
                <FiX size={20} />
              </button>
            </div>
            <label className="block text-sm font-medium text-slate-600 mb-1">
              Subject name *
            </label>
            <input
              autoFocus
              type="text"
              value={newSubjectName}
              onChange={(e) => setNewSubjectName(e.target.value)}
              placeholder="e.g. Mathematics"
              className="w-full border px-3 py-2.5 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500"
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleQuickAddSubject();
                }
              }}
            />
            <div className="flex justify-end gap-2 mt-5">
              <button
                type="button"
                disabled={savingSubject}
                onClick={() => setShowAddSubject(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingSubject}
                onClick={handleQuickAddSubject}
                className="px-4 py-2 rounded-xl bg-indigo-600 text-white font-semibold disabled:opacity-60"
              >
                {savingSubject ? "Saving…" : "Save subject"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default TeacherManagement;

const Input = ({ label, className = "", error, ...props }) => (
  <div className={className}>
    <label className="block text-sm mb-1 text-[rgb(var(--text))]">
      {label}
    </label>
    <input
      {...props}
      className="w-full border px-3 py-2 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent outline-none"
    />
    {error && <span className="text-xs text-red-500 font-medium">{error}</span>}
  </div>
);

const Select = ({
  label,
  options,
  multiple = false,
  value,
  name,
  onChange,
  error,
  hideLabel = false,
  ...props
}) => {
  const handleChange = (e) => {
    if (!multiple) return onChange(e);

    const values = Array.from(e.target.selectedOptions).map((opt) => opt.value);

    onChange({
      target: {
        name,
        value: values,
      },
    });
  };

  return (
    <div>
      {!hideLabel && label && (
        <label className="block text-sm mb-1 text-[rgb(var(--text))]">
          {label}
        </label>
      )}

      <select
        {...props}
        name={name}
        value={value}
        multiple={multiple}
        onChange={handleChange}
        className="w-full border px-3 py-2 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent outline-none bg-[rgb(var(--surface))]"
      >
        {!multiple && <option value="">Select</option>}

        {options.map((o, i) => {
          const val = typeof o === "object" ? o.value : o;
          const optLabel = typeof o === "object" ? o.label : o;

          return (
            <option key={i} value={val}>
              {optLabel}
            </option>
          );
        })}
      </select>

      {multiple && (
        <p className="text-xs text-[rgb(var(--text))] mt-1">
          Hold Ctrl/Cmd to select multiple
        </p>
      )}
      {error && (
        <span className="text-xs text-red-500 font-medium">{error}</span>
      )}
    </div>
  );
};

const File = ({ label, name, onChange, error }) => (
  <div>
    <label className="block text-sm mb-1 text-[rgb(var(--text))]">
      {label}
    </label>
    <input
      type="file"
      name={name}
      onChange={onChange}
      accept="image/*"
      className="w-full border px-3 py-2 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent outline-none"
    />
    {error && <span className="text-xs text-red-500 font-medium">{error}</span>}
    <p className="text-xs text-[rgb(var(--text))] mt-1">Max size: 2MB</p>
  </div>
);

const ReviewField = ({ label, value }) => (
  <div className="bg-[rgb(var(--surface))] text-[rgb(var(--text))] p-3 rounded-lg border-black/10">
    <p className="text-xs  mb-1">{label}</p>
    <p className="text-sm font-medium">{value || "Not provided"}</p>
  </div>
);

const ConfirmModal = ({ message, onCancel, onConfirm }) => (
  <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 overflow-y-auto">
    <div className="bg-[rgb(var(--surface))] rounded-xl p-6 w-96 max-w-full mx-4 my-auto max-h-[min(92vh,880px)] overflow-y-auto">
      <h3 className="text-lg font-semibold mb-3">Confirmation</h3>
      <p className="mb-6 text-[rgb(var(--text))]">{message}</p>

      <div className="flex justify-end gap-3">
        <button
          onClick={onCancel}
          className="px-4 py-2 bg-[rgb(var(--primary))]  rounded-lg transition"
        >
          Cancel
        </button>
        <button
          onClick={onConfirm}
          className="px-4 py-2 text-[rgb(var(--text))] bg-[rgb(var(--primary))]  rounded-lg transition"
        >
          Confirm
        </button>
      </div>
    </div>
  </div>
);