const MIN_STAFF_AGE_YEARS = 18;

const toUtcDate = (value) => {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    return new Date(Date.UTC(value.getFullYear(), value.getMonth(), value.getDate()));
  }

  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value ?? ""));
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(0, 0, 0, 0);

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }

  return date;
};

const getLocalTodayAsUtc = (now = new Date()) =>
  new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));

export const validateStaffDob = (
  value,
  { label = "Staff member", minAge = MIN_STAFF_AGE_YEARS } = {},
) => {
  if (value === undefined || value === null || !String(value).trim()) {
    return "Please select date of birth.";
  }

  const dob = toUtcDate(value);
  if (!dob) return "Please enter a valid date of birth.";

  const today = getLocalTodayAsUtc();
  if (dob.getTime() > today.getTime()) {
    return "Date of birth cannot be in the future.";
  }

  let age = today.getUTCFullYear() - dob.getUTCFullYear();
  const beforeBirthday =
    today.getUTCMonth() < dob.getUTCMonth() ||
    (today.getUTCMonth() === dob.getUTCMonth() &&
      today.getUTCDate() < dob.getUTCDate());

  if (beforeBirthday) age -= 1;
  if (age < minAge) {
    return `${label} must be at least ${minAge} years old.`;
  }

  return null;
};
