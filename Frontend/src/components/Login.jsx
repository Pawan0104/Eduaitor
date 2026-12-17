import { useAuth } from "../context/AuthContext";
import { useLanguage } from "../context/LanguageContext";
import { useEffect, useState } from "react";
import { useNavigate, useLocation, Link } from "react-router-dom";
import {
  FaUserShield,
  FaUserGraduate,
  FaUserFriends,
  FaLock,
  FaEye,
  FaEyeSlash,
  FaArrowLeft,
  FaSchool,
  FaChevronRight,
  FaFingerprint,
} from "react-icons/fa";
import { toast } from "react-toastify";
import logo from "/eduaitor.png";
import LanguageSwitcher from "./LanguageSwitcher";
import api, { setAuthToken } from "../config/axios";
import { getMenuPath } from "./AdminLayout";
import {
  biometricLabel,
  disableBiometricLogin,
  enableBiometricLogin,
  getBiometricAvailability,
  isNativeApp,
  unlockWithBiometric,
} from "../utils/biometricAuth";

const ROLE_OPTIONS = [
  {
    key: "parent",
    loginRole: "PARENT",
    portal: "parent",
    labelKey: "login.modeParent",
    fallback: "Parent",
    titleKey: "login.parentMobileTitle",
    titleFallback: "Parent login",
    icon: FaUserFriends,
  },
  {
    key: "student",
    loginRole: "STUDENT",
    portal: "student",
    labelKey: "login.modeStudent",
    fallback: "Student",
    titleKey: "login.studentTitle",
    titleFallback: "Student login",
    icon: FaUserGraduate,
  },
  {
    key: "admin",
    loginRole: "ADMIN_STAFF",
    portal: "staff",
    labelKey: "login.modeOther",
    fallback: "Admin / Staff",
    titleKey: "login.title",
    titleFallback: "Admin / Staff login",
    icon: FaUserShield,
  },
];

function ForgotPasswordLink({ t }) {
  return (
    <div className="flex justify-end">
      <Link
        to="/forgot-password"
        className="text-sm font-medium text-[rgb(var(--primary))] hover:underline"
      >
        {t("login.forgotPassword", "Forgot password?")}
      </Link>
    </div>
  );
}

function homePathForRole(role, loginAs) {
  return getMenuPath(role, loginAs) || "/login";
}

function childCountLabel(count, t) {
  const n = Number(count) || 0;
  if (n === 1) return t("login.childCountOne", "1 child");
  return t("login.childrenCount", `${n} children`).replace(
    "{{count}}",
    String(n),
  );
}

/**
 * Canonical identifier before sending it to the API. Handles the common
 * Indian formats (+91, 91, leading 0, spaces) so older backends match too.
 */
function normalizeLoginIdentifier(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  if (raw.includes("@")) return raw.toLowerCase();

  const digits = raw.replace(/\D/g, "");
  const india10 = digits.slice(-10);
  if (!/^[6-9]/.test(india10)) return raw;

  if (digits.length === 10) return digits;
  if (digits.length === 11 && digits.startsWith("0")) return digits.slice(1);
  if (digits.length === 12 && digits.startsWith("91")) return digits.slice(2);
  return raw;
}

