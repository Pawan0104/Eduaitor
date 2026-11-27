import mongoose from "mongoose";
import sessionScopedPlugin from "../utils/sessionPlugin.js";

/** Immutable audit trail for every fee-new mutation. */
const feeNewAuditLogSchema = new mongoose.Schema(
  {
    schoolId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "School",
      required: true,
    },
    academicYear: { type: String, default: "" },
    action: { type: String, required: true, trim: true },
    entityType: { type: String, required: true, trim: true },
    entityId: { type: String, trim: true, default: "" },
    actor: {
      id: { type: String, default: "" },
      role: { type: String, default: "" },
      email: { type: String, default: "" },
      name: { type: String, default: "" },
    },
    summary: { type: String, trim: true, default: "" },
    at: { type: Date, default: Date.now },
  },
  { timestamps: true },
);

feeNewAuditLogSchema.index({ schoolId: 1, at: -1 });
feeNewAuditLogSchema.index({ schoolId: 1, action: 1 });
feeNewAuditLogSchema.index({ schoolId: 1, entityType: 1, entityId: 1 });

feeNewAuditLogSchema.plugin(sessionScopedPlugin);

export default mongoose.model("FeeNewAuditLog", feeNewAuditLogSchema);
