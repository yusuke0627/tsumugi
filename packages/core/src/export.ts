import { findOccurrences, surroundingContext } from "./matching.js";
import { alignLemma, tokenizeEnglish } from "./normalize.js";
import type { ArticleRecord, StudyCard, StudyExample, StudyPack, TranslationLog, VocabEntry } from "./types.js";

const MAX_EXAMPLES = 3;
const MAX_EXAMPLE_CHARS = 360;
const EXAMPLE_RADIUS = 90;

export function exportStudyPack(
  articles: readonly ArticleRecord[],
  translations: readonly TranslationLog[],
  generatedAt = new Date().toISOString(),
  vocab: readonly VocabEntry[] = [],
): StudyPack {
  const articlesByUrl = new Map(articles.map((article) => [article.url, article]));
  const vocabByLemma = indexVocabByLemma(vocab);
  const grouped = new Map<string, TranslationLog[]>();

  for (const log of translations) {
    const lemma = alignLemma(log.lemma || log.sourceText);
    const bucket = grouped.get(lemma) ?? [];
    bucket.push(log);
    grouped.set(lemma, bucket);
  }

  const cards: StudyCard[] = [...grouped.entries()].map(([lemma, logs]) => {
    const ordered = [...logs].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const first = ordered[0]!;
    const last = ordered[ordered.length - 1]!;
    const vocabEntry = vocabByLemma.get(lemma);
    const examples = uniqueExamples(ordered, articlesByUrl, lemma);

    return {
      lemma,
      surface: first.sourceText,
      translation: first.translatedText,
      context: examples[0]?.context ?? cleanStudyContext(contextOf(first), { trimPartialEdges: true }),
      url: first.url,
      createdAt: first.createdAt,
      lookupCount: vocabEntry?.lookupCount ?? ordered.length,
      encounterCount: vocabEntry?.encounterCount ?? ordered.length,
      firstSeenAt: first.createdAt,
      lastSeenAt: vocabEntry?.lastSeenAt ?? last.createdAt,
      examples,
    };
  });

  cards.sort((a, b) => b.lookupCount - a.lookupCount || a.firstSeenAt.localeCompare(b.firstSeenAt));

  return {
    generatedAt,
    cards,
    articleCount: articles.length,
    lookupCount: translations.length,
  };
}

export function cleanStudyContext(
  text: string,
  options: { trimPartialEdges?: boolean } = {},
): string {
  const cleaned = text
    .normalize("NFKC")
    .replace(/[\u2018\u2019\u02BC]/g, "'")
    .replace(/\[\d+\]/g, "")
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;:!?])/g, "$1")
    .trim();
  return options.trimPartialEdges ? trimPartialEdges(cleaned) : cleaned;
}

export function joinStudyContext(before: string, surface: string, after: string): string {
  const left = before.trim();
  const right = after.trim();
  const word = surface.trim();
  let joined = left ? `${left} ${word}` : word;
  if (right) {
    const glued = /^[,.;:!?%)\]}'’]/.test(right) || (/^(?:s|es|ed|er|ers|est|ly|ing|ies|ied)\b/.test(right) && /[A-Za-z]$/.test(word));
    joined += glued ? right : ` ${right}`;
  }
  return joined;
}

function indexVocabByLemma(vocab: readonly VocabEntry[]): Map<string, VocabEntry> {
  const vocabByLemma = new Map<string, VocabEntry>();
  for (const entry of vocab) {
    const lemma = alignLemma(entry.lemma);
    const existing = vocabByLemma.get(lemma);
    if (!existing) {
      vocabByLemma.set(lemma, { ...entry, lemma });
      continue;
    }
    const newer = entry.lastSeenAt >= existing.lastSeenAt ? entry : existing;
    vocabByLemma.set(lemma, {
      lemma,
      encounterCount: existing.encounterCount + entry.encounterCount,
      lookupCount: existing.lookupCount + entry.lookupCount,
      lastSeenAt: newer.lastSeenAt,
      lastUrl: newer.lastUrl,
      lastContext: newer.lastContext,
    });
  }
  return vocabByLemma;
}

function contextOf(log: TranslationLog): string {
  return joinStudyContext(log.contextBefore, log.sourceText, log.contextAfter);
}

function uniqueExamples(
  logs: readonly TranslationLog[],
  articlesByUrl: Map<string, ArticleRecord>,
  lemma: string,
): StudyExample[] {
  const seen = new Set<string>();
  const examples: StudyExample[] = [];
  for (const log of logs) {
    const rebuilt = contextFromArticle(articlesByUrl.get(log.url), log, lemma);
    const context = rebuilt ?? cleanStudyContext(contextOf(log), { trimPartialEdges: true });
    const key = `${log.url}::${context}`;
    if (!context || seen.has(key)) continue;
    seen.add(key);
    examples.push({
      context,
      url: log.url,
      createdAt: log.createdAt,
    });
    if (examples.length >= MAX_EXAMPLES) break;
  }
  return examples;
}

