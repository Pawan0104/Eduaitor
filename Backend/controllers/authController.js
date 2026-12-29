import School from "../models/school.js";
import Teacher from "../models/teacher.js";
import Student from "../models/student.js";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import Staff from "../models/staff.js";
import mongoose from "mongoose";
import {
  resolveSubscribedModules,
  ensureDefaultSchoolModules,
} from "../utils/schoolModules.js";
import SchoolStaffRole from "../models/schoolStaffRole.js";
import SuperAdmin, { ensureSuperAdminParticipant } from "../models/superAdmin.js";
import { SUPER_ADMIN_PARTICIPANT_ID } from "../constants/superAdminParticipant.js";
import {
  findChildrenByParentUsername,
  findChildrenByParentUsernameAllSchools,
  normalizeParentUsername,
  toChildSummary,
} from "../utils/parentChildren.js";
import {
  detectIdentifierType,
  escapeRegex,
  mobileFlexibleRegex,
  mobileLookupVariants,
  normalizeEmail as normalizeIdentityEmail,
} from "../utils/identityNormalization.js";
import { createRateLimiter, hashKey } from "../utils/loginRateLimit.js";

const TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days: users stay logged in until they log out

const generateToken = (payload) => {
  return jwt.sign(payload, process.env.JWT_SECRET, {
    expiresIn: TOKEN_TTL_SECONDS,
  });
};

const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
  maxAge: TOKEN_TTL_SECONDS * 1000,
};

const withSchoolNames = async (children) => {
  const schoolIds = [
    ...new Set(children.map((c) => String(c?.schoolId || "")).filter(Boolean)),
  ];
  if (!schoolIds.length) return children;
  const schools = await School.find({ _id: { $in: schoolIds } })
    .select("school_name")
    .lean();
  const byId = new Map(schools.map((s) => [String(s._id), s.school_name || ""]));
  return children.map((c) => ({
    ...c,
    schoolName: byId.get(String(c.schoolId || "")) || "",
  }));
};

const linkedSchoolSummaries = (children) => {
  const map = new Map();
  for (const c of children) {
    const sid = String(c?.schoolId || "");
    if (!sid) continue;
    if (!map.has(sid)) {
      map.set(sid, {
        schoolId: sid,
        schoolName: c.schoolName || "School",
        childCount: 0,
      });
    }
    map.get(sid).childCount += 1;
  }
  return [...map.values()].sort((a, b) =>
    String(a.schoolName).localeCompare(String(b.schoolName)),
  );
};

function buildParentSession(activeStudent, children, school, subscribed_modules) {
  const parentUsername = normalizeParentUsername(
    activeStudent.parentCredentials?.username,
  );
  const childSummaries = children.map(toChildSummary).filter(Boolean);
  const name = `${activeStudent.firstName || ""} ${activeStudent.lastName || ""}`.trim();

  const tokenPayload = {
    role: "student_admin",
    loginAs: "parent",
    username: parentUsername,
    parent_username: parentUsername,
    school_id: activeStudent.schoolId,
    student_id: activeStudent._id,
    name,
    _id: activeStudent._id,
  };

  return {
    token: generateToken(tokenPayload),
    data: {
      role: "student_admin",
      loginAs: "parent",
      _id: activeStudent._id,
      student_id: activeStudent._id,
      name,
      username: parentUsername,
      parent_username: parentUsername,
      school_id: activeStudent.schoolId,
      school_name: school?.school_name || null,
      school_logo: school?.school_logo || null,
      firstTimeLogin: activeStudent.parentCredentials?.firstTimeLogin ?? false,
      subscribed_modules,
      photo_url: activeStudent.documents?.studentPhoto?.url || null,
      children: childSummaries,
      activeChildId: activeStudent._id,
      linkedSchools: linkedSchoolSummaries(childSummaries),
    },
  };
}

/* ================================================================== *
 * UNIFIED LOGIN
 * One endpoint: identifier (mobile/email) + password + loginRole.
 * Authenticates against the existing account collections; never creates
 * users or assigns roles.
 * ================================================================== */

const LOGIN_ROLE_PARENT = "PARENT";
const LOGIN_ROLE_STUDENT = "STUDENT";
const LOGIN_ROLE_ADMIN_STAFF = "ADMIN_STAFF";

const LOGIN_RATE_WINDOW_MS =
  Number(process.env.LOGIN_RATE_WINDOW_MS) || 10 * 60 * 1000;
const LOGIN_RATE_MAX_IDENTITY =
  Number(process.env.LOGIN_RATE_MAX_IDENTITY) || 8;
const LOGIN_RATE_MAX_IP = Number(process.env.LOGIN_RATE_MAX_IP) || 30;

const loginIpLimiter = createRateLimiter({
  windowMs: LOGIN_RATE_WINDOW_MS,
  max: LOGIN_RATE_MAX_IP,
});
const loginIdentityLimiter = createRateLimiter({
  windowMs: LOGIN_RATE_WINDOW_MS,
  max: LOGIN_RATE_MAX_IDENTITY,
});

const GENERIC_LOGIN_ERROR = "Invalid mobile/email or password.";
const ROLE_NOT_ASSIGNED_ERROR =
  "Selected role is not assigned to this account.";
const ACCOUNT_INACTIVE_ERROR = "Account inactive or suspended.";
const NO_SCHOOL_ACCESS_ERROR = "No active school access.";
const SCHOOL_SELECTION_MESSAGE = "Multiple schools available; select a school.";
const CHILD_SELECTION_MESSAGE = "Select a child to continue.";
const RATE_LIMIT_ERROR = "Too many login attempts. Please try again later.";

const ROLE_LABELS = {
  school_admin: "School Admin",
  teacher_admin: "Teacher",
  staff_admin: "Staff",
};

const normalizeLoginRole = (value) => {
  const v = String(value || "")
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, "_");
  if (v === LOGIN_ROLE_PARENT) return LOGIN_ROLE_PARENT;
  if (v === LOGIN_ROLE_STUDENT) return LOGIN_ROLE_STUDENT;
  if (
    ["ADMIN_STAFF", "ADMIN", "STAFF", "TEACHER", "SCHOOL_ADMIN"].includes(v)
  ) {
    return LOGIN_ROLE_ADMIN_STAFF;
  }
  return "";
};

const loginError = (res, status, message) =>
  res.status(status).json({ success: false, message });

const loginSuccess = (res, session, message) => {
  res.cookie?.("token", session.token, cookieOptions);
  return res.json({
    success: true,
    token: session.token,
    message,
    data: session.data,
  });
};

const loginSelection = (res, selection) =>
  res.json({
    success: true,
    requiresSchoolSelection: true,
    ...selection,
  });

