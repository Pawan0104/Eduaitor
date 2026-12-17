import { useCallback, useEffect, useState } from "react";
import { toast } from "react-toastify";
import {
  Building2,
  CreditCard,
  ImageIcon,
  Save,
  Trash2,
  Upload,
} from "lucide-react";
import api from "../config/axios";
import { useAuth } from "../context/AuthContext";

const DEFAULT_FEE_LABEL = "Prospectus / Form Fee";

const cardClass =
  "rounded-2xl border border-[rgb(var(--border))] bg-[rgb(var(--surface))] p-5 shadow-sm";
const inputClass =
  "w-full rounded-lg border border-[rgb(var(--border))] bg-[rgb(var(--bg))] px-3 py-2 text-sm text-[rgb(var(--text))] outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15";
const primaryButton =
  "inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60";
const secondaryButton =
  "inline-flex items-center gap-2 rounded-lg border border-[rgb(var(--border))] px-3 py-2 text-xs font-semibold text-[rgb(var(--text))] transition hover:bg-[rgb(var(--bg))] disabled:cursor-not-allowed disabled:opacity-60";

function Field({ label, hint, children }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-semibold text-[rgb(var(--text-muted))]">
        {label}
      </span>
      {children}
      {hint ? (
        <span className="mt-1 block text-[11px] text-[rgb(var(--text-muted))]">
          {hint}
        </span>
      ) : null}
    </label>
  );
}

function Toggle({ checked, onChange, disabled, label, hint }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div>
        <p className="text-sm font-semibold text-[rgb(var(--text))]">{label}</p>
        {hint ? (
          <p className="mt-0.5 text-xs text-[rgb(var(--text-muted))]">{hint}</p>
        ) : null}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative mt-0.5 h-7 w-12 shrink-0 rounded-full transition ${
          checked ? "bg-blue-600" : "bg-slate-300"
        } disabled:cursor-not-allowed disabled:opacity-60`}
      >
        <span
          className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition ${
            checked ? "left-6" : "left-1"
          }`}
        />
      </button>
    </div>
  );
}

