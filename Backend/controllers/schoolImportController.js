import bcrypt from "bcryptjs";
import crypto from "crypto";
import School from "../models/school.js";
import Teacher from "../models/teacher.js";
import Staff from "../models/staff.js";
import Student from "../models/student.js";
import Subject from "../models/subject.js";
import Class from "../models/class.js";
import Section from "../models/section.js";
import { Bus } from "../models/transport/vehicle.js";
import { notifyCredentialsAsync } from "../services/credentials/notifyCredentials.js";
import { assertEmailAvailable, emailFieldError } from "../utils/emailValidation.js";

/* Default passwords â€” stored as temp_password so they can be shown back
   to the super admin after import (same pattern as the seed scripts). */
const DEFAULT_TEACHER_PASSWORD =
  process.env.DEFAULT_TEACHER_PASSWORD || "School@123";
const DEFAULT_STAFF_PASSWORD =
  process.env.DEFAULT_STAFF_PASSWORD || "School@123";
const DEFAULT_PARENT_PASSWORD =
  process.env.DEFAULT_PARENT_PASSWORD || "Parent@1234";

/* Helpers ---------------------------------------------------------------- */
const str = (v) => {
  if (v === undefined || v === null) return "";
  return String(v).trim();
};

const slugify = (val) =>
  str(val)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")
    .slice(0, 20) || "user";

const uniqueSlug = (base, set) => {
  let u = base;
  let i = 2;
  while (set.has(u)) {
    u = `${base}${i}`;
    i += 1;
  }
  set.add(u);
  return u;
};

const escapeRegex = (value) =>
  String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const splitSections = (raw) => [
  ...new Set(
    str(raw)
      .split(/[,;/|]+/)
      .map((s) => s.trim())
      .filter(Boolean),
  ),
];

const toDate = (v) => {
  if (!v) return undefined;
  if (v instanceof Date) return v;
  const s = str(v);
  if (!s) return undefined;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? undefined : d;
};

