import test from "node:test";
import assert from "node:assert/strict";

import { fetchPodcastContent, pruneState, selectRecentEpisodes } from "./generate-feed.js";

test("pruning keeps podcast GUIDs through day 14 without extending tweet or article retention", () => {
  const day = 24 * 60 * 60 * 1000;
  const now = Date.parse("2026-03-15T00:00:00Z");
  const timestamps = {
    day7: now - 7 * day,
    justOver7: now - 7 * day - 1,
    day8: now - 8 * day,
    day14: now - 14 * day,
    justOver14: now - 14 * day - 1,
  };
  const state = {
    seenVideos: { ...timestamps },
    seenTweets: { ...timestamps },
    seenArticles: { ...timestamps },
  };

  pruneState(state, now);

  assert.deepEqual(state.seenVideos, {
    day7: timestamps.day7,
    justOver7: timestamps.justOver7,
    day8: timestamps.day8,
    day14: timestamps.day14,
  });
  assert.deepEqual(state.seenTweets, { day7: timestamps.day7 });
  assert.deepEqual(state.seenArticles, { day7: timestamps.day7 });
});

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

async function runPodcastSelection(
  t, responses, seenVideos = {}, ids = Object.keys(responses), transcripts = {},
) {
  const podcast = {
    name: "Example Podcast",
    rssUrl: "https://example.invalid/feed",
    url: "https://example.invalid/podcast",
  };
  const transcriptUrl = "https://example.invalid/transcript";
  const requests = [];
  const rss = ids
    .map((id) => `<item><title>${id}</title><guid>${id}</guid></item>`)
    .join("");
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (url === podcast.rssUrl) {
      return new Response(`<rss><channel>${rss}</channel></rss>`);
    }
    if (url === transcriptUrl) {
      return new Response(transcripts[requests.at(-1)] ?? "Example transcript");
    }
    assert.equal(url, "https://pod2txt.vercel.app/api/transcript");
    const { guid } = JSON.parse(options.body);
    requests.push(guid);
    return responses[guid](transcriptUrl);
  });

  const state = { seenVideos };
  const errors = [];
  const selected = await fetchPodcastContent(
    [podcast], "test-key", state, errors,
  );
  return { selected, requests, seen: Object.keys(state.seenVideos), errors };
}

function rejectedRequest() {
  throw new Error("test network failure");
}

function readyTranscript(url) {
  return Response.json({ status: "ready", url });
}

function providerError() {
  return new Response("test unavailable", { status: 503 });
}

test("podcast selection continues after a rejected transcript request and stops after success", async (t) => {
  const result = await runPodcastSelection(t, {
    First: rejectedRequest,
    Second: readyTranscript,
    Third: readyTranscript,
  });
  assert.deepEqual(
    result.selected.map(({ guid, transcript }) => [guid, transcript]),
    [["Second", "Example transcript"]],
  );
  assert.deepEqual(result.requests, ["First", "Second"]);
  assert.deepEqual(result.seen, ["First", "Second"]);
  assert.equal(result.errors.length, 1);
  assert.match(
    result.errors[0],
    /Podcast: Transcript error for "First": .*test network failure/,
  );
});

test("podcast selection records rejected requests and provider errors when all candidates fail", async (t) => {
  const result = await runPodcastSelection(t, {
    First: rejectedRequest,
    Second: providerError,
  });
  assert.deepEqual(result.selected, []);
  assert.deepEqual(result.requests, ["First", "Second"]);
  assert.deepEqual(result.seen, ["First", "Second"]);
  assert.equal(result.errors.length, 2);
  assert.match(
    result.errors[0],
    /Podcast: Transcript error for "First": .*test network failure/,
  );
  assert.equal(result.errors[1], 'Podcast: Transcript error for "Second": HTTP 503: test unavailable');
});

test("podcast selection still skips a returned provider error before a successful candidate", async (t) => {
  const result = await runPodcastSelection(t, {
    First: providerError,
    Second: readyTranscript,
  });
  assert.deepEqual(result.selected.map(({ guid }) => guid), ["Second"]);
  assert.deepEqual(result.requests, ["First", "Second"]);
  assert.deepEqual(result.seen, ["First", "Second"]);
  assert.deepEqual(result.errors, ['Podcast: Transcript error for "First": HTTP 503: test unavailable']);
});


