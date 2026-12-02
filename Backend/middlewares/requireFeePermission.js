import { resolveFreshPermissions } from "../utils/submoduleAccess.js";

const FEE_GRANULAR_PERMISSIONS = [
  "finance.fee.view",
  "finance.fee.configure",
  "finance.fee.assign",
  "finance.fee.approve",
  "finance.fee.collect",
  "finance.fee.refund",
  "finance.fee.audit",
];

const LEGACY_FEE_PERMISSIONS = [
  "finance.feeManagementNew",
  "finance.feeManagement",
  "finance.feeManagementMerged",
  "fees.structure",
  "fees.collection",
  "fees.receipt",
  "fees.history",
  "fees.financialReport",
  "fees.defaulters",
  "fees",
  "*",
  "all",
];

const has = (list, value) => Array.isArray(list) && list.includes(value);

/**
 * Separate Fee Management (New) action permissions while retaining backwards
 * compatibility with schools that only granted the whole fee module.
 */
export function requireFeePermission(required) {
  return async (req, res, next) => {
    try {
      if (req.user?.role === "school_admin" || req.user?.role === "super_admin") {
        return next();
      }

      const fresh = await resolveFreshPermissions(req);
      if (!fresh) return next();

      if (!fresh.hasExplicitSubmodules || fresh.submodulePermissions.length === 0) {
        return next();
      }

      const grants = fresh.submodulePermissions;
      const hasLegacy = LEGACY_FEE_PERMISSIONS.some((id) => has(grants, id));
      const hasGranular = has(grants, `finance.fee.${required}`);
      const hasAnyGranular = FEE_GRANULAR_PERMISSIONS.some((id) => has(grants, id));
      const allowed =
        hasLegacy ||
        hasGranular ||
        (required === "view" && hasAnyGranular);

      if (!allowed) {
        return res.status(403).json({
          success: false,
          message: `Missing finance.fee.${required} permission.`,
        });
      }
      return next();
    } catch (error) {
      return next(error);
    }
  };
}
