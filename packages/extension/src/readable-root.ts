import { scoreReadableText } from "@tsumugi/core";

export function pickReadableRegion<T>(candidates: readonly T[], textOf: (item: T) => string, fallback: T): T {
  if (candidates.length === 0) return fallback;
  let best = candidates[0] as T;
  let bestScore = scoreReadableText(textOf(best));
  for (const candidate of candidates.slice(1)) {
    const score = scoreReadableText(textOf(candidate));
    if (score > bestScore) {
      best = candidate;
      bestScore = score;
    }
  }
  return best;
}
