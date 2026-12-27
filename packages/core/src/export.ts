import type { ArticleRecord, StudyCard, StudyExample, StudyPack, TranslationLog, VocabEntry } from "./types.js";

const MAX_EXAMPLES = 3;

export function exportStudyPack(
  articles: readonly ArticleRecord[],
  translations: readonly TranslationLog[],
  generatedAt = new Date().toISOString(),
  vocab: readonly VocabEntry[] = [],
): StudyPack {
  const vocabByLemma = new Map(vocab.map((entry) => [entry.lemma, entry]));
  const grouped = new Map<string, TranslationLog[]>();

  for (const log of translations) {
    const lemma = log.lemma || log.sourceText;
    const bucket = grouped.get(lemma) ?? [];
    bucket.push(log);
    grouped.set(lemma, bucket);
  }

  const cards: StudyCard[] = [...grouped.entries()].map(([lemma, logs]) => {
    const ordered = [...logs].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const first = ordered[0]!;
    const last = ordered[ordered.length - 1]!;
    const vocabEntry = vocabByLemma.get(lemma);
    const examples = uniqueExamples(ordered);

    return {
      lemma,
      surface: first.sourceText,
      translation: first.translatedText,
      context: contextOf(first),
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

function contextOf(log: TranslationLog): string {
  return [log.contextBefore, log.sourceText, log.contextAfter].filter(Boolean).join(" ");
}

function uniqueExamples(logs: readonly TranslationLog[]): StudyExample[] {
  const seen = new Set<string>();
  const examples: StudyExample[] = [];
  for (const log of logs) {
    const context = contextOf(log);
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
