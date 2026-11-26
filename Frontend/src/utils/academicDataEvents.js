export const ACADEMIC_DATA_CHANGED = "eduaitor:academic-data-changed";

/** Notify other pages (e.g. Add Student) that classes or streams changed. */
export const notifyAcademicDataChanged = () => {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(ACADEMIC_DATA_CHANGED));
  }
};