function contextFromArticle(
  article: ArticleRecord | undefined,
  log: TranslationLog,
  lemma: string,
): string | undefined {
  if (!article?.body) return undefined;
  const body = prepareArticleBody(article.body);
  const hit = pickBestHit(body, collectHits(body, log.sourceText, lemma), cleanStudyContext(contextOf(log)));
  if (!hit) return undefined;

  const sentence = sentenceAround(body, hit.start, hit.end);
  if (sentence.length >= 24 && sentence.length <= MAX_EXAMPLE_CHARS) return sentence;

  const window = surroundingContext(body, hit.start, hit.end, EXAMPLE_RADIUS);
  return cleanStudyContext(
    joinStudyContext(window.before, body.slice(hit.start, hit.end), window.after),
    { trimPartialEdges: true },
  );
}

function prepareArticleBody(text: string): string {
  return text
    .normalize("NFKC")
    .replace(/[\u2018\u2019\u02BC]/g, "'")
    .replace(/\[\d+\]/g, "")
    .replace(/[^\S\n]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/ +([,.;:!?])/g, "$1")
    .trim();
}

function collectHits(text: string, surface: string, lemma: string): Array<{ start: number; end: number }> {
  const hits: Array<{ start: number; end: number }> = [];
  const seen = new Set<string>();
  const add = (span: { start: number; end: number }) => {
    const key = `${span.start}:${span.end}`;
    if (seen.has(key)) return;
    seen.add(key);
    hits.push(span);
  };

  for (const span of findOccurrences(text, surface)) add(span);
  for (const span of findOccurrences(text, lemma)) add(span);

  const folded = foldApostrophes(text).toLowerCase();
  const needle = foldApostrophes(surface || lemma).toLowerCase();
  if (!needle) return hits;
  let from = 0;
  while (from < folded.length) {
    const index = folded.indexOf(needle, from);
    if (index < 0) break;
    add(expandToWord(text, index, index + needle.length));
    from = index + Math.max(needle.length, 1);
  }
  return hits;
}

function pickBestHit(
  text: string,
  hits: Array<{ start: number; end: number }>,
  stored: string,
): { start: number; end: number } | undefined {
  if (hits.length === 0) return undefined;
  const storedTokens = new Set(tokenizeEnglish(stored).map((token) => alignLemma(token)));
  let best = hits[0]!;
  let bestScore = -1;
  for (const hit of hits) {
    const window = text.slice(Math.max(0, hit.start - 80), Math.min(text.length, hit.end + 80));
    const score = tokenizeEnglish(window).reduce(
      (total, token) => total + (storedTokens.has(alignLemma(token)) ? 1 : 0),
      0,
    );
    if (score > bestScore) {
      best = hit;
      bestScore = score;
    }
  }
  return best;
}

function sentenceAround(text: string, start: number, end: number): string {
  const before = text.slice(0, start);
  const after = text.slice(end);
  const breaks = [
    { at: before.lastIndexOf(". "), skip: 2 },
    { at: before.lastIndexOf("? "), skip: 2 },
    { at: before.lastIndexOf("! "), skip: 2 },
    { at: before.lastIndexOf(".\n"), skip: 2 },
    { at: before.lastIndexOf("\n"), skip: 1 },
  ].filter((item) => item.at >= 0);
  const nearest = breaks.sort((a, b) => b.at - a.at)[0];
  const relativeEnd = after.search(/[.!?\n]/);
  const from = nearest ? nearest.at + nearest.skip : 0;
  const to = relativeEnd === -1 ? text.length : end + relativeEnd + (after[relativeEnd] === "\n" ? 0 : 1);
  const sentence = cleanStudyContext(text.slice(from, to));
  const heading = headingBefore(text, from);
  if (!heading) return sentence;
  const combined = cleanStudyContext(`${heading} ${sentence}`);
  return combined.length <= MAX_EXAMPLE_CHARS ? combined : sentence;
}

function headingBefore(text: string, sentenceStart: number): string | undefined {
  const before = text.slice(0, sentenceStart).replace(/[ \t]+$/g, "").replace(/\n+$/g, "");
  if (!before) return undefined;
  const line = before.slice(before.lastIndexOf("\n") + 1).trim();
  if (!line || /[.!?]$/.test(line)) return undefined;
  if (line.length < 8 || line.length > 90) return undefined;
  if (!/[A-Za-z]/.test(line)) return undefined;
  return line;
}

function expandToWord(text: string, start: number, end: number): { start: number; end: number } {
  let from = start;
  let to = end;
  while (from > 0 && /[A-Za-z'’]/.test(text[from - 1] ?? "")) from -= 1;
  while (to < text.length && /[A-Za-z'’]/.test(text[to] ?? "")) to += 1;
  return { start: from, end: to };
}

function foldApostrophes(text: string): string {
  return text.replace(/[\u2018\u2019\u02BC]/g, "'");
}

function trimPartialEdges(text: string): string {
  const parts = text.split(" ").filter(Boolean);
  if (
    parts.length >= 3 &&
    /^[a-z]{1,4}$/.test(parts[0] ?? "") &&
    !/^(the|and|for|with|from|that|this|have|were|been|into|onto|over)$/.test(parts[0] ?? "")
  ) {
    parts.shift();
  }
  const last = parts[parts.length - 1] ?? "";
  if (parts.length >= 3 && /^[A-Za-z]{1,2}$/.test(last) && !/[.!?]$/.test(last)) {
    parts.pop();
  }
  return parts.join(" ").trim();
}
