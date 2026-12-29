const STOPWORDS = new Set([
  "a", "an", "the", "and", "or", "but", "if", "then", "else", "when", "at", "by",
  "for", "with", "about", "against", "between", "into", "through", "during",
  "before", "after", "above", "below", "to", "from", "up", "down", "in", "out",
  "on", "off", "over", "under", "again", "further", "once", "here", "there",
  "all", "any", "both", "each", "few", "more", "most", "other", "some", "such",
  "no", "nor", "not", "only", "own", "same", "so", "than", "too", "very", "can",
  "will", "just", "don", "should", "now", "is", "am", "are", "was", "were", "be",
  "been", "being", "have", "has", "had", "do", "does", "did", "of", "as", "it",
  "its", "this", "that", "these", "those", "i", "you", "he", "she", "we", "they",
  "them", "their", "what", "which", "who", "whom", "why", "how", "because",
  "until", "while", "also", "via", "per", "etc",
]);

const WORD_RE = /[A-Za-z]+(?:['’][A-Za-z]+)?/g;

const LEMMA_ALIASES = new Map<string, string>([["experts", "expert"]]);

export function normalizeTerm(input: string): string {
  return input
    .normalize("NFKC")
    .replace(/[\u2018\u2019\u02BC]/g, "'")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase()
    .replace(/^[\p{P}\p{S}]+|[\p{P}\p{S}]+$/gu, "");
}

export function alignLemma(input: string): string {
  const normalized = normalizeTerm(input);
  if (!normalized) return "";
  return normalized
    .split(" ")
    .map((part) => LEMMA_ALIASES.get(part) ?? part)
    .join(" ");
}

export function tokenizeEnglish(text: string): string[] {
  return text.match(WORD_RE) ?? [];
}

export function isStopword(term: string): boolean {
  return STOPWORDS.has(normalizeTerm(term));
}

export function isImportantTerm(term: string): boolean {
  const lemma = normalizeTerm(term);
  if (!lemma) return false;
  if (lemma.includes(" ")) {
    return lemma.split(" ").every((part) => isImportantTerm(part) || part.length >= 3);
  }
  if (lemma.length < 4) return false;
  if (isStopword(lemma)) return false;
  if (!/[a-z]/.test(lemma)) return false;
  return true;
}

export function detectLanguage(text: string): "en" | "ja" {
  return /[\u3040-\u30ff\u3400-\u9fff]/.test(text) ? "ja" : "en";
}

export function collectCandidateLemmas(text: string): string[] {
  const lemmas = new Set<string>();
  for (const token of tokenizeEnglish(text)) {
    const lemma = alignLemma(token);
    if (isImportantTerm(lemma)) lemmas.add(lemma);
  }
  return [...lemmas];
}
