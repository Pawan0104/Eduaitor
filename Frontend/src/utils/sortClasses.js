const collator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: "base",
});

const nameOf = (item) => {
  if (item == null) return "";
  if (typeof item === "string" || typeof item === "number") return String(item);
  return String(
    item.name ||
      item.className ||
      item.class_name ||
      item.label ||
      item.displayName ||
      item.standard ||
      item.class ||
      "",
  ).trim();
};

const normalize = (value) =>
  nameOf(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const ROMAN_TO_NUMBER = {
  i: 1,
  ii: 2,
  iii: 3,
  iv: 4,
  v: 5,
  vi: 6,
  vii: 7,
  viii: 8,
  ix: 9,
  x: 10,
  xi: 11,
  xii: 12,
};

/**
 * Academic rank: pre-primary classes first, then 1st → 12th.
 * Unknown/custom names are grouped after numbered classes but still sorted
 * alphabetically so the order stays deterministic.
 */
function academicRank(item) {
  const text = normalize(item);

  if (/\bplay group\b|\bplaygroup\b/.test(text)) return 0;
  if (/\bnursery\b/.test(text)) return 1;
  if (/\blkg\b|\bjunior kg\b|\bjr kg\b/.test(text)) return 2;
  if (/\bukg\b|\bsenior kg\b|\bsr kg\b/.test(text)) return 3;
  if (/\bkg\b|\bkindergarten\b/.test(text)) return 4;
  if (/\bprep\b|\bpre primary\b|\bpreprimary\b/.test(text)) return 5;

  const numeric = text.match(/\d+/);
  if (numeric) return 100 + Number(numeric[0]);

  const roman = text.match(/\b([ivx]+)\b/);
  if (roman && ROMAN_TO_NUMBER[roman[1]]) return 100 + ROMAN_TO_NUMBER[roman[1]];

  return 1000;
}

export function compareClassNames(a, b) {
  const rankDiff = academicRank(a) - academicRank(b);
  if (rankDiff !== 0) return rankDiff;
  return collator.compare(normalize(a), normalize(b));
}

export function sortClassesByName(classes = []) {
  return (Array.isArray(classes) ? classes : []).slice().sort(compareClassNames);
}
