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

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
    if (fieldErrors[e.target.name]) {
      setFieldErrors((p) => ({ ...p, [e.target.name]: "" }));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const e2 = {};
    if (form.newPassword.length < 6) e2.newPassword = "Password must be at least 6 characters.";
    if (form.newPassword !== form.confirmPassword) e2.confirmPassword = "Passwords do not match.";
    if (Object.keys(e2).length) { setFieldErrors(e2); return; }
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
                onChange={handleChange}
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
                onChange={handleChange}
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