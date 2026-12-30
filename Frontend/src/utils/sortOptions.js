// Shared helper: sort an array of options/records alphabetically by a label.
// Usage: sortByName(items, (item) => item.name || item.label)
export const sortByName = (items, getLabel = (item) => item?.name || item?.label || item?.title || "") => {
  if (!Array.isArray(items)) return items;
  return [...items].sort((a, b) => {
    const la = String(getLabel(a) || "").toLowerCase();
    const lb = String(getLabel(b) || "").toLowerCase();
    return la.localeCompare(lb);
  });
};

export default sortByName;