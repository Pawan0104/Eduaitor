import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import {
  Camera,
  Eye,
  EyeOff,
  Lock,
  Save,
  Trash2,
  UserRound,
} from "lucide-react";
import api from "../config/axios";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "../context/LanguageContext";
import UserAvatar from "../components/UserAvatar";
import LanguageSwitcher from "../components/LanguageSwitcher";
import DesignSkinPicker from "../components/DesignSkinPicker";
import { MenuStylePicker } from "../components/RoleMenuShell";
import { applyApiError } from "../utils/formErrors";

const LABELS = {
  name: "Full name",
  firstName: "First name",
  lastName: "Last name",
  email: "Email address",
  phone: "Phone number",
  address: "Address",
  gender: "Gender",
  dob: "Date of birth",
  city: "City",
  state: "State",
  pincode: "Pincode",
  bloodGroup: "Blood group",
};

const TYPES = {
  dob: "date",
  email: "email",
};

const cardClass =
  "rounded-2xl border border-[rgb(var(--border))] bg-[rgb(var(--surface))] p-5 shadow-sm";
const inputClass =
  "w-full rounded-lg border border-[rgb(var(--border))] bg-[rgb(var(--bg))] px-3 py-2.5 text-sm text-[rgb(var(--text))] outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 disabled:opacity-70";
const primaryButton =
  "inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60";
const secondaryButton =
  "inline-flex items-center gap-2 rounded-lg border border-[rgb(var(--border))] px-3 py-2 text-xs font-semibold text-[rgb(var(--text))] transition hover:bg-[rgb(var(--bg))] disabled:cursor-not-allowed disabled:opacity-60";

function Field({ label, children, error }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-semibold text-[rgb(var(--text-muted))]">
        {label}
      </span>
      {children}
      {error ? <span className="mt-1 block text-xs text-red-500">{error}</span> : null}
    </label>
  );
}

