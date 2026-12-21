import mongoose from "mongoose";

const pickupPhotoSchema = new mongoose.Schema(
  {
    url: { type: String },
    public_id: { type: String },
    type: { type: String },
  },
  { _id: false }
);

const otpCipherSchema = new mongoose.Schema(
  {
    iv: { type: String },
    authTag: { type: String },
    data: { type: String },
  },
  { _id: false }
);

const auditEventSchema = new mongoose.Schema(
  {
    event: { type: String, required: true },
    actorId: { type: mongoose.Schema.Types.ObjectId, default: null },
    actorName: { type: String, default: null },
    actorRole: { type: String, default: null },
    result: { type: String, default: "success" },
    remarks: { type: String, default: null },
    at: { type: Date, default: Date.now },
  },
  { _id: false }
);

const smsLogSchema = new mongoose.Schema(
  {
    purpose: { type: String, required: true },
    recipientContactId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    maskedMobile: { type: String, default: null },
    dispatchStatus: {
      type: String,
      enum: ["not_required", "sent", "failed"],
      default: "failed",
    },
    provider: { type: String, default: null },
    providerMessageId: { type: String, default: null },
    failureReason: { type: String, default: null },
    sentAt: { type: Date, default: null },
  },
  { _id: false }
);

const pickupRequestSchema = new mongoose.Schema(
  {
    schoolId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "School",
      required: true,
    },
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Student",
      required: true,
    },
    initiatedByParentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Student",
      required: true,
    },

    selectedContactId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "StudentPickupContact",
      default: null,
    },
    selectedContactType: {
      type: String,
      enum: ["Parent", "Guardian"],
      required: true,
    },
    selectedContactSlot: {
      type: String,
      enum: ["Father", "Mother", "Guardian1", "Guardian2"],
      required: true,
    },

    /** Snapshot — gate operations must not change when the request changes. */
    pickupPerson: {
      name: { type: String, required: true },
      relation: { type: String, required: true },
      mobile: { type: String, required: true },
      photo: { type: pickupPhotoSchema, default: null },
      /** Government ID captured from the parent; guard must match it. */
      idType: {
        type: String,
        enum: ["Aadhaar", "PAN", "Driving License", "Voter ID"],
        default: null,
      },
      idNumber: { type: String, default: null },
    },

    status: {
      type: String,
      enum: [
        "request_created",
        "otp_generated",
        "verified_entry_authorized",
        "awaiting_teacher_handover",
        "handover_confirmed",
        "released_by_security",
        "completed_exit_confirmed",
        "cancelled",
        "expired",
        "authentication_failed",
        "mismatch_reported",
      ],
      default: "request_created",
    },

    otpSalt: { type: String, default: null },
    otpHash: { type: String, default: null },
    otpCipher: { type: otpCipherSchema, default: null },
    otpGeneratedAt: { type: Date, default: null },
    otpExpiresAt: { type: Date, default: null },
    otpAttempts: { type: Number, default: 0 },
    otpLocked: { type: Boolean, default: false },
    otpUsed: { type: Boolean, default: false },
    otpVerifiedAt: { type: Date, default: null },
    lastOtpSentAt: { type: Date, default: null },
    otpDeliveryStatus: {
      type: String,
      enum: ["not_required", "sent", "failed"],
      default: "not_required",
    },
    otpDeliveryFailureReason: { type: String, default: null },

    blocked: { type: Boolean, default: false },
    blockReason: { type: String, default: null },

    verifiedBy: { type: mongoose.Schema.Types.ObjectId, default: null },
    verifiedByName: { type: String, default: null },
    verifiedByRole: { type: String, default: null },
    entryAuthorizedAt: { type: Date, default: null },

    approvedBy: { type: mongoose.Schema.Types.ObjectId, default: null },
    approvedByName: { type: String, default: null },
    approvedByRole: { type: String, default: null },
    approvedAt: { type: Date, default: null },

    handoverConfirmedBy: { type: mongoose.Schema.Types.ObjectId, default: null },
    handoverConfirmedByName: { type: String, default: null },
    handoverConfirmedByRole: { type: String, default: null },
    handoverConfirmedAt: { type: Date, default: null },

    releasedBy: { type: mongoose.Schema.Types.ObjectId, default: null },
    releasedByName: { type: String, default: null },
    releasedByRole: { type: String, default: null },
    releasedAt: { type: Date, default: null },

    exitConfirmedBy: { type: mongoose.Schema.Types.ObjectId, default: null },
    exitConfirmedByName: { type: String, default: null },
    exitConfirmedAt: { type: Date, default: null },

    cancelledAt: { type: Date, default: null },

    smsLogs: { type: [smsLogSchema], default: [] },
    auditTrail: { type: [auditEventSchema], default: [] },
  },
  { timestamps: true }
);

pickupRequestSchema.index({ schoolId: 1, createdAt: -1 });
pickupRequestSchema.index({ studentId: 1, createdAt: -1 });
pickupRequestSchema.index({ schoolId: 1, status: 1 });

export default mongoose.model(
  "StudentPickupRequest",
  pickupRequestSchema
);
