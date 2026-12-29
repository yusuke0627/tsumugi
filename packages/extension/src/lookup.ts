import { findOccurrences } from "@tsumugi/core";

export function locateLookup(
  text: string,
  selected: string,
  nearby = "",
): { start: number; end: number } | undefined {
  const hits = findOccurrences(text, selected);
  if (hits.length === 1) return { start: hits[0]!.start, end: hits[0]!.end };
  if (hits.length > 1) {
    const nearbyHit = nearby
      ? hits.find((hit) => nearby.toLowerCase().includes(text.slice(hit.start, hit.end).toLowerCase()) && nearbyIncludesContext(text, hit, nearby))
      : undefined;
    const chosen = nearbyHit ?? hits[0]!;
    return { start: chosen.start, end: chosen.end };
  }

  const folded = text.toLowerCase();
  const needle = selected.toLowerCase();
  let index = folded.indexOf(needle);
  if (index < 0) return undefined;
  if (nearby && needle) {
    for (let at = index; at >= 0; at = folded.indexOf(needle, at + needle.length)) {
      if (nearbyIncludesContext(text, { start: at, end: at + needle.length }, nearby)) {
        index = at;
        break;
      }
    }
  }

  let start = index;
  let end = index + selected.length;
  while (start > 0 && /[A-Za-z'’]/.test(text[start - 1] ?? "")) start -= 1;
  while (end < text.length && /[A-Za-z'’]/.test(text[end] ?? "")) end += 1;
  return { start, end };
}

function nearbyIncludesContext(
  text: string,
  hit: { start: number; end: number },
  nearby: string,
): boolean {
  const window = text.slice(Math.max(0, hit.start - 24), Math.min(text.length, hit.end + 24)).trim();
  return nearby.toLowerCase().includes(window.toLowerCase()) || window.toLowerCase().includes(nearby.toLowerCase());
}
