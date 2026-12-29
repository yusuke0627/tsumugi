import { alignLemma, isImportantTerm, normalizeTerm } from "./normalize.js";
import type { ReappearanceHit, SubtleHint, TextSpan, VocabEntry } from "./types.js";

const MAX_HINTS = 8;
const MAX_UNLEARNED = 4;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function findOccurrences(text: string, lemma: string): TextSpan[] {
  const normalizedLemma = normalizeTerm(lemma);
  if (!normalizedLemma) return [];

  const folded = foldApostrophes(text);
  const pattern = normalizedLemma
    .split(" ")
    .map((part) => escapeRegExp(part))
    .join("\\s+");
  const re = new RegExp(`\\b${pattern}\\b`, "gi");
  const hits: TextSpan[] = [];
  for (const match of folded.matchAll(re)) {
    if (match.index === undefined) continue;
    hits.push({
      start: match.index,
      end: match.index + match[0].length,
      surface: text.slice(match.index, match.index + match[0].length),
      lemma: normalizedLemma,
    });
  }
  return hits;
}

function findAlignedOccurrences(text: string, lemma: string): TextSpan[] {
  const target = alignLemma(lemma);
  if (!target) return [];
  if (target.includes(" ")) return findOccurrences(text, target);

  const hits: TextSpan[] = [];
  const re = /\b[A-Za-z]+(?:['’][A-Za-z]+)?\b/g;
  for (const match of text.matchAll(re)) {
    if (match.index === undefined) continue;
    if (alignLemma(match[0]) !== target) continue;
    hits.push({
      start: match.index,
      end: match.index + match[0].length,
      surface: match[0],
      lemma: target,
    });
  }
  return hits;
}

function foldApostrophes(text: string): string {
  return text.replace(/[\u2018\u2019\u02BC]/g, "'");
}

export function matchReappearances(
  text: string,
  vocab: readonly VocabEntry[],
  currentUrl?: string,
): ReappearanceHit[] {
  const ranked = [...vocab]
    .filter((entry) => entry.lookupCount > 0)
    .sort((a, b) => alignLemma(b.lemma).length - alignLemma(a.lemma).length);

  const occupied: Array<{ start: number; end: number }> = [];
  const hits: ReappearanceHit[] = [];

  for (const entry of ranked) {
    if (currentUrl && entry.lastUrl === currentUrl) continue;
    for (const span of findAlignedOccurrences(text, entry.lemma)) {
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
  const known = new Map<string, VocabEntry>();
  for (const entry of vocab) {
    const lemma = alignLemma(entry.lemma);
    const existing = known.get(lemma);
    if (!existing || entry.lookupCount > existing.lookupCount) known.set(lemma, entry);
  }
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
  const re = /\b[A-Za-z]+(?:['’][A-Za-z]+)?\b/g;
  for (const match of text.matchAll(re)) {
    if (match.index === undefined) continue;
    const lemma = alignLemma(match[0]);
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
  const from = snapStart(text, Math.max(0, start - radius), start);
  const to = snapEnd(text, end, Math.min(text.length, end + radius));
  return {
    before: text.slice(from, start).trim(),
    after: text.slice(end, to).trim(),
  };
}

const CJK = /[\u3040-\u30ff\u3400-\u9fff]/;

function snapStart(text: string, from: number, limit: number): number {
  if (from <= 0) return 0;
  if (from >= limit) return from;
  if (CJK.test(text.slice(from, limit))) return from;
  if (/\s/.test(text[from] ?? "") || /\s/.test(text[from - 1] ?? "")) return from;
  const nextSpace = text.slice(from, limit).search(/\s/);
  return nextSpace === -1 ? from : from + nextSpace + 1;
}

function snapEnd(text: string, from: number, to: number): number {
  if (to >= text.length) return text.length;
  if (to <= from) return to;
  if (CJK.test(text.slice(from, to))) return to;
  if (/\s/.test(text[to - 1] ?? "") || /\s/.test(text[to] ?? "")) return to;
  const prevSpace = text.slice(from, to).search(/\s\S*$/);
  return prevSpace === -1 ? to : from + prevSpace;
}
