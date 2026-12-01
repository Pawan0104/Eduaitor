/**
 * Canonical student-group categories used by the fee automation engine.
 * The codes are stable; labels may be shown to users without persisting them.
 */
export const STUDENT_GROUP_TYPES = [
  {
    code: "DAY_SCHOLAR",
    label: "Day Scholar",
    description: "Hostel: No · Day Boarding: No · Transport: No",
  },
  {
    code: "DAY_SCHOLAR_TRANSPORT",
    label: "Day Scholar with Transport",
    description: "Hostel: No · Day Boarding: No · Transport: Yes",
  },
  {
    code: "RESIDENTIAL",
    label: "Residential",
    description: "Hostel: Yes · Day Boarding: No",
  },
  {
    code: "DAY_BOARDING",
    label: "Day Boarding",
    description: "Hostel: No · Day Boarding: Yes · Transport: No",
  },
  {
    code: "DAY_BOARDING_TRANSPORT",
    label: "Day Boarding with Transport",
    description: "Hostel: No · Day Boarding: Yes · Transport: Yes",
  },
];

export const STUDENT_GROUP_TYPE_CODES = STUDENT_GROUP_TYPES.map(
  (item) => item.code,
);

export const STUDENT_GROUP_TYPE_BY_CODE = new Map(
  STUDENT_GROUP_TYPES.map((item) => [item.code, item]),
);

export const STUDENT_GROUP_TYPE_LABEL = (code) =>
  STUDENT_GROUP_TYPE_BY_CODE.get(code)?.label || code || "Unassigned";

export const STUDENT_GROUP_SOURCES = [
  "Bulk Import",
  "Admission",
  "Student Profile",
  "Hostel",
  "Day Boarding",
  "Transport",
  "Promotion",
  "Admin Override",
  "System Reconciliation",
  "Fee Automation",
];

export const DEFAULT_ENABLED_GROUP_TYPES = STUDENT_GROUP_TYPE_CODES;

/** Map student preferences to the canonical group type. */
export function resolveStudentGroupType({
  hostelOpted,
  dayBoardingOpted,
  transportOpted,
}) {
  if (hostelOpted === true && dayBoardingOpted === true) {
    return {
      code: null,
      error:
        "Hostel and Day Boarding cannot both be Yes. Choose one accommodation option.",
    };
  }
  if (hostelOpted === true) return { code: "RESIDENTIAL", error: "" };
  if (dayBoardingOpted === true && transportOpted === true) {
    return { code: "DAY_BOARDING_TRANSPORT", error: "" };
  }
  if (dayBoardingOpted === true) return { code: "DAY_BOARDING", error: "" };
  if (transportOpted === true) {
    return { code: "DAY_SCHOLAR_TRANSPORT", error: "" };
  }
  return { code: "DAY_SCHOLAR", error: "" };
}

export function studentGroupName({ className, groupType, academicYear }) {
  const label = STUDENT_GROUP_TYPE_LABEL(groupType);
  const classPart = className ? `${className} – ` : "";
  const yearPart = academicYear ? ` (${academicYear})` : "";
  return `${classPart}${label}${yearPart}`;
}
