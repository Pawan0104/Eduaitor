/**
 * READ-ONLY identity audit for the unified login.
 *
 * Reports duplicate normalized emails/mobiles, missing mobiles, identifiers
 * used by more than one account type, and school membership counts.
 * It never writes to the database and never prints a full identifier.
 *
 *   node scripts/audit-login-identities.js
 */
import dotenv from "dotenv";
import mongoose from "mongoose";

import School from "../models/school.js";
import Teacher from "../models/teacher.js";
import Staff from "../models/staff.js";
import Student from "../models/student.js";
import {
  normalizeEmail,
  normalizeMobile,
} from "../utils/identityNormalization.js";

dotenv.config({ path: "./.env" });

const maskEmail = (value) => {
  const [name, domain] = String(value).split("@");
  if (!domain) return "***";
  return `${name.slice(0, 1)}***@${domain}`;
};

const maskMobile = (value) => {
  const digits = String(value).replace(/\D/g, "");
  return `***${digits.slice(-4)}`;
};

const mask = (kind, value) =>
  kind === "email" ? maskEmail(value) : maskMobile(value);

const run = async () => {
  if (!process.env.MONGO_URI) {
    console.error("MONGO_URI is not configured in Backend/.env");
    process.exitCode = 1;
    return;
  }

  await mongoose.connect(process.env.MONGO_URI, {
    tlsAllowInvalidHostnames: true,
  });

  try {
    const [schools, teachers, staffList, students] = await Promise.all([
      School.find({})
        .select("admin_email contact_email contact_phone")
        .lean(),
      Teacher.find({}).select("email phone schoolId status").lean(),
      Staff.find({}).select("email phone schoolId status").lean(),
      Student.find({})
        .select(
          "fatherEmail motherEmail guardianEmail fatherMobile motherMobile guardianMobile parentCredentials.username studentCredentials.username schoolId isActive",
        )
        .lean(),
    ]);

    const identities = [];
    const add = (kind, raw, source, schoolId) => {
      const value =
        kind === "email" ? normalizeEmail(raw) : normalizeMobile(raw);
      if (!value) return;
      identities.push({ kind, value, source, schoolId: String(schoolId || "") });
    };

    schools.forEach((school) => {
      add("email", school.admin_email, "school_admin", school._id);
      add("email", school.contact_email, "school_contact", school._id);
      add("mobile", school.contact_phone, "school_contact", school._id);
    });
    teachers.forEach((teacher) => {
      add("email", teacher.email, "teacher", teacher.schoolId);
      add("mobile", teacher.phone, "teacher", teacher.schoolId);
    });
    staffList.forEach((member) => {
      add("email", member.email, "staff", member.schoolId);
      add("mobile", member.phone, "staff", member.schoolId);
    });
    students.forEach((student) => {
      add("email", student.fatherEmail, "parent", student.schoolId);
      add("email", student.motherEmail, "parent", student.schoolId);
      add("email", student.guardianEmail, "parent", student.schoolId);
      add("mobile", student.fatherMobile, "parent", student.schoolId);
      add("mobile", student.motherMobile, "parent", student.schoolId);
      add("mobile", student.guardianMobile, "parent", student.schoolId);
      add(
        "mobile",
        student.parentCredentials?.username,
        "parent",
        student.schoolId,
      );
      add(
        "mobile",
        student.studentCredentials?.username,
        "student_legacy_username",
        student.schoolId,
      );
    });

    const groups = new Map();
    for (const item of identities) {
      const key = `${item.kind}:${item.value}`;
      if (!groups.has(key)) {
        groups.set(key, {
          kind: item.kind,
          value: item.value,
          count: 0,
          sources: new Set(),
        });
      }
      const group = groups.get(key);
      group.count += 1;
      group.sources.add(item.source);
    }

    const duplicates = [...groups.values()].filter((g) => g.count > 1);
    const crossRole = duplicates.filter((g) => g.sources.size > 1);
    const countKind = (kind) => duplicates.filter((g) => g.kind === kind).length;

    const missingTeacherPhone = teachers.filter(
      (t) => !normalizeMobile(t.phone),
    ).length;
    const missingStaffPhone = staffList.filter(
      (s) => !normalizeMobile(s.phone),
    ).length;
    const missingStudentParentMobile = students.filter(
      (s) =>
        !normalizeMobile(
          s.fatherMobile ||
            s.motherMobile ||
            s.guardianMobile ||
            s.parentCredentials?.username,
        ),
    ).length;

    console.log("=== Eduaitor login identity audit (read-only) ===");
    console.log(`Schools: ${schools.length}`);
    console.log(`Teachers: ${teachers.length}`);
    console.log(`Staff: ${staffList.length}`);
    console.log(`Students: ${students.length}`);
    console.log("");
    console.log("Identifiers collected:", identities.length);
    console.log("Duplicate normalized emails:", countKind("email"));
    console.log("Duplicate normalized mobiles:", countKind("mobile"));
    console.log(
      "Identifiers shared across account types:",
      crossRole.length,
    );
    console.log("");
    console.log("Missing mobile numbers:");
    console.log(`  Teachers without phone: ${missingTeacherPhone}`);
    console.log(`  Staff without phone: ${missingStaffPhone}`);
    console.log(
      `  Students without any parent mobile: ${missingStudentParentMobile}`,
    );
    console.log("");
    console.log("School memberships:");
    console.log(
      `  Teachers linked to a school: ${teachers.filter((t) => t.schoolId).length}`,
    );
    console.log(
      `  Staff linked to a school: ${staffList.filter((s) => s.schoolId).length}`,
    );
    const parentsBySchool = new Map();
    for (const student of students) {
      const username = String(
        student.parentCredentials?.username || "",
      ).trim();
      if (!username || !student.schoolId) continue;
      const key = `${String(student.schoolId)}:${username}`;
      parentsBySchool.set(key, true);
    }
    console.log(`  Distinct parent logins per school: ${parentsBySchool.size}`);
    console.log(
      `  Platform super admin configured: ${Boolean(process.env.SUPER_ADMIN_EMAIL) ? "yes" : "no"}`,
    );
    console.log("");
    if (duplicates.length) {
      console.log("Top duplicate groups (masked):");
      [...duplicates]
        .sort((a, b) => b.count - a.count)
        .slice(0, 8)
        .forEach((group) => {
          console.log(
            `  ${group.kind} ${mask(group.kind, group.value)} - ${group.count} records, ${[...group.sources].join(", ")}`,
          );
        });
    } else {
      console.log("No duplicate identifiers found.");
    }
    console.log("");
    console.log(
      "No records were modified. Unique indexes are NOT applied by this script.",
    );
  } finally {
    await mongoose.disconnect().catch(() => {});
  }
};

run().catch((err) => {
  console.error("Audit failed:", err?.message || err);
  process.exitCode = 1;
});
