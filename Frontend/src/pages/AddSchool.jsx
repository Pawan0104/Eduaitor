import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { FaArrowLeft, FaLock } from "react-icons/fa";
import { toast } from "react-toastify";
import { MODULES, MODULE_KEYS } from "../constants/module.js";
import api from "../config/axios";
import LoadingSpinner from "../components/LoadingSpinner";
import SchoolDataImport from "../components/SchoolDataImport";
import { applyApiError } from "../utils/formErrors";

const AddSchool = () => {
  const navigate = useNavigate();
  const { id: editSchoolId } = useParams();
  const isEdit = Boolean(editSchoolId);
  const isMobile = window.innerWidth <= 768;

  const [form, setForm] = useState({
    school_name: "",
    slug: "",
    subscription_plan: "",
    start_date: "",
    end_date: "",
    address: "",
    contact_email: "",
    contact_phone: "",
    admin_name: "",
    admin_email: "",
    admin_password: "",
    status: "Active",
    entranceExamEnabled: true,
  });

  const [subscriptions, setSubscriptions] = useState([]);
  const [fieldErrors, setFieldErrors] = useState({});
  const [loading, setLoading] = useState(false);

  // after the school is created, offer Excel data import
  const [createdSchool, setCreatedSchool] = useState(null);
  const [showImport, setShowImport] = useState(false);

  // ── MODULES STATE ─────────────────────────────────
  // New schools get ALL modules by default; super admin deselects to restrict.
  const [selectedModules, setSelectedModules] = useState(MODULE_KEYS);

  // ── LOGO STATE ────────────────────────────────────
  const [logoFile, setLogoFile] = useState(null);
  const [logoPreview, setLogoPreview] = useState(null);

  /* FETCH SUBSCRIPTIONS */
  const fetchSubscriptions = async () => {
    try {
      const res = await api.get(`/subscriptions`);
      setSubscriptions(res.data.data);
    } catch {
      toast.error("Failed to load subscriptions");
    }
  };

  useEffect(() => {
    fetchSubscriptions();
  }, []);

  const getFieldError = (name, value) => {
    const v = typeof value === "string" ? value : String(value ?? "");
    const trim = v.trim();
    const emailOk = (val) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(val);
    const phoneDigits = trim.replace(/\D/g, "");
    switch (name) {
      case "school_name":
        if (!trim) return "School name is required";
        if (trim.length < 2) return "School name must be at least 2 characters";
        return "";
      case "slug":
        if (!trim) return "Slug is required";
        if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(trim)) return "Slug can use lowercase letters, numbers and hyphens only";
        if (trim.length < 3) return "Slug must be at least 3 characters";
        return "";
      case "subscription_plan":
        return trim ? "" : "Subscription plan is required";
      case "contact_email":
        if (!trim) return "Contact email is required";
        if (!emailOk(trim)) return "Enter a valid contact email";
        return "";
      case "contact_phone":
        if (!trim) return "Contact phone is required";
        if (phoneDigits.length < 10) return "Enter a valid phone number (at least 10 digits)";
        if (phoneDigits.length > 15) return "Enter a valid phone number";
        return "";
      case "admin_name":
        if (!trim) return "Admin name is required";
        if (trim.length < 2) return "Admin name must be at least 2 characters";
        return "";
      case "admin_email":
        if (!trim) return "Admin email is required";
        if (!emailOk(trim)) return "Enter a valid admin email";
        return "";
      case "admin_password":
        if (!isEdit && !trim) return "Admin password is required";
        if (trim && trim.length < 6) return "Password must be at least 6 characters";
        return "";
      default:
        return "";
    }
  };

    /* HANDLERS */
  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    const nextValue = type === "checkbox" ? checked : value;

    let nextForm;
    if (name === "school_name") {
      const generatedSlug = String(nextValue)
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "-")
        .replace(/-+/g, "-")
        .replace(/^-|-$/g, "");

      nextForm = { ...form, [name]: nextValue, slug: generatedSlug };
      setForm(nextForm);
      setFieldErrors((prev) => ({
        ...prev,
        school_name: getFieldError("school_name", nextValue),
        slug: getFieldError("slug", generatedSlug),
      }));
      return;
    }

    nextForm = { ...form, [name]: nextValue };
    setForm(nextForm);
    setFieldErrors((prev) => ({ ...prev, [name]: getFieldError(name, nextValue) }));
  };

  const handleBlur = (e) => {
    const { name, value } = e.target || {};
    if (!name) return;
    setFieldErrors((prev) => ({ ...prev, [name]: getFieldError(name, value) }));
  };

  // toggle a module checkbox
  const handleModuleToggle = (key) => {
    setSelectedModules((prev) =>
      prev.includes(key)
        ? prev.filter((m) => m !== key)
        : [...prev, key]
    );
  };

  // select all / clear all
  const handleSelectAll = () => {
    if (selectedModules.length === MODULES.length) {
      setSelectedModules([]); // clear all
    } else {
      setSelectedModules(MODULE_KEYS);
    }
  };

  // logo file pick
  const handleLogoChange = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const allowed = ["image/jpeg", "image/png", "image/webp", "image/jpg"];
    if (!allowed.includes(file.mimetype || file.type)) {
      toast.error("Only jpg, jpeg, png, webp images allowed");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      toast.error("Logo must be under 2MB");
      return;
    }

    setLogoFile(file);
    setLogoPreview(URL.createObjectURL(file));
  };

  /* VALIDATE */
  const validate = (next = form) => {
    const e = {};
    [
      "school_name",
      "slug",
      "subscription_plan",
      "contact_email",
      "contact_phone",
      "admin_name",
      "admin_email",
      "admin_password",
    ].forEach((name) => {
      const msg = getFieldError(name, next[name]);
      if (msg) e[name] = msg;
    });
    if (selectedModules.length === 0) e._form = "Select at least one module";
    return e;
  };

  /* LOAD SCHOOL FOR EDIT */
  useEffect(() => {
    if (!editSchoolId) return;
    let cancelled = false;
    (async () => {
      try {
        setLoading(true);
        const res = await api.get(`/schools/${editSchoolId}`);
        const school = res.data?.data;
        if (!school || cancelled) return;
        setForm((prev) => ({
          ...prev,
          school_name: school.school_name || "",
          slug: school.slug || "",
          subscription_plan:
            school.subscription_plan?._id || school.subscription_plan || "",
          start_date: school.start_date?.slice(0, 10) || "",
          end_date: school.end_date?.slice(0, 10) || "",
          address: school.address || "",
          contact_email: school.contact_email || "",
          contact_phone: school.contact_phone || "",
          admin_name: school.admin_name || "",
          admin_email: school.admin_email || "",
          admin_password: "",
          status: school.status || "Active",
          entranceExamEnabled: school.entranceExamEnabled !== false,
        }));
        if (
          Array.isArray(school.subscribed_modules) &&
          school.subscribed_modules.length
        ) {
          setSelectedModules(school.subscribed_modules);
        }
      } catch (err) {
        toast.error(err.response?.data?.message || "Failed to load school");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [editSchoolId]);

  /* SUBMIT */
  const handleSubmit = async () => {
    setFieldErrors({});
    const errors = validate();
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      if (errors._form) toast.error(errors._form);
      return;
    }

    try {
      setLoading(true);

      // must use FormData because of file upload
      const formData = new FormData();

      // append all text fields
      Object.entries(form).forEach(([key, value]) => {
        if (value !== "") formData.append(key, value);
      });

      // append modules as JSON string (controller will JSON.parse it)
      formData.append("subscribed_modules", JSON.stringify(selectedModules));

      // append logo file if selected
      if (logoFile) {
        formData.append("school_logo", logoFile);
      }

      // Shared api client attaches Bearer token (required on Netlify → Render)
      if (isEdit) {
        await api.put(`/schools/${editSchoolId}`, formData);
        toast.success("School updated successfully");
        navigate("/schools");
        return;
      }

      const res = await api.post(`/schools`, formData);

      const created = res.data?.data;
      toast.success("School created successfully");

      // offer Excel import right away; otherwise go straight to the list
      if (created?._id) {
        setCreatedSchool(created);
        setShowImport(true);
      } else {
        navigate("/schools");
      }
    } catch (err) {
      applyApiError(err, {
        setFieldErrors,
        fallback: isEdit ? "Error updating school" : "Error creating school",
      });
    } finally {
      setLoading(false);
    }
  };

  const allSelected = selectedModules.length === MODULES.length;

  return (
    <>
      {isMobile && (
        <div className="pt-4">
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

      <div className="min-h-screen p-6 flex justify-center">
        <div className="w-full max-w-5xl">
          {/* HEADER */}
          <div className="mb-6">
            <h1 className="text-2xl font-bold text-[rgb(var(--text))]">
              {isEdit ? "Edit School" : "Create School"}
            </h1>
            <p className="text-[rgb(var(--text))] text-sm">
              Fill the details below to onboard a new school
            </p>
          </div>

          <div className="bg-[rgb(var(--surface))] text-[rgb(var(--text))] rounded-2xl shadow-sm border border-[rgb(var(--border))]">
            <div className="p-8 grid grid-cols-1 md:grid-cols-2 gap-6">

              {/* SCHOOL NAME */}
              <Input
                label="School Name"
                name="school_name"
                placeholder="e.g. Oakridge International School"
                value={form.school_name}
                onChange={handleChange} onBlur={handleBlur}
                error={fieldErrors.school_name}
                required
              />

              {/* SLUG */}
              <Input
                label="Slug"
                name="slug"
                placeholder="e.g. oakridge-intl"
                value={form.slug}
                onChange={handleChange} onBlur={handleBlur}
                error={fieldErrors.slug}
                required
              />

              {/* SUBSCRIPTION PLAN */}
              <div className="md:col-span-2">
                <label className="text-sm font-medium mb-1 block">
                  Subscription Plan
                </label>
                <select
                  name="subscription_plan"
                  value={form.subscription_plan}
                  onChange={handleChange} onBlur={handleBlur}
                  className={`w-full border rounded-lg px-3 py-2 text-sm bg-[rgb(var(--surface))] text-[rgb(var(--text))] focus:outline-none focus:ring-2 transition ${fieldErrors.subscription_plan ? "border-red-400 ring-1 ring-red-200" : "border-gray-300"}`}
                >
                  <option value="">Select Plan (optional)</option>
                  {subscriptions.map((plan) => (
                    <option key={plan._id} value={plan._id}>
                      {plan.name} — {plan.currency} {plan.price} / {plan.billing_cycle}
                    </option>
                  ))}
                </select>
                {fieldErrors.subscription_plan && <p className="mt-1 text-xs text-red-500">{fieldErrors.subscription_plan}</p>}
              </div>

              {/* DATES */}
              <Input
                type="date"
                label="Start Date"
                name="start_date"
                value={form.start_date}
                onChange={handleChange} onBlur={handleBlur}
              />
              <Input
                type="date"
                label="End Date"
                name="end_date"
                value={form.end_date}
                onChange={handleChange} onBlur={handleBlur}
              />

              {/* CONTACT */}
              <Input
                label="Contact Email"
                type="email"
                name="contact_email"
                placeholder="contact@school.edu"
                value={form.contact_email}
                onChange={handleChange} onBlur={handleBlur}
                error={fieldErrors.contact_email}
                required
              />
              <Input
                label="Contact Phone"
                name="contact_phone"
                placeholder="+91 98765 43210"
                value={form.contact_phone}
                onChange={handleChange} onBlur={handleBlur}
                error={fieldErrors.contact_phone}
                required
              />

              {/* ADDRESS */}
              <div className="md:col-span-2">
                <label className="text-sm font-medium text-[rgb(var(--text))] mb-1 block">
                  Address
                </label>
                <textarea
                  name="address"
                  placeholder="123 Education Lane, Learning City"
                  value={form.address}
                  onChange={handleChange} onBlur={handleBlur}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm min-h-[90px] focus:outline-none focus:ring-2 transition"
                />
              </div>

              {/* ── SCHOOL LOGO ──────────────────────────────── */}
              <div className="md:col-span-2">
                <label className="text-sm font-medium text-[rgb(var(--text))] mb-2 block">
                  School Logo
                  <span className="text-gray-400 font-normal ml-1">(optional, max 2MB)</span>
                </label>
                <div className="flex items-center gap-4">
                  {/* preview */}
                  <div className="w-16 h-16 rounded-xl border-2 border-dashed border-gray-300 flex items-center justify-center overflow-hidden bg-gray-50 shrink-0">
                    {logoPreview ? (
                      <img
                        src={logoPreview}
                        alt="logo preview"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span className="text-xs text-gray-400 text-center px-1">No logo</span>
                    )}
                  </div>

                  <div className="flex flex-col gap-1">
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/jpg"
                      onChange={handleLogoChange}
                      className="text-sm text-gray-500
                        file:mr-3 file:py-1.5 file:px-4
                        file:rounded-lg file:border-0
                        file:text-sm file:font-medium
                        file:bg-[rgb(var(--primary))] file:text-white
                        file:cursor-pointer hover:file:opacity-90"
                    />
                    {logoFile && (
                      <button
                        type="button"
                        onClick={() => {
                          if (!window.confirm("Remove this logo? This cannot be undone.")) return;
                          setLogoFile(null);
                          setLogoPreview(null);
                        }}
                        className="text-xs text-red-400 hover:text-red-600 text-left"
                      >
                        Remove logo
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* ── SUBSCRIBED MODULES ───────────────────────── */}
              <div className="md:col-span-2">
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <h3 className="text-base font-semibold text-[rgb(var(--text))]">
                      Module Access
                    </h3>
                    <p className="text-xs text-gray-400 mt-0.5">
                      Select which modules this school can access.
                      Locked modules are enabled by default.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleSelectAll}
                    className="text-xs px-3 py-1.5 rounded-lg border border-gray-300
                      hover:bg-gray-50 transition font-medium shrink-0"
                  >
                    {allSelected ? "Deselect All" : "Select All"}
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                  {MODULES.map((mod) => {
                    const isChecked = selectedModules.includes(mod.key);
                    const isDefault = mod.default;

                    return (
                      <label
                        key={mod.key}
                        className={`flex items-center gap-2.5 p-3 rounded-xl border cursor-pointer
                          transition select-none
                          ${isChecked
                            ? "border-[rgb(var(--primary))] bg-[rgba(var(--primary),0.08)]"
                            : "border-gray-200 hover:border-gray-300"
                          }`}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => handleModuleToggle(mod.key)}
                          className="accent-[rgb(var(--primary))] w-4 h-4 shrink-0"
                        />
                        <span className="text-sm font-medium text-[rgb(var(--text))] leading-tight break-words min-w-0">
                          {mod.label}
                        </span>
                        {isDefault && (
                          <FaLock
                            size={10}
                            className="text-gray-400 ml-auto shrink-0"
                            title="Core module"
                          />
                        )}
                      </label>
                    );
                  })}
                </div>

                <p className="text-xs text-gray-400 mt-2">
                  {selectedModules.length} of {MODULES.length} modules selected
                </p>
              </div>

              {/* ── SCHOOL ADMIN SECTION ─────────────────────── */}
              <div className="md:col-span-2 mt-2">
                <h3 className="text-lg font-semibold text-[rgb(var(--text))] border-b pb-2">
                  School Admin Login
                </h3>
              </div>

              <Input
                label="Admin Name (must be unique)"
                name="admin_name"
                placeholder="Full Name"
                value={form.admin_name}
                onChange={handleChange} onBlur={handleBlur}
                error={fieldErrors.admin_name}
                required
              />
              <Input
                label="Admin Email"
                type="email"
                name="admin_email"
                placeholder="admin@school.edu"
                value={form.admin_email}
                onChange={handleChange} onBlur={handleBlur}
                error={fieldErrors.admin_email}
                required
              />
              <Input
                type="password"
                label="Admin Password"
                name="admin_password"
                placeholder="••••••••"
                value={form.admin_password}
                onChange={handleChange} onBlur={handleBlur}
                error={fieldErrors.admin_password}
                required
              />

              <div>
                <label className="text-sm font-medium text-[rgb(var(--text))] mb-1 block">
                  Status
                </label>
                <select
                  name="status"
                  value={form.status}
                  onChange={handleChange} onBlur={handleBlur}
                  className="w-full border border-gray-300 rounded-lg px-3
                    bg-[rgb(var(--surface))] text-[rgb(var(--text))]
                    py-2 text-sm focus:outline-none focus:ring-2 transition"
                >
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </select>
              </div>

              <div className="md:col-span-2 rounded-xl border border-[rgb(var(--border))] bg-[rgb(var(--bg))] p-4">
                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    name="entranceExamEnabled"
                    checked={form.entranceExamEnabled}
                    onChange={handleChange} onBlur={handleBlur}
                    className="mt-0.5 h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span>
                    <span className="block text-sm font-medium text-[rgb(var(--text))]">
                      Allows entrance exams
                    </span>
                    <span className="block text-xs text-[rgb(var(--text-muted))] mt-0.5">
                      When on, this school can schedule entrance exams and
                      admissions wait for a passing result. Turn it off for
                      schools that admit students directly.
                    </span>
                  </span>
                </label>
              </div>

            </div>

            {/* FOOTER */}
            <div className="flex flex-col-reverse sm:flex-row gap-3 justify-between items-stretch sm:items-center px-4 sm:px-8 py-6 border-t
              bg-[rgb(var(--surface))] text-[rgb(var(--text))] rounded-b-2xl">
              <button
                onClick={() => navigate("/schools")}
                className="app-btn app-btn-secondary w-full sm:w-auto min-h-11"
              >
                Cancel
              </button>
              <button
                onClick={handleSubmit}
                disabled={loading}
                className="app-btn app-btn-primary w-full sm:w-auto min-h-11"
              >
                {loading ? (
                  <>
                    <LoadingSpinner size="sm" label="" inline />
                    Saving…
                  </>
                ) : (
                  isEdit ? "Save Changes" : "Create School"
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* ── IMPORT DATA (shown right after school is created) ── */}
      {showImport && createdSchool && (
        <SchoolDataImport
          school={createdSchool}
          onClose={() => {
            setShowImport(false);
            navigate("/schools");
          }}
          onDone={() => {
            setShowImport(false);
            navigate("/schools");
          }}
        />
      )}
    </>
  );
};

const Input = ({ label, type = "text", placeholder, required = false, error, onBlur, ...props }) => (
  <div>
    <label className="text-sm font-medium text-[rgb(var(--text))] mb-1 block">
      {label} {required && <span className="text-red-500">*</span>}
    </label>
    <input
      type={type}
      placeholder={placeholder}
      onBlur={onBlur}
      {...props}
      aria-invalid={Boolean(error)}
      className={`w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 transition ${error ? "border-red-400 ring-1 ring-red-200" : "border-gray-300"}`}
    />
    {error && <p className="mt-1 text-xs text-red-500">{error}</p>}
  </div>
);

export default AddSchool;