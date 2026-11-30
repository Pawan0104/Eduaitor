import mongoose from "mongoose";

const contactPhotoSchema = new mongoose.Schema(
  {
    url: { type: String },
    public_id: { type: String },
    type: { type: String },
  },
  { _id: false }
);

const pickupContactSchema = new mongoose.Schema(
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

    contactType: {
      type: String,
      enum: ["Parent", "Guardian"],
      required: true,
    },

    /** Fixed slots keep the parent picker to Father / Mother / Guardian 1 / 2. */
    slot: {
      type: String,
      enum: ["Father", "Mother", "Guardian1", "Guardian2"],
      required: true,
    },

    name: { type: String, required: true, trim: true },
    relation: { type: String, required: true, trim: true },
    mobile: { type: String, required: true, trim: true },
    photo: { type: contactPhotoSchema, default: null },

    approvalStatus: {
      type: String,
      enum: ["Pending", "Approved", "Disabled"],
      default: "Approved",
    },
    activeFlag: { type: Boolean, default: true },

    notes: { type: String, default: null },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, default: null },
    approvedByName: { type: String, default: null },
    approvedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

pickupContactSchema.index(
  { schoolId: 1, studentId: 1, slot: 1 },
  { unique: true }
);
pickupContactSchema.index({ schoolId: 1, studentId: 1, approvalStatus: 1 });

export default mongoose.model(
  "StudentPickupContact",
  pickupContactSchema
);