const schoolIsActive = (school) => !school?.status || school.status === "Active";
const studentIsActive = (student) => student?.isActive !== false;

const emailExactRegex = (value) =>
  new RegExp(`^${escapeRegex(normalizeIdentityEmail(value))}$`, "i");

/**
 * Build $or conditions for an identifier across legacy field formats.
 */
const identityConditions = (
  identifier,
  type,
  { emailFields = [], mobileFields = [], usernameFields = [] } = {},
) => {
  const raw = String(identifier || "").trim();
  if (!raw) return [];
  const conditions = [];

  if (type === "email") {
    const rx = emailExactRegex(raw);
    emailFields.forEach((field) => conditions.push({ [field]: rx }));
    usernameFields.forEach((field) => conditions.push({ [field]: rx }));
    return conditions;
  }

  if (type === "mobile") {
    const variants = mobileLookupVariants(raw);
    const flexible = mobileFlexibleRegex(raw);
    [...mobileFields, ...usernameFields].forEach((field) => {
      conditions.push({ [field]: { $in: variants } });
      if (flexible) conditions.push({ [field]: flexible });
    });
    return conditions;
  }

  // Legacy username / student id / staff username.
  const lower = raw.toLowerCase();
  usernameFields.forEach((field) => conditions.push({ [field]: raw }));
  mobileFields.forEach((field) => conditions.push({ [field]: raw }));
  emailFields.forEach((field) => conditions.push({ [field]: lower }));
  return conditions;
};

const parentIdentityConditions = (identifier, type) =>
  identityConditions(identifier, type, {
    // Guardian email is informational (not a managed credential), so it is
    // not accepted as a parent login identity.
    emailFields: ["fatherEmail", "motherEmail"],
    mobileFields: ["fatherMobile", "motherMobile", "guardianMobile"],
    usernameFields: ["parentCredentials.username"],
  });

const studentIdentityConditions = (identifier, type) =>
  identityConditions(identifier, type, {
    usernameFields: ["studentCredentials.username"],
  });

const teacherIdentityConditions = (identifier, type) =>
  identityConditions(identifier, type, {
    emailFields: ["email"],
    mobileFields: ["phone"],
    usernameFields: ["username"],
  });

const staffIdentityConditions = (identifier, type) =>
  identityConditions(identifier, type, {
    emailFields: ["email"],
    mobileFields: ["phone"],
    usernameFields: ["username"],
  });

let dummyPasswordHashPromise = null;
const dummyPasswordHash = () =>
  (dummyPasswordHashPromise ||= bcrypt.hash("unified-login-timing-dummy", 10));

const passwordMatches = async (plain, hash) => {
  if (!hash) return false;
  try {
    return await bcrypt.compare(String(plain || ""), hash);
  } catch {
    return false;
  }
};

/** Spend the same bcrypt time when no account was found. */
const burnPasswordCheck = async (plain) => {
  await passwordMatches(plain, await dummyPasswordHash());
};

const matchFirstByHash = async (candidates, getHash, password) => {
  const seen = new Set();
  for (const candidate of candidates) {
    const hash = getHash(candidate);
    if (!hash || seen.has(hash)) continue;
    seen.add(hash);
    if (await passwordMatches(password, hash)) return candidate;
  }
  return null;
};

/** Only called after the selected role failed, to distinguish a 403. */
const passwordMatchesOtherRole = async ({
  identifier,
  type,
  password,
  selectedRole,
}) => {
  const hashes = [];

  if (selectedRole !== LOGIN_ROLE_PARENT) {
    const conditions = parentIdentityConditions(identifier, type);
    if (conditions.length) {
      const rows = await Student.find({ $or: conditions })
        .select("parentCredentials.password")
        .limit(25)
        .lean();
      rows.forEach((row) => hashes.push(row.parentCredentials?.password));
    }
  }

  if (selectedRole !== LOGIN_ROLE_STUDENT) {
    const conditions = studentIdentityConditions(identifier, type);
    if (conditions.length) {
      const rows = await Student.find({ $or: conditions })
        .select("studentCredentials.password")
        .limit(25)
        .lean();
      rows.forEach((row) => hashes.push(row.studentCredentials?.password));
    }
  }

  if (selectedRole !== LOGIN_ROLE_ADMIN_STAFF) {
    if (type === "email") {
      const schools = await School.find({
        admin_email: emailExactRegex(identifier),
      })
        .select("admin_password")
        .limit(25)
        .lean();
      schools.forEach((row) => hashes.push(row.admin_password));
    }
    const teacherConditions = teacherIdentityConditions(identifier, type);
    if (teacherConditions.length) {
      const rows = await Teacher.find({ $or: teacherConditions })
        .select("password")
        .limit(25)
        .lean();
      rows.forEach((row) => hashes.push(row.password));
    }
    const staffConditions = staffIdentityConditions(identifier, type);
    if (staffConditions.length) {
      const rows = await Staff.find({ $or: staffConditions })
        .select("password")
        .limit(25)
        .lean();
      rows.forEach((row) => hashes.push(row.password));
    }
  }

  const unique = [...new Set(hashes.filter(Boolean))].slice(0, 25);
  for (const hash of unique) {
    if (await passwordMatches(password, hash)) return true;
  }
  return false;
};

const issueStudentSession = (student, school) => {
  const name = `${student.firstName || ""} ${student.lastName || ""}`.trim();
  const token = generateToken({
    role: "student_admin",
    loginAs: "student",
    username: student.studentCredentials?.username,
    school_id: student.schoolId,
    student_id: student._id,
    name,
    _id: student._id,
  });
  return {
    token,
    data: {
      role: "student_admin",
      loginAs: "student",
      student_id: student._id,
      name,
      username: student.studentCredentials?.username,
      school_id: student.schoolId,
      school_name: school?.school_name || null,
      school_logo: school?.school_logo || null,
      firstTimeLogin: student.studentCredentials?.firstTimeLogin,
      subscribed_modules: school?.subscribed_modules || [],
      photo_url: student.documents?.studentPhoto?.url || null,
    },
  };
};

const issueSchoolAdminSession = async (school) => {
  const moduleCtx = {
    userEmail: school.admin_email,
    role: "school_admin",
  };
  const healedSchool = await ensureDefaultSchoolModules(
    school.toObject?.() || school,
    moduleCtx,
  );
  const subscribed_modules = resolveSubscribedModules(healedSchool, moduleCtx);

  const token = generateToken({
    role: "school_admin",
    email: school.admin_email,
    school_id: school._id,
    name: school.school_name,
    id: school._id,
  });
  return {
    token,
    data: {
      role: "school_admin",
      school_id: school._id,
      school_name: school.school_name,
      school_logo: school.school_logo || null,
      email: school.admin_email,
      name: school.school_name,
      subscribed_modules,
      firstTimeLogin: school.firstTimeLogin ?? false,
    },
  };
};

