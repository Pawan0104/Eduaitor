import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import { toast } from "react-toastify";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "../context/LanguageContext";
import { clearSessionKeepPrefs } from "../utils/clearSessionKeepPrefs";
import DesignSkinPicker from "./DesignSkinPicker";
import LanguageSwitcher from "./LanguageSwitcher";
import { MenuStylePicker } from "./RoleMenuShell";
import UserAvatar from "./UserAvatar";

/**
 * Bottom sheet shown from the "Profile" tab of BottomNav.
 */
const ProfileSheet = ({ onClose }) => {
  const { user, setUser } = useAuth();
  const { t } = useLanguage();
  const navigate = useNavigate();
  const API = import.meta.env.VITE_API_URL;

  const name = user?.name || user?.school_name || "User";
  const role = user?.role || "User";
  const loginAs = user?.loginAs;
  const [teaching, setTeaching] = useState([]);
  const [loadingTeaching, setLoadingTeaching] = useState(false);

  useEffect(() => {
    if (role !== "teacher_admin" || !user?.teacher_id) return;
    let active = true;
    setLoadingTeaching(true);
    axios
      .get(`${API}/classes/teacher/my-classes`, { withCredentials: true })
      .then(({ data }) => {
        if (active) setTeaching(data?.classes || []);
      })
      .catch(() => {
        if (active) setTeaching([]);
      })
      .finally(() => {
        if (active) setLoadingTeaching(false);
      });
    return () => {
      active = false;
    };
  }, [role, user?.teacher_id]);


  const logout = async () => {
    try {
      await axios.post(`${API}/auth/logout`, {}, { withCredentials: true });
      toast.info(t("topbar.logoutSuccess"));
    } catch {
      toast.error(t("topbar.logoutFailed"));
    }
    setUser(null);
    clearSessionKeepPrefs();
    navigate("/login", { replace: true });
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/45 backdrop-blur-[2px] overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="flex w-full max-w-lg flex-col overflow-hidden rounded-t-[1.75rem] border border-[rgb(var(--border))] bg-[rgb(var(--surface))] shadow-2xl max-h-[min(92vh,880px)] overflow-y-auto"
        style={{
          maxHeight:
            "min(88dvh, calc(100dvh - 5.5rem - env(safe-area-inset-bottom, 0px)))",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mt-3 mb-3 h-1.5 w-11 shrink-0 rounded-full bg-[rgb(var(--border-strong))]" />

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5">
          <div className="mb-4 flex items-center gap-3 rounded-2xl bg-[rgba(var(--primary),0.08)] p-3.5">
            <UserAvatar
              name={name}
              photoUrl={user?.photo_url}
              size="lg"
              rounded="2xl"
            />
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-[rgb(var(--text))]">
                {name}
              </p>
              <p className="text-[10px] font-semibold uppercase tracking-widest text-[rgb(var(--text-muted))]">
                {loginAs
                  ? loginAs.toUpperCase()
                  : role.replace("_", " ").toUpperCase()}
              </p>
            </div>
          </div>

          {role === "teacher_admin" && (
            <div className="mb-4 rounded-2xl border border-[rgb(var(--border))] bg-[rgb(var(--surface))] p-3.5">
              <p className="mb-2 text-[10px] font-extrabold uppercase tracking-wide text-[rgb(var(--text-muted))]">
                Teaching Profile
              </p>
              {(user?.designation || user?.qualification || user?.phone) && (
                <p className="mb-2 text-[11px] text-[rgb(var(--text-muted))]">
                  {[user?.designation, user?.qualification, user?.phone]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              )}
              {loadingTeaching ? (
                <p className="text-xs text-[rgb(var(--text-muted))]">
                  Loading…
                </p>
              ) : teaching.length === 0 ? (
                <p className="text-xs text-[rgb(var(--text-muted))]">
                  No classes assigned yet.
                </p>
              ) : (
                <div className="space-y-2">
                  {teaching.map((cls) => {
                    const details = cls.details || [];
                    const isClassTeacher = details.some(
                      (d) =>
                        String(d.teacherId?._id || d.teacherId || "") ===
                        String(user?.teacher_id || ""),
                    );
                    const subjectMap = new Map();
                    details.forEach((d) =>
                      (d.subjectTeachers || []).forEach((st) => {
                        if (
                          String(st.teacherId?._id || st.teacherId || "") !==
                          String(user?.teacher_id || "")
                        )
                          return;
                        const sid = String(st.subjectId?._id || st.subjectId || "");
                        if (sid)
                          subjectMap.set(sid, st.subjectId?.name || "Subject");
                      }),
                    );
                    const subjects = [...subjectMap.values()];
                    return (
                      <div key={cls._id} className="text-xs">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-[rgb(var(--text))]">
                            {cls.name}
                          </span>
                          {isClassTeacher && (
                            <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[9px] font-bold text-indigo-700">
                              Class Teacher
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-[11px] text-[rgb(var(--text-muted))]">
                          Subjects:{" "}
                          {subjects.length ? subjects.join(", ") : "None"}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          <div className="mb-4 space-y-4">
            <button
              type="button"
              onClick={() => {
                onClose?.();
                navigate("/settings");
              }}
              className="w-full rounded-xl border border-[rgb(var(--border))] bg-[rgba(var(--primary),0.08)] px-3 py-2.5 text-left text-xs font-bold text-[rgb(var(--text))] hover:bg-[rgba(var(--primary),0.12)]"
            >
              ⚙️ {t("settings.title", "Settings")} — password, photo &amp; details
            </button>

            <div>
              <p className="mb-2 text-[10px] font-extrabold uppercase tracking-wide text-[rgb(var(--text-muted))]">
                {t("lang.switch", "Language")}
              </p>
              <LanguageSwitcher />
            </div>

            <div>
              <p className="mb-2 text-[10px] font-extrabold uppercase tracking-wide text-[rgb(var(--text-muted))]">
                {t("menu.style", "Menu icons")}
              </p>
              <MenuStylePicker className="w-full h-11 [&_button]:h-11 [&_button]:w-full [&_button]:justify-start [&_button]:px-3" />
            </div>

            <div>
              <p className="mb-2 text-[10px] font-extrabold uppercase tracking-wide text-[rgb(var(--text-muted))]">
                {t("topbar.appDesign", "App design")}
              </p>
              <DesignSkinPicker
                variant="topbar"
                className="w-full h-11 [&_button]:h-11 [&_button]:w-full [&_button]:justify-start [&_button]:px-3"
              />
            </div>

            {["school_admin", "staff_admin", "teacher_admin", "student_admin"].includes(role) && (
              <div>
                <p className="mb-2 text-[10px] font-extrabold uppercase tracking-wide text-[rgb(var(--text-muted))]">
                  {t("profile.security", "Security")}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    onClose?.();
                    navigate("/change-password");
                  }}
                  className="w-full rounded-xl border border-[rgb(var(--border))] bg-[rgb(var(--surface))] px-3 py-2.5 text-left text-xs font-bold text-[rgb(var(--text))] hover:bg-[rgba(var(--primary),0.06)]"
                >
                  {t("profile.changePassword", "Change login password")}
                </button>
              </div>
            )}
          </div>
        </div>

        <div
          className="flex shrink-0 gap-3 border-t border-[rgb(var(--border))] bg-[rgb(var(--surface))] px-5 pt-3"
          style={{
            paddingBottom:
              "max(1rem, calc(5.25rem + env(safe-area-inset-bottom, 0px)))",
          }}
        >
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-2xl border border-[rgb(var(--border))] bg-[rgb(var(--surface))] py-3.5 text-sm font-extrabold text-[rgb(var(--text))] transition-transform active:scale-95"
          >
            {t("common.close")}
          </button>
          <button
            type="button"
            onClick={logout}
            className="flex-1 rounded-2xl bg-gradient-to-br from-[rgb(var(--sidebar))] to-[rgb(var(--primary))] py-3.5 text-sm font-extrabold text-white transition-transform active:scale-95"
          >
            {t("common.logout")}
          </button>
        </div>
      </div>
    </div>
  );
};

export default ProfileSheet;
