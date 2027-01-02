import test from "node:test";
import assert from "node:assert/strict";

import { fetchPodcastContent, fetchYouTubeVideos } from "./generate-feed.js";

const channelUrl = "https://www.youtube.com/@DataDrivenNYC";
const channelId = "UC1234567890123456789012";
const channelFeed = `https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`;
const playlistUrl = "https://www.youtube.com/playlist?list=PL0123";
const playlistFeed = "https://www.youtube.com/feeds/videos.xml?playlist_id=PL0123";
const title = "An episode";
const videoId = "video123";
const videos = [{ title, url: `https://www.youtube.com/watch?v=${videoId}` }];
const videoRenderer = { videoId, title: { simpleText: title } };

function browsePage(content) {
  const data = {
    contents: {
      twoColumnBrowseResultsRenderer: { tabs: [{ tabRenderer: { content } }] },
    },
  };
  return new Response(`<script>var ytInitialData = ${JSON.stringify(data)};</script>`);
}

function mockFetch(t, ...responses) {
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    requests.push(url);
    return responses.shift();
  });
  return requests;
}

for (const [name, sourceUrl, fallbackUrl] of [
  ["an existing videos path", `${channelUrl}/videos`, `${channelUrl}/videos`],
  ["a videos path with a trailing slash", `${channelUrl}/videos/`, `${channelUrl}/videos/`],
  ["a bare channel path", `${channelUrl}/`, `${channelUrl}/videos`],
  ["a bare channel path with a query", `${channelUrl}?view=0`, `${channelUrl}/videos?view=0`],
]) {
  test(`YouTube HTML fallback handles ${name}`, async (t) => {
    const requests = mockFetch(
      t,
      new Response(`{"channelId":"${channelId}"}`),
      new Response(null, { status: 503 }),
      browsePage({
        richGridRenderer: {
          contents: [{ richItemRenderer: { content: { videoRenderer } } }],
        },
      }),
    );

    assert.deepEqual(await fetchYouTubeVideos(sourceUrl), videos);
    assert.deepEqual(requests, [sourceUrl, channelFeed, fallbackUrl]);
  });
}

test("YouTube HTML fallback preserves the playlist URL", async (t) => {
  const requests = mockFetch(
    t,
    new Response(null, { status: 503 }),
    browsePage({
      sectionListRenderer: {
        contents: [{
          itemSectionRenderer: {
            contents: [{
              playlistVideoListRenderer: {
                contents: [{ playlistVideoRenderer: videoRenderer }],
              },
            }],
          },
        }],
      },
    }),
  );

  assert.deepEqual(await fetchYouTubeVideos(playlistUrl), videos);
  assert.deepEqual(requests, [playlistFeed, playlistUrl]);
});

test("YouTube Atom success returns videos without HTML fallback", async (t) => {
  const sourceUrl = `https://www.youtube.com/channel/${channelId}/videos`;
  const requests = mockFetch(
    t,
    new Response(`<entry><title>${title}</title><yt:videoId>${videoId}</yt:videoId></entry>`),
  );

  assert.deepEqual(await fetchYouTubeVideos(sourceUrl), videos);
  assert.deepEqual(requests, [channelFeed]);
});

async function matchEpisode(t, candidateTitles) {
  const sourceUrl = `https://www.youtube.com/channel/${channelId}`;
  const podcast = { name: "Example podcast", rssUrl: "https://example.invalid/rss", url: sourceUrl };
  const transcriptUrl = "https://example.invalid/transcript";
  const episodeTitle = "Building agents at scale";
  const atom = candidateTitles.map(([id, value]) =>
    `<entry><title>${value}</title><yt:videoId>${id}</yt:videoId></entry>`
  ).join("");
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    requests.push(url);
    if (url === podcast.rssUrl) {
      return new Response(`<rss><channel><item><title>${episodeTitle}</title><guid>episode</guid></item></channel></rss>`);
    }
    if (url === "https://pod2txt.vercel.app/api/transcript") {
      return Response.json({ status: "ready", url: transcriptUrl });
    }
    if (url === transcriptUrl) return new Response("Example transcript");
    assert.equal(url, channelFeed);
    return new Response(atom);
  });
  const errors = [];
  const episodes = await fetchPodcastContent([podcast], "test-key", { seenVideos: {} }, errors);
  assert.deepEqual(errors, []);
  assert.deepEqual(requests, [
    podcast.rssUrl, "https://pod2txt.vercel.app/api/transcript", transcriptUrl, channelFeed,
  ]);
  assert.equal(episodes.length, 1);
  return episodes[0].url;
}

const partial = ["partial", "Agents"];
const exact = ["exact", "Building agents at scale"];
const videoUrl = (id) => `https://www.youtube.com/watch?v=${id}`;

test("episode matching prefers exact titles after an earlier partial match", async (t) => {
  assert.equal(await matchEpisode(t, [partial, exact]), videoUrl("exact"));
});

test("episode matching prefers exact titles before a later partial match", async (t) => {
  assert.equal(await matchEpisode(t, [exact, partial]), videoUrl("exact"));
});

test("episode matching normalizes punctuation and case before preferring an exact title", async (t) => {
  assert.equal(
    await matchEpisode(t, [partial, ["normalized", "BUILDING: agents at SCALE!"]]),
    videoUrl("normalized"),
  );
});

test("episode matching preserves the first partial-only result", async (t) => {
  assert.equal(await matchEpisode(t, [partial, ["later", "Building agents"]]), videoUrl("partial"));
});

test("episode matching keeps the token-overlap fallback and threshold", async (t) => {
  assert.equal(
    await matchEpisode(t, [["below", "Building teams"], ["above", "Agents building tools"]]),
    videoUrl("above"),
  );
});

test("episode matching falls back to the channel URL below the overlap threshold", async (t) => {
  assert.equal(
    await matchEpisode(t, [["no-match", "Building teams"]]),
    `https://www.youtube.com/channel/${channelId}`,
  );
});
