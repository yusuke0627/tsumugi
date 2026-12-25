import type { ArticleRecord, StudyPack, TranslationLog } from "./types.js";

export function exportStudyPack(
  articles: readonly ArticleRecord[],
  translations: readonly TranslationLog[],
  generatedAt = new Date().toISOString(),
): StudyPack {
  const cards = translations.map((log) => ({
    lemma: log.lemma,
    surface: log.sourceText,
    translation: log.translatedText,
    context: [log.contextBefore, log.sourceText, log.contextAfter].filter(Boolean).join(" "),
    url: log.url,
    createdAt: log.createdAt,
  }));

  return {
    generatedAt,
    cards,
    articleCount: articles.length,
    lookupCount: translations.length,
  };
}
