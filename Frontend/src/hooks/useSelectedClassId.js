import { useState } from "react";

const STORAGE_KEY = "eduaitor.academicSetup.selectedClassId";

export const getSelectedClassId = () => {
  try {
    return localStorage.getItem(STORAGE_KEY) || "";
  } catch {
    return "";
  }
};

export const writeSelectedClassId = (classId) => {
  try {
    if (classId) localStorage.setItem(STORAGE_KEY, String(classId));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage can be unavailable in private/embedded browsers — state still works.
  }
};

/** Shared class selection for every Academic Curriculum & Class Setup step. */
export default function useSelectedClassId() {
  const [selectedClassId, setSelectedClassIdState] = useState(getSelectedClassId);

  const setSelectedClassId = (classId) => {
    setSelectedClassIdState(classId);
    writeSelectedClassId(classId);
  };

  return [selectedClassId, setSelectedClassId];
}
