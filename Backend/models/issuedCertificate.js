import mongoose from "mongoose";

const issuedCertificateSchema = new mongoose.Schema(
  {
    schoolId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "School",
      required: true,
      index: true,
    },
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Student",
      required: true,
      index: true,
    },
    certificateType: {
      type: String,
      enum: [
        "transfer",
        "character",
        "bonafide",
        "fee_structure",
        "id_card",
        "report_card",
      ],
      default: "transfer",
    },
    label: { type: String, default: "" },
    certificateNo: { type: String, default: "" },
    issueDate: { type: Date, default: Date.now },
    conduct: { type: String, default: "" },
    remarks: { type: String, default: "" },
    issuedBy: { type: mongoose.Schema.Types.ObjectId, default: null },
    issuedByName: { type: String, default: "" },
    issuedByRole: { type: String, default: "" },
  },
  { timestamps: true },
);

issuedCertificateSchema.index({ schoolId: 1, studentId: 1, createdAt: -1 });

export default mongoose.model("IssuedCertificate", issuedCertificateSchema);
