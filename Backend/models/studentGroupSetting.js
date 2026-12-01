import mongoose from "mongoose";

import { DEFAULT_ENABLED_GROUP_TYPES } from "../constants/studentGroups.js";

/**
 * Per-school automation switches for student groups. Kept separate from the
 * School document so fee configuration can evolve without a settings migration.
 */
const studentGroupSettingSchema = new mongoose.Schema(
  {
    schoolId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "School",
      required: true,
      unique: true,
    },
    enabledGroupTypes: {
      type: [String],
      default: () => [...DEFAULT_ENABLED_GROUP_TYPES],
    },
    autoAssign: { type: Boolean, default: true },
    autoApplyFeeMapping: { type: Boolean, default: true },
    updatedBy: { type: Object, default: null },
  },
  { timestamps: true },
);

export default mongoose.model("StudentGroupSetting", studentGroupSettingSchema);
