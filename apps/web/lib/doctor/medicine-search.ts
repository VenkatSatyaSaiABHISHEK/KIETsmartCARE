export interface MedicineItem {
  id: string;
  name: string;
  default_form: string;
}

export interface MedicineSearchResult {
  item: MedicineItem;
  score: number;
  matchType: "exact" | "prefix" | "token" | "substring" | "fuzzy";
}

function buildTrigrams(str: string): Set<string> {
  const padded = `  ${str} `;
  const set = new Set<string>();
  for (let i = 0; i <= padded.length - 3; i++) {
    set.add(padded.slice(i, i + 3));
  }
  return set;
}

function trigramSimilarity(a: string, b: string): number {
  const triA = buildTrigrams(a);
  const triB = buildTrigrams(b);
  if (triA.size === 0 || triB.size === 0) return 0;
  let intersection = 0;
  triA.forEach((t) => {
    if (triB.has(t)) intersection++;
  });
  const union = triA.size + triB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

function isSubsequence(query: string, target: string): boolean {
  let qi = 0;
  for (let ti = 0; ti < target.length && qi < query.length; ti++) {
    if (target[ti] === query[qi]) qi++;
  }
  return qi === query.length;
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const curr = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    prev = curr;
  }
  return prev[b.length];
}

/**
 * High-speed multi-signal similarity search for medicines.
 * Ranks exact, prefix (e.g. "STU"), multi-token, substring, subsequence, and trigram/edit-distance matches.
 */
export function searchMedicines(
  medicines: MedicineItem[],
  rawQuery: string,
  limit = 15
): { results: MedicineSearchResult[]; totalMatches: number } {
  const q = rawQuery.trim().toLowerCase().replace(/\s+/g, " ");
  if (!q) {
    return { results: [], totalMatches: 0 };
  }

  const queryTokens = q.split(" ").filter(Boolean);
  const scored: MedicineSearchResult[] = [];

  for (const med of medicines) {
    const name = med.name.toLowerCase();
    const nameTokens = name.split(/[\s\-/(),.]+/).filter(Boolean);

    if (name === q) {
      scored.push({ item: med, score: 1000, matchType: "exact" });
      continue;
    }

    if (name.startsWith(q)) {
      scored.push({
        item: med,
        score: 920 - Math.min(40, name.length - q.length),
        matchType: "prefix",
      });
      continue;
    }

    // Check if all query tokens match prefixes of words in the medicine name
    if (
      queryTokens.length > 0 &&
      queryTokens.every((qt) => nameTokens.some((nt) => nt.startsWith(qt)))
    ) {
      scored.push({
        item: med,
        score: 840 - Math.min(30, name.length),
        matchType: "token",
      });
      continue;
    }

    const subIdx = name.indexOf(q);
    if (subIdx !== -1) {
      scored.push({
        item: med,
        score: 740 - Math.min(40, subIdx * 2),
        matchType: "substring",
      });
      continue;
    }

    // Subsequence or trigram/Levenshtein similarity for typos & abbreviations
    const compactQ = q.replace(/\s+/g, "");
    const compactName = name.replace(/\s+/g, "");
    const triSim = trigramSimilarity(q, name);

    let bestTokenEditScore = 0;
    if (compactQ.length >= 3) {
      for (const nt of nameTokens) {
        const slice = nt.slice(0, Math.max(compactQ.length, 3));
        const dist = levenshtein(compactQ, slice);
        const maxLen = Math.max(compactQ.length, slice.length);
        const sim = 1 - dist / maxLen;
        if (sim > bestTokenEditScore) bestTokenEditScore = sim;
      }
    }

    const subseqMatch = compactQ.length >= 2 && isSubsequence(compactQ, compactName);

    if (subseqMatch || triSim >= 0.22 || bestTokenEditScore >= 0.6) {
      const fuzzyScore = Math.round(
        (subseqMatch ? 280 : 0) + triSim * 320 + bestTokenEditScore * 200
      );
      if (fuzzyScore >= 160) {
        scored.push({
          item: med,
          score: Math.min(680, fuzzyScore),
          matchType: "fuzzy",
        });
      }
    }
  }

  scored.sort((a, b) => b.score - a.score || a.item.name.localeCompare(b.item.name));

  return {
    results: scored.slice(0, limit),
    totalMatches: scored.length,
  };
}
