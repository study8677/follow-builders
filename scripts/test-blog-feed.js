import test from "node:test";
import assert from "node:assert/strict";

import { fetchBlogContent } from "./generate-feed.js";

const indexUrl = "https://claude.com/blog";
const now = Date.parse("2026-02-10T12:00:00Z");
const cutoff = "2026-02-07T12:00:00Z";
const recent = "2026-02-09T12:00:00Z";

for (const { name, dates, expected } of [
  {
    name: "checks article dates without fetching beyond the first three index links",
    dates: { stale: "2026-02-07T11:59:59Z", cutoff, recent, fourth: recent },
    expected: { cutoff, recent },
  },
  {
    name: "keeps articles without a date on either page",
    dates: { undated: null },
    expected: { undated: null },
  },
]) {
  test(`fetchBlogContent ${name}`, async (t) => {
    const index = Object.keys(dates)
      .map((slug) => `<a href="/blog/${slug}">${slug}</a>`)
      .join("");
    const pages = new Map([[indexUrl, index]]);
    for (const [slug, date] of Object.entries(dates)) {
      const metadata = { "@type": "BlogPosting" };
      if (date) metadata.datePublished = date;
      pages.set(
        `${indexUrl}/${slug}`,
        `<script type="application/ld+json">${JSON.stringify(metadata)}</script><p>Article body</p>`,
      );
    }
    const requests = [];
    t.mock.method(Date, "now", () => now);
    t.mock.method(globalThis, "fetch", async (url) => {
      requests.push(url);
      assert.ok(pages.has(url), `Unexpected request: ${url}`);
      return new Response(pages.get(url));
    });

    const state = { seenArticles: {} };
    const errors = [];
    const result = await fetchBlogContent(
      [{ name: "Claude", indexUrl }], state, errors,
    );

    assert.deepEqual(errors, []);
    assert.deepEqual(requests, [
      indexUrl,
      ...Object.keys(dates).slice(0, 3).map((slug) => `${indexUrl}/${slug}`),
    ]);
    const entries = Object.entries(expected).map(([slug, date]) => [
      `${indexUrl}/${slug}`, date,
    ]);
    assert.deepEqual(result.map(({ url, publishedAt }) => [url, publishedAt]), entries);
    assert.deepEqual(
      state.seenArticles,
      Object.fromEntries(entries.map(([url]) => [url, now])),
    );
  });
}
