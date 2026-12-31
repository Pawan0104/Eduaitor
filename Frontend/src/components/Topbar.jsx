import {
  FaBars,
  FaBell,
  FaChevronDown,
  FaChevronLeft,
  FaUserCheck,
} from "react-icons/fa";
import { AiOutlineLogout } from "react-icons/ai";
import { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { useDashboardRole } from "../context/DashboardRoleContext.jsx";
import { useLanguage } from "../context/LanguageContext";
import { useNavigate, useLocation } from "react-router-dom";
import axios from "axios";
import { toast } from "react-toastify";
import LanguageSwitcher from "./LanguageSwitcher";
import { MenuStylePicker } from "./RoleMenuShell";
import DesignSkinPicker from "./DesignSkinPicker";
import UserAvatar from "./UserAvatar";
import BrandMark from "./BrandMark";
import ParentChildSwitcher from "./ParentChildSwitcher";
import AcademicSessionSwitcher from "./AcademicSessionSwitcher";
import { clearSessionKeepPrefs } from "../utils/clearSessionKeepPrefs";
import { applyTheme, getTheme } from "../utils/theme";
import { getNotificationLink } from "../utils/notificationLink.js";

const TYPE_COLORS = {
  general: { bg: "bg-slate-100", text: "text-slate-600", dot: "bg-slate-400" },
  exam: { bg: "bg-violet-100", text: "text-violet-600", dot: "bg-violet-500" },
  result: {
    bg: "bg-emerald-100",
    text: "text-emerald-600",
    dot: "bg-emerald-500",
  },
  attendance: {
    bg: "bg-amber-100",
    text: "text-amber-600",
    dot: "bg-amber-500",
  },
  fee: { bg: "bg-rose-100", text: "text-rose-600", dot: "bg-rose-500" },
  diary: { bg: "bg-sky-100", text: "text-sky-600", dot: "bg-sky-500" },
  assignment: { bg: "bg-amber-100", text: "text-amber-700", dot: "bg-amber-500" },
  daily_learning: { bg: "bg-indigo-100", text: "text-indigo-700", dot: "bg-indigo-500" },
};

const timeAgo = (dateStr) => {
  const diff = Date.now() - new Date(dateStr).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
};

const Topbar = ({ menuPath = "/", onMenuClick }) => {
  const [time, setTime] = useState({});
  const [openDropdown, setOpenDropdown] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [openNotif, setOpenNotif] = useState(false);

  const { user } = useAuth();
  const {
    activeActorKey,
    setActiveActor,
    activeRole,
    schoolRoles,
    isPreviewingRole,
  } = useDashboardRole();
  const { t, locale } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();
  const API = import.meta.env.VITE_API_URL;

  const name = user?.name || user?.school_name || "User";
  const role = user?.role || "User";
  const userId = String(user?._id || user?.id || user?.school_id || "");
  const loginAs = user?.loginAs;
  const onMenuHub = Boolean(menuPath && location.pathname === menuPath);
  const canGoBack = !onMenuHub && window.history.length > 1;

  let basePath = "/parent";
  if (role === "school_admin") basePath = "/school";
  else if (role === "teacher_admin") basePath = "/teacher";
  else if (role === "staff_admin") basePath = "/staff";
  else if (role === "super_admin") basePath = "/";
  else if (role === "student_admin")
    basePath = loginAs === "parent" ? "/parent" : "/student";

  const fetchNotifications = async () => {
    try {
      const { data } = await axios.get(`${API}/notifications/topbar`, {
        withCredentials: true,
      });
      setNotifications(data);
    } catch {
      // silent — topbar fetch failure shouldn't break the UI
    }
  };

  const handleMarkAsRead = async (id) => {
    try {
      await axios.patch(
        `${API}/notifications/${id}/read`,
        {},
        { withCredentials: true },
      );
      setNotifications((prev) =>
        prev.map((n) =>
          n._id === id
            ? {
                ...n,
                readBy: [
                  ...new Set([
                    ...(n.readBy || []).map(String),
                    userId,
                  ].filter(Boolean)),
                ],
              }
            : n,
        ),
      );
    } catch {
      // silent
    }
  };

  const isNotifRead = (n) =>
    Boolean(userId) &&
    (n.readBy || []).some((id) => String(id) === userId);

  const handleNotifClick = async (notif) => {
    if (!isNotifRead(notif)) {
      handleMarkAsRead(notif._id);
    }
    setOpenNotif(false);
    // Always open the notification detail page instead of jumping to the
    // originating screen, so users can review the notification in context.
    navigate(`${basePath}/notification`, { state: { selectedId: notif._id } });
  };

  const handleMarkAllRead = async (e) => {
    e.stopPropagation();
    try {
      await axios.patch(
        `${API}/notifications/read-all`,
        {},
        { withCredentials: true },
      );
      setNotifications((prev) =>
        prev.map((n) => ({
          ...n,
          readBy: [
            ...new Set(
              [...(n.readBy || []).map(String), userId].filter(Boolean),
            ),
          ],
        })),
      );
    } catch {
      toast.error(t("topbar.markAllFailed"));
    }
  };

  const handleDismissAll = async (e) => {
    e.stopPropagation();
    try {
      await axios.patch(
        `${API}/notifications/dismiss-all`,
        {},
        { withCredentials: true },
      );
      setNotifications([]);
      setOpenNotif(false);
      toast.success(t("topbar.clearSuccess"));
    } catch {
      toast.error(t("topbar.clearFailed"));
    }
  };

  const unreadCount = notifications.filter((n) => !isNotifRead(n)).length;

  // Only roles configured for this school are offered. A fallback keeps the
  // signed-in account's own role selectable when it is not a school staff role.
  const currentActorValue = activeActorKey || activeRole.id;
  const schoolRoleOptions = schoolRoles.map((role) => ({
    value: `role:${role._id}`,
    label: role.name,
    department: role.department || "Other School Roles",
  }));
  if (!schoolRoleOptions.some((option) => option.value === currentActorValue)) {
    schoolRoleOptions.unshift({
      value: currentActorValue,
      label: `${activeRole.title} (Current Login)`,
      department: "Current Login",
    });
  }
  const schoolRoleGroups = schoolRoleOptions.reduce((groups, option) => {
    if (!groups[option.department]) groups[option.department] = [];
    groups[option.department].push(option);
    return groups;
  }, {});

  const logout = async () => {
    try {
      await axios.post(`${API}/auth/logout`, {}, { withCredentials: true });
      toast.info(t("topbar.logoutSuccess"));
    } catch {
      toast.error(t("topbar.logoutFailed"));
    }
    clearSessionKeepPrefs();
    navigate("/login", { replace: true });
  };

  useEffect(() => {
    applyTheme(getTheme());
  }, []);

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setTime({
        t: now.toLocaleTimeString(locale, {
          hour: "2-digit",
          minute: "2-digit",
        }),
        d: now.toLocaleDateString(locale, {
          weekday: "short",
          day: "2-digit",
          month: "short",
        }),
      });
    };
    updateTime();
    fetchNotifications();

    const clock = setInterval(updateTime, 1000);
    const poll = setInterval(fetchNotifications, 45 * 1000);
    const onFocus = () => fetchNotifications();
    const onVis = () => {
      if (document.visibilityState === "visible") fetchNotifications();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVis);

    return () => {
      clearInterval(clock);
      clearInterval(poll);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [locale]);

  useEffect(() => {
    const close = () => {
      setOpenDropdown(false);
      setOpenNotif(false);
    };
    if (openDropdown || openNotif) window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, [openDropdown, openNotif]);

  return (
    <header className="app-topbar box-border sticky top-0 z-30 flex items-center justify-between border-b border-[rgb(var(--border))] bg-[rgb(var(--surface))] px-2.5 text-[rgb(var(--text))] sm:px-5">
      {/* LEFT: back + (mobile) child switcher | (desktop) home + school */}
      <div className="flex min-w-0 items-center gap-1.5 sm:gap-3">
        {onMenuClick && (
          <button
            type="button"
            onClick={onMenuClick}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl
              border border-[rgb(var(--border))] bg-[rgb(var(--bg))]
              text-[rgb(var(--text))] transition active:scale-95"
            aria-label="Open menu"
            title="Menu"
          >
            <FaBars size={15} />
          </button>
        )}
        {canGoBack && (
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="lg:hidden flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl
              border border-[rgb(var(--border))] bg-[rgb(var(--bg))]
              text-[rgb(var(--text))] transition active:scale-95"
            aria-label="Back"
          >
            <FaChevronLeft size={14} />
          </button>
        )}

        {/* Mobile: child switcher on the left, same row as bell/profile */}
        {loginAs === "parent" && (
          <div className="lg:hidden min-w-0">
            <ParentChildSwitcher
              variant="compact"
              className="max-w-[11rem] sm:max-w-[13rem]"
              menuAlign="left"
            />
          </div>
        )}

        {/* Home / brand — visible on all sizes so the school name stays in the top bar */}
        {menuPath && (
          <button
            type="button"
            onClick={() => menuPath && navigate(menuPath)}
            className={`flex min-w-0 items-center gap-2 pr-0.5 text-left sm:gap-2.5 sm:pr-2 max-w-[42vw] lg:max-w-none`}
            aria-label={t("nav.home", "Home")}
            disabled={!menuPath}
          >
            <BrandMark user={user} />
          </button>
        )}
      </div>

      {/* RIGHT */}
      <div className="flex shrink-0 items-center gap-1 sm:gap-2.5">
        {/* ── ACTIVE ROLE / STAFF USER SWITCHER (dashboard preview only) ── */}
        <div className="hidden">
          <div className="hidden flex-col text-right leading-tight xl:flex">
            <span className="text-[11px] font-bold text-[rgb(var(--text))]">
              {activeRole.id === "school_admin"
                ? "Admin Portal"
                : activeRole.id === "student_parent"
                  ? "Student & Parent"
                  : activeRole.title}
            </span>
            <span className="text-[10px] text-[rgb(var(--text-muted))]">
              {isPreviewingRole ? "Role Preview" : "Active Role"}
            </span>
          </div>

          <div className="relative flex items-center">
            <FaUserCheck className="pointer-events-none absolute left-2 text-indigo-600" size={13} />
            <select
              aria-label="Active User Role"
              data-testid="active-role-switcher"
              value={activeActorKey || activeRole.id}
              onChange={(event) => setActiveActor(event.target.value)}
              title="Preview the dashboard as a role configured for this school. Login permissions are unchanged."
              className="max-w-[105px] appearance-none rounded-lg border border-indigo-200 bg-indigo-50/80 py-1.5 pl-6 pr-5 text-[11px] font-bold text-[#3f2ca8] cursor-pointer focus:outline-none focus:border-[#4834b8] sm:max-w-[190px] sm:pl-7 sm:pr-6 sm:text-xs"
            >
              {Object.entries(schoolRoleGroups).map(([department, options]) => (
                <optgroup key={department} label={department}>
                  {options.map((option) => (
                    <option
                      key={option.value}
                      value={option.value}
                      className="bg-white text-slate-900"
                    >
                      {option.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            <FaChevronDown className="pointer-events-none -ml-4 text-indigo-600" size={12} />
          </div>
        </div>

        <AcademicSessionSwitcher />

        <div className="hidden lg:block text-right">
          <p className="text-sm font-semibold text-[rgb(var(--text))]">
            {time.t}
          </p>
          <p className="text-xs opacity-60 text-[rgb(var(--text))]">{time.d}</p>
        </div>

        {/* Desktop: child switcher beside profile */}
        {loginAs === "parent" && (
          <div className="hidden lg:block">
            <ParentChildSwitcher
              variant="compact"
              className="max-w-[12rem]"
            />
          </div>
        )}

        {/* ── BELL + DROPDOWN ───────────────────────────────────────────── */}
        <div className="relative">
          <button
            onClick={(e) => {
              e.stopPropagation();
              setOpenNotif((v) => { if (!v) fetchNotifications(); return !v; });
            }}
            className="relative w-9 h-9 lg:w-10 lg:h-10 flex items-center justify-center
            rounded-xl bg-[rgb(var(--surface))]
            hover:bg-[rgba(var(--primary),0.08)] transition
            border border-[rgb(var(--border))] active:scale-95"
          >
            <FaBell className="text-[rgb(var(--text))]" size={14} />
            {unreadCount > 0 && (
              <span className="absolute -top-1.5 -right-1.5 min-w-4.5 h-4.5 bg-rose-500 text-white text-[9px] font-bold flex items-center justify-center rounded-full px-1 shadow">
                {unreadCount > 99 ? "99+" : unreadCount}
              </span>
            )}
          </button>

          {openNotif && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="card fixed sm:absolute left-2 right-2 sm:left-auto sm:right-0 top-[calc(3.5rem+env(safe-area-inset-top,0px)+0.5rem)] sm:top-auto sm:mt-2 w-auto sm:w-80 overflow-hidden z-50"
            >
              {/* ── HEADER ── */}
              <div className="px-4 py-3 border-b border-[rgb(var(--border))] flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-xs sm:text-sm text-[rgb(var(--text))]">
                    {t("topbar.notifications")}
                  </span>
                  {unreadCount > 0 && (
                    <span className="text-[10px] bg-rose-500 text-white px-1.5 py-0.5 rounded-full font-bold">
                      {unreadCount} {t("topbar.new")}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  {unreadCount > 0 && (
                    <button
                      onClick={handleMarkAllRead}
                      className="text-[10px] text-[rgb(var(--primary))] hover:underline font-medium"
                    >
                      {t("topbar.markAllRead")}
                    </button>
                  )}
                  {notifications.length > 0 && (
                    <button
                      onClick={handleDismissAll}
                      className="text-[10px] text-rose-400 hover:text-rose-600 font-medium transition"
                      title="Dismiss from topbar — still visible on Notification Page"
                    >
                      {t("topbar.clear")}
                    </button>
                  )}
                </div>
              </div>

              {/* ── LIST ── */}
              <div className="max-h-62.5 sm:max-h-90 overflow-y-auto divide-y divide-[rgb(var(--border))]">
                {notifications.length === 0 ? (
                  <div className="py-12 flex flex-col items-center gap-2">
                    <span className="text-3xl">🔔</span>
                    <p className="text-sm text-[rgb(var(--text-muted))]">
                      {t("topbar.caughtUp")}
                    </p>
                    <button
                      onClick={() => {
                        setOpenNotif(false);
                        navigate(`${basePath}/notification`);
                      }}
                      className="mt-1 text-xs text-[rgb(var(--primary))] hover:underline"
                    >
                      {t("topbar.viewAllPast")}
                    </button>
                  </div>
                ) : (
                  notifications.map((n) => {
                    const isUnread = !isNotifRead(n);
                    const colors =
                      TYPE_COLORS[n.notificationType] || TYPE_COLORS.general;
                    const openLink = getNotificationLink(n, user);
                    return (
                      <div
                        key={n._id}
                        className={`w-full text-left px-4 py-3 transition hover:bg-[rgba(var(--primary),0.05)] flex gap-3 items-start cursor-pointer
                          ${isUnread ? "bg-[rgba(var(--primary),0.04)]" : ""}`}
                        onClick={() => handleNotifClick(n)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") handleNotifClick(n);
                        }}
                      >
                        <div className="mt-1.5 shrink-0">
                          <span
                            className={`block w-2 h-2 rounded-full ${isUnread ? colors.dot : "bg-[rgb(var(--border))]"}`}
                          />
                        </div>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-1 mb-0.5">
                            <span
                              className={`text-[9px] sm:text-[10px] font-semibold uppercase tracking-wide px-1.5 py-px rounded ${colors.bg} ${colors.text}`}
                            >
                              {n.notificationType}
                            </span>
                            <span className="text-[9px] sm:text-[10px] text-[rgb(var(--text-muted))] shrink-0">
                              {timeAgo(n.createdAt)}
                            </span>
                          </div>
                          <p
                            className={`text-[11px] sm:text-xs leading-snug truncate
                            ${
                              isUnread
                                ? "font-semibold text-[rgb(var(--text))]"
                                : "font-medium text-[rgb(var(--text-muted))]"
                            }`}
                          >
                            {n.title}
                          </p>
                          <p className="text-[10px] sm:text-[11px] text-[rgb(var(--text-muted))] line-clamp-1 mt-0.5">
                            {n.message}
                          </p>
                        </div>
                        {openLink && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleNotifClick(n);
                            }}
                            className="shrink-0 self-center text-[10px] font-bold text-[rgb(var(--primary))] border border-[rgba(var(--primary),0.35)] px-2 py-1 rounded-lg hover:bg-[rgba(var(--primary),0.08)]"
                          >
                            Open →
                          </button>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {/* ── FOOTER ── */}
              {notifications.length > 0 && (
                <div className="border-t border-[rgb(var(--border))]">
                  <button
                    onClick={() => {
                      setOpenNotif(false);
                      navigate(`${basePath}/notification`);
                    }}
                    className="w-full py-2.5 text-xs font-medium text-[rgb(var(--primary))] hover:bg-[rgba(var(--primary),0.05)] transition"
                  >
                    {t("topbar.viewAll")}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* ── USER DROPDOWN ─────────────────────────────────────────────── */}
        <div className="relative">
          <div
            role="button"
            tabIndex={0}
            aria-label={t("common.profile", "Profile menu")}
            aria-expanded={openDropdown}
            onClick={(e) => {
              e.stopPropagation();
              setOpenDropdown((v) => !v);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                e.stopPropagation();
                setOpenDropdown((v) => !v);
              }
            }}
            className="flex items-center gap-3 cursor-pointer px-2 py-1.5 rounded-xl transition hover:bg-[rgba(var(--primary),0.06)]"
          >
            <div className="hidden md:block text-right leading-tight">
              <p className="text-sm font-semibold text-[rgb(var(--text))]">
                {name}
              </p>
              <p className="text-xs opacity-60 text-[rgb(var(--text))] capitalize">
                {loginAs ? loginAs : role.replace("_", " ")}
              </p>
            </div>
            <UserAvatar
              name={name}
              photoUrl={user?.photo_url}
              size="md"
              className="lg:h-10 lg:w-10"
            />
          </div>

          {openDropdown && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="card fixed sm:absolute left-2 right-2 sm:left-auto sm:right-0
                top-[calc(3.5rem+env(safe-area-inset-top,0px)+0.5rem)] sm:top-auto sm:mt-3
                z-50 flex w-auto sm:w-72 flex-col overflow-hidden
                max-h-[calc(100dvh-3.75rem-env(safe-area-inset-top,0px)-5.75rem-env(safe-area-inset-bottom,0px))]
                sm:max-h-[min(28rem,calc(100dvh-5rem))]"
              style={{ animation: "notifSlide 0.18s ease-out" }}
            >
              <div className="flex shrink-0 items-center gap-3 px-4 py-3.5 bg-linear-to-b from-[rgba(var(--primary),0.06)] to-transparent">
                <UserAvatar
                  name={name}
                  photoUrl={user?.photo_url}
                  size="lg"
                  className="ring-2 ring-[rgba(var(--primary),0.2)]"
                />
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold tracking-tight text-[rgb(var(--text))]">
                    {name}
                  </p>
                  <p className="text-[10px] font-medium uppercase tracking-widest text-[rgb(var(--text-muted))]">
                    {loginAs
                      ? loginAs.toUpperCase()
                      : role.replace("_", " ").toUpperCase()}
                  </p>
                </div>
              </div>

              <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-3 py-1">
                <div>
                  <p className="mb-1.5 text-[10px] font-extrabold uppercase tracking-wide text-[rgb(var(--text-muted))]">
                    {t("lang.switch", "Language")}
                  </p>
                  <LanguageSwitcher />
                </div>

                <div>
                  <p className="mb-1.5 text-[10px] font-extrabold uppercase tracking-wide text-[rgb(var(--text-muted))]">
                    {t("menu.style", "Menu icons")}
                  </p>
                  <MenuStylePicker className="w-full h-11 [&_button]:h-11 [&_button]:w-full [&_button]:justify-start [&_button]:px-3" />
                </div>

                <div>
                  <p className="mb-1.5 text-[10px] font-extrabold uppercase tracking-wide text-[rgb(var(--text-muted))]">
                    {t("topbar.appDesign", "App design")}
                  </p>
                  <DesignSkinPicker
                    variant="topbar"
                    className="w-full h-11 [&_button]:h-11 [&_button]:w-full [&_button]:justify-start [&_button]:px-3"
                  />
                </div>
              </div>

              <div
                className="shrink-0 border-t border-[rgb(var(--border))] bg-[rgb(var(--surface))] p-2"
                style={{
                  paddingBottom:
                    "max(0.5rem, calc(env(safe-area-inset-bottom, 0px) * 0.25))",
                }}
              >
                <button
                  type="button"
                  onClick={logout}
                  className="group flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium text-[rgb(var(--text))] transition-all hover:bg-red-500 hover:text-white"
                >
                  <AiOutlineLogout />
                  {t("common.logout")}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      <style>{`
        @keyframes notifSlide {
          from { opacity: 0; transform: translateY(-6px); }
          to   { opacity: 1; transform: translateY(0);   }
        }
      `}</style>
    </header>
  );
};

export default Topbar;
