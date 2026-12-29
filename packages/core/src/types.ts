export type LanguageCode = "en" | "ja" | "zh" | "ko" | "fr" | "de" | "es";

export interface ArticleRecord {
  id: string;
  url: string;
  title: string;
  body: string;
  visitedAt: string;
  dwellMs: number;
}

export interface TranslationLog {
  id: string;
  url: string;
  sourceText: string;
  translatedText: string;
  sourceLang: LanguageCode;
  targetLang: LanguageCode;
  lemma: string;
  contextBefore: string;
  contextAfter: string;
  createdAt: string;
}

export interface VocabEntry {
  lemma: string;
  encounterCount: number;
  lookupCount: number;
  lastSeenAt: string;
  lastUrl: string;
  lastContext: string;
}

export interface TextSpan {
  start: number;
  end: number;
  surface: string;
  lemma: string;
}

export interface ReappearanceHit extends TextSpan {
  previousContext: string;
  previousUrl: string;
  lookupCount: number;
}

export interface SubtleHint extends TextSpan {
  kind: "reappearance" | "unlearned";
}

export interface ExtractedArticle {
  url: string;
  title: string;
  body: string;
}

export interface StudyExample {
  context: string;
  url: string;
  createdAt: string;
}

export interface StudyCard {
  lemma: string;
  surface: string;
  translation: string;
  context: string;
  url: string;
  createdAt: string;
  lookupCount: number;
  encounterCount: number;
  firstSeenAt: string;
  lastSeenAt: string;
  examples: StudyExample[];
}

export interface StudyPack {
  generatedAt: string;
  cards: StudyCard[];
  articleCount: number;
  lookupCount: number;
}

export interface PageHintRequest {
  url: string;
  text: string;
}

export interface PageHintResponse {
  hints: SubtleHint[];
  reappearances: ReappearanceHit[];
}
