import test from "node:test";
import assert from "node:assert/strict";

import { fetchYouTubeVideos } from "./generate-feed.js";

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
