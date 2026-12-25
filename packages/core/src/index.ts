export type {
  ArticleRecord,
  ExtractedArticle,
  LanguageCode,
  PageHintRequest,
  PageHintResponse,
  ReappearanceHit,
  StudyCard,
  StudyPack,
  SubtleHint,
  TextSpan,
  TranslationLog,
  VocabEntry,
} from "./types.js";

export {
  collectCandidateLemmas,
  detectLanguage,
  isImportantTerm,
  isStopword,
  normalizeTerm,
  tokenizeEnglish,
} from "./normalize.js";

export {
  findOccurrences,
  matchReappearances,
  selectSubtleHints,
  surroundingContext,
} from "./matching.js";

export {
  decodeHtmlEntities,
  extractArticleFromDocument,
  extractArticleFromHtml,
  htmlToText,
} from "./article.js";

export { exportStudyPack } from "./export.js";