const issueTeacherSession = async (teacher) => {
  const school = await School.findById(teacher.schoolId).select(
    "subscribed_modules admin_email school_name school_logo",
  );

  const moduleCtx = { userEmail: teacher.email, role: "teacher_admin" };
  const healed = await ensureDefaultSchoolModules(
    school?.toObject?.() || school,
    moduleCtx,
  );
  const subscribed_modules = resolveSubscribedModules(healed, moduleCtx);

  let customRoleName = null;
  if (teacher.customRoleId) {
    const roleDoc = await SchoolStaffRole.findById(teacher.customRoleId)
      .select("name")
      .lean();
    customRoleName = roleDoc?.name || null;
  }

  const token = generateToken({
    role: "teacher_admin",
    email: teacher.email,
    school_id: teacher.schoolId,
    teacher_id: teacher._id,
    name: teacher.fullName,
    _id: teacher._id,
  });

  return {
    token,
    data: {
      role: "teacher_admin",
      teacher_id: teacher._id,
      name: teacher.fullName,
      email: teacher.email,
      school_id: teacher.schoolId,
      school_name: school?.school_name || null,
      school_logo: school?.school_logo || null,
      customRoleId: teacher.customRoleId || null,
      customRoleName,
      permissions: teacher.permissions || [],
      submodulePermissions: teacher.submodulePermissions || [],
      subscribed_modules,
      photo_url: teacher.photo?.url || null,
      firstTimeLogin: teacher.firstTimeLogin ?? false,
    },
  };
};

const issueStaffSession = async (staff) => {
  const school = await School.findById(staff.schoolId).select(
    "subscribed_modules school_name school_logo status",
  );
  const token = generateToken({
    role: "staff_admin",
    email: staff.email,
    school_id: staff.schoolId,
    staff_id: staff._id,
    name: staff.fullName,
    _id: staff._id,
  });
  return {
    token,
    data: {
      role: "staff_admin",
      staff_id: staff._id,
      name: staff.fullName,
      email: staff.email,
      school_id: staff.schoolId,
      school_name: school?.school_name || null,
      school_logo: school?.school_logo || null,
      staffRole: staff.staffRole,
      staffRoleCustom: staff.staffRoleCustom,
      customRoleId: staff.customRoleId || null,
      firstTimeLogin: staff.firstTimeLogin,
      permissions: staff.permissions,
      submodulePermissions: staff.submodulePermissions || [],
      subscribed_modules: school?.subscribed_modules || [],
      photo_url: staff.photo?.url || null,
    },
  };
};

async function verifyParentLogin({
  identifier,
  type,
  password,
  schoolId,
  childId,
}) {
  const conditions = parentIdentityConditions(identifier, type);
  const candidates = conditions.length
    ? await Student.find({ $or: conditions })
        .populate("classId", "name className")
        .populate("sectionId", "name sectionName")
        .select(
          "firstName lastName rollNo studentId classId sectionId documents.studentPhoto parentCredentials schoolId isActive",
        )
        .limit(40)
    : [];

  const matched = await matchFirstByHash(
    candidates,
    (c) => c.parentCredentials?.password,
    password,
  );
  if (!matched) {
    await burnPasswordCheck(password);
    return { ok: false, reason: "invalid" };
  }

  const parentUsername = normalizeParentUsername(
    matched.parentCredentials?.username,
  );
  let childrenRaw = parentUsername
    ? await findChildrenByParentUsernameAllSchools(parentUsername)
    : [];
  // Only group children that share the verified password hash. This keeps
  // unrelated families that happen to reuse a mobile number from being merged.
  const matchedHash = matched.parentCredentials?.password;
  childrenRaw = childrenRaw.filter(
    (c) =>
      String(c._id) === String(matched._id) ||
      (matchedHash && c.parentCredentials?.password === matchedHash),
  );
  if (!childrenRaw.some((c) => String(c._id) === String(matched._id))) {
    childrenRaw = [matched, ...childrenRaw];
  }

  const activeStudents = childrenRaw.filter(studentIsActive);
  if (!activeStudents.length) {
    return {
      ok: false,
      reason: matched.isActive === false ? "inactive" : "no_school",
    };
  }

  const schoolIds = [
    ...new Set(activeStudents.map((c) => String(c.schoolId || "")).filter(Boolean)),
  ];
  const schools = await School.find({ _id: { $in: schoolIds } })
    .select("school_name school_logo status subscribed_modules")
    .lean();
  const byId = new Map(
    schools.filter(schoolIsActive).map((s) => [String(s._id), s]),
  );
  const children = activeStudents.filter((c) => byId.has(String(c.schoolId)));
  if (!children.length) return { ok: false, reason: "no_school" };

  const groups = new Map();
  for (const child of children) {
    const sid = String(child.schoolId);
    if (!groups.has(sid)) groups.set(sid, []);
    groups.get(sid).push(child);
  }

  const wantedSchool =
    schoolId && groups.has(String(schoolId)) ? String(schoolId) : "";
  if (schoolId && !wantedSchool) return { ok: false, reason: "no_school" };

  if (!wantedSchool && groups.size > 1) {
    return {
      ok: false,
      selection: {
        selectionType: "school",
        loginRole: LOGIN_ROLE_PARENT,
        message: SCHOOL_SELECTION_MESSAGE,
        schools: [...groups.entries()].map(([id, kids]) => {
          const school = byId.get(id);
          return {
            schoolId: id,
            schoolName: school?.school_name || "School",
            schoolLogo: school?.school_logo || null,
            childCount: kids.length,
            children: kids.map(toChildSummary).filter(Boolean),
          };
        }),
      },
    };
  }

  const chosenSchoolId = wantedSchool || [...groups.keys()][0];
  const kids = groups.get(chosenSchoolId) || [];
  let active = null;

  if (childId) {
    active = kids.find((k) => String(k._id) === String(childId)) || null;
    if (!active) return { ok: false, reason: "no_school" };
  } else if (kids.length > 1) {
    return {
      ok: false,
      selection: {
        selectionType: "child",
        loginRole: LOGIN_ROLE_PARENT,
        schoolId: chosenSchoolId,
        schoolName: byId.get(chosenSchoolId)?.school_name || "School",
        message: CHILD_SELECTION_MESSAGE,
        children: kids.map(toChildSummary).filter(Boolean),
      },
    };
  } else {
    active = kids[0];
  }

  const school = byId.get(chosenSchoolId);
  const namedChildren = children.map((c) => ({
    ...c,
    schoolName: byId.get(String(c.schoolId))?.school_name || "",
  }));
  const activeNamed =
    namedChildren.find((c) => String(c._id) === String(active._id)) || active;
  const session = buildParentSession(
    activeNamed,
    namedChildren,
    school,
    school?.subscribed_modules || [],
  );
  return { ok: true, session };
}

