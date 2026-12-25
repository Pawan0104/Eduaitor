import mongoose from "mongoose";

const employmentTypeSchema = {
  type: String,
  enum: ["Full-Time", "Part-Time", "Contract", "Visiting"],
  default: "Full-Time",
  // Older clients send "Full Time"/"Part Time"; normalize before the enum
  // validator so a non-teaching full-time employee saves without an error.
  set: (value) => {
    const raw = String(value || "").trim();
    if (!raw) return "Full-Time";
    const key = raw.toLowerCase().replace(/[\s_]+/g, "-");
    if (key === "full-time" || key === "fulltime") return "Full-Time";
    if (key === "part-time" || key === "parttime") return "Part-Time";
    if (key === "contract") return "Contract";
    if (key === "visiting") return "Visiting";
    return raw;
  },
};

const staffSchema = new mongoose.Schema(
  {
    fullName: {
      type: String,
      required: true,
      trim: true,
    },

    email: {
      type: String,
      required: true,
      trim: true,
    },

    phone: {
      type: String,
    },

    dob: {
      type: Date,
    },

    gender: {
      type: String,
      enum: ["Male", "Female", "Other"],
    },

    address: {
      type: String,
    },

    photo: {
      type: new mongoose.Schema(
        {
          url:       { type: String },
          public_id: { type: String },
          type:      { type: String },
        },
        { _id: false },
      ),
      default: null,
    },

    // ── STAFF SPECIFIC ────────────────────────────
    staffRole: {
      type: String,
      enum: [
        "principal",
        "administrator",
        "librarian",
        "teacher",
        "accountant",
        "receptionist",
        "counselor",
        "security_guard",
        "hostel_warden",
        "driver",
        "other",
      ],
      required: true,
    },

    staffRoleCustom: {
      type: String, // filled only when staffRole === "other"
      default: null,
    },

    staffId: {
      type: String,
      required: true,
    },

    joiningDate: {
      type: Date,
    },

    employmentType: employmentTypeSchema,

    /** PAN and Aadhaar are the required government IDs for every staff member. */
    panNumber: {
      type: String,
      default: "",
      trim: true,
    },

    aadhaarNumber: {
      type: String,
      default: "",
      trim: true,
    },

    salary: {
      type: Number,
    },

    // ── PERMISSIONS ───────────────────────────────
    // which modules this staff member can access
    // usually synced from customRoleId (school-defined role)
    permissions: {
      type: [String],
      default: [],
    },

    /** Granular sub-module grants. Empty means inherit all sub-modules under `permissions`. */
    submodulePermissions: {
      type: [String],
      default: [],
    },

    /** School-level custom role — source of truth for permissions when set */
    customRoleId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "SchoolStaffRole",
      default: null,
    },

    isAdminGroup: {
      type: Boolean,
      default: false,
    },

    /**
     * Set when this staff member also acts as a hostel warden.
     * Warden duties are authorised through the "hostel" module permission,
     * so this flag only records the extra responsibility.
     */
    isHostelWarden: {
      type: Boolean,
      default: false,
    },

    // ── AUTH ──────────────────────────────────────
    username: {
      type: String,
    },

    password: {
      type: String,
    },

    temp_password: {
      type: String,
    },

    firstTimeLogin: {
      type: Boolean,
      default: true,
    },

    // ── SCHOOL ───────────────────────────────────
    schoolId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "School",
      required: true,
    },

    // ── STATUS ───────────────────────────────────
    status: {
      type: String,
      enum: ["Active", "Inactive"],
      default: "Active",
    },

    /** Set when staff is registered — ID card becomes available for download */
    idCardIssuedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true },
);

// unique staffId per school — same pattern as teacher
staffSchema.index({ schoolId: 1, staffId: 1 }, { unique: true });

// unique email per school
staffSchema.index({ schoolId: 1, email: 1 }, { unique: true });

const Staff = mongoose.models.Staff || mongoose.model("Staff", staffSchema);

export default Staff;