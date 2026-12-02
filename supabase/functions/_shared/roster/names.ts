import type { MatchCandidate, Member } from './types.ts';

/**
 * Matches names printed in a roster against registered team members.
 * Never guesses between similar people: if two members fit almost equally well the
 * row stays unmatched and both are offered as candidates.
 */

export const MATCH_THRESHOLD = 0.82;
const AMBIGUITY_MARGIN = 0.06;

/** Lower-case, umlauts/ß spelled out, accents stripped, punctuation removed. */
export function normalizeName(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/ä/g, 'ae')
      .replace(/ö/g, 'oe')
      .replace(/ü/g, 'ue')
      .replace(/ß/g, 'ss')
      // Letters that do not decompose under NFD.
      .replace(/ı/g, 'i')
      .replace(/ł/g, 'l')
      .replace(/ø/g, 'o')
      .replace(/æ/g, 'ae')
      .replace(/œ/g, 'oe')
      .replace(/đ/g, 'd')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z\s-]/g, ' ')
      .replace(/-/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  );
}

function levenshtein(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]!;
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = row[j]!;
      row[j] = Math.min(row[j]! + 1, row[j - 1]! + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return row[b.length]!;
}

const similarity = (a: string, b: string) =>
  a.length + b.length === 0 ? 1 : 1 - levenshtein(a, b) / Math.max(a.length, b.length);

/** How well `printed` refers to `registered` (0–1). */
export function nameScore(printed: string, registered: string): number {
  const p = normalizeName(printed);
  const r = normalizeName(registered);
  if (!p || !r) return 0;
  if (p === r) return 1;

  const pt = p.split(' ');
  const rt = r.split(' ');
  // "Huber, Anna" / "Huber Anna"
  if ([...pt].sort().join(' ') === [...rt].sort().join(' ')) return 0.97;

  // "A. Huber" / "Huber A." / "Anna H."
  const initialsMatch = (tokens: string[], full: string[]) => {
    if (tokens.length !== full.length) return false;
    const fullSorted = [...full];
    return tokens.every((t) => {
      const i = fullSorted.findIndex((f) => (t.length === 1 ? f.startsWith(t) : f === t));
      if (i < 0) return false;
      fullSorted.splice(i, 1);
      return true;
    });
  };
  if (pt.some((t) => t.length === 1) && initialsMatch(pt, rt)) return 0.9;

  // Single printed token equal to one name part ("Anna"): weak, needs uniqueness.
  if (pt.length === 1 && rt.includes(pt[0]!)) return 0.84;

  // Typos / OCR noise.
  const direct = similarity(p, r);
  const swapped = similarity([...pt].reverse().join(' '), r);
  return Math.max(direct, swapped) * 0.95;
}

/**
 * Best score of a printed name against a member's registered name and the aliases a manager
 * confirmed for them ("Sam" → Sampat Lama). An exact alias counts as exact.
 */
export function memberScore(printed: string, member: Member): number {
  const normalized = normalizeName(printed);
  if (normalized && (member.aliases ?? []).some((a) => normalizeName(a) === normalized)) return 1;
  return nameScore(printed, member.name);
}

export interface NameMatch {
  membershipId: string | null;
  score: number;
  candidates: MatchCandidate[];
  ambiguous: boolean;
  exact: boolean;
}

export function matchName(printed: string, members: readonly Member[]): NameMatch {
  const scored = members
    .map((m) => ({ membershipId: m.membershipId, name: m.name, score: memberScore(printed, m) }))
    .filter((c) => c.score >= 0.6)
    .sort((a, b) => b.score - a.score)
    .map((c) => ({ ...c, score: Math.round(c.score * 1000) / 1000 }));
  const best = scored[0];
  const second = scored[1];
  const candidates = scored.slice(0, 3);
  if (!best || best.score < MATCH_THRESHOLD) {
    return {
      membershipId: null,
      score: best?.score ?? 0,
      candidates,
      ambiguous: false,
      exact: false,
    };
  }
  if (second && best.score - second.score < AMBIGUITY_MARGIN) {
    return { membershipId: null, score: best.score, candidates, ambiguous: true, exact: false };
  }
  return {
    membershipId: best.membershipId,
    score: best.score,
    candidates,
    ambiguous: false,
    exact: best.score >= 0.97,
  };
}

/** Plausible person name: letters, 2–60 characters, not a header word. */
export function looksLikeName(text: string): boolean {
  const t = text.trim();
  if (t.length < 2 || t.length > 60) return false;
  if (/\d/.test(t)) return false;
  if (!/[A-Za-zÄÖÜäöüß]{2,}/.test(t)) return false;
  return !/^(?:name|mitarbeiter(?::in|in)?|employee|team|position|summe|total|dienstplan|schichtplan|roster|woche|week|kw|seite|page|bemerkung|notes?)$/i.test(
    t.replace(/[:.]/g, ''),
  );
}
