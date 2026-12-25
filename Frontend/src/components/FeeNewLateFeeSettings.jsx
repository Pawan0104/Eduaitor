import { useEffect, useState } from "react";
import { toast } from "react-toastify";
import { feeNewApi } from "../lib/feeNewApi";
import { idOf, rupeesToPaise } from "../lib/feeNewUtils";
import {
  feeNewFieldClass,
  FeeNewButton,
  FeeNewCard,
  FeeNewField,
} from "./FeeNewUI";

const EMPTY_FORM = {
  enabled: false,
  effectiveFrom: "",
  graceDays: "0",
  method: "FIXED_ONCE",
  fixedRupees: "",
  perDayRupees: "",
  percentage: "",
  maxRupees: "",
  minRupees: "",
  repeatFrequency: "none",
  partialEligible: true,
  transportEligible: false,
  hostelEligible: false,
  otherEligible: true,
  headIds: [],
};

const toForm = (policy = {}) => ({
  enabled: Boolean(policy.enabled),
  effectiveFrom: policy.effectiveFrom
    ? String(policy.effectiveFrom).slice(0, 10)
    : "",
  graceDays: String(policy.graceDays ?? 0),
  method: policy.method || "FIXED_ONCE",
  fixedRupees: policy.fixedPaise ? String(policy.fixedPaise / 100) : "",
  perDayRupees: policy.perDayPaise ? String(policy.perDayPaise / 100) : "",
  percentage: policy.percentageBasisPoints
    ? String(policy.percentageBasisPoints / 100)
    : "",
  maxRupees: policy.maxPaise ? String(policy.maxPaise / 100) : "",
  minRupees: policy.minPaise ? String(policy.minPaise / 100) : "",
  repeatFrequency: policy.repeatFrequency || "none",
  partialEligible: policy.partialEligible !== false,
  transportEligible: Boolean(policy.transportEligible),
  hostelEligible: Boolean(policy.hostelEligible),
  otherEligible: policy.otherEligible !== false,
  headIds: (policy.headIds || []).map(String),
});