async function verifyStudentLogin({ identifier, type, password, schoolId }) {
  const conditions = studentIdentityConditions(identifier, type);
  const candidates = conditions.length
    ? await Student.find({ $or: conditions })
        .populate("classId", "name className")
        .populate("sectionId", "name sectionName")
        .select(
          "firstName lastName classId sectionId documents.studentPhoto studentCredentials schoolId isActive",
        )
        .limit(40)
    : [];

  const matched = await matchFirstByHash(
    candidates,
    (c) => c.studentCredentials?.password,
    password,
  );
  if (!matched) {
    await burnPasswordCheck(password);
    return { ok: false, reason: "invalid" };
  }
  if (!studentIsActive(matched)) return { ok: false, reason: "inactive" };

  const verifiedHash = matched.studentCredentials.password;
  const verified = candidates.filter(
    (c) =>
      c.studentCredentials?.password === verifiedHash && studentIsActive(c),
  );
  const schoolIds = [
    ...new Set(verified.map((s) => String(s.schoolId || "")).filter(Boolean)),
  ];
  const schools = await School.find({ _id: { $in: schoolIds } })
    .select("school_name school_logo status subscribed_modules")
    .lean();
  const byId = new Map(
    schools.filter(schoolIsActive).map((s) => [String(s._id), s]),
  );
  const active = verified.filter((s) => byId.has(String(s.schoolId)));
  if (!active.length) return { ok: false, reason: "no_school" };

  const bySchool = new Map();
  for (const s of active) {
    const sid = String(s.schoolId);
    if (!bySchool.has(sid)) bySchool.set(sid, s);
  }

  if (schoolId) {
    const chosen = bySchool.get(String(schoolId));
    if (!chosen) return { ok: false, reason: "no_school" };
    return {
      ok: true,
      session: issueStudentSession(chosen, byId.get(String(schoolId))),
    };
  }

  if (bySchool.size > 1) {
    return {
      ok: false,
      selection: {
        selectionType: "school",
        loginRole: LOGIN_ROLE_STUDENT,
        message: SCHOOL_SELECTION_MESSAGE,
        schools: [...bySchool.keys()].map((id) => ({
          schoolId: id,
          schoolName: byId.get(id)?.school_name || "School",
          schoolLogo: byId.get(id)?.school_logo || null,
        })),
      },
    };
  }

  const only = [...bySchool.values()][0];
  return {
    ok: true,
    session: issueStudentSession(only, byId.get(String(only.schoolId))),
  };
}

async function verifyAdminStaffLogin({
  identifier,
  type,
  password,
  schoolId,
  workspaceRole,
}) {
  const normalizedEmail =
    type === "email" ? normalizeIdentityEmail(identifier) : "";
  const superEmail = normalizeIdentityEmail(process.env.SUPER_ADMIN_EMAIL);
  if (normalizedEmail && superEmail && normalizedEmail === superEmail) {
    const envMatches =
      password === process.env.SUPER_ADMIN_PASSWORD;
    const superDoc = envMatches ? null : await ensureSuperAdminParticipant();
    if (envMatches || (superDoc?.passwordHash && (await bcrypt.compare(password, superDoc.passwordHash)))) {
      const token = generateToken({
        role: "super_admin",
        email: process.env.SUPER_ADMIN_EMAIL,
      });
      return {
        ok: true,
        session: {
          token,
          data: {
            role: "super_admin",
            email: process.env.SUPER_ADMIN_EMAIL,
            name: superDoc?.name || "Super Admin",
          },
        },
      };
    }
  }

  const matches = [];
  let sawInactiveAccount = false;
  let sawNoSchool = false;

  if (type === "email") {
    const schools = await School.find({
      admin_email: emailExactRegex(identifier),
    })
      .select(
        "school_name school_logo status admin_email admin_password subscribed_modules firstTimeLogin",
      )
      .limit(25);
    for (const school of schools) {
      if (!(await passwordMatches(password, school.admin_password))) continue;
      if (!schoolIsActive(school)) {
        sawNoSchool = true;
        continue;
      }
      matches.push({
        role: "school_admin",
        schoolId: String(school._id),
        schoolName: school.school_name,
        schoolLogo: school.school_logo || null,
        record: school,
      });
    }
  }

  const teacherConditions = teacherIdentityConditions(identifier, type);
  if (teacherConditions.length) {
    const teachers = await Teacher.find({ $or: teacherConditions })
      .select(
        "fullName email phone username password schoolId status customRoleId permissions submodulePermissions photo firstTimeLogin",
      )
      .limit(25);
    for (const teacher of teachers) {
      if (!(await passwordMatches(password, teacher.password))) continue;
      if (teacher.status === "Inactive") {
        sawInactiveAccount = true;
        continue;
      }
      const school = await School.findById(teacher.schoolId)
        .select("school_name school_logo status subscribed_modules")
        .lean();
      if (!school || !schoolIsActive(school)) {
        sawNoSchool = true;
        continue;
      }
      matches.push({
        role: "teacher_admin",
        schoolId: String(teacher.schoolId),
        schoolName: school.school_name,
        schoolLogo: school.school_logo || null,
        record: teacher,
      });
    }
  }

  const staffConditions = staffIdentityConditions(identifier, type);
  if (staffConditions.length) {
    const staffList = await Staff.find({ $or: staffConditions })
      .select(
        "fullName email phone username password schoolId status staffRole staffRoleCustom customRoleId permissions submodulePermissions photo firstTimeLogin",
      )
      .limit(25);
    for (const staffMember of staffList) {
      if (!(await passwordMatches(password, staffMember.password))) continue;
      if (staffMember.status === "Inactive") {
        sawInactiveAccount = true;
        continue;
      }
      const school = await School.findById(staffMember.schoolId)
        .select("school_name school_logo status subscribed_modules")
        .lean();
      if (!school || !schoolIsActive(school)) {
        sawNoSchool = true;
        continue;
      }
      matches.push({
        role: "staff_admin",
        schoolId: String(staffMember.schoolId),
        schoolName: school.school_name,
        schoolLogo: school.school_logo || null,
        record: staffMember,
      });
    }
  }

  if (!matches.length) {
    if (sawInactiveAccount) return { ok: false, reason: "inactive" };
    if (sawNoSchool) return { ok: false, reason: "no_school" };
    await burnPasswordCheck(password);
    return { ok: false, reason: "invalid" };
  }

  const unique = new Map();
  for (const m of matches) unique.set(`${m.schoolId}:${m.role}`, m);
  let list = [...unique.values()];

  if (schoolId) {
    list = list.filter((m) => m.schoolId === String(schoolId));
    if (!list.length) return { ok: false, reason: "no_school" };
  }
  if (workspaceRole) {
    list = list.filter((m) => m.role === String(workspaceRole));
    if (!list.length) return { ok: false, reason: "no_school" };
  }

  if (list.length > 1) {
    return {
      ok: false,
      selection: {
        selectionType: "school",
        loginRole: LOGIN_ROLE_ADMIN_STAFF,
        message: SCHOOL_SELECTION_MESSAGE,
        schools: list.map((m) => ({
          schoolId: m.schoolId,
          schoolName: m.schoolName,
          schoolLogo: m.schoolLogo,
          workspaceRole: m.role,
          roleLabel: ROLE_LABELS[m.role] || m.role,
        })),
      },
    };
  }

  const chosen = list[0];
  if (chosen.role === "school_admin") {
    return { ok: true, session: await issueSchoolAdminSession(chosen.record) };
  }
  if (chosen.role === "teacher_admin") {
    return { ok: true, session: await issueTeacherSession(chosen.record) };
  }
  return { ok: true, session: await issueStaffSession(chosen.record) };
}

