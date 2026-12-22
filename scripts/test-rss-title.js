import test from "node:test";
import assert from "node:assert/strict";
import { readEpisodeTitle } from "./lib/rss-title.js";

function title(content) {
  return readEpisodeTitle(`<item><title>${content}</title><guid>ep-1</guid></item>`);
}

test("plain XML references and literal CDATA yield the same episode title", () => {
  for (const encoded of ["R&amp;D", "R&#38;D", "R&#x26;D", "<![CDATA[R&D]]>"]) {
    assert.equal(title(encoded), "R&D");
  }
  assert.equal(title("&quot;It&apos;s &lt;live&gt;&quot; &#x1F3B5;"), '"It\'s <live>" 🎵');
});

test("decode once, leaving CDATA and unrecognized references literal", () => {
  assert.equal(title("R&amp;amp;D"), "R&amp;D");
  assert.equal(title("<![CDATA[R&amp;D]]>"), "R&amp;D");
  assert.equal(title("R&#38;amp;D"), "R&amp;D");
  assert.equal(title("A &amp; <![CDATA[B &amp; C]]>"), "A & B &amp; C");
  assert.equal(title("Symbols &nbsp; &#x110000;"), "Symbols &nbsp; &#x110000;");
});

test("a closing tag inside CDATA is literal even when mixed with ordinary text", () => {
  assert.equal(title("Use <![CDATA[the </title> tag &amp;]]> here &amp; now"),
    "Use the </title> tag &amp; here & now");
  assert.equal(title("  <![CDATA[</title>]]>  "), "</title>");
});

test("preserve whitespace trimming, empty titles and the missing-title fallback", () => {
  assert.equal(title("  Episode  "), "Episode");
  assert.equal(title(""), "");
  assert.equal(readEpisodeTitle("<item><guid>ep-2</guid></item>"), "Untitled");
});
