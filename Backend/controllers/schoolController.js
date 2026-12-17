import School from "../models/school.js";
import bcrypt from "bcryptjs";
import Razorpay from "razorpay";
import { MODULE_KEYS } from "../constants/module.js";
import { uploadToCloudinary } from "../utils/uploadToCloudinary.js";
import { ensureDefaultHouses } from "../utils/ensureDefaultHouses.js";
import { notifyCredentialsAsync } from "../services/credentials/notifyCredentials.js";
import { assertEmailAvailable, emailFieldError } from "../utils/emailValidation.js";

const isMockRazorpayKey = (keyId = "") =>
  keyId === "rzp_test_local" || keyId.startsWith("rzp_test_eduaitor");

const isValidRazorpayKeyId = (keyId = "") =>
  /^rzp_(test|live)_[A-Za-z0-9]+$/.test(String(keyId).trim());

const escapeRegex = (value = "") =>
  String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Multipart bodies arrive as strings ("true"/"false"), so parse leniently. */
const parseBoolean = (value, fallback = false) => {
  if (value === undefined || value === null || value === "") return fallback;
  if (typeof value === "boolean") return value;
  return !["false", "0", "off", "no"].includes(String(value).toLowerCase());
};

const findSchoolByAdminName = async (adminName, excludeId = null) => {
  const name = String(adminName || "").trim();
  if (!name) return null;
  const query = {
    admin_name: new RegExp(`^${escapeRegex(name)}$`, "i"),
  };
  if (excludeId) query._id = { $ne: excludeId };
  return School.findOne(query).select("_id admin_name school_name");
};

/**
 * The platform Super Admin is an environment account, not a School record.
 * A school admin must never reuse that email, otherwise login always resolves
 * to the Super Admin and the school admin can never sign in.
 */
const superAdminEmail = () =>
  String(process.env.SUPER_ADMIN_EMAIL || "").trim().toLowerCase();

const isSuperAdminEmail = (email) => {
  const value = String(email || "").trim().toLowerCase();
  return Boolean(value) && value === superAdminEmail();
};

const findSchoolByContactEmail = async (contactEmail, excludeId = null) => {
  const email = String(contactEmail || "").trim();
  if (!email) return null;
  const query = { contact_email: new RegExp(`^${escapeRegex(email)}$`, "i") };
  if (excludeId) query._id = { $ne: excludeId };
  return School.findOne(query).select("_id school_name");
};

const CONTACT_EMAIL_MESSAGE = "Contact email already used by another school.";

const SUPER_ADMIN_EMAIL_MESSAGE =
  "This email belongs to the platform Super Admin. Use a different email for the school admin.";

const duplicateKeyField = (error) =>
  Object.keys(error?.keyPattern || {})[0] || null;

const duplicateKeyMessage = (error) => {
  const key = Object.keys(error?.keyPattern || {})[0];
  if (key === "admin_name") {
    return "Admin name already used by another school. Choose a unique admin name.";
  }
  if (key === "admin_email") {
    return "Admin email already used by another school.";
  }
  if (key === "contact_email") {
    return "Contact email already used by another school.";
  }
  if (key === "slug") {
    return "School slug already exists. Choose a different slug.";
  }
  return `A school with this ${key || "unique field"} already exists.`;
};

/* ---------------- CREATE SCHOOL ---------------- */