async function unifiedLogin(req, res) {
  try {
    const identifier = String(req.body?.identifier || "").trim();
    const password = String(req.body?.password || "");
    const loginRole = normalizeLoginRole(req.body?.loginRole);
    const schoolId = req.body?.schoolId ? String(req.body.schoolId) : "";
    const childId = req.body?.childId ? String(req.body.childId) : "";
    const workspaceRole = req.body?.workspaceRole
      ? String(req.body.workspaceRole)
      : "";

    if (!loginRole) {
      return loginError(
        res,
        400,
        "Select a login role: Parent, Student or Admin/Staff.",
      );
    }
    if (!identifier) {
      return loginError(
        res,
        400,
        "Enter your registered mobile number or email address.",
      );
    }
    if (!password) return loginError(res, 400, "Enter your password.");

    const ip = String(
      req.ip ||
        req.socket?.remoteAddress ||
        req.headers?.["x-forwarded-for"] ||
        "unknown",
    );
    const ipKey = `ip:${hashKey(ip)}`;
    const identityKey = `id:${hashKey(identifier.toLowerCase())}`;
    const ipState = loginIpLimiter.hit(ipKey);
    const identityState = loginIdentityLimiter.hit(identityKey);
    const limited = ipState.limited ? ipState : identityState.limited;
    if (limited) {
      res.setHeader?.("Retry-After", String(limited.retryAfterSec || 60));
      return loginError(res, 429, RATE_LIMIT_ERROR);
    }

    const type = detectIdentifierType(identifier);
    let outcome;
    if (loginRole === LOGIN_ROLE_PARENT) {
      outcome = await verifyParentLogin({
        identifier,
        type,
        password,
        schoolId,
        childId,
      });
    } else if (loginRole === LOGIN_ROLE_STUDENT) {
      outcome = await verifyStudentLogin({
        identifier,
        type,
        password,
        schoolId,
      });
    } else {
      outcome = await verifyAdminStaffLogin({
        identifier,
        type,
        password,
        schoolId,
        workspaceRole,
      });
    }

    if (outcome.ok || outcome.selection) {
      // The password was verified; multi-step workspace selection must not
      // consume the failed-attempt budget.
      loginIdentityLimiter.reset(identityKey);
    }
    if (outcome.ok) {
      return loginSuccess(res, outcome.session, "Login successful");
    }
    if (outcome.selection) return loginSelection(res, outcome.selection);
    if (outcome.reason === "inactive") {
      return loginError(res, 403, ACCOUNT_INACTIVE_ERROR);
    }
    if (outcome.reason === "no_school") {
      return loginError(res, 403, NO_SCHOOL_ACCESS_ERROR);
    }

    const otherRole = await passwordMatchesOtherRole({
      identifier,
      type,
      password,
      selectedRole: loginRole,
    });
    if (otherRole) return loginError(res, 403, ROLE_NOT_ASSIGNED_ERROR);
    return loginError(res, 401, GENERIC_LOGIN_ERROR);
  } catch (err) {
    // Never log identifiers, passwords, hashes or tokens.
    console.error("[unifiedLogin] failed:", err?.name || "Error");
    return loginError(
      res,
      500,
      "Unable to sign in right now. Please try again.",
    );
  }
}

