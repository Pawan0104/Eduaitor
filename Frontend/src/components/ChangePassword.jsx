import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { FaLock, FaEye, FaEyeSlash } from "react-icons/fa";
import axios from "axios";
import { toast } from "react-toastify";
import { applyApiError } from "../utils/formErrors";

const API = import.meta.env.VITE_API_URL;

export default function ChangePassword() {
  const [form, setForm] = useState({
    newPassword: "",
    confirmPassword: "",
  });
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});

  const navigate = useNavigate();

  const validateField = (name, value, nextForm) => {
    if (name === "newPassword") {
      if (!value) return "Password is required.";
      if (value.length < 6) return "Password must be at least 6 characters.";
      return "";
    }
    if (name === "confirmPassword") {
      if (!value) return "Please confirm your password.";
      if (value !== nextForm.newPassword) return "Passwords do not match.";
      return "";
    }
    return "";
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    const nextForm = { ...form, [name]: value };
    setForm(nextForm);
    setFieldErrors((prev) => {
      const next = { ...prev, [name]: validateField(name, value, nextForm) };
      // keep confirmPassword in sync when newPassword changes
      if (name === "newPassword" && nextForm.confirmPassword) {
        next.confirmPassword = validateField("confirmPassword", nextForm.confirmPassword, nextForm);
      }
      return next;
    });
  };

  const handleBlur = (e) => {
    const { name, value } = e.target;
    setFieldErrors((prev) => ({
      ...prev,
      [name]: validateField(name, value, form),
      ...(name === "newPassword" && form.confirmPassword
        ? { confirmPassword: validateField("confirmPassword", form.confirmPassword, { ...form, newPassword: value }) }
        : {}),
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const e2 = {
      newPassword: validateField("newPassword", form.newPassword, form),
      confirmPassword: validateField("confirmPassword", form.confirmPassword, form),
    };
    Object.keys(e2).forEach((k) => { if (!e2[k]) delete e2[k]; });
    if (Object.keys(e2).length) { setFieldErrors((prev) => ({ ...prev, ...e2 })); return; }
    setFieldErrors({});

    try {
      setLoading(true);
      await axios.post(
        `${API}/auth/change-password`,
        { newPassword: form.newPassword },
        { withCredentials: true }
      );

      toast.success("Password changed successfully! Please log in again.");
      navigate("/login");
    } catch (err) {
      applyApiError(err, {
        setFieldErrors,
        fallback: "Failed to change password.",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="app-safe-top min-h-screen flex items-center justify-center bg-gradient-to-br from-[#e6edf8] via-[#d7e2f5] to-[#eef1fb] p-6">
      <div className="w-full max-w-md bg-white/80 backdrop-blur-xl shadow-xl rounded-2xl p-8 border border-white/40">
        {/* Header */}
        <div className="text-center mb-8">
          <FaLock className="mx-auto text-4xl text-indigo-500 mb-3" />
          <h2 className="text-2xl font-bold text-gray-700">
            Set New Password
          </h2>
          <p className="text-gray-500 text-sm mt-1">
            Choose a new password for your account. This is optional if you
            arrived here from settings.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          {/* New Password */}
          <div>
            <div className="relative">
              <FaLock className="absolute left-4 top-4 text-gray-400" />
              <input
                type={showNew ? "text" : "password"}
                name="newPassword"
                placeholder="New Password"
                value={form.newPassword}
                onChange={handleChange} onBlur={handleBlur}
                required
                className={`w-full pl-11 pr-10 py-3 rounded-xl border focus:ring-2 focus:ring-indigo-400 outline-none ${fieldErrors.newPassword ? "border-red-400" : "border-gray-200"}`}
              />
              <div
                onClick={() => setShowNew(!showNew)}
                className="absolute right-4 top-4 cursor-pointer text-gray-400"
              >
                {showNew ? <FaEyeSlash /> : <FaEye />}
              </div>
            </div>
            {fieldErrors.newPassword && <p className="mt-1 text-xs text-red-500">{fieldErrors.newPassword}</p>}
          </div>

          {/* Confirm Password */}
          <div>
            <div className="relative">
              <FaLock className="absolute left-4 top-4 text-gray-400" />
              <input
                type={showConfirm ? "text" : "password"}
                name="confirmPassword"
                placeholder="Confirm New Password"
                value={form.confirmPassword}
                onChange={handleChange} onBlur={handleBlur}
                required
                className={`w-full pl-11 pr-10 py-3 rounded-xl border focus:ring-2 focus:ring-indigo-400 outline-none ${fieldErrors.confirmPassword ? "border-red-400" : "border-gray-200"}`}
              />
              <div
                onClick={() => setShowConfirm(!showConfirm)}
                className="absolute right-4 top-4 cursor-pointer text-gray-400"
              >
                {showConfirm ? <FaEyeSlash /> : <FaEye />}
              </div>
            </div>
            {fieldErrors.confirmPassword && <p className="mt-1 text-xs text-red-500">{fieldErrors.confirmPassword}</p>}
          </div>

          {/* Submit */}
          <button
            type="submit"
            disabled={loading}
            className={`w-full py-3 rounded-xl text-white font-semibold transition shadow-md
              ${
                loading
                  ? "bg-gray-400 cursor-not-allowed"
                  : "bg-gradient-to-r from-purple-500 to-indigo-500 hover:opacity-90"
              }`}
          >
            {loading ? (
              <div className="flex items-center justify-center gap-2">
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                Updating...
              </div>
            ) : (
              "Update Password"
            )}
          </button>
        </form>
      </div>
    </div>
  );
}