/**
 * Renders fields from a school form-builder config.
 * Built-in keys map into `values`; custom (cf_*) keys map into `customValues`.
 */
const DEFAULT_INPUT =
  "w-full rounded-xl border border-[rgb(var(--border))] bg-[rgb(var(--bg))] px-3 py-2.5 text-sm text-[rgb(var(--text))] outline-none transition focus:border-[rgb(var(--primary))]";

export const isCustomFieldKey = (key) => String(key || "").startsWith("cf_");

export const visibleFieldsFromSteps = (steps = []) =>
  (steps || []).flatMap((step) =>
    (step.fields || []).filter((field) => field && field.visible !== false),
  );

export const emptyCustomValues = (steps = []) => {
  const values = {};
  visibleFieldsFromSteps(steps)
    .filter((field) => isCustomFieldKey(field.key))
    .forEach((field) => {
      values[field.key] = field.type === "checkbox" ? false : "";
    });
  return values;
};

export const buildCustomFieldsPayload = (steps = [], customValues = {}) =>
  visibleFieldsFromSteps(steps)
    .filter((field) => isCustomFieldKey(field.key))
    .map((field) => {
      const raw = customValues?.[field.key];
      let value = "";
      if (field.type === "checkbox") value = raw ? "true" : "false";
      else if (raw === null || raw === undefined) value = "";
      else value = String(raw);
      return {
        key: field.key,
        label: field.label || field.key,
        type: field.type || "text",
        value,
      };
    });

export const hydrateCustomValues = (steps = [], customFields = []) => {
  const values = emptyCustomValues(steps);
  const byKey = new Map(
    (customFields || [])
      .filter((field) => field?.key)
      .map((field) => [field.key, field]),
  );
  Object.keys(values).forEach((key) => {
    const saved = byKey.get(key);
    if (!saved) return;
    if (typeof values[key] === "boolean") {
      values[key] = saved.value === true || saved.value === "true";
    } else {
      values[key] = saved.value ?? "";
    }
  });
  return values;
};

const digitsOf = (value) => String(value ?? "").replace(/\D/g, "");

const parseConfigurableDate = (value) => {
  const match = String(value || "")
    .slice(0, 10)
    .match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return new Date(NaN);
  const [, year, month, day] = match;
  const parsed = new Date(Number(year), Number(month) - 1, Number(day));
  if (
    parsed.getFullYear() !== Number(year) ||
    parsed.getMonth() !== Number(month) - 1 ||
    parsed.getDate() !== Number(day)
  ) {
    return new Date(NaN);
  }
  return parsed;
};

export const validateConfigurableFields = (
  steps = [],
  values = {},
  customValues = {},
) => {
  for (const field of visibleFieldsFromSteps(steps)) {
    if (field.type === "checkbox") continue;
    const label = field.label || field.key;
    const labelText = String(label).toLowerCase();
    const keyText = String(field.key || "").toLowerCase();
    const raw = isCustomFieldKey(field.key)
      ? customValues?.[field.key]
      : values?.[field.key];
    const empty = raw === null || raw === undefined || String(raw).trim() === "";

    if (field.required && empty) {
      return `${label} is required`;
    }
    if (empty) continue;

    if (
      field.type === "tel" ||
      keyText.includes("mobile") ||
      labelText.includes("mobile") ||
      labelText.includes("phone")
    ) {
      if (digitsOf(raw).length !== 10) {
        return `${label} must be 10 digits`;
      }
    }
    if (keyText.includes("aadhaar") || labelText.includes("aadhaar")) {
      if (digitsOf(raw).length !== 12) {
        return `${label} must be 12 digits`;
      }
    }
    if (field.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i.test(String(raw).trim())) {
      return `Enter a valid email for ${label}`;
    }
    if (field.type === "date" || keyText === "dob" || labelText.includes("birth")) {
      const parsed = parseConfigurableDate(raw);
      if (Number.isNaN(parsed.getTime())) {
        return `Enter a valid date for ${label}`;
      }
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      if (parsed >= today) {
        return `${label} must be a past date`;
      }
    }
  }
  return null;
};

const FieldShell = ({ field, children, className = "" }) => (
  <label className={`flex flex-col gap-1 text-xs font-medium ${className}`}>
    <span>
      {field.label}
      {field.required ? " *" : ""}
    </span>
    {children}
    {field.help ? (
      <span className="text-[11px] font-normal text-[rgb(var(--text-muted))]">
        {field.help}
      </span>
    ) : null}
  </label>
);