export default function Login() {
  const [role, setRole] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [selection, setSelection] = useState(null);
  const [expandedSchool, setExpandedSchool] = useState("");
  const [bioAvailable, setBioAvailable] = useState(false);
  const [bioReady, setBioReady] = useState(false);
  const [bioType, setBioType] = useState(0);

  const navigate = useNavigate();
  const location = useLocation();
  const { fetchUser, setUser } = useAuth();
  const { t } = useLanguage();

  const option = ROLE_OPTIONS.find((r) => r.key === role);
  const RoleIcon = option?.icon || FaUserShield;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!isNativeApp()) return;
      const status = await getBiometricAvailability();
      if (cancelled) return;
      setBioAvailable(Boolean(status.isAvailable));
      setBioReady(Boolean(status.isAvailable && status.hasCredentials));
      setBioType(status.biometryType || 0);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const refreshBiometricStatus = async () => {
    const status = await getBiometricAvailability();
    setBioAvailable(Boolean(status.isAvailable));
    setBioReady(Boolean(status.isAvailable && status.hasCredentials));
    setBioType(status.biometryType || 0);
  };

  const maybeOfferBiometric = async ({
    username,
    password: pass,
    portal,
    schoolId,
    mode,
  }) => {
    if (!isNativeApp() || !bioAvailable || !username || !pass) return;
    const already = await getBiometricAvailability();
    if (already.hasCredentials) return;
    const ok = window.confirm(
      t(
        "login.enableBiometricConfirm",
        "Enable fingerprint / face login on this device for faster sign-in next time?",
      ),
    );
    if (!ok) return;
    try {
      await enableBiometricLogin({
        username,
        password: pass,
        portal,
        schoolId,
        mode,
      });
      await refreshBiometricStatus();
      toast.success(
        t("login.biometricEnabled", "Biometric login enabled on this device"),
      );
    } catch (err) {
      const msg =
        err?.message ||
        t("login.biometricEnableFailed", "Could not enable biometric login");
      if (!/cancel|dismiss|user/i.test(msg)) toast.error(msg);
    }
  };

  const switchRole = (next) => {
    if (next === role) return;
    setRole(next);
    setPassword("");
    setError("");
    setSelection(null);
    setExpandedSchool("");
    setShowPassword(false);
  };

  const finishLogin = async (res, credentialCtx = null) => {
    if (res.data?.token) setAuthToken(res.data.token);

    const nextRole = res.data.data.role;
    const loginAs = res.data.data.loginAs;

    if (res.data?.data) setUser(res.data.data);

    await fetchUser();

    if (credentialCtx) {
      await maybeOfferBiometric(credentialCtx);
    }

    const intended = location.state?.from?.pathname;
    const safeIntended =
      intended &&
      intended !== "/dashboard" &&
      intended !== "/login" &&
      !intended.endsWith("/login")
        ? intended
        : null;

    const dest = safeIntended || homePathForRole(nextRole, loginAs);
    navigate(dest, { replace: true });
    toast.success(t("login.success", "Login successful"));
  };

  const handleBiometricLogin = async () => {
    try {
      setLoading(true);
      setError("");
      const unlocked = await unlockWithBiometric();
      const payload = {
        email: unlocked.username,
        password: unlocked.password,
        portal: unlocked.portal || "staff",
      };
      if (unlocked.schoolId) payload.schoolId = unlocked.schoolId;

      const res = await api.post(`/auth/login`, payload);
      await finishLogin(res);
    } catch (err) {
      const msg =
        err?.response?.data?.message ||
        err?.message ||
        t("login.biometricFailed", "Biometric login failed");
      if (/cancel|dismiss|user cancel/i.test(String(msg))) return;
      setError(msg);
      toast.error(msg);
      if (err?.response?.status === 401 || err?.response?.status === 403) {
        try {
          await disableBiometricLogin();
          await refreshBiometricStatus();
        } catch {
          // ignore
        }
      }
    } finally {
      setLoading(false);
    }
  };

  const handleDisableBiometric = async () => {
    if (
      !window.confirm(
        "Remove biometric login from this device? This cannot be undone.",
      )
    )
      return;
    try {
      await disableBiometricLogin();
      await refreshBiometricStatus();
      toast.info(
        t("login.biometricRemoved", "Biometric login removed from this device"),
      );
    } catch (err) {
      toast.error(err?.message || "Could not remove biometric login");
    }
  };

  const mapLoginError = (err) => {
    const rawMsg = String(err?.message || "");
    const isTimeout = err?.code === "ECONNABORTED" || /timeout/i.test(rawMsg);
    const isNetwork =
      !err?.response &&
      (/Network/i.test(rawMsg) ||
        /Failed to fetch/i.test(rawMsg) ||
        err?.code === "ERR_NETWORK");
    return (
      err?.response?.data?.message ||
      err?.response?.data?.error ||
      (isTimeout
        ? "API is waking up (Render cold start). Wait ~30s and try again."
        : isNetwork
          ? "Cannot reach API. If Render just woke up, wait ~30s and retry."
          : "Invalid mobile/email or password.")
    );
  };

  const submitLogin = async (extra = {}) => {
    if (!option) {
      setError(t("login.selectRole", "Select your login role to continue."));
      return;
    }
    const loginIdentifier = normalizeLoginIdentifier(identifier);
    if (!loginIdentifier) {
      setError(
        t(
          "login.identifierRequired",
          "Enter your registered mobile number or email address.",
        ),
      );
      return;
    }
    if (!password) {
      setError(t("login.passwordRequired", "Enter your password."));
      return;
    }

    try {
      setLoading(true);
      setError("");

      const res = await api.post(`/auth/login`, {
        identifier: loginIdentifier,
        // Rollout bridge: older backend builds only read `email` + `portal`.
        email: loginIdentifier,
        password,
        loginRole: option.loginRole,
        portal: option.portal,
        ...extra,
      });

      if (res.data?.requiresSchoolSelection) {
        setSelection(res.data);
        setExpandedSchool("");
        return;
      }

      await finishLogin(res, {
        username: loginIdentifier,
        password,
        portal: option.portal,
        mode: role,
      });
    } catch (err) {
      const msg = mapLoginError(err);
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    submitLogin();
  };

  const resetSelection = () => {
    setSelection(null);
    setExpandedSchool("");
    setError("");
  };

  const chooseSchool = (school) => {
    if (role === "parent" && (school.children?.length || 0) > 1) {
      setExpandedSchool(school.schoolId);
      return;
    }
    submitLogin({
      schoolId: school.schoolId,
      ...(school.workspaceRole ? { workspaceRole: school.workspaceRole } : {}),
    });
  };

  const chooseChild = (school, child) => {
    submitLogin({ schoolId: school.schoolId, childId: child._id });
  };

  const brandPanelLogo =
    selection?.schools?.length === 1 && selection.schools[0].schoolLogo
      ? selection.schools[0].schoolLogo
      : logo;
  const brandPanelTitle =
    selection?.schools?.length === 1
      ? selection.schools[0].schoolName
      : "Eduaitor";

  return (
    <div className="app-safe-top login-shell grid min-h-dvh md:grid-cols-2">
      <div className="login-brand-panel hidden min-h-dvh flex-col items-center justify-center p-12 md:flex">
        <img
          className="h-44 max-w-full object-contain"
          src={brandPanelLogo}
          alt={brandPanelTitle}
        />
        <p className="mt-4 text-sm font-semibold text-[rgb(var(--text-muted))]">
          {brandPanelTitle === "Eduaitor"
            ? t("brand.tagline", "Smarter Schools. Stronger Students.")
            : brandPanelTitle}
        </p>
      </div>

      <div className="login-form-panel flex min-h-[calc(100dvh-env(safe-area-inset-top,0px))] items-center justify-center p-6 md:min-h-dvh">
        <div className="login-card w-full max-w-md p-8">
          <LanguageSwitcher variant="login" />

          <div className="mb-4 flex items-center justify-center md:hidden">
            <img
              src={logo}
              alt="Eduaitor"
              className="h-12 w-auto object-contain"
            />
          </div>

          {!selection && (
            <div className="mb-6 grid grid-cols-3 gap-1 rounded-xl bg-[rgb(var(--bg))] p-1">
              {ROLE_OPTIONS.map((r) => {
                const Icon = r.icon;
                return (
                  <button
                    key={r.key}
                    type="button"
                    onClick={() => switchRole(r.key)}
                    className={`flex items-center justify-center gap-1.5 rounded-lg px-1 py-2.5 text-xs font-semibold transition sm:text-sm ${
                      role === r.key
                        ? "bg-[rgb(var(--primary))] text-white shadow"
                        : "text-[rgb(var(--text-muted))] hover:text-[rgb(var(--text))]"
                    }`}
                  >
                    <Icon className="shrink-0" />
                    {t(r.labelKey, r.fallback)}
                  </button>
                );
              })}
            </div>
          )}

          {error && (
            <p className="mb-4 text-center text-sm text-red-500">{error}</p>
          )}

          {!selection && bioReady && (
            <div className="mb-6 space-y-2">
              <button
                type="button"
                disabled={loading}
                onClick={handleBiometricLogin}
                className="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-[rgb(var(--primary))] bg-[rgb(var(--surface))] py-3 text-sm font-semibold text-[rgb(var(--primary))] transition hover:bg-[rgb(var(--bg))] disabled:opacity-60"
              >
                <FaFingerprint className="text-lg" />
                {t(
                  "login.biometricSignIn",
                  `Sign in with ${biometricLabel(bioType)}`,
                )}
              </button>
              <button
                type="button"
                onClick={handleDisableBiometric}
                className="w-full text-center text-xs font-medium text-[rgb(var(--text-muted))] hover:underline"
              >
                {t("login.biometricRemove", "Remove biometric login")}
              </button>
              <div className="flex items-center gap-3 py-1">
                <div className="h-px flex-1 bg-[rgb(var(--border))]" />
                <span className="text-[10px] font-bold uppercase tracking-wider text-[rgb(var(--text-muted))]">
                  {t("login.orPassword", "or use password")}
                </span>
                <div className="h-px flex-1 bg-[rgb(var(--border))]" />
              </div>
            </div>
          )}

          {selection ? (
            <>
              <button
                type="button"
                onClick={resetSelection}
                className="mb-4 inline-flex items-center gap-2 text-sm font-semibold text-[rgb(var(--primary))]"
              >
                <FaArrowLeft size={12} />
                {t("login.back", "Back")}
              </button>

              <div className="mb-6 text-center">
                <FaSchool className="mx-auto mb-3 text-4xl text-[rgb(var(--primary))]" />
                <h2 className="mb-2 text-2xl font-bold text-[rgb(var(--text))]">
                  {selection.selectionType === "child"
                    ? t("login.chooseChild", "Choose your child")
                    : t("login.chooseSchool", "Choose your school")}
                </h2>
                <p className="text-sm text-[rgb(var(--text-muted))]">
                  {selection.message ||
                    t(
                      "login.chooseWorkspaceSubtitle",
                      "Your account is linked to more than one workspace",
                    )}
                </p>
                {selection.schoolName && (
                  <p className="mt-2 text-sm font-medium text-[rgb(var(--text))]">
                    {selection.schoolName}
                  </p>
                )}
              </div>

              {selection.selectionType === "child" ? (
                <div className="space-y-3">
                  {(selection.children || []).map((child) => (
                    <button
                      key={child._id}
                      type="button"
                      disabled={loading}
                      onClick={() =>
                        submitLogin({
                          schoolId: selection.schoolId,
                          childId: child._id,
                        })
                      }
                      className="flex w-full items-center gap-3 rounded-2xl border border-[rgb(var(--border))] bg-[rgb(var(--surface))] p-3 text-left shadow-sm transition hover:border-[rgb(var(--primary))] hover:shadow-md disabled:opacity-60"
                    >
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[rgb(var(--bg))]">
                        {child.photo_url ? (
                          <img
                            src={child.photo_url}
                            alt={child.name}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <FaUserGraduate className="text-xl text-[rgb(var(--primary))]" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-bold text-[rgb(var(--text))]">
                          {child.name}
                        </p>
                        <p className="text-xs text-[rgb(var(--text-muted))]">
                          {[child.className, child.sectionName, child.rollNo]
                            .filter(Boolean)
                            .join(" · ") || child.studentId}
                        </p>
                      </div>
                      <FaChevronRight className="shrink-0 text-[rgb(var(--text-muted))]" />
                    </button>
                  ))}
                </div>
              ) : (
                <div className="space-y-3">
                  {(selection.schools || []).map((school) => (
                    <div key={`${school.schoolId}-${school.workspaceRole || ""}`}>
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => chooseSchool(school)}
                        className="flex w-full items-center gap-3 rounded-2xl border border-[rgb(var(--border))] bg-[rgb(var(--surface))] p-3 text-left shadow-sm transition hover:border-[rgb(var(--primary))] hover:shadow-md disabled:opacity-60"
                      >
                        <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[rgb(var(--bg))]">
                          {school.schoolLogo ? (
                            <img
                              src={school.schoolLogo}
                              alt={school.schoolName}
                              className="h-full w-full object-contain"
                            />
                          ) : (
                            <FaSchool className="text-xl text-[rgb(var(--primary))]" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-bold text-[rgb(var(--text))]">
                            {school.schoolName}
                          </p>
                          <p className="text-xs text-[rgb(var(--text-muted))]">
                            {school.roleLabel
                              ? school.roleLabel
                              : childCountLabel(school.childCount, t)}
                          </p>
                        </div>
                        <FaChevronRight className="shrink-0 text-[rgb(var(--text-muted))]" />
                      </button>

                      {expandedSchool === school.schoolId && (
                        <div className="mt-2 ml-4 space-y-2 border-l-2 border-[rgb(var(--border))] pl-3">
                          {(school.children || []).map((child) => (
                            <button
                              key={child._id}
                              type="button"
                              disabled={loading}
                              onClick={() => chooseChild(school, child)}
                              className="flex w-full items-center justify-between gap-2 rounded-xl border border-[rgb(var(--border))] bg-[rgb(var(--surface))] px-3 py-2 text-left text-sm transition hover:border-[rgb(var(--primary))] disabled:opacity-60"
                            >
                              <span className="min-w-0">
                                <span className="block truncate font-semibold text-[rgb(var(--text))]">
                                  {child.name}
                                </span>
                                <span className="block truncate text-xs text-[rgb(var(--text-muted))]">
                                  {[child.className, child.sectionName]
                                    .filter(Boolean)
                                    .join(" · ") || child.studentId}
                                </span>
                              </span>
                              <FaChevronRight className="shrink-0 text-[rgb(var(--text-muted))]" />
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : !option ? (
            <div className="rounded-2xl border border-dashed border-[rgb(var(--border))] p-10 text-center">
              <FaUserShield className="mx-auto mb-3 text-4xl text-[rgb(var(--primary))]" />
              <p className="text-sm font-semibold text-[rgb(var(--text))]">
                {t("login.selectRole", "Select your login role to continue")}
              </p>
              <p className="mt-1 text-xs text-[rgb(var(--text-muted))]">
                {t(
                  "login.selectRoleHint",
                  "Choose Parent, Student or Admin / Staff above.",
                )}
              </p>
            </div>
          ) : (
            <>
              <div className="mb-8 text-center">
                <RoleIcon className="mx-auto mb-3 text-4xl text-[rgb(var(--primary))]" />
                <h2 className="mb-2 text-3xl font-bold text-[rgb(var(--text))]">
                  {t(option.titleKey, option.titleFallback)}
                </h2>
                <p className="text-sm text-[rgb(var(--text-muted))]">
                  {t(
                    "login.unifiedSubtitle",
                    "Sign in with your registered mobile number or email address",
                  )}
                </p>
              </div>

              <form onSubmit={handleSubmit} className="space-y-5">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[rgb(var(--text-muted))]">
                    {t("login.identifierLabel", "Mobile Number or Email Address")}
                  </label>
                  <div className="relative">
                    <RoleIcon className="pointer-events-none absolute top-1/2 left-4 z-10 -translate-y-1/2 text-[rgb(var(--text-muted))]" />
                    <input
                      name="identifier"
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder={t(
                        "login.identifierPlaceholder",
                        "Enter your registered mobile number or email address",
                      )}
                      required
                      autoComplete="username"
                      inputMode="text"
                      className="input !pl-12"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[rgb(var(--text-muted))]">
                    {t("login.passwordLabel", "Password")}
                  </label>
                  <div className="relative">
                    <FaLock className="pointer-events-none absolute top-1/2 left-4 z-10 -translate-y-1/2 text-[rgb(var(--text-muted))]" />
                    <input
                      type={showPassword ? "text" : "password"}
                      name="password"
                      placeholder={t("login.passwordPlaceholder")}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      autoComplete="current-password"
                      className="input !pl-12 !pr-12"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute top-1/2 right-3 z-10 -translate-y-1/2 cursor-pointer p-1 text-[rgb(var(--text-muted))]"
                      aria-label={
                        showPassword ? "Hide password" : "Show password"
                      }
                    >
                      {showPassword ? <FaEyeSlash /> : <FaEye />}
                    </button>
                  </div>
                </div>

                <ForgotPasswordLink t={t} />

                <button
                  type="submit"
                  disabled={loading}
                  className={`w-full py-3 rounded-xl font-semibold shadow-md transition ${
                    loading
                      ? "cursor-not-allowed bg-gray-400 text-white"
                      : "login-submit hover:opacity-90"
                  }`}
                >
                  {loading ? (
                    <div className="flex items-center justify-center gap-2">
                      <div className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                      {t("login.loggingIn", "Signing in...")}
                    </div>
                  ) : (
                    t("login.button", "Login")
                  )}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