export const createSchool = async (req, res, next) => {
  try {
    const {
      school_name,
      slug,
      subscription_plan,
      start_date,
      end_date,
      address,
      contact_email,
      contact_phone,
      admin_name,
      admin_email,
      admin_password,
      status,
      subscribed_modules,
      razorpayKeyId,
      razorpayKeySecret,
      entranceExamEnabled,
    } = req.body;

    const adminName = String(admin_name || "").trim();
    if (!adminName) {
      return res.status(400).json({
        success: false,
        message: "Admin name is required",
      });
    }

    const existingAdminName = await findSchoolByAdminName(adminName);
    if (existingAdminName) {
      return res.status(400).json({
        success: false,
        message:
          "Admin name already used by another school. Choose a unique admin name.",
      });
    }

    if (isSuperAdminEmail(admin_email)) {
      return res.status(400).json({
        success: false,
        message: SUPER_ADMIN_EMAIL_MESSAGE,
      });
    }

    const contactEmailError = emailFieldError("Contact email", contact_email);
    if (contactEmailError) {
      return res.status(400).json({ success: false, field: "contact_email", message: contactEmailError });
    }
    const adminEmailError = emailFieldError("Admin email", admin_email);
    if (adminEmailError) {
      return res.status(400).json({ success: false, field: "admin_email", message: adminEmailError });
    }
    {
      const globalAdminError = await assertEmailAvailable(admin_email, { label: "Admin email" });
      if (globalAdminError) {
        return res.status(400).json({ success: false, field: "admin_email", message: globalAdminError });
      }
      if (String(contact_email || "").trim()) {
        const globalContactError = await assertEmailAvailable(contact_email, { label: "Contact email" });
        if (globalContactError) {
          return res.status(400).json({ success: false, field: "contact_email", message: globalContactError });
        }
      }
    }

    // Required by the School schema; validate here so the API returns a clear
    // 400 instead of a Mongoose validation error (HTTP 500).
    if (!String(school_name || "").trim()) {
      return res.status(400).json({
        success: false,
        message: "School name is required",
      });
    }
    if (!String(slug || "").trim()) {
      return res.status(400).json({
        success: false,
        message: "School slug is required",
      });
    }
    if (!String(admin_email || "").trim()) {
      return res.status(400).json({
        success: false,
        message: "Admin email is required",
      });
    }
    if (!String(admin_password || "").trim()) {
      return res.status(400).json({
        success: false,
        message: "Admin password is required",
      });
    }
    if (!subscription_plan) {
      return res.status(400).json({
        success: false,
        message: "Subscription plan is required",
      });
    }

    // â”€â”€ 1. PARSE MODULES â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    let modules = [];

    if (subscribed_modules) {
      try {
        modules = JSON.parse(subscribed_modules);
      } catch {
        return res.status(400).json({
          success: false,
          message: "Invalid modules format. Must be a JSON array.",
        });
      }
    }

    // fallback to ALL modules if nothing selected
    // (super admin explicitly deselects modules to restrict a school)
    if (!Array.isArray(modules) || modules.length === 0) {
      modules = MODULE_KEYS;
    }

    // â”€â”€ 2. VALIDATE MODULES â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    const invalidModules = modules.filter((m) => !MODULE_KEYS.includes(m));
    if (invalidModules.length > 0) {
      return res.status(400).json({
        success: false,
        message: `Invalid module(s): ${invalidModules.join(", ")}`,
      });
    }

    // â”€â”€ 3. UPLOAD LOGO TO CLOUDINARY â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    let school_logo = null;
    if (req.file) {
      const uploaded = await uploadToCloudinary(req.file, "schools");
      school_logo = uploaded.url;
    }

    // â”€â”€ 4. HASH PASSWORD â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    const hashedPassword = await bcrypt.hash(admin_password, 10);

    // â”€â”€ 5. CREATE SCHOOL â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    const school = await School.create({
      school_name,
      slug,
      subscription_plan: subscription_plan || null,
      start_date: start_date || null,
      end_date: end_date || null,
      address,
      contact_email,
      contact_phone,
      admin_name: adminName,
      admin_email,
      admin_password: hashedPassword,
      temp_password: admin_password,
      firstTimeLogin: true,
      status: status || "Active",
      school_logo,
      subscribed_modules: modules,
      razorpayKeyId: razorpayKeyId || "",
      razorpayKeySecret: razorpayKeySecret || "",
      entranceExamEnabled: parseBoolean(entranceExamEnabled, true),
    });

    if (modules.includes("house")) {
      await ensureDefaultHouses(school._id);
    }

    notifyCredentialsAsync({
      role: "school_admin",
      name: adminName,
      username: admin_email,
      password: admin_password,
      email: admin_email,
      mobile: contact_phone,
      schoolName: school_name,
      credentialBlocks: [
        {
          title: "School Admin login",
          username: admin_email,
          password: admin_password,
        },
      ],
    });

    return res.status(201).json({
      success: true,
      message: "School created successfully",
      data: school,
      credentialsNotified: Boolean(admin_email),
    });

  } catch (error) {
    if (error?.code === 11000) {
      return res.status(400).json({
        success: false,
        message: duplicateKeyMessage(error),
        field: duplicateKeyField(error),
      });
    }
    next(error);
  }
};

/* ---------------- GET ALL SCHOOLS ---------------- */

export const getSchools = async (req, res, next) => {
  try {
    const schools = await School.find()
      .populate("subscription_plan")
      .sort({ createdAt: -1 });

    res.json({
      success: true,
      data: schools,
    });
  } catch (error) {
    next(error);
  }
};

/* ---------------- GET SINGLE SCHOOL ---------------- */

