import { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { scopedStorageKey } from "../utils/schoolStorageScope";

const STORAGE_PREFIX = "eduaitor.academicSetup.selectedClassId";

const storageKey = () => scopedStorageKey(STORAGE_PREFIX, "value");

export const getSelectedClassId = () => {
  try {
    return localStorage.getItem(storageKey()) || "";
  } catch {
    return "";
  }
};

export const writeSelectedClassId = (classId) => {
  try {
    const key = storageKey();
    if (classId) localStorage.setItem(key, String(classId));
    else localStorage.removeItem(key);
  } catch {
    // Storage can be unavailable in private/embedded browsers — state still works.
  }
};

/** Shared class selection for every Academic Curriculum & Class Setup step. */
export default function useSelectedClassId() {
  const { user } = useAuth();
  const schoolKey = String(user?.school_id || user?.schoolId || "");
  const [selectedClassId, setSelectedClassIdState] = useState(getSelectedClassId);

  // The school scope comes from the current JWT. If a parent switches active
  // child/school without a page reload, load that school's own selection.
  useEffect(() => {
    setSelectedClassIdState(getSelectedClassId());
  }, [schoolKey]);

  const setSelectedClassId = (classId) => {
    setSelectedClassIdState(classId);
    writeSelectedClassId(classId);
  };

  return [selectedClassId, setSelectedClassId];
}
