import test from "node:test";
import assert from "node:assert/strict";

import { parseRssFeed } from "./generate-feed.js";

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