export const getSchool = async (req, res, next) => {
  try {
    const school = await School.findById(req.params.id).populate({
      path: "subscription_plan",
      populate: {
        path: "roles",
        select: "name", // Optional: only fetch the name field
      },
    });

    res.json({
      success: true,
      data: school,
    });
  } catch (error) {
    next(error);
  }
};

/* ---------------- UPDATE SCHOOL ---------------- */

/* ---------------- UPDATE SCHOOL ---------------- */

export const updateSchool = async (req, res, next) => {
  try {
    const {
      school_name,
      slug,
      subscription_plan,
      start_date,
      end_date,
      address,
      contact_email,
      contact_phone,
      admin_name,
      admin_email,
      admin_password,
      status,
      subscribed_modules,
      razorpayKeyId,
      razorpayKeySecret,
      entranceExamEnabled,
    } = req.body;

    // â”€â”€ 1. BUILD UPDATE OBJECT â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    const updateData = {};

    if (school_name)      updateData.school_name      = school_name;
    if (slug)             updateData.slug             = slug;
    if (subscription_plan) updateData.subscription_plan = subscription_plan;
    if (start_date)       updateData.start_date       = start_date;
    if (end_date)         updateData.end_date         = end_date;
    if (address)          updateData.address          = address;
    if (contact_email)    updateData.contact_email    = contact_email;
    if (contact_phone)    updateData.contact_phone    = contact_phone;
    if (admin_email)      updateData.admin_email      = admin_email;
    if (status)           updateData.status           = status;
    if (razorpayKeyId !== undefined)     updateData.razorpayKeyId     = razorpayKeyId;
    if (razorpayKeySecret !== undefined) updateData.razorpayKeySecret = razorpayKeySecret;
    if (entranceExamEnabled !== undefined)
      updateData.entranceExamEnabled = parseBoolean(entranceExamEnabled, true);

    if (admin_name !== undefined && String(admin_name).trim() !== "") {
      const adminName = String(admin_name).trim();
      const existingAdminName = await findSchoolByAdminName(
        adminName,
        req.params.id,
      );
      if (existingAdminName) {
        return res.status(400).json({
          success: false,
          message:
            "Admin name already used by another school. Choose a unique admin name.",
        });
      }
      updateData.admin_name = adminName;
    }

    if (admin_email !== undefined && isSuperAdminEmail(admin_email)) {
      return res.status(400).json({
        success: false,
        message: SUPER_ADMIN_EMAIL_MESSAGE,
      });
    }

    if (admin_email !== undefined) {
      const err = emailFieldError("Admin email", admin_email);
      if (err) return res.status(400).json({ success: false, field: "admin_email", message: err });
      const used = await assertEmailAvailable(admin_email, { label: "Admin email", exclude: { schoolId: req.params.id } });
      if (used) return res.status(400).json({ success: false, field: "admin_email", message: used });
    }
    if (contact_email !== undefined && String(contact_email).trim()) {
      const err = emailFieldError("Contact email", contact_email);
      if (err) return res.status(400).json({ success: false, field: "contact_email", message: err });
      const used = await assertEmailAvailable(contact_email, { label: "Contact email", exclude: { schoolId: req.params.id } });
      if (used) return res.status(400).json({ success: false, field: "contact_email", message: used });
    }

    // â”€â”€ 2. HANDLE PASSWORD â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    if (admin_password) {
      updateData.temp_password  = admin_password;
      updateData.admin_password = await bcrypt.hash(admin_password, 10);
    }

    // â”€â”€ 3. HANDLE LOGO â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    if (req.file) {
      const uploaded = await uploadToCloudinary(req.file, "schools");
      updateData.school_logo = uploaded.url;
    }

    // â”€â”€ 4. HANDLE MODULES â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    if (subscribed_modules) {
      let modules = [];

      try {
        modules = JSON.parse(subscribed_modules);
      } catch {
        return res.status(400).json({
          success: false,
          message: "Invalid modules format. Must be a JSON array.",
        });
      }

      if (!Array.isArray(modules) || modules.length === 0) {
        return res.status(400).json({
          success: false,
          message: "At least one module must be selected.",
        });
      }

      const invalidModules = modules.filter((m) => !MODULE_KEYS.includes(m));
      if (invalidModules.length > 0) {
        return res.status(400).json({
          success: false,
          message: `Invalid module(s): ${invalidModules.join(", ")}`,
        });
      }

      updateData.subscribed_modules = modules;
    }

    // â”€â”€ 5. NOTHING TO UPDATE â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    if (Object.keys(updateData).length === 0) {
      return res.status(400).json({
        success: false,
        message: "No fields provided to update.",
      });
    }

    // â”€â”€ 6. UPDATE â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    const school = await School.findByIdAndUpdate(
      req.params.id,
      updateData,
      { new: true, runValidators: true }
    );

    if (!school) {
      return res.status(404).json({
        success: false,
        message: "School not found.",
      });
    }

    if (school.subscribed_modules?.includes("house")) {
      await ensureDefaultHouses(school._id);
    }

    return res.json({
      success: true,
      message: "School updated successfully",
      data: school,
    });

  } catch (error) {
    if (error?.code === 11000) {
      return res.status(400).json({
        success: false,
        message: duplicateKeyMessage(error),
        field: duplicateKeyField(error),
      });
    }
    next(error);
  }
};

