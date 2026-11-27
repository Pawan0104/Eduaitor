import { useCallback, useEffect, useRef, useState } from "react";
import axios from "axios";
import { useAuth } from "../context/AuthContext";
import { normalizeSchoolBranding } from "../utils/reportBranding";

const API = import.meta.env.VITE_API_URL;

const EMPTY_BRANDING = {
  name: "",
  logo: "",
  address: "",
  phone: "",
  email: "",
};

/**
 * Loads school logo/name/address/contact for report headers & footers.
 */
export default function useSchoolBranding() {
  const { user } = useAuth();
  const schoolKey = String(user?.school_id || user?.schoolId || "");
  const [branding, setBranding] = useState(EMPTY_BRANDING);
  const [loading, setLoading] = useState(true);
  const requestRef = useRef(0);

  const refresh = useCallback(async () => {
    const requestId = ++requestRef.current;
    try {
      setBranding(EMPTY_BRANDING);
      setLoading(true);
      const { data } = await axios.get(`${API}/schools/me/branding`, {
        withCredentials: true,
      });
      if (requestId !== requestRef.current) return;
      if (data?.success) {
        setBranding(normalizeSchoolBranding(data.data));
      }
    } catch {
      if (requestId === requestRef.current) setBranding(EMPTY_BRANDING);
    } finally {
      if (requestId === requestRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh, schoolKey]);

  return { branding, loading, refresh };
}
