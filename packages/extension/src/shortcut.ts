export function matchesAltLetter(
  input: { alt?: boolean; altKey?: boolean; key: string; code?: string },
  letter: string,
): boolean {
  if (input.alt !== true && input.altKey !== true) return false;
  const wanted = letter.toLowerCase();
  if (wanted.length !== 1) return false;
  if (input.key.toLowerCase() === wanted) return true;
  return input.code === `Key${wanted.toUpperCase()}`;
}