test("duplicate GUIDs do not consume the distinct episode cap", () => {
  const episodes = [
    { guid: "A", title: "Earlier A", publishedAt: "2026-12-20" },
    { guid: "A", title: "Newest A", publishedAt: "2026-12-22" },
    { guid: "B", title: "Same date B", publishedAt: "2026-12-20" },
    { guid: "C", title: "Undated C", publishedAt: null },
    { guid: "C", title: "Repeated undated C", publishedAt: null },
  ];
  assert.deepEqual(selectRecentEpisodes(episodes).map((episode) => episode.title),
    ["Newest A", "Same date B", "Undated C"]);
  assert.deepEqual(selectRecentEpisodes([episodes[0], episodes[1], episodes[2]]).map((episode) => episode.guid),
    ["A", "B"]);
});

test("a legacy encoded GUID still skips the episode before requesting transcripts", async (t) => {
  const encoded = "episode?a=1&amp;b=2";
  const result = await runPodcastSelection(t, { B: readyTranscript }, { [encoded]: 123 }, [
    encoded, "<![CDATA[episode?a=1&b=2]]>", "B",
  ]);
  assert.deepEqual(result.requests, ["B"]);
  assert.deepEqual(result.seen, [encoded, "B"]);
  assert.deepEqual(result.errors, []);
});

test("a literal CDATA ID and an ordinary encoded GUID remain distinct in history", async (t) => {
  const result = await runPodcastSelection(t, { "a&b": readyTranscript }, { "a&amp;b": 123 }, [
    "<![CDATA[a&amp;b]]>", "a&amp;b",
  ]);
  assert.deepEqual(result.requests, ["a&b"]);
  assert.deepEqual(result.seen, ["a&amp;b", "a&b"]);
  assert.deepEqual(result.errors, []);
});

test("a numeric legacy spelling still counts when the CDATA equivalent sorts first", async (t) => {
  const result = await runPodcastSelection(t, {}, { "a&#38;b": 123 }, [
    "<![CDATA[a&b]]>", "a&#38;b",
  ]);
  assert.deepEqual(result.requests, []);
  assert.deepEqual(result.selected, []);
  assert.deepEqual(result.errors, []);
});


test("podcast selection skips whitespace-only transcripts and stops after usable content", async (t) => {
  const result = await runPodcastSelection(t, {
    First: readyTranscript,
    Second: readyTranscript,
    Third: readyTranscript,
  }, {}, ["First", "Second", "Third"], { First: " \n\t ", Second: "Good transcript" });
  assert.deepEqual(
    result.selected.map(({ guid, transcript }) => [guid, transcript]),
    [["Second", "Good transcript"]],
  );
  assert.deepEqual(result.requests, ["First", "Second"]);
  assert.deepEqual(result.seen, ["First", "Second"]);
  assert.deepEqual(result.errors, []);
});

test("podcast selection returns no episode when all transcripts are blank", async (t) => {
  const result = await runPodcastSelection(t, {
    First: readyTranscript,
    Second: readyTranscript,
    Third: readyTranscript,
  }, {}, ["First", "Second", "Third"], { First: "", Second: "  ", Third: "\r\n\t" });
  assert.deepEqual(result.selected, []);
  assert.deepEqual(result.requests, ["First", "Second", "Third"]);
  assert.deepEqual(result.seen, ["First", "Second", "Third"]);
  assert.deepEqual(result.errors, []);
});

test("podcast selection preserves whitespace around usable transcript text", async (t) => {
  const transcript = " \n Actual text \t ";
  const result = await runPodcastSelection(t, {
    First: readyTranscript,
    Second: readyTranscript,
  }, {}, ["First", "Second"], { First: transcript });
  assert.deepEqual(
    result.selected.map(({ guid, transcript }) => [guid, transcript]),
    [["First", transcript]],
  );
  assert.deepEqual(result.requests, ["First"]);
  assert.deepEqual(result.seen, ["First"]);
  assert.deepEqual(result.errors, []);
});