export default function SchoolSettings() {
  const { fetchUser } = useAuth();
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState({
    name: "",
    address: "",
    email: "",
    phone: "",
    logo: "",
  });
  const [logoFile, setLogoFile] = useState(null);
  const [logoPreview, setLogoPreview] = useState("");
  const [removeLogo, setRemoveLogo] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);

  const [link, setLink] = useState(null);
  const [feeDraft, setFeeDraft] = useState({
    enabled: false,
    label: DEFAULT_FEE_LABEL,
    amount: "",
  });
  const [savingFee, setSavingFee] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [brandingRes, linkRes] = await Promise.all([
        api.get("/schools/me/branding"),
        api.get("/registrations/link"),
      ]);
      const branding = brandingRes.data?.data || {};
      setProfile({
        name: branding.name || "",
        address: branding.address || "",
        email: branding.email || "",
        phone: branding.phone || "",
        logo: branding.logo || "",
      });

      const config = linkRes.data?.data || null;
      setLink(config);
      setFeeDraft({
        enabled: Boolean(config?.prospectusFeeEnabled),
        label: config?.prospectusFeeLabel || DEFAULT_FEE_LABEL,
        amount:
          config?.prospectusFeeAmount === undefined ||
          config?.prospectusFeeAmount === null
            ? ""
            : String(config.prospectusFeeAmount),
      });
    } catch (error) {
      toast.error(
        error?.response?.data?.message || "Could not load school settings",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(
    () => () => {
      if (logoPreview) URL.revokeObjectURL(logoPreview);
    },
    [logoPreview],
  );

  const onLogoChange = (event) => {
    const file = event.target.files?.[0] || null;
    if (logoPreview) URL.revokeObjectURL(logoPreview);
    setLogoFile(file);
    setLogoPreview(file ? URL.createObjectURL(file) : "");
    setRemoveLogo(false);
    event.target.value = "";
  };

  const saveProfile = async (event) => {
    event.preventDefault();
    if (!profile.name.trim()) {
      toast.error("School name is required");
      return;
    }
    if (profile.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(profile.email.trim())) {
      toast.error("Enter a valid contact email");
      return;
    }

    setSavingProfile(true);
    const body = new FormData();
    body.append("school_name", profile.name.trim());
    body.append("address", profile.address || "");
    body.append("contact_email", profile.email.trim());
    body.append("contact_phone", profile.phone.trim());
    if (logoFile) body.append("school_logo", logoFile);
    else if (removeLogo) body.append("removeLogo", "true");

    try {
      const { data } = await api.put("/schools/me/profile", body);
      const next = data?.data || {};
      setProfile({
        name: next.name || "",
        address: next.address || "",
        email: next.email || "",
        phone: next.phone || "",
        logo: next.logo || "",
      });
      setLogoFile(null);
      setRemoveLogo(false);
      setLogoPreview("");
      await fetchUser();
      toast.success(data?.message || "School profile updated");
    } catch (error) {
      toast.error(
        error?.response?.data?.message || "Could not save school profile",
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const saveFee = async () => {
    if (!link) return;
    const rawAmount = feeDraft.amount === "" ? 0 : Number(feeDraft.amount);
    if (feeDraft.enabled && (!Number.isFinite(rawAmount) || rawAmount <= 0)) {
      toast.error("Enter a fee amount greater than 0");
      return;
    }

    setSavingFee(true);
    try {
      const amount = Number.isFinite(rawAmount)
        ? Math.round(rawAmount * 100) / 100
        : 0;
      const { data } = await api.put("/registrations/link", {
        ...link,
        prospectusFeeEnabled: feeDraft.enabled,
        prospectusFeeLabel: feeDraft.label.trim() || DEFAULT_FEE_LABEL,
        prospectusFeeAmount: feeDraft.enabled ? amount : 0,
      });
      const next = data?.data || {};
      setLink(next);
      setFeeDraft({
        enabled: Boolean(next.prospectusFeeEnabled),
        label: next.prospectusFeeLabel || DEFAULT_FEE_LABEL,
        amount:
          next.prospectusFeeAmount === undefined ||
          next.prospectusFeeAmount === null
            ? ""
            : String(next.prospectusFeeAmount),
      });
      toast.success(data?.message || "Admission form settings updated");
    } catch (error) {
      toast.error(
        error?.response?.data?.message || "Could not save admission settings",
      );
    } finally {
      setSavingFee(false);
    }
  };

  const displayedLogo = logoPreview || (removeLogo ? "" : profile.logo);

  return (
    <div className="min-h-screen p-4 text-[rgb(var(--text))] sm:p-6 lg:p-8">
      <div className="mx-auto max-w-5xl space-y-5">
        <div>
          <h1 className="text-2xl font-bold">School Settings</h1>
          <p className="mt-1 text-sm text-[rgb(var(--text-muted))]">
            Manage your school profile and basic admission form settings. These
            changes apply to your school only.
          </p>
        </div>

        {loading ? (
          <div className={cardClass}>
            <p className="text-sm text-[rgb(var(--text-muted))]">
              Loading settings…
            </p>
          </div>
        ) : (
          <>
            <form onSubmit={saveProfile} className={cardClass}>
              <div className="mb-5 flex items-center gap-3">
                <span className="rounded-lg bg-blue-50 p-2 text-blue-600">
                  <Building2 size={18} />
                </span>
                <div>
                  <h2 className="text-base font-bold">School profile</h2>
                  <p className="text-xs text-[rgb(var(--text-muted))]">
                    Used on reports, receipts and the public admission form.
                  </p>
                </div>
              </div>

              <div className="grid gap-6 md:grid-cols-[160px_1fr]">
                <div>
                  <span className="mb-1 block text-xs font-semibold text-[rgb(var(--text-muted))]">
                    School logo
                  </span>
                  {displayedLogo ? (
                    <img
                      src={displayedLogo}
                      alt="School logo preview"
                      className="mb-2 h-28 w-28 rounded-xl border border-[rgb(var(--border))] bg-white object-contain p-2"
                    />
                  ) : (
                    <div className="mb-2 flex h-28 w-28 flex-col items-center justify-center rounded-xl border border-dashed border-[rgb(var(--border))] bg-[rgb(var(--bg))] text-[rgb(var(--text-muted))]">
                      <ImageIcon size={24} />
                      <span className="mt-1 text-[10px]">No logo</span>
                    </div>
                  )}
                  <label className={secondaryButton}>
                    <Upload size={13} /> Change
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={onLogoChange}
                    />
                  </label>
                  {logoFile ? (
                    <p className="mt-2 break-all text-[11px] text-blue-600">
                      {logoFile.name}
                    </p>
                  ) : null}
                  {profile.logo && !logoFile ? (
                    <button
                      type="button"
                      onClick={() => {
                        setRemoveLogo((current) => !current);
                        setLogoPreview("");
                      }}
                      className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-red-600 hover:underline"
                    >
                      <Trash2 size={11} />
                      {removeLogo ? "Undo removal" : "Remove logo"}
                    </button>
                  ) : null}
                </div>

                <div className="grid gap-4">
                  <Field label="School name">
                    <input
                      className={inputClass}
                      value={profile.name}
                      onChange={(event) =>
                        setProfile((prev) => ({
                          ...prev,
                          name: event.target.value,
                        }))
                      }
                      placeholder="School name"
                      maxLength={200}
                    />
                  </Field>
                  <Field label="Address">
                    <textarea
                      className={inputClass}
                      rows={3}
                      value={profile.address}
                      onChange={(event) =>
                        setProfile((prev) => ({
                          ...prev,
                          address: event.target.value,
                        }))
                      }
                      placeholder="Full school address"
                      maxLength={1000}
                    />
                  </Field>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Contact email">
                      <input
                        type="email"
                        className={inputClass}
                        value={profile.email}
                        onChange={(event) =>
                          setProfile((prev) => ({
                            ...prev,
                            email: event.target.value,
                          }))
                        }
                        placeholder="office@school.com"
                        maxLength={200}
                      />
                    </Field>
                    <Field label="Contact phone">
                      <input
                        className={inputClass}
                        value={profile.phone}
                        onChange={(event) =>
                          setProfile((prev) => ({
                            ...prev,
                            phone: event.target.value,
                          }))
                        }
                        placeholder="Phone number"
                        maxLength={40}
                      />
                    </Field>
                  </div>
                </div>
              </div>

              <div className="mt-5 flex justify-end border-t border-[rgb(var(--border))] pt-4">
                <button
                  type="submit"
                  className={primaryButton}
                  disabled={savingProfile}
                >
                  <Save size={15} />
                  {savingProfile ? "Saving…" : "Save profile"}
                </button>
              </div>
            </form>

            <section className={cardClass}>
              <div className="mb-5 flex items-center gap-3">
                <span className="rounded-lg bg-amber-50 p-2 text-amber-600">
                  <CreditCard size={18} />
                </span>
                <div>
                  <h2 className="text-base font-bold">Admission form charges</h2>
                  <p className="text-xs text-[rgb(var(--text-muted))]">
                    Optional manual fee collected before a public form can be
                    submitted.
                  </p>
                </div>
              </div>

              <Toggle
                label="Admission form is chargeable"
                hint="When on, applicants must record this fee before submitting."
                checked={feeDraft.enabled}
                disabled={savingFee || !link}
                onChange={(enabled) =>
                  setFeeDraft((prev) => ({ ...prev, enabled }))
                }
              />

              {feeDraft.enabled ? (
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <Field label="Fee label">
                    <input
                      className={inputClass}
                      value={feeDraft.label}
                      onChange={(event) =>
                        setFeeDraft((prev) => ({
                          ...prev,
                          label: event.target.value,
                        }))
                      }
                      placeholder={DEFAULT_FEE_LABEL}
                      maxLength={120}
                    />
                  </Field>
                  <Field label="Amount (₹)">
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      className={inputClass}
                      value={feeDraft.amount}
                      onChange={(event) =>
                        setFeeDraft((prev) => ({
                          ...prev,
                          amount: event.target.value,
                        }))
                      }
                      placeholder="0.00"
                    />
                  </Field>
                </div>
              ) : null}

              <div className="mt-4 rounded-lg border border-[rgb(var(--border))] bg-[rgb(var(--bg))] px-3 py-2 text-[11px] text-[rgb(var(--text-muted))]">
                Payments are recorded manually by your office. Online payment
                gateways are not enabled for form fees.
              </div>

              <div className="mt-5 flex justify-end border-t border-[rgb(var(--border))] pt-4">
                <button
                  type="button"
                  className={primaryButton}
                  disabled={savingFee || !link}
                  onClick={saveFee}
                >
                  <Save size={15} />
                  {savingFee ? "Saving…" : "Save admission settings"}
                </button>
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
}
