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
  return readElementText(item, /<title>/, "</title>")?.value ?? "Untitled";
}

export function readEpisodeGuid(item) {
  return readElementText(item, /<guid(?:\s[^>]*)?>/, "</guid>");
}

function readElementText(item, opening, closing) {
  const start = opening.exec(item);
  if (!start) return null;

  // Consume each CDATA block as a single token, even if it contains </title>.
  // Replacement text is appended to the result, never scanned again.
  const text = item.slice(start.index + start[0].length);
  const tokens = /<!\[CDATA\[([\s\S]*?)\]\]>|<\/(?:title|guid)>|&(amp|lt|gt|apos|quot|#\d+|#x[\da-fA-F]+);/g;
  let value = "";
  let offset = 0;
  for (const token of text.matchAll(tokens)) {
    const [raw, cdata, reference] = token;
    value += text.slice(offset, token.index);
    if (raw === closing) {
      return { value: value.trim(), raw: text.slice(0, token.index).trim() };
    }
    value += cdata ?? (reference ? decodeReference(raw, reference) : raw);
    offset = token.index + raw.length;
  }
  return null;
}