export default function FeeNewLateFeeSettings({ meta }) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    feeNewApi
      .getLateFeePolicy()
      .then((body) => setForm(toForm(body?.data ?? body)))
      .catch((error) => toast.error(error.message))
      .finally(() => setLoading(false));
  }, []);

  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const toggleHead = (id) =>
    setForm((current) => ({
      ...current,
      headIds: current.headIds.includes(id)
        ? current.headIds.filter((item) => item !== id)
        : [...current.headIds, id],
    }));

  const save = async () => {
    setSaving(true);
    try {
      await feeNewApi.updateLateFeePolicy({
        enabled: form.enabled,
        effectiveFrom: form.effectiveFrom || undefined,
        graceDays: Number(form.graceDays) || 0,
        method: form.method,
        fixedPaise: rupeesToPaise(form.fixedRupees),
        perDayPaise: rupeesToPaise(form.perDayRupees),
        percentageBasisPoints: Math.round(Number(form.percentage || 0) * 100),
        maxPaise: rupeesToPaise(form.maxRupees),
        minPaise: rupeesToPaise(form.minRupees),
        repeatFrequency: form.repeatFrequency,
        partialEligible: form.partialEligible,
        transportEligible: form.transportEligible,
        hostelEligible: form.hostelEligible,
        otherEligible: form.otherEligible,
        headIds: form.headIds,
      });
      toast.success("Late fee policy saved");
    } catch (error) {
      toast.error(error.message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <p className="text-[11px] text-[rgb(var(--text-muted))]">
        Loading late fee policy…
      </p>
    );
  }

  const amountField = (label, key, placeholder) => (
    <FeeNewField label={label}>
      <input
        className={feeNewFieldClass}
        inputMode="decimal"
        value={form[key]}
        placeholder={placeholder}
        onChange={(event) => set(key, event.target.value)}
      />
    </FeeNewField>
  );

  return (
    <div className="space-y-4">
      <FeeNewCard
        title="Late Fee Settings"
        description="One policy per school and academic session. Applies after the due date and grace period."
        actions={
          <FeeNewButton variant="primary" onClick={save} disabled={saving}>
            {saving ? "Saving…" : "Save policy"}
          </FeeNewButton>
        }
      >
        <label className="mb-3 flex cursor-pointer items-center gap-2 text-[11px] font-semibold text-[rgb(var(--text))]">
          <input
            type="checkbox"
            className="h-3.5 w-3.5 accent-indigo-500"
            checked={form.enabled}
            onChange={(event) => set("enabled", event.target.checked)}
          />
          Enable late fee for this academic session
        </label>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <FeeNewField label="Effective from">
            <input
              type="date"
              className={feeNewFieldClass}
              value={form.effectiveFrom}
              onChange={(event) => set("effectiveFrom", event.target.value)}
            />
          </FeeNewField>
          <FeeNewField label="Grace period (days)">
            <input
              className={feeNewFieldClass}
              inputMode="numeric"
              value={form.graceDays}
              onChange={(event) => set("graceDays", event.target.value)}
            />
          </FeeNewField>
          <FeeNewField label="Calculation method">
            <select
              className={feeNewFieldClass}
              value={form.method}
              onChange={(event) => set("method", event.target.value)}
            >
              <option value="FIXED_ONCE">Fixed once</option>
              <option value="PER_DAY">Per day</option>
              <option value="PERCENTAGE">Percentage</option>
            </select>
          </FeeNewField>
          <FeeNewField label="Repeat frequency">
            <select
              className={feeNewFieldClass}
              value={form.repeatFrequency}
              onChange={(event) => set("repeatFrequency", event.target.value)}
            >
              <option value="none">None (assess once)</option>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
            </select>
          </FeeNewField>

          {form.method === "FIXED_ONCE" &&
            amountField("Fixed late fee (₹)", "fixedRupees", "e.g. 100")}
          {form.method === "PER_DAY" &&
            amountField("Per-day late fee (₹)", "perDayRupees", "e.g. 10")}
          {form.method === "PERCENTAGE" &&
            amountField("Percentage rate (%)", "percentage", "e.g. 2")}
          {amountField("Maximum late fee (₹, 0 = no limit)", "maxRupees", "e.g. 500")}
          {amountField("Minimum late fee (₹)", "minRupees", "e.g. 0")}
        </div>

        <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ["partialEligible", "Partial payments eligible"],
            ["transportEligible", "Transport fee eligible"],
            ["hostelEligible", "Hostel fee eligible"],
            ["otherEligible", "Other fee heads eligible"],
          ].map(([key, label]) => (
            <label
              key={key}
              className="flex cursor-pointer items-center gap-2 text-[11px] text-[rgb(var(--text))]"
            >
              <input
                type="checkbox"
                className="h-3.5 w-3.5 accent-indigo-500"
                checked={Boolean(form[key])}
                onChange={(event) => set(key, event.target.checked)}
              />
              {label}
            </label>
          ))}
        </div>
      </FeeNewCard>

      <FeeNewCard
        title="Applicable fee heads"
        description="Leave all unchecked to apply to every eligible head."
      >
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {(meta.heads || []).map((head) => {
            const id = idOf(head);
            const checked = form.headIds.includes(id);
            return (
              <label
                key={id}
                className={`flex cursor-pointer items-center gap-2 rounded-xl border p-2.5 text-[11px] ${
                  checked
                    ? "border-[#4834b8] bg-indigo-50/60 text-[#4834b8]"
                    : "border-[rgb(var(--border))] text-[rgb(var(--text))] hover:bg-[rgb(var(--bg))]"
                }`}
              >
                <input
                  type="checkbox"
                  className="h-3.5 w-3.5 accent-indigo-500"
                  checked={checked}
                  onChange={() => toggleHead(id)}
                />
                <span className="truncate">{head.name}</span>
              </label>
            );
          })}
          {!(meta.heads || []).length && (
            <p className="text-[11px] text-[rgb(var(--text-muted))]">
              No fee heads yet.
            </p>
          )}
        </div>
      </FeeNewCard>
    </div>
  );
}
