/**
 * Resolve the in-app destination for a notification.
 *
 * Backend `link` wins, but student-only links are rewritten for parent logins
 * (older attendance notifications stored `/student/attendance` for both).
 * When no link is stored (legacy inbox records), derive it from the title and
 * notification type so every actionable notification can be opened.
 */
export const getNotificationLink = (notif, user) => {
  if (!notif) return null;

  const isParent = user?.role === "student_admin" && user?.loginAs === "parent";
  const base =
    user?.role === "school_admin"
      ? "/school"
      : user?.role === "teacher_admin"
        ? "/teacher"
        : user?.role === "staff_admin"
          ? "/staff"
          : user?.role === "student_admin"
            ? isParent
              ? "/parent"
              : "/student"
            : null;
  if (!base) return null;

  let link = notif.link ? String(notif.link) : null;
  if (link) {
    // Normalize group URLs across roles and old plural paths:
    // /parent/groups, /student/groups/<id>, /groups, /parent/group -> <base>/group
    const m = link.match(/^\/(?:school|teacher|staff|parent|student)\/groups?(?:\/([^?]+))?(.*)$/);
    if (m) {
      const gid = m[1] ? decodeURIComponent(m[1]) : null;
      const qs = m[2] || "";
      link = gid && !qs.includes("open=") ? `${base}/group?open=${encodeURIComponent(gid)}` : `${base}/group${qs}`;
    } else if (link === "/groups" || link.startsWith("/groups?") || link.startsWith("/groups/")) {
      link = `${base}/group${link.replace(/^\/groups/, "")}`;
    }
  }
  if (link && isParent && String(link).startsWith("/student/")) {
    link = link.replace(/^\/student\//, "/parent/");
  }
  if (link && !isParent && user?.role === "student_admin" && String(link).startsWith("/parent/")) {
    link = link.replace(/^\/parent\//, "/student/");
  }
  if (link) return link;

  const title = String(notif.title || "").toLowerCase();
  const type = String(notif.notificationType || "").toLowerCase();

  // Group message notifications (including older ones saved without a link)
  if (type === "group" || /^new message in\b/.test(title) || title.includes("group message")) {
    return `${base}/group`;
  }

  if (title.includes("leave")) {
    if (user?.role === "school_admin" || user?.role === "staff_admin") {
      return "/school/staff-leave";
    }
    if (user?.role === "teacher_admin") return "/teacher/my-leave";
    if (isParent) return "/parent/leave-request";
    if (base === "/student") return "/student/attendance";
  }

  if (title.includes("certificate")) {
    return base === "/parent" || base === "/student"
      ? `${base}/certificates`
      : null;
  }

  if (title.includes("house")) {
    return base === "/parent" || base === "/student" ? `${base}/house` : null;
  }

  if (title.includes("assignment")) {
    return base === "/staff" ? "/staff/assignments" : `${base}/assignment`;
  }

  if (title.includes("pickup") || title.includes("gate pass") || title.includes("gatepass")) {
    return base === "/parent" ? "/parent/gatepass" : `${base}/gatepass`;
  }

  if (title.includes("class test") || title.includes("result")) {
    return base === "/parent" || base === "/student"
      ? `${base}/exam-result`
      : null;
  }

  if (type === "attendance" || title.includes("attendance") || title.includes("absent")) {
    if (base === "/parent" || base === "/student") return `${base}/attendance`;
    if (base === "/teacher") return "/teacher/attendance/report";
    if (base === "/staff") return "/staff/attendance/manage";
    return "/school/attendance/student";
  }

  switch (type) {
    case "assignment":
    case "daily_learning":
      return base === "/staff" ? "/staff/assignments" : `${base}/assignment`;
    case "fee":
      return base === "/parent" ? "/parent/fees" : null;
    case "exam":
    case "result":
      return base === "/parent" || base === "/student"
        ? `${base}/exam-result`
        : null;
    case "diary":
    case "homework":
      return base === "/parent" || base === "/student" || base === "/teacher"
        ? `${base}/diary`
        : null;
    case "gatepass":
      return base === "/parent" ? "/parent/gatepass" : `${base}/gatepass`;
    default:
      return null;
  }
};

export default getNotificationLink;
