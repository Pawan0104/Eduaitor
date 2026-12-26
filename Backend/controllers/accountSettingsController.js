import School from "../models/school.js";
import Teacher from "../models/teacher.js";
import Staff from "../models/staff.js";
import Student from "../models/student.js";
import SuperAdmin, { ensureSuperAdminParticipant } from "../models/superAdmin.js";
import AccountProfile from "../models/accountProfile.js";
import { uploadToCloudinary } from "../utils/uploadToCloudinary.js";
import { normalizeParentUsername } from "../utils/parentChildren.js";

const PHOTO_MIMES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const clean = (value, max = 200) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

const badRequest = (res, message, field) =>
  res.status(400).json({ success: false, message, ...(field ? { field } : {}) });

/**
 * Resolve the signed-in person strictly from the JWT. No schoolId, userId,
 * role or ownership may ever come from the request body.
 */
async function resolveAccount(req) {
  const u = req.user || {};
  const role = u.role;
  const loginAs = u.loginAs;
  const schoolId = u.school_id;

  if (role === "super_admin") {
    const doc = await ensureSuperAdminParticipant();
    return {
      role,
      doc,
      ownerKey: `super_admin:${clean(u.email).toLowerCase() || "owner"}`,
      emailEditable: false,
      fields: ["name", "phone", "address"],
      photoUrl: doc.photo?.url || null,
      read: () => ({
        name: doc.name || "Super Admin",
        email: doc.email || clean(u.email),
        phone: doc.phone || "",
        address: doc.address || "",
        gender: "",
        dob: "",
        firstName: "",
        lastName: "",
      }),
    };
  }

  if (role === "school_admin") {
    const doc = await School.findById(schoolId);
    if (!doc) return null;
    return {
      role,
      doc,
      ownerKey: `school:${schoolId}`,
      emailEditable: true,
      fields: ["name", "email", "phone", "address"],
      photoUrl: null, // personal photo lives on AccountProfile; school_logo is branding
      read: (profile) => ({
        name: doc.admin_name || "",
        email: doc.admin_email || "",
        phone: profile?.phone || "",
        address: profile?.address || "",
        gender: "",
        dob: "",
        firstName: "",
        lastName: "",
      }),
    };
  }

  if (role === "teacher_admin") {
    const doc = await Teacher.findById(u.teacher_id || u._id);
    if (!doc) return null;
    return {
      role,
      doc,
      ownerKey: `teacher:${doc._id}`,
      emailEditable: true,
      fields: ["name", "email", "phone", "address", "gender", "dob"],
      photoUrl: doc.photo?.url || null,
      read: () => ({
        name: doc.fullName || "",
        email: doc.email || "",
        phone: doc.phone || "",
        address: doc.address || "",
        gender: doc.gender || "",
        dob: doc.dob ? new Date(doc.dob).toISOString().slice(0, 10) : "",
        firstName: "",
        lastName: "",
      }),
    };
  }

  if (role === "staff_admin") {
    const doc = await Staff.findById(u.staff_id || u._id);
    if (!doc) return null;
    return {
      role,
      doc,
      ownerKey: `staff:${doc._id}`,
      emailEditable: true,
      fields: ["name", "email", "phone", "address", "gender", "dob"],
      photoUrl: doc.photo?.url || null,
      read: () => ({
        name: doc.fullName || "",
        email: doc.email || "",
        phone: doc.phone || "",
        address: doc.address || "",
        gender: doc.gender || "",
        dob: doc.dob ? new Date(doc.dob).toISOString().slice(0, 10) : "",
        firstName: "",
        lastName: "",
      }),
    };
  }

  if (role === "student_admin" && u.student_id) {
    const doc = await Student.findById(u.student_id);
    if (!doc) return null;

    if (loginAs === "parent") {
      const username = normalizeParentUsername(
        u.parent_username || u.username || doc.parentCredentials?.username,
      );
      return {
        role,
        loginAs,
        doc,
        ownerKey: `parent:${schoolId}:${username || doc._id}`,
        emailEditable: true,
        fields: ["name", "email", "phone", "address"],
        photoUrl: null,
        read: (profile) => ({
          name: profile?.name || doc.fatherName || "",
          email: profile?.email || doc.fatherEmail || "",
          phone: doc.fatherMobile || "",
          address: doc.address || "",
          gender: "",
          dob: "",
          firstName: "",
          lastName: "",
        }),
      };
    }

    return {
      role,
      loginAs: "student",
      doc,
      ownerKey: `student:${doc._id}`,
      emailEditable: false,
      fields: ["firstName", "lastName", "address", "city", "state", "pincode", "bloodGroup"],
      photoUrl: doc.documents?.studentPhoto?.url || null,
      read: () => ({
        name: `${doc.firstName || ""} ${doc.lastName || ""}`.trim(),
        firstName: doc.firstName || "",
        lastName: doc.lastName || "",
        email: "",
        phone: "",
        address: doc.address || "",
        city: doc.city || "",
        state: doc.state || "",
        pincode: doc.pincode || "",
        bloodGroup: doc.bloodGroup || "",
        gender: doc.gender || "",
        dob: doc.dob ? new Date(doc.dob).toISOString().slice(0, 10) : "",
      }),
    };
  }

  return null;
}

