/**
 * Forgiving player-name matching for search boxes.
 *
 * - Case- and accent-insensitive ("doncic" finds "Dončić").
 * - Word by word, any order: every query word must match some word of the name.
 * - A query word matches a name word if it is a prefix/substring of it ("bennet" → "Bennett"),
 *   or within one edit for words of 4+ letters ("stirts" → "Stirtz", "lebrom" → "LeBron").
 */

export function normalizeName(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[.'’]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Levenshtein distance capped at `max` (returns max + 1 when exceeded). */
function editDistanceWithin(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      rowMin = Math.min(rowMin, cur[j]);
    }
    if (rowMin > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

function wordMatches(q: string, word: string): boolean {
  if (word.includes(q)) return true;
  if (q.length < 4) return false;
  // Compare against the same-length prefix too, so partial typos still hit ("stirt" vs "stirtz").
  return (
    editDistanceWithin(q, word, 1) <= 1 ||
    (word.length > q.length && editDistanceWithin(q, word.slice(0, q.length), 1) <= 1)
  );
}

/** True when `query` plausibly refers to `name`. Empty query matches everything. */
export function nameMatches(name: string, query: string): boolean {
  const q = normalizeName(query);
  if (!q) return true;
  const n = normalizeName(name);
  if (n.includes(q)) return true;
  const words = n.split(" ");
  return q.split(" ").every((qw) => words.some((w) => wordMatches(qw, w)));
}
