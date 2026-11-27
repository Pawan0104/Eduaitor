import mongoose from "mongoose";

/**
 * School-owned receipt counter for the fee-new module only.
 * Never import or use the legacy Counter / ReceiptCounter models here.
 */
const feeNewCounterSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true },
    schoolId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "School",
      required: true,
    },
    seq: { type: Number, default: 0 },
  },
  { timestamps: true },
);

feeNewCounterSchema.statics.nextReceiptSequence = async function (
  schoolId,
  session = null,
) {
  const _id = `FNRCP:${String(schoolId)}`;
  const options = { new: true, upsert: true };
  if (session) options.session = session;

  const counter = await this.findOneAndUpdate(
    { _id, schoolId },
    { $inc: { seq: 1 }, $setOnInsert: { schoolId } },
    options,
  );
  return counter.seq;
};

export default mongoose.model("FeeNewCounter", feeNewCounterSchema);