async function parsePhoto(req, account) {
  if (req.file) {
    if (!PHOTO_MIMES.has((req.file.mimetype || "").toLowerCase())) {
      throw Object.assign(new Error("Profile photo must be JPG, PNG, or WEBP"), { field: "photo" });
    }
    if (req.file.size > MAX_PHOTO_BYTES) {
      throw Object.assign(new Error("Profile photo must be smaller than 5 MB"), { field: "photo" });
    }
    return uploadToCloudinary(req.file, "profiles");
  }
  if (String(req.body?.removePhoto || "") === "true") return null;
  return undefined; // leave unchanged
}

export const getAccountSettings = async (req, res) => {
  try {
    const account = await resolveAccount(req);
    if (!account) return res.status(404).json({ success: false, message: "Account not found" });
    const profileDoc = await AccountProfile.findOne({ ownerKey: account.ownerKey }).lean();
    const photoUrl = account.photoUrl || profileDoc?.photo?.url || null;

    return res.json({
      success: true,
      profile: {
        role: account.role,
        loginAs: account.loginAs || null,
        ...account.read(profileDoc),
        photoUrl,
        emailEditable: account.emailEditable,
        fields: account.fields,
      },
    });
  } catch (err) {
    console.error("getAccountSettings error:", err);
    return res.status(500).json({ success: false, message: "Could not load settings" });
  }
};