/* Main importer ----------------------------------------------------------- */
export const importSchoolData = async (req, res) => {
  const { id } = req.params;
  const {
    teachers = [],
    staffList = [],
    students = [],
    parents = [],
    subjects = [],
    classes = [],
    buses = [],
  } = req.body || {};

  const school = await School.findById(id);
  if (!school) {
    return res.status(404).json({
      success: false,
      message: "School not found",
    });
  }

  const summary = {
    teachers: { total: teachers.length, created: 0, failed: [] },
    staff: { total: staffList.length, created: 0, failed: [] },
    students: { total: students.length, created: 0, failed: [] },
    subjects: { total: subjects.length, created: 0, failed: [] },
    classes: { total: classes.length, created: 0, failed: [] },
    buses: { total: buses.length, created: 0, failed: [] },
  };
  const credentials = [];
  const usedUser = new Set();

  // Every bulk-created user gets a random password, emailed to them.
  const randomPassword = () =>
    `Ed@${crypto.randomBytes(4).toString("hex")}`;

  /* â”€â”€ TEACHERS â”€â”€ */
  const existingTeachers = await Teacher.countDocuments({ schoolId: school._id });
  for (let i = 0; i < teachers.length; i += 1) {
    const row = teachers[i] || {};
    const rowNo = i + 1;
    const fullName = str(row.fullName);
    if (!fullName) {
      summary.teachers.failed.push({ row: rowNo, reason: "Full Name is required" });
      continue;
    }
    try {
      const email = str(row.email).toLowerCase() || undefined;
      if (email) {
        const eErr = emailFieldError("Teacher email", email);
        if (eErr) { summary.teachers.failed.push({ row: rowNo, reason: eErr }); continue; }
        const used = await assertEmailAvailable(email, { label: "Teacher email" });
        if (used) { summary.teachers.failed.push({ row: rowNo, reason: used }); continue; }
      }
      const username = str(row.username) || "",
        emailSlug = email ? str(email).replace(/@.+$/, "") : "";
      const loginName = uniqueSlug(
        username || str(row.username) || emailSlug || slugify(fullName),
        usedUser,
      );
      const rawPassword = randomPassword();
      const teacherId = `TCH${String(existingTeachers + i + 1).padStart(4, "0")}`;

      const teacher = await Teacher.create({
        fullName,
        email,
        phone: str(row.phone) || undefined,
        gender: str(row.gender) || undefined,
        dob: toDate(row.dob),
        qualification: str(row.qualification) || undefined,
        designation: str(row.designation) || undefined,
        teacherId,
        schoolId: school._id,
        username: loginName,
        password: await bcrypt.hash(rawPassword, 10),
        temp_password: rawPassword,
        firstTimeLogin: true,
        role: "teacher_admin",
      });

      summary.teachers.created += 1;
      if (email) {
        notifyCredentialsAsync({
          role: "teacher_admin",
          name: fullName,
          username: teacher.username || email,
          password: rawPassword,
          email,
          mobile: str(row.phone) || undefined,
          schoolName: school.school_name,
        });
      }
      credentials.push({
        type: "Teacher",
        name: fullName,
        username: teacher.username || email,
        password: rawPassword,
      });
    } catch (err) {
      summary.teachers.failed.push({ row: rowNo, reason: err.message });
    }
  }

  /* â”€â”€ STAFF â”€â”€ */
  const existingStaff = await Staff.countDocuments({ schoolId: school._id });
  for (let i = 0; i < staffList.length; i += 1) {
    const row = staffList[i] || {};
    const rowNo = i + 1;
    const fullName = str(row.fullName);
    const email = str(row.email).toLowerCase();
    if (!fullName) {
      summary.staff.failed.push({ row: rowNo, reason: "Full Name is required" });
      continue;
    }
    if (!email) {
      summary.staff.failed.push({ row: rowNo, reason: "Email is required" });
      continue;
    }
    const sEmailErr = emailFieldError("Staff email", email);
    if (sEmailErr) { summary.staff.failed.push({ row: rowNo, reason: sEmailErr }); continue; }
    const sUsed = await assertEmailAvailable(email, { label: "Staff email" });
    if (sUsed) { summary.staff.failed.push({ row: rowNo, reason: sUsed }); continue; }
    try {
      const loginName = uniqueSlug(
        str(row.username) || email.replace(/@.+$/, ""),
        usedUser,
      );
      const rawPassword = randomPassword();
      const staffId = `STF${String(existingStaff + i + 1).padStart(3, "0")}`;

      await Staff.create({
        fullName,
        email,
        phone: str(row.phone) || undefined,
        gender: str(row.gender) || undefined,
        staffRole: str(row.staffRole) || "other",
        staffId,
        schoolId: school._id,
        username: loginName,
        password: await bcrypt.hash(rawPassword, 10),
        temp_password: rawPassword,
        firstTimeLogin: true,
      });

      summary.staff.created += 1;
      notifyCredentialsAsync({
        role: "staff_admin",
        name: fullName,
        username: loginName,
        password: rawPassword,
        email,
        mobile: str(row.phone) || undefined,
        schoolName: school.school_name,
      });
      credentials.push({
        type: "Staff",
        name: fullName,
        username: loginName,
        password: rawPassword,
      });
    } catch (err) {
      summary.staff.failed.push({ row: rowNo, reason: err.message });
    }
  }

  /* â”€â”€ STUDENTS (parent login = father mobile) â”€â”€ */
  const existingStudents = await Student.countDocuments({ schoolId: school._id });
  for (let i = 0; i < students.length; i += 1) {
    const row = students[i] || {};
    const rowNo = i + 1;
    const firstName = str(row.firstName);
    const lastName = str(row.lastName);
    if (!firstName || !lastName) {
      summary.students.failed.push({
        row: rowNo,
        reason: "First Name and Last Name are required",
      });
      continue;
    }
    const fatherMobile = str(row.fatherMobile);
    const parentEmail = str(row.parentEmail).toLowerCase();
    if (parentEmail) {
      const pErr = emailFieldError("Parent email", parentEmail);
      if (pErr) { summary.students.failed.push({ row: rowNo, reason: pErr }); continue; }
      const pUsed = await assertEmailAvailable(parentEmail, { label: "Parent email" });
      if (pUsed) { summary.students.failed.push({ row: rowNo, reason: pUsed }); continue; }
    }
    try {
      const rawPassword = randomPassword();
      const studentId = `STU${String(existingStudents + i + 1).padStart(4, "0")}`;
      const passwordHash = await bcrypt.hash(rawPassword, 10);

      await Student.create({
        firstName,
        lastName,
        gender: str(row.gender) || undefined,
        dob: toDate(row.dob),
        fatherName: str(row.fatherName) || undefined,
        fatherMobile: fatherMobile || undefined,
        fatherEmail: str(row.parentEmail).toLowerCase() || undefined,
        motherName: str(row.motherName) || undefined,
        address: str(row.address) || undefined,
        academicYear: str(row.academicYear) || undefined,
        rollNo: str(row.rollNo) || undefined,
        studentId,
        schoolId: school._id,
        studentCredentials: {
          username: studentId,
          password: passwordHash,
          temp_password: rawPassword,
          firstTimeLogin: true,
        },
        parentCredentials: fatherMobile
          ? {
              username: fatherMobile,
              password: passwordHash,
              temp_password: rawPassword,
              firstTimeLogin: true,
            }
          : undefined,
      });

      summary.students.created += 1;
      const parentEmail = str(row.parentEmail);
      if (parentEmail) {
        notifyCredentialsAsync({
          role: "parent",
          name: `${firstName} ${lastName}`.trim(),
          username: fatherMobile || studentId,
          password: rawPassword,
          email: parentEmail,
          mobile: fatherMobile || undefined,
          schoolName: school.school_name,
        });
      }
      credentials.push({
        type: "Parent",
        name: `${firstName} ${lastName}`.trim(),
        username: fatherMobile || studentId,
        password: rawPassword,
      });
    } catch (err) {
      summary.students.failed.push({ row: rowNo, reason: err.message });
    }
  }

  /* â”€â”€ SUBJECTS â”€â”€ */
  for (let i = 0; i < subjects.length; i += 1) {
    const row = subjects[i] || {};
    const rowNo = i + 2;
    const name = str(row.name);
    if (!name) {
      summary.subjects.failed.push({ row: rowNo, reason: "Subject Name is required" });
      continue;
    }
    try {
      const exists = await Subject.findOne({ schoolId: school._id, name });
      if (exists) {
        summary.subjects.failed.push({ row: rowNo, reason: "Subject already exists" });
        continue;
      }
      await Subject.create({
        schoolId: school._id,
        name,
        code: str(row.code) || "",
      });
      summary.subjects.created += 1;
    } catch (err) {
      summary.subjects.failed.push({ row: rowNo, reason: err.message });
    }
  }

  /* â”€â”€ CLASSES â”€â”€ */
  for (let i = 0; i < classes.length; i += 1) {
    const row = classes[i] || {};
    const rowNo = i + 2;
    const name = str(row.name);
    if (!name) {
      summary.classes.failed.push({ row: rowNo, reason: "Class Name is required" });
      continue;
    }
    const sectionNames = splitSections(row.section);
    const rawStrength = str(row.strength);
    const strengthNum = Number(rawStrength);
    if (
      rawStrength !== "" &&
      (!Number.isFinite(strengthNum) || strengthNum <= 0)
    ) {
      summary.classes.failed.push({
        row: rowNo,
        reason: "Strength must be a positive number",
      });
      continue;
    }
    const hasStrength = rawStrength !== "";
    const capacity = hasStrength ? Math.min(Math.round(strengthNum), 1000) : 40;
    try {
      const classRx = new RegExp(`^${escapeRegex(name)}$`, "i");
      let cls = await Class.findOne({ schoolId: school._id, name: classRx });
      let changed = false;
      if (!cls) {
        cls = await Class.create({ schoolId: school._id, name, details: [] });
        changed = true;
      }
      if (sectionNames.length) {
        const details = Array.isArray(cls.details) ? [...cls.details] : [];
        let detailsChanged = false;
        for (const sectionName of sectionNames) {
          const rx = new RegExp(`^${escapeRegex(sectionName)}$`, "i");
          let section = await Section.findOne({ schoolId: school._id, name: rx });
          if (!section) {
            section = await Section.create({ schoolId: school._id, name: sectionName });
          }
          const existing = details.find(
            (d) => String(d.sectionId || "") === String(section._id),
          );
          if (!existing) {
            details.push({ sectionId: section._id, capacity });
            detailsChanged = true;
          } else if (
            hasStrength &&
            Number(existing.capacity ?? 40) !== capacity
          ) {
            existing.capacity = capacity;
            detailsChanged = true;
          }
        }
        if (detailsChanged) {
          cls.details = details;
          await cls.save();
          changed = true;
        }
      } else if (hasStrength) {
        // No section: strength applies to the class-level (no-section) entry.
        const details = Array.isArray(cls.details) ? [...cls.details] : [];
        const existing = details.find((d) => !d.sectionId);
        if (existing) {
          if (Number(existing.capacity ?? 40) !== capacity) {
            existing.capacity = capacity;
            cls.details = details;
            await cls.save();
            changed = true;
          }
        } else {
          details.push({ sectionId: null, capacity });
          cls.details = details;
          await cls.save();
          changed = true;
        }
      }
      if (!changed) {
        summary.classes.failed.push({
          row: rowNo,
          reason: sectionNames.length
            ? "Class and section already exist"
            : "Class already exists",
        });
        continue;
      }
      summary.classes.created += 1;
    } catch (err) {
      summary.classes.failed.push({ row: rowNo, reason: err.message });
    }
  }

  /* -- BUSES / VEHICLES -- */
  const existingBuses = await Bus.countDocuments({ schoolId: school._id });
  for (let i = 0; i < buses.length; i += 1) {
    const row = buses[i] || {};
    const rowNo = i + 2;
    const regNo = str(row.regNo || row.registrationNumber);
    if (!regNo) {
      summary.buses.failed.push({ row: rowNo, reason: "Registration No is required" });
      continue;
    }
    try {
      const exists = await Bus.findOne({ schoolId: school._id, regNo });
      if (exists) {
        summary.buses.failed.push({ row: rowNo, reason: "Bus with this registration already exists" });
        continue;
      }
      const busId = str(row.busId) || `BUS${String(existingBuses + i + 1).padStart(3, "0")}`;
      await Bus.create({
        schoolId: school._id,
        busId,
        vehicleId: busId,
        regNo,
        registrationNumber: regNo,
        vehicleType: str(row.vehicleType) || "Bus",
        model: str(row.model) || undefined,
        capacity: row.capacity ? Number(row.capacity) : undefined,
        fuelType: str(row.fuelType) || "Diesel",
        ownershipType: str(row.ownershipType) || "Owned",
        status: "Active",
      });
      summary.buses.created += 1;
    } catch (err) {
      summary.buses.failed.push({ row: rowNo, reason: err.message });
    }
  }

  const totalCreated =
    summary.teachers.created +
    summary.staff.created +
    summary.students.created +
    summary.subjects.created +
    summary.classes.created +
    summary.buses.created;

  return res.json({
    success: true,
    message: `Import completed â€” ${totalCreated} record(s) created`,
    summary,
    credentials,
  });
};


