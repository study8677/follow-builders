import test from "node:test";
import assert from "node:assert/strict";

import { selectRecentEpisodes } from "./generate-feed.js";

test("selectRecentEpisodes sorts out-of-order dated episodes newest-first before applying the 3-item cap", () => {
  const episodes = [
    { title: "May 1", guid: "ep-1", publishedAt: "2026-05-01T10:00:00.000Z" },
    { title: "May 2", guid: "ep-2", publishedAt: "2026-05-02T10:00:00.000Z" },
    { title: "May 3", guid: "ep-3", publishedAt: "2026-05-03T10:00:00.000Z" },
    { title: "May 29", guid: "ep-29", publishedAt: "2026-05-29T10:00:00.000Z" },
  ];

  const selected = selectRecentEpisodes(episodes, 3);
  assert.deepEqual(
    selected.map((e) => e.guid),
    ["ep-29", "ep-3", "ep-2"],
  );

  // With a May 16 lookback cutoff, May 29 survives instead of being dropped by XML order.
  const cutoffMs = Date.parse("2026-05-16T00:00:00.000Z");
  const fresh = selected.filter((e) => Date.parse(e.publishedAt) >= cutoffMs);
  assert.deepEqual(
    fresh.map((e) => e.guid),
    ["ep-29"],
  );
});

test("selectRecentEpisodes preserves already newest-first ordering and 3-item limit", () => {
  const episodes = [
    { title: "May 29", guid: "ep-29", publishedAt: "2026-05-29T10:00:00.000Z" },
    { title: "May 22", guid: "ep-22", publishedAt: "2026-05-22T10:00:00.000Z" },
    { title: "May 15", guid: "ep-15", publishedAt: "2026-05-15T10:00:00.000Z" },
    { title: "May 8", guid: "ep-8", publishedAt: "2026-05-08T10:00:00.000Z" },
  ];

  assert.deepEqual(
    selectRecentEpisodes(episodes, 3).map((e) => e.guid),
    ["ep-29", "ep-22", "ep-15"],
  );
});

test("selectRecentEpisodes places undated entries deterministically after dated episodes", () => {
  const episodes = [
    { title: "Undated A", guid: "u-a", publishedAt: null },
    { title: "May 10", guid: "ep-10", publishedAt: "2026-05-10T10:00:00.000Z" },
    { title: "Undated B", guid: "u-b", publishedAt: null },
    { title: "Undated C", guid: "u-c", publishedAt: null },
  ];

  assert.deepEqual(
    selectRecentEpisodes(episodes, 3).map((e) => e.guid),
    ["ep-10", "u-a", "u-b"],
  );
});
