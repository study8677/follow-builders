const named = { amp: "&", lt: "<", gt: ">", apos: "'", quot: '"' };

function decodeReference(original, reference) {
  if (reference[0] !== "#") return named[reference];
  const hex = reference[1] === "x";
  const code = parseInt(reference.slice(hex ? 2 : 1), hex ? 16 : 10);
  // Only decode characters XML 1.0 permits; leave other references as written.
  if (
    code === 9 || code === 10 || code === 13 ||
    (code >= 0x20 && code <= 0xd7ff) ||
    (code >= 0xe000 && code <= 0xfffd) ||
    (code >= 0x10000 && code <= 0x10ffff)
  ) return String.fromCodePoint(code);
  return original;
}

export function readEpisodeTitle(item) {
  const opening = "<title>";
  const start = item.indexOf(opening);
  if (start === -1) return "Untitled";

  // Consume each CDATA block as a single token, even if it contains </title>.
  // Replacement text is appended to the result, never scanned again.
  const text = item.slice(start + opening.length);
  const tokens = /<!\[CDATA\[([\s\S]*?)\]\]>|<\/title>|&(amp|lt|gt|apos|quot|#\d+|#x[\da-fA-F]+);/g;
  let title = "";
  let offset = 0;
  for (const token of text.matchAll(tokens)) {
    const [raw, cdata, reference] = token;
    title += text.slice(offset, token.index);
    if (raw === "</title>") return title.trim();
    title += cdata ?? decodeReference(raw, reference);
    offset = token.index + raw.length;
  }
  return "Untitled";
}