export const loginUser = async (req, res) => {
  if (req.body?.loginRole || req.body?.identifier) {
    return unifiedLogin(req, res);
  }
  try {
    const { email, password } = req.body;
    const loginEmail = email?.trim().toLowerCase();
    const loginUsername = email?.trim();
    const portal = String(req.body?.portal || req.body?.loginAs || "")
      .trim()
      .toLowerCase();
    // staff/other portal must not accept parent/student credentials
    const staffPortal =
      portal === "staff" ||
      portal === "other" ||
      portal === "admin" ||
      portal === "teacher";
    const parentPortal = portal === "parent";
    const studentPortal = portal === "student";

    const normalizeQuery = (value) => {
      if (!value) return null;
      const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return new RegExp(`^${escaped}$`, "i");
    };

    const emailQuery = normalizeQuery(loginEmail);

    /* ---------- SUPER ADMIN ---------- */
    if (
      !parentPortal &&
      !studentPortal &&
      loginEmail === process.env.SUPER_ADMIN_EMAIL?.toLowerCase()
    ) {
      let passwordOk = password === process.env.SUPER_ADMIN_PASSWORD;
      let superDoc = null;
      if (!passwordOk) {
        superDoc = await ensureSuperAdminParticipant();
        passwordOk = Boolean(
          superDoc?.passwordHash &&
            (await bcrypt.compare(password, superDoc.passwordHash)),
        );
      }
      if (passwordOk) {
        const token = generateToken({ role: "super_admin", email });
        res.cookie("token", token, cookieOptions);
        return res.json({
          success: true,
          token,
          message: "Super Admin login successful",
          data: {
            role: "super_admin",
            email: process.env.SUPER_ADMIN_EMAIL,
            name: superDoc?.name || "Super Admin",
          },
        });
      }
    }

    /* ---------- TEACHER ADMIN ---------- */
    if (!parentPortal && !studentPortal) {
      const phoneQuery = normalizeParentUsername(loginUsername);
      const teacher = await Teacher.findOne({
        $or: [
          emailQuery ? { email: emailQuery } : null,
          { username: loginUsername },
          phoneQuery ? { phone: phoneQuery } : null,
        ].filter(Boolean),
      });

      if (teacher && (await bcrypt.compare(password, teacher.password))) {
        const school = await School.findById(teacher.schoolId).select(
          "subscribed_modules admin_email school_name school_logo",
        );

        const moduleCtx = {
          userEmail: teacher.email,
          role: "teacher_admin",
        };
        const healed = await ensureDefaultSchoolModules(
          school?.toObject?.() || school,
          moduleCtx,
        );
        const subscribed_modules = resolveSubscribedModules(healed, moduleCtx);

        let customRoleName = null;
        if (teacher.customRoleId) {
          const roleDoc = await SchoolStaffRole.findById(teacher.customRoleId)
            .select("name")
            .lean();
          customRoleName = roleDoc?.name || null;
        }

        const token = generateToken({
          role: "teacher_admin",
          email: teacher.email,
          school_id: teacher.schoolId,
          teacher_id: teacher._id,
          name: teacher.fullName,
          _id: teacher._id,
        });
        res.cookie("token", token, cookieOptions);
        return res.json({
          success: true,
          token,
          message: "Teacher login successful",
          data: {
            role: "teacher_admin",
            teacher_id: teacher._id,
            name: teacher.fullName,
            email: teacher.email,
            school_id: teacher.schoolId,
            school_name: school?.school_name || null,
            school_logo: school?.school_logo || null,
            customRoleId: teacher.customRoleId || null,
            customRoleName,
            permissions: teacher.permissions || [],
            submodulePermissions: teacher.submodulePermissions || [],
            subscribed_modules,
            photo_url: teacher.photo?.url || null,
            firstTimeLogin: teacher.firstTimeLogin ?? false,
          },
        });
      }
    }

    /* ---------- STUDENT / PARENT ADMIN ---------- */
    // Staff/Admin portal must never accept parent or student credentials
    if (!staffPortal) {
      const studentByStudentCreds =
        !parentPortal
          ? await Student.findOne({
              "studentCredentials.username": loginUsername,
            })
          : null;

      // ── STUDENT LOGIN ──
      if (studentByStudentCreds) {
        const passwordMatch = await bcrypt.compare(
          password,
          studentByStudentCreds.studentCredentials.password,
        );

        if (passwordMatch) {
          const school = await School.findById(
            studentByStudentCreds.schoolId,
          ).select("subscribed_modules school_name school_logo");
          const subscribed_modules = school?.subscribed_modules || [];

          const token = generateToken({
            role: "student_admin",
            loginAs: "student",
            username: studentByStudentCreds.studentCredentials.username,
            school_id: studentByStudentCreds.schoolId,
            student_id: studentByStudentCreds._id,
            name: `${studentByStudentCreds.firstName} ${studentByStudentCreds.lastName}`,
            _id: studentByStudentCreds._id,
          });

          res.cookie("token", token, cookieOptions);
          return res.json({
            success: true,
            token,
            message: "Student login successful",
            data: {
              role: "student_admin",
              loginAs: "student",
              student_id: studentByStudentCreds._id,
              name: `${studentByStudentCreds.firstName} ${studentByStudentCreds.lastName}`,
              username: studentByStudentCreds.studentCredentials.username,
              school_id: studentByStudentCreds.schoolId,
              school_name: school?.school_name || null,
              school_logo: school?.school_logo || null,
              firstTimeLogin:
                studentByStudentCreds.studentCredentials.firstTimeLogin,
              subscribed_modules,
              photo_url:
                studentByStudentCreds.documents?.studentPhoto?.url || null,
            },
          });
        }
      }

      // ── PARENT LOGIN (supports multiple children sharing father mobile) ──
      if (!studentPortal) {
        const parentUsername = normalizeParentUsername(loginUsername);
        const requestedSchoolId = req.body?.schoolId
          ? String(req.body.schoolId).trim()
          : "";

        const parentQuery = {
          "parentCredentials.username": parentUsername,
        };
        if (
          requestedSchoolId &&
          mongoose.Types.ObjectId.isValid(requestedSchoolId)
        ) {
          parentQuery.schoolId = requestedSchoolId;
        }

        const parentCandidates = parentUsername
          ? await Student.find(parentQuery)
              .populate("classId", "name className")
              .populate("sectionId", "name sectionName")
              .select(
                "firstName lastName rollNo studentId classId sectionId schoolId documents.studentPhoto parentCredentials",
              )
          : [];

        let matchedParentStudent = null;
        for (const candidate of parentCandidates) {
          const hash = candidate.parentCredentials?.password;
          if (!hash) continue;
          if (await bcrypt.compare(password, hash)) {
            matchedParentStudent = candidate;
            break;
          }
        }

        if (matchedParentStudent) {
          const childrenRaw = await findChildrenByParentUsernameAllSchools(
            parentUsername,
          );
          const children = await withSchoolNames(childrenRaw);
          // Prefer matched student as active; fall back to first sibling
          const active =
            children.find(
              (c) => String(c._id) === String(matchedParentStudent._id),
            ) ||
            children[0] ||
            matchedParentStudent;

          const school = await School.findById(active.schoolId).select(
            "subscribed_modules school_name school_logo",
          );
          const subscribed_modules = school?.subscribed_modules || [];
          const session = buildParentSession(
            active,
            children.length ? children : [active],
            school,
            subscribed_modules,
          );

          res.cookie("token", session.token, cookieOptions);
          return res.json({
            success: true,
            token: session.token,
            message: "Parent login successful",
            data: session.data,
          });
        }
      }
    }

    if (parentPortal || studentPortal) {
      return res.status(401).json({
        success: false,
        message: "Invalid credentials",
      });
    }

    /* ------------------------ staff admin login ------------------- */
    const staff = await Staff.findOne({
      $or: [
        emailQuery ? { email: emailQuery } : null,
        { username: loginUsername },
      ].filter(Boolean),
    });

    if (staff && (await bcrypt.compare(password, staff.password))) {
      // check staff is active
      if (staff.status === "Inactive") {
        return res.status(403).json({
          success: false,
          message:
            "Your account is inactive. Contact your school administrator.",
        });
      }

      // fetch school modules — for sidebar disable logic
      const staffSchool = await School.findById(staff.schoolId).select(
        "subscribed_modules school_name school_logo",
      );

      const subscribed_modules = staffSchool?.subscribed_modules || [];

      const token = generateToken({
        role: "staff_admin",
        email: staff.email,
        school_id: staff.schoolId,
        staff_id: staff._id,
        name: staff.fullName,
        _id: staff._id,
      });

      res.cookie("token", token, cookieOptions);
      return res.json({
        success: true,
        token,
        message: "Staff login successful",
        data: {
          role: "staff_admin",
          staff_id: staff._id,
          name: staff.fullName,
          email: staff.email,
          school_id: staff.schoolId,
          school_name: staffSchool?.school_name || null,
          school_logo: staffSchool?.school_logo || null,
          staffRole: staff.staffRole,
          staffRoleCustom: staff.staffRoleCustom,
          customRoleId: staff.customRoleId || null,
          firstTimeLogin: staff.firstTimeLogin,
          permissions: staff.permissions, // ← staff personal module access
          submodulePermissions: staff.submodulePermissions || [],
          subscribed_modules, // ← school level modules for sidebar
          photo_url: staff.photo?.url || null,
        },
      });
    }

    /* ---------- SCHOOL ADMIN ---------- */
    const school = await School.findOne({
      admin_email: emailQuery,
    });

    if (!school || !(await bcrypt.compare(password, school.admin_password))) {
      return res.status(401).json({
        success: false,
        message: "Invalid credentials",
      });
    }

    const moduleCtx = {
      userEmail: school.admin_email,
      role: "school_admin",
    };
    const healedSchool = await ensureDefaultSchoolModules(
      school.toObject?.() || school,
      moduleCtx,
    );
    const subscribed_modules = resolveSubscribedModules(healedSchool, moduleCtx);

    const token = generateToken({
      role: "school_admin",
      email: school.admin_email,
      school_id: school._id,
      name: school.school_name,
      id: school._id,
    });
    res.cookie("token", token, cookieOptions);
    return res.json({
      success: true,
      token,
      message: "School Admin login successful",
      data: {
        role: "school_admin",
        school_id: school._id,
        school_name: school.school_name,
        school_logo: school.school_logo || null,
        email: school.admin_email,
        name: school.school_name,
        subscribed_modules,
        firstTimeLogin: school.firstTimeLogin ?? false,
      },
    });
  } catch (error) {
    console.error("Login error:", error);
    res.status(500).json({ success: false, message: "Server error" });
  }
};

