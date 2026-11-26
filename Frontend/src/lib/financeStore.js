import { useCallback, useEffect, useState } from "react";

const PREFIX = "eduaitor.finance.";

export function financeStorageKey(name) {
  return `${PREFIX}${name}`;
}

export function readFinanceCollection(name, seed = []) {
  try {
    const raw = localStorage.getItem(financeStorageKey(name));
    if (raw == null) return seed;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : seed;
  } catch {
    return seed;
  }
}

export function writeFinanceCollection(name, value) {
  try {
    localStorage.setItem(financeStorageKey(name), JSON.stringify(value));
    window.dispatchEvent(
      new CustomEvent("finance-store-change", { detail: { name, value } }),
    );
  } catch {
    // Storage can be unavailable in private browsing; in-memory state still works.
  }
  return value;
}

export function nextFinanceId(prefix = "fin") {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function useFinanceCollection(name, seed = []) {
  const [rows, setRows] = useState(() => readFinanceCollection(name, seed));

  useEffect(() => {
    const onChange = (event) => {
      if (event.detail?.name === name) setRows(event.detail.value);
    };
    window.addEventListener("finance-store-change", onChange);
    return () => window.removeEventListener("finance-store-change", onChange);
  }, [name]);

  const update = useCallback(
    (updater) => {
      setRows((current) => {
        const next =
          typeof updater === "function" ? updater(current) : updater;
        return writeFinanceCollection(name, next);
      });
    },
    [name],
  );

  return [rows, update];
}