/* ---------------- DELETE SCHOOL ---------------- */

export const deleteSchool = async (req, res, next) => {
  try {
    await School.findByIdAndDelete(req.params.id);

    res.json({
      success: true,
      message: "School deleted successfully",
    });
  } catch (error) {
    next(error);
  }
};

/* ---------------- SCHOOL SELF-SERVE RAZORPAY SETTINGS ---------------- */

/** Branding for report headers/footers (logo, name, address, contact). */
export const getMySchoolBranding = async (req, res, next) => {
  try {
    const schoolId = req.user?.school_id;
    if (!schoolId) {
      return res.status(400).json({
        success: false,
        message: "School context required",
      });
    }

    const school = await School.findById(schoolId)
      .select("school_name school_logo address contact_phone contact_email")
      .lean();
    if (!school) {
      return res.status(404).json({
        success: false,
        message: "School not found",
      });
    }

    return res.json({
      success: true,
      data: {
        name: school.school_name || "",
        logo: school.school_logo || "",
        address: school.address || "",
        phone: school.contact_phone || "",
        email: school.contact_email || "",
      },
    });
  } catch (error) {
    next(error);
  }
};

/** School-admin self-service profile update. Super-admin-only fields stay hidden. */
export const updateMySchoolProfile = async (req, res, next) => {
  try {
    const schoolId = req.user?.school_id;
    if (!schoolId) {
      return res.status(400).json({
        success: false,
        message: "School context required",
      });
    }

    const updateData = {};
    const text = (value, field, max) => {
      if (value === undefined || value === null) return undefined;
      const cleaned = String(value).replace(/[\u0000-\u001f\u007f]/g, "").trim();
      if (cleaned.length > max) {
        throw Object.assign(new Error(`${field} is too long (max ${max} characters)`), {
          statusCode: 400,
        });
      }
      return cleaned;
    };

    if (req.body?.school_name !== undefined) {
      const name = text(req.body.school_name, "School name", 200);
      if (!name) {
        return res.status(400).json({
          success: false,
          message: "School name is required",
        });
      }
      updateData.school_name = name;
    }

    if (req.body?.address !== undefined) {
      updateData.address = text(req.body.address, "Address", 1000) || "";
    }

    if (req.body?.contact_email !== undefined) {
      const email = text(req.body.contact_email, "Email", 200) || "";
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({
          success: false,
          message: "Enter a valid contact email",
        });
      }
      if (email) {
        const usedContact = await assertEmailAvailable(email, {
          label: "Contact email",
          exclude: { schoolId },
        });
        if (usedContact) {
          return res.status(400).json({ success: false, message: usedContact });
        }
      }
      updateData.contact_email = email;
    }

    if (req.body?.contact_phone !== undefined) {
      updateData.contact_phone = text(req.body.contact_phone, "Phone", 40) || "";
    }

    if (req.file) {
      const uploaded = await uploadToCloudinary(req.file, "schools");
      updateData.school_logo = uploaded.url;
    } else if (parseBoolean(req.body?.removeLogo, false)) {
      updateData.school_logo = null;
    }

    if (Object.keys(updateData).length === 0) {
      return res.status(400).json({
        success: false,
        message: "No profile fields provided to update",
      });
    }

    const school = await School.findByIdAndUpdate(
      schoolId,
      { $set: updateData },
      { new: true, runValidators: true },
    ).select("school_name school_logo address contact_phone contact_email");

    if (!school) {
      return res.status(404).json({
        success: false,
        message: "School not found",
      });
    }

    return res.json({
      success: true,
      message: "School profile updated successfully",
      data: {
        name: school.school_name || "",
        logo: school.school_logo || "",
        address: school.address || "",
        phone: school.contact_phone || "",
        email: school.contact_email || "",
      },
    });
  } catch (error) {
    if (error?.statusCode) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
    }
    next(error);
  }
};

