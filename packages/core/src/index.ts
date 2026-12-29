export type {
  ArticleRecord,
  ExtractedArticle,
  LanguageCode,
  PageHintRequest,
  PageHintResponse,
  ReappearanceHit,
  StudyCard,
  StudyExample,
  StudyPack,
  SubtleHint,
  TextSpan,
  TranslationLog,
  VocabEntry,
} from "./types.js";

export {
  alignLemma,
  collectCandidateLemmas,
  isImportantTerm,
  isStopword,
  normalizeTerm,
  tokenizeEnglish,
} from "./normalize.js";

export {
  LANGUAGE_CODES,
  detectLanguage,
  dictionarySupports,
  isLanguageCode,
  pageLanguageOf,
  resolveSourceLanguage,
  targetLanguageFor,
  translationPair,
  usesEnglishLearning,
} from "./language.js";

export {
  findOccurrences,
  matchReappearances,
  selectSubtleHints,
  surroundingContext,
} from "./matching.js";

export {
  CHROME_SELECTOR,
  READABLE_SELECTORS,
  decodeHtmlEntities,
  cleanArticleText,
  extractArticleFromDocument,
  extractArticleFromHtml,
  htmlToText,
  pickBestReadableText,
  scoreReadableText,
  stripChromeHtml,
} from "./article.js";

export { cleanStudyContext, exportStudyPack, joinStudyContext } from "./export.js";

export { isArticlePage } from "./article-page.js";
