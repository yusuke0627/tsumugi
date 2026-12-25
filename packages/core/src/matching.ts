import { isImportantTerm, normalizeTerm } from "./normalize.js";
import type { ReappearanceHit, SubtleHint, TextSpan, VocabEntry } from "./types.js";

const MAX_HINTS = 8;
const MAX_UNLEARNED = 4;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function findOccurrences(text: string, lemma: string): TextSpan[] {
  const normalizedLemma = normalizeTerm(lemma);
  if (!normalizedLemma) return [];

  const pattern = normalizedLemma
    .split(" ")
    .map((part) => escapeRegExp(part))
    .join("\\s+");
  const re = new RegExp(`\\b${pattern}\\b`, "gi");
  const hits: TextSpan[] = [];
  for (const match of text.matchAll(re)) {
    if (match.index === undefined) continue;
    hits.push({
      start: match.index,
      end: match.index + match[0].length,
      surface: match[0],
      lemma: normalizedLemma,
    });
  }
  return hits;
}

export function matchReappearances(
  text: string,
  vocab: readonly VocabEntry[],
  currentUrl?: string,
): ReappearanceHit[] {
  const ranked = [...vocab]
    .filter((entry) => entry.lookupCount > 0)
    .sort((a, b) => b.lemma.length - a.lemma.length);

  const occupied: Array<{ start: number; end: number }> = [];
  const hits: ReappearanceHit[] = [];

  for (const entry of ranked) {
    if (currentUrl && entry.lastUrl === currentUrl) continue;
    for (const span of findOccurrences(text, entry.lemma)) {
      if (occupied.some((range) => span.start < range.end && span.end > range.start)) {
        continue;
      }
      occupied.push({ start: span.start, end: span.end });
      hits.push({
        ...span,
        previousContext: entry.lastContext,
        previousUrl: entry.lastUrl,
        lookupCount: entry.lookupCount,
      });
    }
  }

  return hits.sort((a, b) => a.start - b.start);
}

export function selectSubtleHints(
  text: string,
  vocab: readonly VocabEntry[],
  currentUrl?: string,
): SubtleHint[] {
  const known = new Map(vocab.map((entry) => [entry.lemma, entry]));
  const reappearances = matchReappearances(text, vocab, currentUrl);
  const hints: SubtleHint[] = reappearances.slice(0, MAX_HINTS).map((hit) => ({
    start: hit.start,
    end: hit.end,
    surface: hit.surface,
    lemma: hit.lemma,
    kind: "reappearance",
  }));

  if (hints.length >= MAX_HINTS) return hints;

  const occupied = hints.map((hint) => ({ start: hint.start, end: hint.end }));
  let unlearned = 0;

  const candidates = collectImportantSpans(text);
  for (const span of candidates) {
    if (hints.length >= MAX_HINTS || unlearned >= MAX_UNLEARNED) break;
    const entry = known.get(span.lemma);
    if (entry && entry.lookupCount > 0) continue;
    if (occupied.some((range) => span.start < range.end && span.end > range.start)) continue;
    occupied.push({ start: span.start, end: span.end });
    hints.push({ ...span, kind: "unlearned" });
    unlearned += 1;
  }

  return hints.sort((a, b) => a.start - b.start);
}

function collectImportantSpans(text: string): TextSpan[] {
  const spans: TextSpan[] = [];
  const re = /\b[A-Za-z]+(?:'[A-Za-z]+)?\b/g;
  for (const match of text.matchAll(re)) {
    if (match.index === undefined) continue;
    const lemma = normalizeTerm(match[0]);
    if (!isImportantTerm(lemma)) continue;
    spans.push({
      start: match.index,
      end: match.index + match[0].length,
      surface: match[0],
      lemma,
    });
  }
  return spans;
}

export function surroundingContext(text: string, start: number, end: number, radius = 80): {
  before: string;
  after: string;
} {
  return {
    before: text.slice(Math.max(0, start - radius), start).trim(),
    after: text.slice(end, Math.min(text.length, end + radius)).trim(),
  };
}