const renderField = (field, { values, customValues, onChangeBuiltin, onChangeCustom, renderBuiltin, inputClass }) => {
  if (typeof renderBuiltin[field.key] === "function") {
    return (
      <div key={field.key} className="contents">
        {renderBuiltin[field.key](field)}
      </div>
    );
  }

  const isCustom = isCustomFieldKey(field.key);
  const value = isCustom ? customValues?.[field.key] : values?.[field.key];
  const setValue = (next) =>
    isCustom
      ? onChangeCustom?.(field.key, next)
      : onChangeBuiltin?.(field.key, next);

  if (field.type === "textarea") {
    return (
      <FieldShell key={field.key} field={field} className="md:col-span-2">
        <textarea
          rows={3}
          value={value ?? ""}
          placeholder={field.placeholder || ""}
          onChange={(e) => setValue(e.target.value)}
          className={inputClass}
        />
      </FieldShell>
    );
  }

  if (field.type === "select") {
    return (
      <FieldShell key={field.key} field={field}>
        <select
          value={value ?? ""}
          onChange={(e) => setValue(e.target.value)}
          className={inputClass}
        >
          <option value="">Select</option>
          {(field.options || []).map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      </FieldShell>
    );
  }

  if (field.type === "radio") {
    return (
      <FieldShell key={field.key} field={field} className="md:col-span-2">
        <div className="flex flex-wrap gap-4">
          {(field.options || []).map((option) => (
            <label
              key={option}
              className="flex items-center gap-2 text-sm font-normal"
            >
              <input
                type="radio"
                name={`cfg-${field.key}`}
                checked={value === option}
                onChange={() => setValue(option)}
              />
              {option}
            </label>
          ))}
        </div>
      </FieldShell>
    );
  }

  if (field.type === "checkbox") {
    return (
      <label
        key={field.key}
        className="flex items-center gap-2 rounded-xl border border-[rgb(var(--border))] px-3 py-2.5 text-sm font-medium md:col-span-2"
      >
        <input
          type="checkbox"
          checked={Boolean(value)}
          onChange={(e) => setValue(e.target.checked)}
        />
        {field.label}
        {field.required ? " *" : ""}
      </label>
    );
  }

  return (
    <FieldShell key={field.key} field={field}>
      <input
        type={
          ["number", "date", "email", "tel"].includes(field.type)
            ? field.type
            : "text"
        }
        value={value ?? ""}
        placeholder={field.placeholder || ""}
        onChange={(e) => setValue(e.target.value)}
        className={inputClass}
      />
    </FieldShell>
  );
};

const ConfigurableFormFields = ({
  steps = [],
  values = {},
  customValues = {},
  onChangeBuiltin,
  onChangeCustom,
  renderBuiltin = {},
  excludeKeys = [],
  inputClass = DEFAULT_INPUT,
  afterStep = {},
}) => {
  const excluded = new Set(excludeKeys);
  const ctx = { values, customValues, onChangeBuiltin, onChangeCustom, renderBuiltin, inputClass };

  const elements = [];
  const sectioned = (steps || []).length > 1;

  (steps || []).forEach((step, stepIndex) => {
    const stepFields = (step?.fields || []).filter(
      (field) => field && field.visible !== false && !excluded.has(field.key),
    );
    if (stepFields.length === 0 && !step?.title) return;

    const title = String(step?.title || "").replace(/^\d+\.\s*/, "").trim();
    const fieldElements = stepFields.map((field) => renderField(field, ctx));

    if (!sectioned) {
      elements.push(...fieldElements);
      return;
    }

    const after = afterStep?.[step.key];
    elements.push(
      <div
        key={`section-${step.key || stepIndex}`}
        className="col-span-full rounded-xl border border-slate-200 bg-slate-50/30 p-4"
      >
        {title ? (
          <h4 className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700">
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-blue-100 text-[11px] text-blue-700">
              {stepIndex + 1}
            </span>
            {title}
          </h4>
        ) : null}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {fieldElements}
        </div>
        {after ? <div className="mt-3">{after}</div> : null}
      </div>,
    );
  });

  return elements;
};

export default ConfigurableFormFields;