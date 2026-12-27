export function splitLibraryText(
  text: string,
  maxCharacters = 4_000,
): Array<{ text: string; locator: { start: number; end: number } }> {
  const normalized = text.replaceAll("\r\n", "\n").trim();
  if (!normalized) return [];
  const snippets: Array<{ text: string; locator: { start: number; end: number } }> = [];
  let start = 0;
  while (start < normalized.length && snippets.length < 500) {
    let end = Math.min(start + maxCharacters, normalized.length);
    if (end < normalized.length) {
      const boundary = normalized.lastIndexOf("\n", end);
      if (boundary > start) end = boundary;
    }
    const value = normalized.slice(start, end).trim();
    if (value) snippets.push({ text: value, locator: { start, end } });
    start = end;
    while (normalized[start] === "\n") start++;
  }
  if (start < normalized.length) throw new Error("extracted text exceeds the 500 snippet limit");
  return snippets;
}