export const getMySchoolRazorpay = async (req, res, next) => {
  try {
    const schoolId = req.user?.school_id;
    if (!schoolId) {
      return res.status(400).json({
        success: false,
        message: "School context required",
      });
    }

    const school = await School.findById(schoolId).select("razorpayKeyId razorpayKeySecret");
    if (!school) {
      return res.status(404).json({
        success: false,
        message: "School not found",
      });
    }

    res.json({
      success: true,
      data: {
        razorpayKeyId: school.razorpayKeyId || "",
        hasSecret: !!school.razorpayKeySecret,
      },
    });
  } catch (error) {
    next(error);
  }
};

export const updateMySchoolRazorpay = async (req, res, next) => {
  try {
    const schoolId = req.user?.school_id;
    if (!schoolId) {
      return res.status(400).json({
        success: false,
        message: "School context required",
      });
    }

    const { razorpayKeyId, razorpayKeySecret } = req.body;
    const keyId = razorpayKeyId !== undefined ? String(razorpayKeyId).trim() : undefined;

    if (keyId !== undefined) {
      if (!keyId) {
        return res.status(400).json({
          success: false,
          message: "Razorpay Key ID is required",
        });
      }
      if (isMockRazorpayKey(keyId) || !isValidRazorpayKeyId(keyId)) {
        return res.status(400).json({
          success: false,
          message:
            "Enter a valid Razorpay Key ID from the dashboard (starts with rzp_test_ or rzp_live_).",
        });
      }
    }

    const updateData = {};
    if (keyId !== undefined) updateData.razorpayKeyId = keyId;
    if (razorpayKeySecret !== undefined && razorpayKeySecret !== "") {
      updateData.razorpayKeySecret = String(razorpayKeySecret).trim();
    }

    const school = await School.findByIdAndUpdate(
      schoolId,
      { $set: updateData },
      { returnDocument: "after", runValidators: true },
    );

    res.json({
      success: true,
      message: "Razorpay credentials updated successfully",
      data: {
        razorpayKeyId: school.razorpayKeyId || "",
        hasSecret: !!school.razorpayKeySecret,
        mode: String(school.razorpayKeyId || "").startsWith("rzp_live_")
          ? "live"
          : "test",
      },
    });
  } catch (error) {
    next(error);
  }
};

export const testMySchoolRazorpay = async (req, res, next) => {
  try {
    const schoolId = req.user?.school_id;
    if (!schoolId) {
      return res.status(400).json({
        success: false,
        message: "School context required",
      });
    }

    const school = await School.findById(schoolId).select(
      "razorpayKeyId razorpayKeySecret school_name",
    );
    if (!school) {
      return res.status(404).json({
        success: false,
        message: "School not found",
      });
    }

    if (!school.razorpayKeyId || !school.razorpayKeySecret) {
      return res.status(400).json({
        success: false,
        message: "Save Razorpay Key ID and Secret first.",
      });
    }

    if (
      isMockRazorpayKey(school.razorpayKeyId) ||
      !isValidRazorpayKeyId(school.razorpayKeyId)
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Current Key ID is invalid. Paste real keys from Razorpay Dashboard.",
      });
    }

    const razorpay = new Razorpay({
      key_id: school.razorpayKeyId,
      key_secret: school.razorpayKeySecret,
    });

    // Tiny order proves both key + secret are accepted by Razorpay
    const order = await razorpay.orders.create({
      amount: 100, // â‚¹1 in paise
      currency: "INR",
      receipt: `keytest_${Date.now()}`.slice(0, 40),
      notes: { purpose: "razorpay_key_setup_test" },
    });

    res.json({
      success: true,
      message: "Razorpay keys are working. Checkout is ready for parents.",
      data: {
        razorpayKeyId: school.razorpayKeyId,
        mode: school.razorpayKeyId.startsWith("rzp_live_") ? "live" : "test",
        testOrderId: order.id,
        amount: order.amount,
        currency: order.currency,
      },
    });
  } catch (error) {
    console.error("Razorpay key test failed:", error);
    return res.status(400).json({
      success: false,
      message:
        error?.error?.description ||
        error?.message ||
        "Razorpay rejected these keys. Check Key ID and Secret.",
    });
  }
};