export const changePassWord = async (req, res) => {
  try {
    const { newPassword } = req.body;
    if (!newPassword || String(newPassword).length < 4) {
      return res.status(400).json({ message: "Password too short" });
    }
    const hashed = await bcrypt.hash(newPassword, 10);
    const role = req.user.role;
    const loginAs = req.user.loginAs;
    const studentId = req.user.student_id || req.user._id;

    if (role === "student_admin" && loginAs === "student") {
      await Student.findByIdAndUpdate(studentId, {
        "studentCredentials.password": hashed,
        "studentCredentials.temp_password": newPassword,
        "studentCredentials.firstTimeLogin": false,
      });
    } else if (role === "student_admin" && loginAs === "parent") {
      const parentUsername = normalizeParentUsername(
        req.user.parent_username || req.user.username,
      );
      const schoolId = req.user.school_id;
      if (parentUsername && schoolId) {
        await Student.updateMany(
          {
            schoolId,
            "parentCredentials.username": parentUsername,
          },
          {
            $set: {
              "parentCredentials.password": hashed,
              "parentCredentials.temp_password": newPassword,
              "parentCredentials.firstTimeLogin": false,
            },
          },
        );
      } else {
        await Student.findByIdAndUpdate(studentId, {
          "parentCredentials.password": hashed,
          "parentCredentials.temp_password": newPassword,
          "parentCredentials.firstTimeLogin": false,
        });
      }
    } else if (role === "teacher_admin") {
      await Teacher.findByIdAndUpdate(req.user.teacher_id || req.user._id, {
        password: hashed,
        temp_password: newPassword,
        firstTimeLogin: false,
      });
    } else if (role === "staff_admin") {
      await Staff.findByIdAndUpdate(req.user.staff_id || req.user._id, {
        password: hashed,
        temp_password: newPassword,
        firstTimeLogin: false,
      });
    } else if (role === "school_admin") {
      await School.findByIdAndUpdate(req.user.school_id || req.user.id, {
        admin_password: hashed,
        temp_password: newPassword,
        firstTimeLogin: false,
      });
    } else if (role === "super_admin") {
      await ensureSuperAdminParticipant();
      await SuperAdmin.updateOne(
        { _id: SUPER_ADMIN_PARTICIPANT_ID },
        { $set: { passwordHash: hashed } },
      );
    } else {
      return res.status(403).json({ message: "Password change not supported for this role" });
    }

    res.json({ message: "Password updated successfully" });
  } catch (err) {
    console.error("changePassWord error:", err);
    res.status(500).json({ message: "Server error" });
  }
};

/** POST /auth/dismiss-password-prompt — skip optional first-login change */
export const dismissPasswordPrompt = async (req, res) => {
  try {
    const role = req.user.role;
    const loginAs = req.user.loginAs;
    const studentId = req.user.student_id || req.user._id;

    if (role === "student_admin" && loginAs === "student") {
      await Student.findByIdAndUpdate(studentId, {
        "studentCredentials.firstTimeLogin": false,
      });
    } else if (role === "student_admin" && loginAs === "parent") {
      const parentUsername = normalizeParentUsername(
        req.user.parent_username || req.user.username,
      );
      const schoolId = req.user.school_id;
      if (parentUsername && schoolId) {
        await Student.updateMany(
          {
            schoolId,
            "parentCredentials.username": parentUsername,
          },
          { $set: { "parentCredentials.firstTimeLogin": false } },
        );
      } else {
        await Student.findByIdAndUpdate(studentId, {
          "parentCredentials.firstTimeLogin": false,
        });
      }
    } else if (role === "teacher_admin") {
      await Teacher.findByIdAndUpdate(req.user.teacher_id || req.user._id, {
        firstTimeLogin: false,
      });
    } else if (role === "staff_admin") {
      await Staff.findByIdAndUpdate(req.user.staff_id || req.user._id, {
        firstTimeLogin: false,
      });
    } else if (role === "school_admin") {
      await School.findByIdAndUpdate(req.user.school_id || req.user.id, {
        firstTimeLogin: false,
      });
    } else {
      return res.status(403).json({
        success: false,
        message: "Not available for this role",
      });
    }

    return res.json({
      success: true,
      message: "Password prompt dismissed",
      firstTimeLogin: false,
    });
  } catch (err) {
    console.error("dismissPasswordPrompt error:", err);
    return res.status(500).json({ success: false, message: "Server error" });
  }
};

/**
 * POST /auth/parent/student-password
 * Parent sets/resets the active (or specified) child's student login password.
 */
