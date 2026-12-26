import mongoose from "mongoose";

/** Personal account details that have no home on role-specific records. */
const accountProfileSchema = new mongoose.Schema(
  {
    /** Stable key derived from the authenticated token — never from the client. */
    ownerKey: { type: String, required: true, unique: true, index: true },
    photo: {
      type: new mongoose.Schema(
        { url: String, public_id: String, type: String },
        { _id: false },
      ),
      default: null,
    },
    phone: { type: String, default: "" },
    address: { type: String, default: "" },
    gender: { type: String, default: "" },
    dob: { type: String, default: "" },
  },
  { timestamps: true },
);

const AccountProfile =
  mongoose.models.AccountProfile ||
  mongoose.model("AccountProfile", accountProfileSchema);

export default AccountProfile;
