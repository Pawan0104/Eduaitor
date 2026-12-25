import School from "../models/school.js";
import Teacher from "../models/teacher.js";
import Staff from "../models/staff.js";
import Student from "../models/student.js";

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const normalizeEmail = (value) => {
  const v = String(value || "").trim().toLowerCase();
  return v || "";
};

export const isValidEmail = (value) => EMAIL_RE.test(normalizeEmail(value));

export const emailFieldError = (label, value) => {
  const v = normalizeEmail(value);
  if (!v) return null;
  if (!isValidEmail(v)) return `${label} must be a valid email address`;
  return null;
};

/**
 * Ensure an email is not used by any other school/user.
 * exclude: { schoolId, teacherId, staffId, studentId } - ids to ignore (record being updated)
 * allowStudentParent: when true, skip matching other students' parent emails.
 */
export async function assertEmailAvailable(
  email,
  { exclude = {}, label = "Email", allowStudentParent = false } = {},
) {
  const v = normalizeEmail(email);
  if (!v) return null;
  if (!isValidEmail(v)) return `${label} must be a valid email address`;

  const rx = new RegExp(`^${escapeRe(v)}$`, "i");

  const schoolAdmin = await School.findOne({
    ...(exclude.schoolId ? { _id: { $ne: exclude.schoolId } } : {}),
    admin_email: rx,
  })
    .select("_id")
    .lean();
  if (schoolAdmin) return `${label} is already used by another school account`;

  const schoolContact = await School.findOne({
    ...(exclude.schoolId ? { _id: { $ne: exclude.schoolId } } : {}),
    contact_email: rx,
  })
    .select("_id")
    .lean();
  if (schoolContact) return `${label} is already used by another school contact`;

  const teacher = await Teacher.findOne({
    ...(exclude.teacherId ? { _id: { $ne: exclude.teacherId } } : {}),
    email: rx,
  })
    .select("_id")
    .lean();
  if (teacher) return `${label} is already used by another teacher`;

  const staff = await Staff.findOne({
    ...(exclude.staffId ? { _id: { $ne: exclude.staffId } } : {}),
    email: rx,
  })
    .select("_id")
    .lean();
  if (staff) return `${label} is already used by another staff member`;

  // Usernames can also be emails (student/staff/teacher login identifiers).
  const teacherUsername = await Teacher.findOne({
    ...(exclude.teacherId ? { _id: { $ne: exclude.teacherId } } : {}),
    username: rx,
  })
    .select("_id")
    .lean();
  if (teacherUsername) return `${label} is already used by another teacher account`;

  const staffUsername = await Staff.findOne({
    ...(exclude.staffId ? { _id: { $ne: exclude.staffId } } : {}),
    username: rx,
  })
    .select("_id")
    .lean();
  if (staffUsername) return `${label} is already used by another staff account`;

  const studentCredential = await Student.findOne({
    ...(exclude.studentId ? { _id: { $ne: exclude.studentId } } : {}),
    $or: [
      { "studentCredentials.username": rx },
      { "parentCredentials.username": rx },
    ],
  })
    .select("_id")
    .lean();
  if (studentCredential) return `${label} is already used by another user account`;

  if (!allowStudentParent) {
    const parent = await Student.findOne({
      ...(exclude.studentId ? { _id: { $ne: exclude.studentId } } : {}),
      $or: [
        { fatherEmail: rx },
        { motherEmail: rx },
        { guardianEmail: rx },
      ],
    })
      .select("_id")
      .lean();
    if (parent) return `${label} is already used by another parent`;
  }

  return null;
}
