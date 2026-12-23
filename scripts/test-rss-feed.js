import test from "node:test";
import assert from "node:assert/strict";

import { parseRssFeed, selectRecentEpisodes } from "./generate-feed.js";

test("equivalent GUID references share one slot in the three-episode selection", () => {
  const ids = ["a&amp;b", "<![CDATA[a&b]]>", "a&#38;b", "a&#x26;b", "B", "C"];
  const feed = ids.map((id, i) =>
    `<item><title>Episode ${i}</title><guid isPermaLink="false">${id}</guid></item>`
  ).join("");
  const selected = selectRecentEpisodes(parseRssFeed(feed));
  assert.deepEqual(selected.map(({ guid }) => guid), ["a&b", "B", "C"]);
  assert.equal(selected[0].title, "Episode 0");
});

test("GUIDs preserve literal CDATA and decode ordinary text only once", () => {
  const episodes = parseRssFeed(`
    <item><guid>a&amp;amp;b</guid></item>
    <item><guid><![CDATA[a&amp;b]]></guid></item>
    <item><guid>a&amp;<![CDATA[b&amp;c]]></guid></item>
    <item><guid>a&amp;b</guid></item>
  `);
  assert.deepEqual(episodes.map(({ guid }) => guid), ["a&amp;b", "a&amp;b", "a&b&amp;c", "a&b"]);
});

test("parseRssFeed skips only episodes with explicitly invalid pubDate", () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
  <item>
    <title>Episode 3</title>
    <guid>ep-3</guid>
    <pubDate>Mon, 21 Dec 2026 10:00:00 GMT</pubDate>
    <link>https://example.com/ep-3</link>
  </item>
  <item>
    <title>Broken Date Episode</title>
    <guid>ep-bad</guid>
    <pubDate>unknown</pubDate>
    <link>https://example.com/ep-bad</link>
  </item>
  <item>
    <title>Episode 1</title>
    <guid>ep-1</guid>
    <pubDate>Sun, 20 Dec 2026 10:00:00 GMT</pubDate>
    <link>https://example.com/ep-1</link>
  </item>
</channel></rss>`;

  const episodes = parseRssFeed(xml);
  assert.deepEqual(episodes, [
    {
      title: "Episode 3",
      guid: "ep-3",
      publishedAt: "2026-12-21T10:00:00.000Z",
      link: "https://example.com/ep-3",
    },
    {
      title: "Episode 1",
      guid: "ep-1",
      publishedAt: "2026-12-20T10:00:00.000Z",
      link: "https://example.com/ep-1",
    },
  ]);
});

test("parseRssFeed preserves episodes with missing pubDate as null", () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
  <item>
    <title><![CDATA[Undated Episode]]></title>
    <guid>ep-no-date</guid>
    <link>https://example.com/ep-no-date</link>
  </item>
</channel></rss>`;

  const episodes = parseRssFeed(xml);
  assert.deepEqual(episodes, [
    {
      title: "Undated Episode",
      guid: "ep-no-date",
      publishedAt: null,
      link: "https://example.com/ep-no-date",
    },
  ]);
});

test("parseRssFeed returns empty array when all pubDates are invalid", () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
  <item>
    <title>Bad 1</title>
    <guid>ep-bad-1</guid>
    <pubDate>not-a-date</pubDate>
  </item>
  <item>
    <title>Bad 2</title>
    <guid>ep-bad-2</guid>
    <pubDate></pubDate>
  </item>
</channel></rss>`;

  assert.deepEqual(parseRssFeed(xml), []);
});