/** Personal account settings available to every signed-in role. */
export default function AccountSettings() {
  const { user, fetchUser } = useAuth();
  const { t } = useLanguage();
  const navigate = useNavigate();
  const fileRef = useRef(null);

  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState(null);
  const [form, setForm] = useState({});
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState("");
  const [removePhoto, setRemovePhoto] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const [password, setPassword] = useState({ newPassword: "", confirmPassword: "" });
  const [showPassword, setShowPassword] = useState(false);
  const [passwordErrors, setPasswordErrors] = useState({});
  const [savingPassword, setSavingPassword] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await api.get("/account/settings");
        if (!active) return;
        const next = res.data?.profile || {};
        setProfile(next);
        setForm(
          Object.fromEntries(
            (next.fields || []).map((key) => [key, next[key] ?? ""]),
          ),
        );
      } catch (err) {
        if (active) toast.error(err?.response?.data?.message || "Could not load settings");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!photoFile) {
      setPhotoPreview("");
      return;
    }
    const url = URL.createObjectURL(photoFile);
    setPhotoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photoFile]);

  const photoUrl =
    photoPreview || (removePhoto ? null : profile?.photoUrl || user?.photo_url || null);
  const displayName = profile?.name || user?.name || user?.school_name || "User";

  const onPhotoChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!["image/jpeg", "image/jpg", "image/png", "image/webp"].includes(file.type)) {
      setFieldErrors((prev) => ({ ...prev, photo: "Photo must be JPG, PNG, or WEBP." }));
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setFieldErrors((prev) => ({ ...prev, photo: "Photo must be smaller than 5 MB." }));
      return;
    }
    setFieldErrors((prev) => ({ ...prev, photo: "" }));
    setPhotoFile(file);
    setRemovePhoto(false);
  };

  const saveProfile = async (e) => {
    e.preventDefault();
    setFieldErrors({});
    setSaving(true);
    try {
      const payload = new FormData();
      Object.entries(form).forEach(([key, value]) => payload.append(key, value ?? ""));
      if (photoFile) payload.append("photo", photoFile);
      else if (removePhoto) payload.append("removePhoto", "true");

      const res = await api.put("/account/settings", payload);
      const next = res.data?.profile || {};
      setProfile(next);
      setForm(Object.fromEntries((next.fields || []).map((key) => [key, next[key] ?? ""])));
      setPhotoFile(null);
      setRemovePhoto(false);
      if (fileRef.current) fileRef.current.value = "";
      await fetchUser();
      toast.success("Settings saved");
    } catch (err) {
      applyApiError(err, {
        setFieldErrors,
        fallback: "Could not save settings",
      });
    } finally {
      setSaving(false);
    }
  };

  const validatePassword = (name, value, next) => {
    if (name === "newPassword") {
      if (!value) return "New password is required.";
      if (value.length < 6) return "Password must be at least 6 characters.";
      return "";
    }
    if (name === "confirmPassword") {
      if (!value) return "Please confirm your password.";
      if (value !== next.newPassword) return "Passwords do not match.";
      return "";
    }
    return "";
  };

  const onPasswordChange = (e) => {
    const { name, value } = e.target;
    const next = { ...password, [name]: value };
    setPassword(next);
    setPasswordErrors((prev) => {
      const updated = { ...prev, [name]: validatePassword(name, value, next) };
      if (name === "newPassword" && next.confirmPassword) {
        updated.confirmPassword = validatePassword(
          "confirmPassword",
          next.confirmPassword,
          next,
        );
      }
      return updated;
    });
  };

  const savePassword = async (e) => {
    e.preventDefault();
    const errors = {
      newPassword: validatePassword("newPassword", password.newPassword, password),
      confirmPassword: validatePassword(
        "confirmPassword",
        password.confirmPassword,
        password,
      ),
    };
    Object.keys(errors).forEach((key) => {
      if (!errors[key]) delete errors[key];
    });
    if (Object.keys(errors).length) return setPasswordErrors(errors);
    setPasswordErrors({});
    setSavingPassword(true);
    try {
      await api.post("/auth/change-password", { newPassword: password.newPassword });
      toast.success("Password changed successfully! Please log in again.");
      navigate("/login");
    } catch (err) {
      applyApiError(err, {
        setFieldErrors: setPasswordErrors,
        fallback: "Failed to change password.",
      });
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <div className="space-y-4 max-w-3xl mx-auto pb-6">
      <div>
        <h1 className="text-xl font-extrabold text-[rgb(var(--text))]">
          {t("settings.title", "Settings")}
        </h1>
        <p className="mt-0.5 text-xs text-[rgb(var(--text-muted))]">
          Manage your password, profile picture, and account details.
        </p>
      </div>

      {loading ? (
        <div className={cardClass}>Loading settings…</div>
      ) : (
        <>
          <form onSubmit={saveProfile} className="space-y-4">
            <section className={cardClass}>
              <div className="flex flex-wrap items-center gap-4">
                <UserAvatar
                  name={displayName}
                  photoUrl={photoUrl}
                  size="xl"
                  rounded="2xl"
                  className="ring-2 ring-[rgb(var(--border))]"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-base font-bold text-[rgb(var(--text))]">
                    {displayName}
                  </p>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-[rgb(var(--text-muted))]">
                    {(profile?.loginAs || profile?.role || user?.role || "User").replace(/_/g, " ")}
                  </p>
                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    <input
                      ref={fileRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={onPhotoChange}
                      className="hidden"
                      aria-label="Profile picture"
                    />
                    <button
                      type="button"
                      onClick={() => fileRef.current?.click()}
                      className={secondaryButton}
                    >
                      <Camera size={14} /> Change photo
                    </button>
                    {photoUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          setPhotoFile(null);
                          setRemovePhoto(true);
                          if (fileRef.current) fileRef.current.value = "";
                        }}
                        className={secondaryButton}
                      >
                        <Trash2 size={14} /> Remove
                      </button>
                    )}
                    <span className="text-[11px] text-[rgb(var(--text-muted))]">
                      JPG, PNG or WEBP · max 5 MB
                    </span>
                  </div>
                  {fieldErrors.photo ? (
                    <p className="mt-1 text-xs text-red-500">{fieldErrors.photo}</p>
                  ) : null}
                </div>
              </div>
            </section>

            <section className={cardClass}>
              <div className="mb-4 flex items-center gap-2">
                <UserRound size={17} className="text-blue-600" />
                <h2 className="text-sm font-bold text-[rgb(var(--text))]">Account details</h2>
              </div>
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                {(profile?.fields || []).map((key) => {
                  const locked = key === "email" && !profile.emailEditable;
                  return (
                    <Field
                      key={key}
                      label={LABELS[key] || key}
                      error={fieldErrors[key]}
                    >
                      <input
                        type={TYPES[key] || "text"}
                        name={key}
                        value={form[key] ?? ""}
                        disabled={locked}
                        onChange={(e) =>
                          setForm((prev) => ({ ...prev, [key]: e.target.value }))
                        }
                        className={inputClass}
                      />
                    </Field>
                  );
                })}
                {!profile?.emailEditable && profile?.email ? (
                  <Field label="Email address">
                    <input type="email" value={profile.email} disabled className={inputClass} />
                  </Field>
                ) : null}
              </div>
              <div className="mt-4 flex justify-end">
                <button type="submit" disabled={saving} className={primaryButton}>
                  <Save size={15} /> {saving ? "Saving…" : "Save changes"}
                </button>
              </div>
            </section>
          </form>

          <form onSubmit={savePassword} className={cardClass}>
            <div className="mb-4 flex items-center gap-2">
              <Lock size={17} className="text-blue-600" />
              <h2 className="text-sm font-bold text-[rgb(var(--text))]">
                Change login password
              </h2>
            </div>
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <Field label="New password" error={passwordErrors.newPassword}>
                <input
                  type={showPassword ? "text" : "password"}
                  name="newPassword"
                  value={password.newPassword}
                  onChange={onPasswordChange}
                  autoComplete="new-password"
                  className={inputClass}
                />
              </Field>
              <Field label="Confirm new password" error={passwordErrors.confirmPassword}>
                <div className="relative">
                  <input
                    type={showPassword ? "text" : "password"}
                    name="confirmPassword"
                    value={password.confirmPassword}
                    onChange={onPasswordChange}
                    autoComplete="new-password"
                    className={`${inputClass} pr-10`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? "Hide passwords" : "Show passwords"}
                    className="absolute right-2.5 top-2.5 rounded p-1 text-[rgb(var(--text-muted))]"
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </Field>
            </div>
            {profile?.role === "super_admin" ? (
              <p className="mt-3 text-[11px] text-[rgb(var(--text-muted))]">
                A custom password is saved for this account. The server&apos;s configured
                default super-admin password may also remain active until changed by the host.
              </p>
            ) : null}
            <div className="mt-4 flex justify-end">
              <button type="submit" disabled={savingPassword} className={primaryButton}>
                <Lock size={15} /> {savingPassword ? "Updating…" : "Update password"}
              </button>
            </div>
          </form>

          <section className={cardClass}>
            <h2 className="mb-3 text-sm font-bold text-[rgb(var(--text))]">
              App preferences
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-[rgb(var(--text-muted))]">
                  Language
                </p>
                <LanguageSwitcher />
              </div>
              <div>
                <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-[rgb(var(--text-muted))]">
                  Menu icons
                </p>
                <MenuStylePicker className="h-11 w-full [&_button]:h-11 [&_button]:w-full [&_button]:justify-start [&_button]:px-3" />
              </div>
              <div>
                <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-[rgb(var(--text-muted))]">
                  App design
                </p>
                <DesignSkinPicker
                  variant="topbar"
                  className="h-11 w-full [&_button]:h-11 [&_button]:w-full [&_button]:justify-start [&_button]:px-3"
                />
              </div>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