export const updateStudentPasswordByAdmin = async (req, res) => {
  try {
    if (req.user?.role !== "school_admin") {
      return res.status(403).json({ success: false, message: "School admin only" });
    }
    const { newPassword, studentId: bodyStudentId } = req.body || {};
    if (!newPassword || String(newPassword).length < 4) {
      return res.status(400).json({ success: false, message: "Password too short" });
    }
    const schoolId = req.user.school_id;
    const targetId = bodyStudentId || req.user.student_id;
    if (!targetId) {
      return res.status(400).json({ success: false, message: "studentId is required" });
    }
    const student = await Student.findOne({ _id: targetId, schoolId });
    if (!student) {
      return res.status(404).json({ success: false, message: "Student not found" });
    }
    const hashed = await bcrypt.hash(String(newPassword), 10);
    const updated = await Student.findByIdAndUpdate(
      student._id,
      {
        $set: {
          "studentCredentials.password": hashed,
          "studentCredentials.temp_password": String(newPassword),
          "studentCredentials.firstTimeLogin": false,
        },
      },
      { new: true },
    ).select("studentCredentials.username firstName lastName studentId");
    return res.json({
      success: true,
      message: "Student password updated",
      data: {
        studentId: updated?.studentId,
        username: updated?.studentCredentials?.username,
        name: `${updated?.firstName || ""} ${updated?.lastName || ""}`.trim(),
      },
    });
  } catch (err) {
    console.error("updateStudentPasswordByAdmin error:", err);
    return res.status(500).json({ success: false, message: "Server error" });
  }
};

export const updateStudentPasswordByParent = async (req, res) => {
  try {
    if (req.user?.role !== "student_admin" || req.user?.loginAs !== "parent") {
      return res.status(403).json({ success: false, message: "Parents only" });
    }

    const { newPassword, studentId: bodyStudentId } = req.body || {};
    if (!newPassword || String(newPassword).length < 4) {
      return res.status(400).json({
        success: false,
        message: "Password too short",
      });
    }

    const parentUsername = normalizeParentUsername(
      req.user.parent_username || req.user.username,
    );
    const children = await findChildrenByParentUsername(
      parentUsername,
      req.user.school_id,
    );
    const targetId = bodyStudentId || req.user.student_id;
    const child = children.find((c) => String(c._id) === String(targetId));
    if (!child) {
      return res.status(403).json({
        success: false,
        message: "That student is not linked to this parent account",
      });
    }

    const hashed = await bcrypt.hash(String(newPassword), 10);
    const updated = await Student.findByIdAndUpdate(
      child._id,
      {
        $set: {
          "studentCredentials.password": hashed,
          "studentCredentials.temp_password": String(newPassword),
          "studentCredentials.firstTimeLogin": false,
        },
      },
      { new: true },
    ).select("studentCredentials.username firstName lastName studentId");

    return res.json({
      success: true,
      message: "Student password updated",
      data: {
        studentId: updated?.studentId,
        username: updated?.studentCredentials?.username,
        name: `${updated?.firstName || ""} ${updated?.lastName || ""}`.trim(),
      },
    });
  } catch (err) {
    console.error("updateStudentPasswordByParent error:", err);
    return res.status(500).json({ success: false, message: "Server error" });
  }
};

/**
 * POST /auth/parent/lookup { mobile }
 * Public: resolve school branding for a parent mobile before password entry.
 */
export const lookupParentSchools = async (req, res) => {
  try {
    const mobile = normalizeParentUsername(
      req.body?.mobile || req.body?.email || req.body?.username,
    );

    if (!mobile) {
      return res.status(400).json({
        success: false,
        message: "Mobile number is required",
      });
    }

    const students = await Student.find({
      "parentCredentials.username": mobile,
    })
      .select("schoolId")
      .lean();

    if (!students.length) {
      return res.status(404).json({
        success: false,
        message: "No parent account found for this mobile",
      });
    }

    const counts = new Map();
    for (const row of students) {
      const id = String(row.schoolId || "");
      if (!id) continue;
      counts.set(id, (counts.get(id) || 0) + 1);
    }

    const schoolIds = [...counts.keys()];
    const schools = await School.find({ _id: { $in: schoolIds } })
      .select("school_name school_logo status")
      .lean();

    const byId = new Map(schools.map((s) => [String(s._id), s]));
    const payload = schoolIds
      .map((id) => {
        const school = byId.get(id);
        if (!school) return null;
        if (school.status && school.status !== "Active") return null;
        return {
          schoolId: id,
          school_name: school.school_name || "School",
          school_logo: school.school_logo || null,
          childCount: counts.get(id) || 0,
        };
      })
      .filter(Boolean)
      .sort((a, b) =>
        String(a.school_name).localeCompare(String(b.school_name)),
      );

    if (!payload.length) {
      return res.status(404).json({
        success: false,
        message: "No parent account found for this mobile",
      });
    }

    return res.json({
      success: true,
      mobile,
      schools: payload,
    });
  } catch (err) {
    console.error("lookupParentSchools error:", err);
    return res.status(500).json({ success: false, message: "Server error" });
  }
};

/** GET /auth/parent/children — list siblings for logged-in parent */
export const getParentChildren = async (req, res) => {
  try {
    if (req.user?.role !== "student_admin" || req.user?.loginAs !== "parent") {
      return res.status(403).json({ success: false, message: "Parents only" });
    }
    const parentUsername = normalizeParentUsername(
      req.user.parent_username || req.user.username,
    );
    const childrenRaw = await findChildrenByParentUsernameAllSchools(
      parentUsername,
    );
    const children = await withSchoolNames(childrenRaw);
    return res.json({
      success: true,
      activeChildId: req.user.student_id,
      children: children.map(toChildSummary),
    });
  } catch (err) {
    console.error("getParentChildren error:", err);
    return res.status(500).json({ success: false, message: "Server error" });
  }
};

/** POST /auth/parent/switch-child { studentId } */
export const switchParentChild = async (req, res) => {
  try {
    if (req.user?.role !== "student_admin" || req.user?.loginAs !== "parent") {
      return res.status(403).json({ success: false, message: "Parents only" });
    }

    const studentId = req.body?.studentId;
    if (!studentId || !mongoose.Types.ObjectId.isValid(studentId)) {
      return res.status(400).json({ success: false, message: "Invalid studentId" });
    }

    const parentUsername = normalizeParentUsername(
      req.user.parent_username || req.user.username,
    );
    const childrenRaw = await findChildrenByParentUsernameAllSchools(
      parentUsername,
    );
    const children = await withSchoolNames(childrenRaw);
    const active = children.find((c) => String(c._id) === String(studentId));
    if (!active) {
      return res.status(403).json({
        success: false,
        message: "That student is not linked to this parent account",
      });
    }

    const school = await School.findById(active.schoolId).select(
      "subscribed_modules school_name school_logo",
    );
    const subscribed_modules = school?.subscribed_modules || [];
    const session = buildParentSession(active, children, school, subscribed_modules);

    res.cookie("token", session.token, cookieOptions);
    return res.json({
      success: true,
      token: session.token,
      message: "Active child updated",
      data: session.data,
    });
  } catch (err) {
    console.error("switchParentChild error:", err);
    return res.status(500).json({ success: false, message: "Server error" });
  }
};