export const updateAccountSettings = async (req, res) => {
  try {
    const account = await resolveAccount(req);
    if (!account) return res.status(404).json({ success: false, message: "Account not found" });

    const body = req.body || {};
    const photo = await parsePhoto(req, account);
    const fields = new Set(account.fields);
    const pick = (key, max = 200) => {
      if (!fields.has(key) || body[key] === undefined) return undefined;
      return clean(body[key], max);
    };
    const getProfileDoc = async () => {
      let doc = await AccountProfile.findOne({ ownerKey: account.ownerKey });
      if (!doc) doc = new AccountProfile({ ownerKey: account.ownerKey });
      return doc;
    };

    const { role, doc } = account;

    if (role === "super_admin") {
      doc.name = pick("name", 100) || doc.name;
      doc.phone = pick("phone", 40);
      doc.address = pick("address", 400);
      if (photo !== undefined) doc.photo = photo;
      await doc.save();
    } else if (role === "school_admin") {
      const name = pick("name", 120);
      const email = (pick("email", 160) || "").toLowerCase();
      if (name && name !== doc.admin_name) {
        const clash = await School.findOne({ admin_name: name, _id: { $ne: doc._id } }).lean();
        if (clash) return badRequest(res, "This admin name is already in use", "name");
        doc.admin_name = name;
      }
      if (email && email !== doc.admin_email) {
        if (!EMAIL_RE.test(email)) return badRequest(res, "Enter a valid email address", "email");
        const clash = await School.findOne({ admin_email: email, _id: { $ne: doc._id } }).lean();
        if (clash) return badRequest(res, "This email is already in use", "email");
        doc.admin_email = email;
      }
      await doc.save();
      const profileDoc = await getProfileDoc();
      const phone = pick("phone", 40);
      const address = pick("address", 400);
      if (phone !== undefined) profileDoc.phone = phone;
      if (address !== undefined) profileDoc.address = address;
      if (photo !== undefined) profileDoc.photo = photo;
      await profileDoc.save();
    } else if (role === "teacher_admin" || role === "staff_admin") {
      const name = pick("name", 120);
      const emailRaw = pick("email", 160);
      const email = (emailRaw || "").trim();
      const phone = pick("phone", 40);
      const address = pick("address", 400);
      const gender = pick("gender", 30);
      const dob = pick("dob", 20);
      if (name) doc.fullName = name;
      if (emailRaw !== undefined) {
        if (!EMAIL_RE.test(email)) return badRequest(res, "Enter a valid email address", "email");
        // Teacher login identifies by email across schools; Staff has a per-school unique email index.
        const query = { email, _id: { $ne: doc._id } };
        if (role === "staff_admin") query.schoolId = doc.schoolId;
        const Model = role === "teacher_admin" ? Teacher : Staff;
        const clash = await Model.findOne(query).lean();
        if (clash) return badRequest(res, "This email is already in use", "email");
        doc.email = email;
      }
      if (phone !== undefined) doc.phone = phone;
      if (address !== undefined) doc.address = address;
      if (gender !== undefined) doc.gender = gender;
      if (dob !== undefined) doc.dob = dob || null;
      if (photo !== undefined) doc.photo = photo;
      await doc.save();
    } else if (role === "student_admin" && account.loginAs === "parent") {
      const name = pick("name", 120);
      const emailRaw = pick("email", 160);
      const email = (emailRaw || "").trim();
      const phone = pick("phone", 40);
      const address = pick("address", 400);
      if (email && !EMAIL_RE.test(email)) {
        return badRequest(res, "Enter a valid email address", "email");
      }
      const parentUsername = normalizeParentUsername(
        req.user.parent_username || req.user.username || doc.parentCredentials?.username,
      );
      const siblingQuery = doc.schoolId && parentUsername
        ? { schoolId: doc.schoolId, "parentCredentials.username": parentUsername }
        : { _id: doc._id };
      const set = {};
      // Parent login username is fatherMobile; keep it unchanged so login keeps working.
      if (name) set.fatherName = name;
      if (emailRaw !== undefined) set.fatherEmail = email;
      if (address !== undefined) set.address = address;
      if (Object.keys(set).length) await Student.updateMany(siblingQuery, { $set: set });
      const profileDoc = await getProfileDoc();
      if (photo !== undefined) profileDoc.photo = photo;
      if (name) profileDoc.name = name;
      if (emailRaw !== undefined) profileDoc.email = email;
      if (phone !== undefined) profileDoc.phone = phone;
      if (address !== undefined) profileDoc.address = address;
      await profileDoc.save();
    } else if (role === "student_admin") {
      const firstName = pick("firstName", 80);
      const lastName = pick("lastName", 80);
      const address = pick("address", 400);
      const city = pick("city", 100);
      const state = pick("state", 100);
      const pincode = pick("pincode", 20);
      const bloodGroup = pick("bloodGroup", 10);
      if (firstName !== undefined) doc.firstName = firstName;
      if (lastName !== undefined) doc.lastName = lastName;
      if (address !== undefined) doc.address = address;
      if (city !== undefined) doc.city = city;
      if (state !== undefined) doc.state = state;
      if (pincode !== undefined) doc.pincode = pincode;
      if (bloodGroup !== undefined) doc.bloodGroup = bloodGroup;
      if (photo !== undefined) {
        doc.documents = doc.documents || {};
        doc.documents.studentPhoto = photo;
        doc.markModified("documents.studentPhoto");
      }
      await doc.save();
    }

    // Reload from DB so the response reflects persisted values.
    const fresh = await resolveAccount(req);
    const freshProfile = await AccountProfile.findOne({ ownerKey: fresh.ownerKey }).lean();
    return res.json({
      success: true,
      message: "Settings saved",
      profile: {
        role: fresh.role,
        loginAs: fresh.loginAs || null,
        ...fresh.read(freshProfile),
        photoUrl: fresh.photoUrl || freshProfile?.photo?.url || null,
        emailEditable: fresh.emailEditable,
        fields: fresh.fields,
      },
    });
  } catch (err) {
    console.error("updateAccountSettings error:", err);
    return res.status(err?.field ? 400 : 500).json({
      success: false,
      message: err?.field ? err.message : "Could not save settings",
      ...(err?.field ? { field: err.field } : {}),
    });
  }
};
